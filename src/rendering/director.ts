import type { Rng } from '@/core/rng';
import { distance } from '@/core/vec3';
import type { ShipState } from '@/simulation/types';

/** Activity-weighted camera subjects, independent of the simulation RNG.
 * Ship motion and outcomes never depend on whether the director is enabled. */
export function cinematicPair(ships: readonly ShipState[], rng: Rng, previousId?: string): { fromId: string; toId?: string } | undefined {
  const alive = ships.filter(s => s.alive && !s.escaped && s.role !== 'fighter');
  if (!alive.length) return undefined;
  const byId = new Map(alive.map(s => [s.id, s]));
  const candidates = alive.map(ship => {
    const target = ship.targetId ? byId.get(ship.targetId) : undefined;
    const enemy = target && target.side !== ship.side ? target : undefined;
    const range = Math.max(0, ...ship.weapons.filter(w => !w.def.antiSmall).map(w => w.def.range));
    const engaged = !!enemy && distance(ship.pos, enemy.pos) <= range * 1.1;
    const firing = ship.weapons.some(w => w.beamRemaining > 0 || w.cooldown > w.def.cooldown * 0.85);
    const capital = ['dreadnought', 'carrier', 'reaper_capital'].includes(ship.role);
    const weight = (capital ? 3 : 1) * (engaged ? 3 : 0.5) * (firing ? 2 : 1) * (ship.id === previousId ? 0.1 : 1);
    return { ship, enemy, weight };
  });
  let pick = rng.next() * candidates.reduce((sum, c) => sum + c.weight, 0);
  const chosen = candidates.find(c => (pick -= c.weight) <= 0) ?? candidates[candidates.length - 1];
  let enemy = chosen.enemy;
  if (!enemy) {
    let nearest = Infinity;
    for (const other of alive) {
      if (other.side === chosen.ship.side) continue;
      const d = distance(chosen.ship.pos, other.pos);
      if (d < nearest) { nearest = d; enemy = other; }
    }
  }
  return { fromId: chosen.ship.id, toId: enemy?.id };
}

/** A bounded neighbourhood for a fleet pass. Membership is chosen only when
 * the shot changes; the camera follows these hulls rather than chasing the
 * changing centroid of an entire battle. */
export function cinematicWing(ships: readonly ShipState[], leaderId: string): string[] {
  const leader = ships.find(s => s.id === leaderId && s.alive && !s.escaped);
  if (!leader) return [];
  const members: ShipState[] = [], keys: number[] = [];
  for (const s of ships) {
    if (!s.alive || s.escaped || s.fleetId !== leader.fleetId || (s.rearmTimer ?? 0) > 0 ||
      (s.role === 'fighter') !== (leader.role === 'fighter')) continue;
    const x = s.pos.x - leader.pos.x, y = s.pos.y - leader.pos.y, z = s.pos.z - leader.pos.z;
    const key = s === leader ? -1 : x*x + y*y + z*z;
    let i = members.length;
    while (i > 0 && (keys[i-1] > key || (keys[i-1] === key && members[i-1].id.localeCompare(s.id) > 0))) {
      if (i < 12) { keys[i] = keys[i-1]; members[i] = members[i-1]; }
      --i;
    }
    if (i < 12) { keys[i] = key; members[i] = s; }
  }
  return members.length >= 3 ? members.map(s => s.id) : [];
}

/** What a shot is of. */
export type ShotKind =
  /** Two hulls fighting each other. */
  | 'duel'
  /** A hull about to be destroyed, with the hull destroying it. */
  | 'kill'
  /** A Reaper capital with its main beam on a target. */
  | 'beam'
  /** A battlegroup under way. */
  | 'fleet'
  /** One hull going past a camera that stands still. */
  | 'pass'
  /** One hull on its own. */
  | 'solo';

export type ShotMoveKind = 'arc' | 'push' | 'pull' | 'rise' | 'flyby';

