import { callFor, type Call } from './commandCalls';
import { add, distance, dot, normalize, scale, sub, v3, type Vec3 } from '@/core/vec3';
import { BATTLESPACE_SCALE as S } from './constants';
import { isFixedDefence } from './defence';
import { harvestAuxiliary } from './reaperDoctrine';
import type { BattleEvent, FleetOrders, FleetSpec, FleetState, ShipState, Side } from './types';

/**
 * Each side has a commander of its own. It is never shown. On the player's
 * side it commands a fleet only until the player gives that fleet an order:
 * from then on the fleet is the player's and is left alone. It
 * reads the field every few seconds and gives its fleets the same orders a
 * player can give, so everything it does is something the battle already
 * allows: one fleet holds the line, a fast one marches round a flank and turns
 * in, one waits behind as a reserve until the moment to commit it, a broken
 * one falls back, and reinforcements leave FTL where they are wanted instead
 * of where the timetable first put them.
 *
 * It decides from the state of the battle and the battle's seed alone, so a
 * replay of the same battle gives the same decisions.
 */

/** How a commander fights. Each is the same set of moves, weighed differently. */
export const TEMPERAMENTS = ['methodical', 'bold', 'guarded', 'cunning', 'relentless'] as const;
export type Temperament = typeof TEMPERAMENTS[number];
export interface Doctrine {
  /** Fleets it will send round a flank at once. */
  flanks: number;
  /** Own strength to the enemy's that it wants before it detaches a flank, with three fleets or more and with two. */
  flankOdds: readonly [number, number];
  /** How far past the end of the enemy's line the flank goes, in its own gun ranges. */
  flankWidth: number;
  /** The longest flank march it will begin, seconds. */
  flankMarch: number;
  /** Fleets it needs before it keeps one back. 0: it keeps no reserve. */
  reserveFrom: number;
  /** The longest it holds a reserve, seconds. */
  patience: number;
  /** Seconds after a flank turns in before the reserve follows. */
  follows: number;
  /** A line fleet under this share of its strength brings the reserve forward. */
  broken: number;
  /** A fleet under this share of its strength falls back once. 0: never. */
  spent: number;
  /** How close a new wave leaves FTL, in gun ranges of the shortest guns on its side. */
  arrival: number;
  /** Whether a new wave comes in behind its own line unless the enemy is already beaten back. */
  reinforces: boolean;
}
export const DOCTRINES: Record<Temperament, Doctrine> = {
  // By the book: a line, one flank, a reserve committed on a clear signal.
  methodical: { flanks: 1, flankOdds: [0.6, 0.9], flankWidth: 0.6, flankMarch: 50, reserveFrom: 3, patience: 40, follows: 14, broken: 0.55, spent: 0.35, arrival: 0.95, reinforces: false },
  // Everything forward. Flanks on thin odds, two of them when it can, nothing held back, and it does not fall back.
  bold: { flanks: 2, flankOdds: [0.45, 0.7], flankWidth: 0.5, flankMarch: 40, reserveFrom: 0, patience: 0, follows: 0, broken: 0.4, spent: 0, arrival: 0.9, reinforces: false },
  // Keeps its fleets together. Flanks only from strength, holds a reserve a long time, pulls a hurt fleet out early,
  // and brings new waves in behind its own line.
  guarded: { flanks: 1, flankOdds: [1.2, 1.5], flankWidth: 0.6, flankMarch: 35, reserveFrom: 3, patience: 60, follows: 20, broken: 0.7, spent: 0.5, arrival: 1.1, reinforces: true },
  // Manoeuvre over weight. Flanks wide and readily, two when it can, and the reserve follows the flank in quickly.
  cunning: { flanks: 2, flankOdds: [0.5, 0.75], flankWidth: 0.9, flankMarch: 60, reserveFrom: 3, patience: 50, follows: 8, broken: 0.5, spent: 0.4, arrival: 0.95, reinforces: false },
  // No manoeuvre and no retreat. Straight at the enemy, and a second line sent in early.
  relentless: { flanks: 0, flankOdds: [9, 9], flankWidth: 0, flankMarch: 0, reserveFrom: 3, patience: 20, follows: 0, broken: 0.75, spent: 0, arrival: 0.95, reinforces: false },
};
/** The temperament a faction's commander has when a battle does not name one. Any other faction is methodical. */
export const FACTION_TEMPERAMENT: Partial<Record<string, Temperament>> = {
  reaper: 'relentless', skynet: 'relentless', chaos: 'relentless',
  turian: 'methodical', alliance: 'methodical', unsc: 'methodical', starfleet: 'methodical', galactic_empire: 'methodical',
  asari: 'guarded', quarian: 'guarded', imperium: 'guarded', axiom_guard: 'guarded',
  salarian: 'cunning', cerberus: 'cunning', geth: 'cunning', prothean: 'cunning', terminus_compact: 'cunning',
  covenant: 'bold', sangheili: 'bold', super_earth: 'bold', exile_hegemony: 'bold',
};
export const temperamentOf = (faction: string, asked?: string): Temperament =>
  (TEMPERAMENTS as readonly string[]).includes(asked ?? '') ? asked as Temperament : FACTION_TEMPERAMENT[faction] ?? 'methodical';

/** Seconds between the commander's looks at the field. */
export const COMMAND_INTERVAL = 2;
/** A line fleet under this share of its strength gets the next wave behind it, whoever commands. */
export const LINE_BROKEN = 0.55;
/** What a commanded march averages, battle km/s: it accelerates to an approach's pace and brakes at the end. */
export const MARCH_PACE = 4.5 * S;
/** How long a fleet that fell back stays there before it returns. */
export const REGROUP_SECONDS = 24;

export type ManoeuvreKind = 'flank' | 'turn_in' | 'reserve' | 'commit' | 'regroup' | 'return' | 'arrival';
export interface Manoeuvre { t: number; kind: ManoeuvreKind; fleetId: string }
type Task = 'line' | 'flank' | 'reserve' | 'regroup';
interface Assignment { task: Task; since: number; point?: Vec3; until?: number; fellBack?: boolean; wing?: number; wide?: boolean }

export interface CommandHost {
  readonly time: number;
  readonly ships: readonly ShipState[];
  readonly fleets: ReadonlyMap<string, FleetState>;
  /** Fleets of any side still to arrive. */
  waiting(): readonly FleetSpec[];
  arrivalOf(spec: FleetSpec): number;
  /** Move a fleet still to arrive. Position in the scenario's own kilometres. */
  place(spec: FleetSpec, position: Vec3, heading: Vec3): void;
  /** An order with no announcement. Positions in the scenario's own kilometres. `march`: go there at the pace of
   * an approach, not at the fleet's own speed. */
  command(fleetId: string, patch: Partial<FleetOrders>, march?: boolean): void;
  emit(event: BattleEvent): void;
  /** The height this fleet's altitude lane puts it at, in battle kilometres. */
  laneHeight(fleet: FleetState): number;
}

interface Group { id: string; fleet?: FleetState; centre: Vec3; strength: number; speed: number; reach: number; hulls: number; fixed: number; carriers: number;
  /** What its hulls are worth in a fight under this battle's rules. See `worth`. */ power: number }

const worths = new WeakMap<ShipState, number>();
/**
 * What a hull is worth in a fight: the root of the damage it does in a second times the damage it takes to kill.
 * Read from the ship as the battle's rules built it. Point value is a build cost and says little about a fight:
 * by it a Reaper capital outweighs eight dreadnoughts, and a commander who believed that would never leave his line.
 * This is what one side is weighed against the other by. A fleet is still weighed against itself by point value.
 */