export const COVERAGE_STYLES = ['auto','close','fleet','action'] as const;
export type CoverageStyle = typeof COVERAGE_STYLES[number];
export const COVERAGE_LABELS: Record<CoverageStyle,string> = {
  auto: 'Director', close: 'Close passes', fleet: 'Fleet scale', action: 'Action',
};
export const STAGING_LABELS = {
  wing:'Wingtip', keel:'Keel pass', reverse:'Reverse tracking',
  broadside:'Broadside track', overflight:'Overhead pass', pursuit:'Pursuit',
  crossfire:'Crossfire', reveal:'Fleet reveal', panorama:'Grand sweep',
} as const;
export type Staging = keyof typeof STAGING_LABELS;
export interface ShotPlan {
  staging?: Staging;
  kind: ShotKind;
  fromId: string;
  toId?: string;
  move: ShotMoveKind;
  side: 1 | -1;
  /** Seconds the shot is meant to last. */
  hold: number;
  /** Whether the shot should take in the subject's battlegroup. */
  wide: boolean;
}

/** What the director remembers of the shot before, so as not to repeat itself. */
export interface ShotMemory {
  fromId?: string;
  move?: ShotMoveKind;
  kind?: ShotKind;
  /** How many shots have been planned. */
  count: number;
}

/** A hull is worth a 'kill' shot when this little of its hull is left and something is shooting at it. */
export const KILL_WATCH_HULL = 0.3;
/** A hull must cross this many of its own lengths during a shot for a flyby of it to read as one. */
export const FLYBY_LENGTHS = 2.5;

const CAPITALS = ['dreadnought', 'carrier', 'reaper_capital'];
/** A battle already indexes each hull. Reuse that lookup and a weight
 * per slot across cuts, including when reinforcements extend the roster. */
export class DirectorRoster {
  weights = new Float64Array(0);
  flags = new Uint8Array(0);
  constructor(readonly getShip:(id:string)=>ShipState|undefined) {}
  reserve(count:number) {
    if (count <= this.weights.length) return;
    const size = Math.max(count, 2*this.weights.length);
    this.weights = new Float64Array(size);
    this.flags = new Uint8Array(size);
  }
}
const IN_RANGE = 1, BEAM = 2, KILL = 4;
function eligible(ship:ShipState) { return ship.alive && !ship.escaped && ship.role !== 'fighter'; }
function opponent(ship:ShipState, roster:DirectorRoster) {
  const t = ship.targetId && roster.getShip(ship.targetId);
  return t && eligible(t) && t.side !== ship.side ? t : undefined;
}
function localRoster(ships:readonly ShipState[]) {
  const map = new Map<string,ShipState>();
  for (const s of ships) map.set(s.id,s);
  return new DirectorRoster(id=>map.get(id));
}

/**
 * The director: what to show next, and how the camera should travel while it does.
 *
 * It only looks. It reads the ships as they are, uses its own random numbers, and nothing in the battle depends on
 * it. What it prefers, in order: a hull about to die and the hull killing it; a Reaper's main beam on a target; a
 * capital ship in a fight; any hull in a fight; and, when nothing is in range of anything yet, a battlegroup under
 * way, a hull going past, or a hull on its own. It does not show the same hull twice running, nor make the same camera move twice
 * running, and every third shot of a large battle takes in a battlegroup. A shot lasts real seconds; `rate` is how
 * many battle seconds pass in one of them, so that a hull is only watched going past when it will get past.
 */