export function worth(s: ShipState): number {
  let w = worths.get(s);
  if (w === undefined) {
    let dps = 0;
    for (const mount of s.weapons) {
      const def = mount.def;
      const hit = def.antiSmall ? 0.22 * 0.2 : Math.min(0.95, Math.max(0.12, def.accuracy));
      dps += def.damage * (def.beamDuration ?? 1) / Math.max(0.1, def.cooldown) * hit;
    }
    worths.set(s, w = Math.sqrt(Math.max(1, dps) * Math.max(1, s.maxHull + s.maxArmour * 5 + s.maxBarriers * 0.82)));
  }
  return w;
}

const fighting = (s: ShipState): boolean => s.alive && !s.escaped && !s.withdrawing && s.role !== 'fighter';

function groups(host: CommandHost, side: Side, own: boolean): Group[] {
  const found = new Map<string, Group & { x: number; y: number; z: number }>();
  for (const s of host.ships) {
    if ((s.side === side) !== own || !fighting(s)) continue;
    let g = found.get(s.fleetId);
    if (!g) {
      const fleet = host.fleets.get(s.fleetId);
      found.set(s.fleetId, g = { id: s.fleetId, fleet, centre: v3(), strength: 0, speed: Infinity, reach: fleet?.engagementRange ?? 0,
        hulls: 0, fixed: 0, carriers: 0, power: 0, x: 0, y: 0, z: 0 });
    }
    g.power += worth(s);
    const w = Math.max(1, s.pointValue);
    g.x += s.pos.x * w; g.y += s.pos.y * w; g.z += s.pos.z * w; g.strength += w; g.hulls++;
    if (s.role === 'carrier') g.carriers++;
    if (s.maxSpeed === 0) g.fixed++;
    else g.speed = Math.min(g.speed, s.maxSpeed);
  }
  const out: Group[] = [];
  for (const g of found.values()) {
    g.centre = v3(g.x / g.strength, g.y / g.strength, g.z / g.strength);
    if (!Number.isFinite(g.speed)) g.speed = 0;
    out.push(g);
  }
  return out.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

const middle = (list: readonly Group[]): Vec3 => {
  let x = 0, y = 0, z = 0, w = 0;
  for (const g of list) { x += g.centre.x * g.strength; y += g.centre.y * g.strength; z += g.centre.z * g.strength; w += g.strength; }
  return w ? v3(x / w, y / w, z / w) : v3();
};

export class SideCommand {
  /** What it has done, oldest first. For tests and the film director. Never drawn. */
  readonly log: Manoeuvre[] = [];
  private readonly tasks = new Map<string, Assignment>();
  private readonly began = new Map<string, number>();
  private readonly placed = new Set<string>();
  private next = 0;
  private waves = 0;
  private peak = 0;
  private flankTurned = -1;
  /** Fleets the player has ordered. They are the player's from then on. */
  private readonly taken = new Set<string>();
  private greeted = false;
  private contact = false;
  private mine: ReadonlySet<string> = new Set();
  private flanked = 0;
  private flankWing = 0;
  private reserved = false;
  private readonly late = new Set<string>();

  readonly doctrine: Doctrine;
  constructor(readonly side: Side, private readonly seed: number, private readonly placement: boolean,
    readonly temperament: Temperament = 'methodical') { this.doctrine = DOCTRINES[temperament]; }

  /** The player has given this fleet an order. Leave it alone, and leave the side's arrivals where they were set. */
  release(fleetId: string): void {
    this.taken.add(fleetId);
    this.tasks.delete(fleetId);
  }

  /** The player has handed this fleet back. It is given a task at the next look, like any other. */
  reclaim(fleetId: string): void {
    this.taken.delete(fleetId);
    this.tasks.delete(fleetId);
  }

  private coin(n: number): number {
    const v = Math.sin(this.seed * 12.9898 + n * 78.233) * 43758.5453;
    return v - Math.floor(v);
  }

  private note(host: CommandHost, kind: ManoeuvreKind, fleetId: string): void {
    this.log.push({ t: host.time, kind, fleetId });
    host.emit({ t: host.time, type: 'manoeuvre', fleetId, side: this.side, kind });
  }

  /** What the other side would say of this move, in its own voice. The commander itself stays silent. */
  private warn(host: CommandHost, call: Call, side = ''): void {
    const other = this.side === 'A' ? 'B' : 'A';
    for (const fleet of host.fleets.values()) if (fleet.spec.side === other) {
      host.emit({ t: host.time, type: 'comms', faction: fleet.spec.faction, side: other, text: callFor(fleet.spec.faction, call, side) });
      return;
    }
  }

  step(host: CommandHost): void {
    if (host.time < this.next) return;
    this.next = host.time + COMMAND_INTERVAL;
    this.look(host);
    // Say on each fleet who has it and what it is doing, for the interface to show.
    for (const fleet of host.fleets.values()) if (fleet.spec.side === this.side) {
      const id = fleet.spec.id;
      fleet.commandedBy = this.taken.has(id) ? 'player' : this.mine.has(id) ? 'command' : undefined;
      fleet.commandTask = fleet.commandedBy === 'command' ? this.tasks.get(id)?.task : undefined;
    }
  }

  private look(host: CommandHost): void {
    const enemy = groups(host, this.side, false);
    const all = groups(host, this.side, true);
    for (const g of all) if (!this.began.has(g.id)) {
      this.began.set(g.id, g.strength);
      // A wave that arrives once the fleets are in contact has come to fight, not to wait.
      if (this.contact) this.late.add(g.id);
    }
    if (!this.contact) this.contact = all.some(g => enemy.some(e => distance(e.centre, g.centre) < Math.max(g.reach, e.reach)));
    const foe = enemy.reduce((n, g) => n + g.strength, 0);
    this.peak = Math.max(this.peak, foe);
    if (!enemy.length) return;
    const target = middle(enemy);
    // Fleets it may move: its own side's, mobile, not a garrison, not a convoy, and under no scripted order.
    const free = all.filter(g => g.fleet && !this.taken.has(g.id) && g.speed > 0 && g.reach > 0 && g.fixed * 4 < g.hulls &&
      (this.tasks.has(g.id) || g.fleet.orders.order === 'attack') &&
      !host.ships.some(s => s.fleetId === g.id && s.alive && harvestAuxiliary(s)));
    this.mine = new Set(free.map(g => g.id));
    const here = free.length ? middle(free) : all.length ? middle(all) : undefined;
    if (!here) return;
    let axis = normalize(v3(target.x - here.x, 0, target.z - here.z));
    if (!Number.isFinite(axis.x) || (axis.x === 0 && axis.z === 0)) axis = v3(0, 0, this.side === 'A' ? 1 : -1);
    const right = v3(axis.z, 0, -axis.x);
    // How wide the enemy stands, and which of his wings is the weaker.
    let half = 0, left = 0, starboard = 0;
    for (const s of host.ships) {
      if (s.side === this.side || !fighting(s)) continue;
      const across = dot(sub(s.pos, target), right);
      half = Math.max(half, Math.abs(across));
      if (across < 0) left += Math.max(1, s.pointValue); else starboard += Math.max(1, s.pointValue);
    }
    const weaker = Math.abs(left - starboard) < 0.1 * (left + starboard) ? 0 : left < starboard ? -1 : 1;
    const reach = Math.max(...enemy.map(g => g.reach), ...free.map(g => g.reach), 8 * S);
    // The other side calls a bearing from where it stands, facing this one.
    const bearing = (across: number): string => across > 0 ? 'port' : 'starboard';

    if (this.placement && !this.taken.size) this.arrivals(host, enemy, free, target, axis, right, half, weaker, reach, bearing);
    if (!free.length) return;
    // Tell a player once that the side is being fought for them, and how to take it.
    if (!this.greeted && free.some(g => g.fleet!.spec.playerControlled)) {
      this.greeted = true;
      const fleet = free.find(g => g.fleet!.spec.playerControlled)!.fleet!;
      host.emit({ t: host.time, type: 'comms', faction: fleet.spec.faction, side: this.side,
        text: callFor(fleet.spec.faction, 'handover') });
    }
    this.assign(host, free, enemy, target, axis, right, half, weaker, foe, bearing);
    this.conduct(host, free, enemy, here, target, axis, right, half, foe);
  }

  /** Give every fleet without a job one. The strongest holds the line. */
  /** Where a flanking fleet turns in from: off the end of the enemy's line, level with it. */
  private abeam(target: Vec3, right: Vec3, half: number, wing: number, g: Group): Vec3 {
    return add(target, scale(right, wing * (half + Math.max(g.reach, 10 * S) * this.doctrine.flankWidth)));
  }

  private assign(host: CommandHost, free: Group[], enemy: Group[], target: Vec3, axis: Vec3, right: Vec3, half: number,
    weaker: number, foe: number, bearing: (across: number) => string): void {
    const idle = free.filter(g => !this.tasks.has(g.id)).sort((a, b) => b.strength - a.strength || (a.id < b.id ? -1 : 1));
    if (!idle.length) return;
    const has = (task: Task): boolean => [...this.tasks.values()].some(a => a.task === task);
    // One side against the other, by what the hulls are worth in a fight and not by what they cost.
    const mine = free.reduce((n, g) => n + g.power, 0), theirs = enemy.reduce((n, g) => n + g.power, 0);
    const give = (g: Group, a: Assignment): void => { this.tasks.set(g.id, a); idle.splice(idle.indexOf(g), 1); };
    // A fleet this commander brought in where it wanted it goes straight at the enemy.
    for (const g of [...idle]) if (this.placed.has(g.id) || this.late.has(g.id)) give(g, { task: 'line', since: host.time });
    if (idle.length && !has('line')) give(idle[0], { task: 'line', since: host.time });
    const fleets = free.length;
    const d = this.doctrine;
    // Fast fleets round the wings, when the line they leave can stand without them. The first takes the weaker
    // wing and a second the other.
    for (let sent = this.flanked; idle.length && fleets >= 2 + sent && sent < d.flanks && this.flankTurned < 0 &&
        mine >= theirs * d.flankOdds[fleets >= 3 ? 0 : 1]; sent++) {
      // Not a carrier group, whose place is behind the line, and not a march too long to matter.
      const lateral = (g: Group): number => dot(sub(g.centre, target), right);
      const able = idle.filter(g => g.carriers * 4 < g.hulls);
      const quick = Math.max(0, ...able.map(g => g.speed));
      // The wing first: the enemy's weaker one, or the other from the flank already sent. Then the fast fleet
      // that already stands nearest it, so the march does not cross its own line.
      const wanted = this.flankWing ? -this.flankWing : weaker;
      const fast = able.filter(g => g.speed >= quick * 0.85)
        .sort((a, b) => (wanted ? (lateral(b) - lateral(a)) * wanted : 0) || a.strength - b.strength || (a.id < b.id ? -1 : 1))[0];
      const across = fast ? lateral(fast) : 0;
      const wing = wanted || (Math.abs(across) > 2 * S ? Math.sign(across) : this.coin(1) < 0.5 ? -1 : 1);
      // Out to the side first, at the depth it stands at and beyond the reach of his guns. Round his end after that.
      const guns = Math.max(...enemy.map(e => e.reach), fast?.reach ?? 0, 10 * S);
      const corner = fast && add(add(target, scale(right, wing * (half + guns * 1.05))),
        scale(axis, dot(sub(fast.centre, target), axis)));
      const point = fast && this.abeam(target, right, half, wing, fast);
      const march = fast && corner && point ? 6 + (distance(fast.centre, v3(corner.x, fast.centre.y, corner.z)) +
        distance(corner, point)) / MARCH_PACE : Infinity;
      if (!fast || !corner || !point || march > d.flankMarch) break;
      {
        this.flanked++;
        this.flankWing = wing;
        corner.y = host.laneHeight(fast.fleet!);
        give(fast, { task: 'flank', since: host.time, point: corner, until: host.time + march * 1.3 + 8, wing, wide: true });
        host.command(fast.id, { order: 'defend_position', position: scale(corner, 1 / S) }, true);
        this.note(host, 'flank', fast.id);
        this.warn(host, 'flank', bearing(wing));
      }
    }
    // The rearmost waits where it is.
    if (idle.length && d.reserveFrom > 0 && fleets >= d.reserveFrom && !has('reserve') && !this.reserved) {
      const rear = [...idle].sort((a, b) => distance(b.centre, target) - distance(a.centre, target) || (a.id < b.id ? -1 : 1))[0];
      if (!enemy.some(e => distance(e.centre, rear.centre) < rear.reach)) {
        // It waits on its own level, clear of the fleets that will pass it.
        const point = v3(rear.centre.x, host.laneHeight(rear.fleet!), rear.centre.z);
        this.reserved = true;
        give(rear, { task: 'reserve', since: host.time, point });
        host.command(rear.id, { order: 'defend_position', position: scale(point, 1 / S) });
        this.note(host, 'reserve', rear.id);
      }
    }
    for (const g of [...idle]) give(g, { task: 'line', since: host.time });
  }

  /** Carry the plan on: turn the flank in, commit the reserve, pull a spent fleet back and send it in again. */
  private conduct(host: CommandHost, free: Group[], enemy: Group[], here: Vec3, target: Vec3, axis: Vec3, right: Vec3,
    half: number, foe: number): void {
    const share = (g: Group): number => g.strength / Math.max(1, this.began.get(g.id) ?? g.strength);
    const lines = free.filter(g => this.tasks.get(g.id)?.task === 'line');
    const d = this.doctrine;
    const pressed = lines.some(g => share(g) < d.broken);
    const winning = this.peak > 0 && foe < this.peak * 0.6;
    for (const g of free) {
      const a = this.tasks.get(g.id);
      if (!a) continue;
      const near = enemy.reduce((d, e) => Math.min(d, distance(e.centre, g.centre)), Infinity);
      if (a.task === 'flank') {
        // The formation's own reference point is what marches. Its hulls stand around it, not on it.
        const at = g.fleet!.anchor;
        const there = Math.hypot(at.x - a.point!.x, at.z - a.point!.z) < 3 * S ||
          distance(g.centre, a.point!) < Math.max(4 * S, g.reach * 0.5);
        if (a.wide && there && host.time < a.until! && near >= g.reach * 0.9) {
          // Wide enough. Now round the end of his line as it stands at this moment.
          const point = this.abeam(target, right, half, a.wing!, g);
          point.y = host.laneHeight(g.fleet!);
          this.tasks.set(g.id, { ...a, point, wide: false });
          host.command(g.id, { order: 'defend_position', position: scale(point, 1 / S) }, true);
        } else if (there || host.time >= a.until! || near < g.reach * 0.9) {
          this.tasks.set(g.id, { task: 'line', since: host.time });
          this.flankTurned = host.time;
          host.command(g.id, { order: 'attack' });
          this.note(host, 'turn_in', g.id);
          this.warn(host, 'turn_in');
        }
      } else if (a.task === 'reserve') {
        const followed = this.flankTurned >= 0 && host.time - this.flankTurned >= d.follows;
        if (pressed || winning || followed || near < g.reach || host.time - a.since >= d.patience) {
          this.tasks.set(g.id, { task: 'line', since: host.time });
          host.command(g.id, { order: 'attack' });
          this.note(host, 'commit', g.id);
          this.warn(host, 'commit');
        }
      } else if (a.task === 'regroup') {
        if (host.time >= a.until! || near < g.reach * 0.6) {
          this.tasks.set(g.id, { task: 'line', since: host.time, fellBack: true });
          host.command(g.id, { order: 'attack' });
          this.note(host, 'return', g.id);
        }
      } else if (!a.fellBack && share(g) < d.spent && lines.length >= 2 && g.fleet!.spec.faction !== 'reaper' &&
          host.time - a.since > 20) {
        const point = add(here, scale(axis, -Math.max(g.reach, 10 * S) * 1.2));
        point.y = host.laneHeight(g.fleet!);
        this.tasks.set(g.id, { task: 'regroup', since: host.time, point, until: host.time + REGROUP_SECONDS, fellBack: true });
        host.command(g.id, { order: 'defend_position', position: scale(point, 1 / S) }, true);
        this.note(host, 'regroup', g.id);
        this.warn(host, 'regroup');
      }
    }
  }

  /** Choose where the next wave leaves FTL: behind a line that is breaking, or wide of the enemy's weaker wing. */
  private arrivals(host: CommandHost, enemy: Group[], free: Group[], target: Vec3, axis: Vec3, right: Vec3, half: number,
    weaker: number, reach: number, bearing: (across: number) => string): void {
    if (!free.length) return;
    // The shortest guns on its side set how close a new wave comes in.
    const close = Math.max(8 * S, free.reduce((r, g) => g.reach > 0 ? Math.min(r, g.reach) : r, reach));
    for (const spec of host.waiting()) {
      // The player's own waves come in behind the player's line, where the plan put them. So does anything with
      // fixed defences in it: a platform goes where its line is.
      if (spec.side !== this.side || this.placed.has(spec.id) || spec.playerControlled ||
          spec.ships.some(ship => ship.count > 0 && isFixedDefence(ship.classId))) continue;
      const due = host.arrivalOf(spec) - host.time;
      if (due > COMMAND_INTERVAL + 0.2 || due < 0) continue;
      this.placed.add(spec.id);
      if (spec.initialOrder?.order && spec.initialOrder.order !== 'attack') continue;
      const broken = free.filter(g => this.tasks.get(g.id)?.task === 'line' &&
        g.strength < (this.began.get(g.id) ?? g.strength) * LINE_BROKEN).sort((a, b) => a.strength - b.strength)[0];
      // A guarded commander closes up: its waves join the weakest of its own fleets unless the enemy is giving way.
      const joins = broken ?? (this.doctrine.reinforces && !(this.peak > 0 && enemy.reduce((n, e) => n + e.strength, 0) < this.peak * 0.6)
        ? [...free].sort((a, b) => a.strength - b.strength || (a.id < b.id ? -1 : 1))[0] : undefined);
      let point: Vec3;
      if (joins) {
        point = add(joins.centre, scale(axis, -reach * 0.5));
        this.warn(host, 'reinforce');
      } else {
        const wing = this.waves++ % 2 === 0 ? (weaker || (this.coin(2) < 0.5 ? -1 : 1)) : -(weaker || (this.coin(2) < 0.5 ? -1 : 1));
        // Against his strongest formation, off its outer side and on this side of his line: an oblique shot from
        // the edge of its own guns. Not behind him, where it would arrive alone, and not out of the battle.
        const end = enemy.reduce((a, b) => b.strength > a.strength ? b : a);
        const across = dot(sub(end.centre, target), right);
        const outer = Math.abs(across) > 2 * S ? Math.sign(across) : wing;
        const out = normalize(sub(scale(right, outer * 0.8), scale(axis, 0.6)));
        const near = close * this.doctrine.arrival;
        point = add(end.centre, scale(out, near));
        for (let i = 0; i < 12 && enemy.some(e => distance(e.centre, point) < near - close * 0.15); i++) point = add(point, scale(out, close * 0.15));
        this.warn(host, 'arrival', bearing(outer));
      }
      point.y = target.y;
      const heading = normalize(v3(target.x - point.x, 0, target.z - point.z));
      host.place(spec, scale(point, 1 / S), Number.isFinite(heading.x) ? heading : scale(axis, 1));
      this.log.push({ t: host.time, kind: 'arrival', fleetId: spec.id });
    }
  }
}