export function planShot(ships: readonly ShipState[], rng: Rng, memory: ShotMemory, rate = 1,
  style:CoverageStyle = 'auto', roster = localRoster(ships)): ShotPlan | undefined {
  roster.reserve(ships.length);
  const { weights, flags } = roster;
  let alive = 0, total = 0, engagedTotal = 0;
  for (let i=0;i<ships.length;i++) {
    const ship = ships[i];
    if (!eligible(ship)) { weights[i]=0; continue; }
    alive++;
    const enemy = opponent(ship,roster);
    let range = 0, firing = false, beam = false;
    for (const w of ship.weapons) {
      if (enemy && !w.def.antiSmall) range = Math.max(range,w.def.range);
      if (w.beamRemaining > 0 || w.cooldown > w.def.cooldown * .85) firing = true;
      if (w.beamRemaining > 0 && ship.role === 'reaper_capital' && w.def.kind === 'reaper_beam') beam = true;
    }
    const engaged = !!enemy && distance(ship.pos,enemy.pos) <= range * 1.1;
    const killing = engaged && firing && enemy!.hull <= enemy!.maxHull * KILL_WATCH_HULL;
    const capital = CAPITALS.includes(ship.role);
    const weight = (capital ? 3 : 1) * (engaged ? 3 : 0.5) * (firing ? 2 : 1) * (killing ? 3 : 1) * (beam ? 2 : 1) *
      (ship.id === memory.fromId ? 0.1 : 1);
    flags[i] = (engaged ? IN_RANGE : 0) | (beam ? BEAM : 0) | (killing ? KILL : 0);
    weights[i] = weight;
    total += weight;
    if (engaged) engagedTotal += weight;
  }
  if (!alive) return;
  // Draw once, in roster order, to keep seeded cuts identical on the
  // main thread and in a worker mirror, even at an action-only cut.
  const anyEngaged = engagedTotal > 0;
  const action = style === 'action' && anyEngaged;
  let pick = rng.next() * (action ? engagedTotal : total), index = 0;
  for (let i=0;i<ships.length;i++) {
    if (!weights[i] || (action && !(flags[i] & IN_RANGE))) continue;
    index = i;
    if ((pick -= weights[i]) <= 0) break;
  }
  const ship = ships[index], chosen = flags[index];
  let enemy = opponent(ship,roster);
  if (!enemy) {
    let nearest = Infinity;
    for (const other of ships) {
      if (other.side === ship.side || !eligible(other)) continue;
      const d = distance(ship.pos, other.pos);
      if (d < nearest) { nearest = d; enemy = other; }
    }
  }
  const side: 1 | -1 = rng.next() < 0.5 ? 1 : -1;
  const large = alive >= 24;
  // How fast the hull crosses the picture: `rate` battle seconds pass in a real one (none while paused).
  const speed = Math.hypot(ship.vel.x, ship.vel.y, ship.vel.z) * rate;

  let kind: ShotKind;
  let hold = 11 + rng.next() * 7;
  let wide = false;
  let toId = enemy?.id;
  // Which moves suit the shot, most wanted first; the one made last time goes to the back of the queue.
  let moves: ShotMoveKind[];
  if (chosen & KILL) {
    kind = 'kill'; moves = ['push', 'arc']; hold = 8 + rng.next() * 3;
  } else if ((chosen & BEAM) && (chosen & IN_RANGE)) {
    kind = 'beam'; moves = ['arc', 'pull', 'rise']; hold = 8 + rng.next() * 4;
  } else if (!anyEngaged) {
    // The approach: fleets under way and hulls going past. Nothing is fighting, so there is no duel to frame.
    const canPass = speed * hold >= ship.lengthKm * FLYBY_LENGTHS;
    if (large && memory.kind !== 'fleet') { kind = 'fleet'; moves = ['push', 'arc', 'rise']; wide = true; }
    else if (canPass && memory.move !== 'flyby') { kind = 'pass'; moves = ['flyby']; toId = undefined; hold = 9 + rng.next() * 4; }
    else { kind = 'solo'; moves = ['arc', 'rise', 'push', 'pull']; toId = undefined; }
  } else if (style !== 'action' && large && memory.count % 3 === 0) {
    kind = 'fleet'; moves = ['arc', 'push', 'rise', 'pull']; wide = true;
  } else {
    kind = 'duel';
    moves = side === 1 ? ['arc', 'push', 'rise', 'pull'] : ['push', 'rise', 'arc', 'pull'];
    // Now and then a fast hull in a fight is worth watching go by.
    if (style !== 'action' && memory.move !== 'flyby' && speed * hold >= ship.lengthKm * FLYBY_LENGTHS * 2 && rng.next() < 0.2) { kind = 'pass'; moves = ['flyby']; toId = undefined; hold = 8 + rng.next() * 3; }
  }
  // Not the move made last time; of the rest, the earlier in the list the likelier (4 : 3 : 2 : 1).
  const open = moves.filter(m => m !== memory.move);
  let move = open[0] ?? moves[0];
  let draw = rng.next() * open.reduce((sum, _m, i) => sum + Math.max(1, 4 - i), 0);
  for (let i = 0; i < open.length; i++) {
    draw -= Math.max(1, 4 - i);
    if (draw <= 0) { move = open[i]; break; }
  }
  return { kind, fromId: ship.id, toId, move, side, hold, wide };
}

const CLOSE: readonly Staging[] = ['wing','keel','reverse','pursuit','overflight','broadside'];
const ACTION: readonly Staging[] = ['broadside','pursuit','reverse','overflight','pursuit','keel'];

/** Automatic coverage alternates geography and close detail. A manual style
 * keeps the same subject selection and shot clock, with a different rhythm.
 * All selection happens at cuts, using only the director's private RNG. */
export function planCoverage(ships: readonly ShipState[], rng: Rng, memory: ShotMemory, rate = 1,
  style:CoverageStyle = 'auto', roster?:DirectorRoster): ShotPlan | undefined {
  const beat = memory.count % 12;
  const close = style === 'close' || (style === 'auto' && beat % 2 === 1) ||
    (style === 'action' && beat % 3 === 1);
  if (!close && style !== 'fleet') {
    const shot = planShot(ships,rng,memory,rate,style,roster);
    if (shot) {
      const combat = shot.kind === 'duel' || shot.kind === 'beam' || shot.kind === 'kill';
      if (shot.toId && combat && (style === 'action' ? beat % 3 === 0 : beat === 2 || beat === 10)) {
        return {...shot, staging:'crossfire', hold:6.5+rng.next()*2};
      }
      if (shot.wide && style === 'auto') {
        return {...shot, staging:beat < 6 ? 'reveal' : 'panorama', hold:10+rng.next()*3};
      }
      if (style !== 'action') return shot;
      if (combat) return {...shot, hold:6+rng.next()*2};
    }
  }
  // Fleet shots need an actual group. Count fleetmates only on these
  // cuts; a lone capital should not pre-empt a complete allied squadron.
  const sizes = style === 'fleet' ? new Map<string,{hulls:number; fighters:number}>() : undefined;
  let grouped = false;
  if (sizes) for (const s of ships) {
    if (!s.alive || s.escaped || (s.rearmTimer ?? 0)>0) continue;
    let rows = sizes.get(s.fleetId);
    if (!rows) sizes.set(s.fleetId,rows={hulls:0,fighters:0});
    const n = s.role === 'fighter' ? ++rows.fighters : ++rows.hulls;
    if (n>=3) grouped=true;
  }
  // Reservoirs keep a squadron and a hull candidate without sorting,
  // allocating a second roster or asking the simulation for targets.
  let wing: ShipState | undefined, hull: ShipState | undefined;
  let wingSum = 0, hullSum = 0;
  for (const s of ships) {
    if (!s.alive || s.escaped || (s.rearmTimer ?? 0) > 0) continue;
    if (grouped && sizes) {
      const rows=sizes.get(s.fleetId)!;
      if ((s.role === 'fighter' ? rows.fighters : rows.hulls)<3) continue;
    }
    const fresh = s.id === memory.fromId ? .035 : 1;
    if (s.role === 'fighter') {
      const active = s.rearming ? .05 : s.targetId ? 5 : 1;
      const weight = fresh * active * (s.squadron?.seat === 1 ? 1.8 : 1);
      if (rng.next() * (wingSum += weight) < weight) wing = s;
    } else {
      const weight = fresh * (s.isNormandy ? 10 : (s.targetId ? 2 : 1) * (CAPITALS.includes(s.role) ? 2 : 1));
      if (rng.next() * (hullSum += weight) < weight) hull = s;
    }
  }
  const requested = style === 'action' ? ACTION[beat % ACTION.length] :
    CLOSE[style === 'close' ? beat % CLOSE.length : (Math.floor(beat / 2)+(close ? 0 : 3)) % CLOSE.length];
  const fighter = style !== 'fleet' && (requested === 'wing' || requested === 'pursuit');
  const subject = !hull || (fighter && wing) ? wing : hull;
  if (!subject) return undefined;
  if (style === 'fleet') {
    const staging = beat % 2 ? 'panorama' : 'reveal';
    return {fromId:subject.id, kind:'fleet', wide:true, staging,
      move:staging === 'panorama' ? 'arc' : 'pull', side:rng.next()>.5 ? 1 : -1, hold:10+rng.next()*3};
  }
  const staging = requested;
  const hold = (staging === 'pursuit' ? 4.8 : subject === wing ? 5.4 : staging === 'keel' ? 8 : 7) + rng.next()*1.7;
  return { fromId: subject.id, kind: 'pass', move: 'arc', staging, side: rng.next() > .5 ? 1 : -1, hold, wide: false };
}
