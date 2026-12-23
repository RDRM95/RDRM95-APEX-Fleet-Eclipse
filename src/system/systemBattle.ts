import { SHIP_CLASSES } from '@/data/ships';
import type { FactionId } from '@/data/types';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { ShipNameGenerator } from '@/simulation/shipNames';
import type { CarriedShip, FleetOrders, FleetSpec, FormationType, ShipSpec, ShipState, Side } from '@/simulation/types';
import type { RuleSet, TechModifiers } from '@/timelines/rules';
import { SPOOL_SECONDS, getSite, hopSeconds, siteDistanceKm, sitePosition } from './sol';

/**
 * A battle fought across a star system: several places, a battle at each (the ordinary simulation, left open-ended),
 * and fleets that cross between them.
 *
 * A fleet is at a place, or crossing to one, or not yet in the system. At a place it is a fleet of that place's
 * battle and fights there as in any battle. Ordered to another place it spins its drives up for SPOOL_SECONDS,
 * still fighting, then is gone from that battle with its ships as they stand, and after the crossing arrives in
 * the other place's battle with the same ships in the same state (their barriers recovered on the way).
 *
 * The side the player does not command moves by a plain rule (`strategy`): a fleet with nothing left to fight where
 * it is goes to the nearest place that has an enemy, and failing that to the place the battle is for.
 *
 * Everything here is deterministic: the same configuration gives the same battle.
 */
export interface SystemFleetSpec {
  id: string;
  name: string;
  faction: FactionId;
  side: Side;
  formation: FormationType;
  ships: ShipSpec[];
  /** The place it starts at, or (with `arrivalTime`) the place it comes into the system at. */
  site: string;
  /** Seconds after the start at which it arrives from outside the system. Unset: it is there from the start. */
  arrivalTime?: number;
  playerControlled?: boolean;
  oculus?: number;
  techOverride?: Partial<TechModifiers>;
  /** A garrison: with nobody commanding it, it stays at its place whatever happens elsewhere. */
  garrison?: boolean;
}

/** A ship that must be brought to a place and kept alive there: the battle is won by doing it and lost with the ship. */
export interface SystemGoal {
  side: Side;
  classId: string;
  site: string;
  /** Seconds the ship must be at the place, alive, in all. */
  seconds: number;
  /** What is being done while it is there ("The Crucible is docking with the Citadel"). */
  doing: string;
  /** The reasons given at the end: when it is done, and when the ship is lost. */
  done: string;
  lost: string;
}

export interface SystemConfig {
  id: string;
  name: string;
  description: string;
  seed: number;
  rules: RuleSet;
  /** The year the system is shown in (where each body stands on its orbit), CE with a fraction. */
  year: number;
  fleets: SystemFleetSpec[];
  /** The place the battle is for. */
  objectiveSite: string;
  /** The place the player is shown first. Unset: the place the battle is for. */
  startSite?: string;
  /** The side whose battle this is, for the result. */
  perspectiveSide: Side;
  /** A ship to bring to a place and keep there. Unset: the battle is to the last ship. */
  goal?: SystemGoal;
  /** What is at a place besides its bodies, by place ("citadel"). */
  features?: Record<string, string>;
  /** Fleets may jump inside the battle at a place (simulation/ftl.ts). Off unless set. */
  ftl?: boolean;
  /** The headings of the result, for the side whose battle it is. */
  outcome?: { won: string; lost: string };
}

export type FleetWhere =
  | { state: 'awaited'; site: string; at: number }
  | { state: 'present'; site: string; simFleetId: string; leaveAt?: number; to?: string }
  | { state: 'crossing'; from: string; to: string; departedAt: number; arriveAt: number; carried: CarriedShip[]; orders?: PortableOrders }
  | { state: 'lost'; site?: string };

export interface SystemFleet {
  spec: SystemFleetSpec;
  where: FleetWhere;
  /** How many times it has arrived somewhere: each arrival is a new fleet of that place's battle. */
  arrivals: number;
}

/** The orders a fleet keeps when it goes to another place: those that are not about anything at the place it left. */
export type PortableOrders = Pick<FleetOrders, 'formation' | 'spacing' | 'focusFire' | 'primaryFire' | 'priority' | 'protectCapitals' | 'fightersDeployed' | 'pointDefenceMissiles'>;

/** What a side has lost in the system: warships by class, small craft as one figure, and warships by place. */
export interface SystemLosses { byClass: Record<string, number>; byPlace: Record<string, number>; ships: number; craft: number; left: number }

export interface SystemResult { winner: Side | 'draw'; reason: string; time: number }
export interface SystemLogEntry { t: number; side: Side; text: string }

/** Catalogue kilometres from a place's centre at which a fleet arrives, and at which those there at the start stand. */
const ARRIVAL_RANGE = 95, STATION_RANGE = 22;
/** Seconds between looks at where the unled side's fleets should go, and how long one waits with nothing to fight. */
const STRATEGY_SECONDS = 1, IDLE_SECONDS = 6;

const fresh = (ships: readonly ShipSpec[]): CarriedShip[] =>
  ships.flatMap((g) => Array.from({ length: g.count }, (_, i) => ({ classId: g.classId, name: g.names?.[i], hull: 1, barriers: 1, ammo: [] })));

export class SystemBattle {
  readonly config: SystemConfig;
  time = 0;
  tick = 0;
  result?: SystemResult;
  readonly fleets = new Map<string, SystemFleet>();
  readonly log: SystemLogEntry[] = [];
  private readonly sims = new Map<string, BattleSimulation>();
  /** One name generator for every place: no two ships in the system share a name. */
  private readonly names = new ShipNameGenerator();
  private readonly serials = new Map<string, number>();
  /** When each fleet of the unled side last had an enemy where it is. */
  private readonly lastContact = new Map<string, number>();
  /** How many fleets have arrived at each place, to stand them apart. */
  private readonly arrivalsAt = new Map<string, number>();
  /** Seconds the goal's ship has been at its place, alive. */
  goalSeconds = 0;
  /** Whether the goal's ship has been in the system at all: it cannot be lost before it comes. */
  private goalSeen = false;

  constructor(config: SystemConfig) {
    this.config = config;
    this.names.reserve(config.fleets.flatMap(f => f.ships.flatMap(group => group.names ?? [])));
    for (const fleet of config.fleets) for (const group of fleet.ships) {
      if (!Number.isSafeInteger(group.count) || group.count < 0) throw new RangeError('Invalid ship count for ' + group.classId);
    }
    for (const spec of config.fleets) {
      getSite(spec.site);
      if (this.fleets.has(spec.id)) throw new Error(`Two fleets are called ${spec.id}`);
      const fleet: SystemFleet = { spec, where: { state: 'awaited', site: spec.site, at: spec.arrivalTime ?? 0 }, arrivals: 0 };
      this.fleets.set(spec.id, fleet);
      if (!(spec.arrivalTime && spec.arrivalTime > 0)) this.arrive(fleet, spec.site, fresh(spec.ships), undefined);
    }
  }

  // ------------------------------------------------------------------ what is where

  /** The battle at a place, if any fleet has been there. */
  simAt(site: string): BattleSimulation | undefined { return this.sims.get(site); }
  get sites(): string[] { return [...this.sims.keys()]; }

  /** The living warships (not small craft) of a fleet, wherever it is: in a place's battle, or as carried. */
  shipsOf(fleet: SystemFleet): { classId: string; hull: number }[] {
    const w = fleet.where;
    if (w.state === 'present') return this.simShips(w.site, w.simFleetId).map((s) => ({ classId: s.classId, hull: s.hull / s.maxHull }));
    if (w.state === 'crossing') return w.carried.filter(s => SHIP_CLASSES[s.classId].role !== 'fighter').map((c) => ({ classId: c.classId, hull: c.hull }));
    if (w.state === 'awaited') return fresh(fleet.spec.ships.filter(s => SHIP_CLASSES[s.classId].role !== 'fighter')).map((c) => ({ classId: c.classId, hull: 1 }));
    return [];
  }

  /** A fleet's worth in catalogue points, each ship counted by the hull it has left. */
  strength(fleet: SystemFleet): number {
    return this.shipsOf(fleet).reduce((sum, s) => sum + (SHIP_CLASSES[s.classId]?.pointValue ?? 0) * s.hull, 0);
  }

  /** The fleets at a place now. */
  fleetsAt(site: string): SystemFleet[] {
    return [...this.fleets.values()].filter((f) => f.where.state === 'present' && f.where.site === site);
  }

  /** Whether a side has a living warship at a place. */
  holds(side: Side, site: string): boolean {
    const sim = this.sims.get(site);
    return !!sim && sim.ships.some((s) => s.side === side && s.alive && !s.escaped && s.role !== 'fighter');
  }

  /** Where the goal's ship is now: the place it is at, 'crossing', 'awaited' (not yet in the system) or 'lost'. */
  goalShipAt(): string {
    const goal = this.config.goal;
    if (!goal) return 'lost';
    let awaited = false;
    for (const fleet of this.fleets.values()) {
      if (fleet.spec.side !== goal.side) continue;
      const w = fleet.where;
      if (w.state === 'awaited') { if (fleet.spec.ships.some((g) => g.classId === goal.classId)) awaited = true; continue; }
      if (w.state === 'crossing' && w.carried.some((c) => c.classId === goal.classId)) return 'crossing';
      if (w.state === 'present' && this.simShips(w.site, w.simFleetId).some((s) => s.classId === goal.classId)) return w.site;
    }
    return awaited ? 'awaited' : 'lost';
  }

  /** What a side has lost so far, and what it has left. A ship is lost where it was destroyed. */
  losses(side: Side): SystemLosses {
    const out: SystemLosses = { byClass: {}, byPlace: {}, ships: 0, craft: 0, left: 0 };
    for (const [site, sim] of this.sims) {
      for (const s of sim.ships) {
        if (s.side !== side || s.alive) continue;
        if (s.role === 'fighter') { out.craft++; continue; }
        out.ships++;
        out.byClass[s.classId] = (out.byClass[s.classId] ?? 0) + 1;
        out.byPlace[site] = (out.byPlace[site] ?? 0) + 1;
      }
    }
    for (const fleet of this.fleets.values()) if (fleet.spec.side === side && fleet.where.state !== 'awaited') out.left += this.shipsOf(fleet).length;
    return out;
  }

  private simShips(site: string, simFleetId: string): ShipState[] {
    const sim = this.sims.get(site);
    return sim ? sim.ships.filter((s) => s.fleetId === simFleetId && s.alive && !s.escaped && s.role !== 'fighter') : [];
  }

  // ------------------------------------------------------------------ orders

  /** Order a fleet to another place. It spins up, still fighting, and then goes. False if it cannot be ordered there. */
  orderJump(fleetId: string, to: string): boolean {
    const fleet = this.fleets.get(fleetId);
    if (!fleet || this.result || fleet.where.state !== 'present' || fleet.where.site === to || !this.canMove(fleet)) return false;
    getSite(to);
    fleet.where.leaveAt = this.time + SPOOL_SECONDS;
    fleet.where.to = to;
    this.note(fleet.spec.side, `${fleet.spec.name} is spinning up for ${getSite(to).name}.`);
    return true;
  }

  /** Call a fleet's departure off while it is still spinning up. */
  cancelJump(fleetId: string): boolean {
    const fleet = this.fleets.get(fleetId);
    if (!fleet || fleet.where.state !== 'present' || fleet.where.leaveAt === undefined) return false;
    fleet.where.leaveAt = undefined;
    fleet.where.to = undefined;
    this.note(fleet.spec.side, `${fleet.spec.name} holds at ${getSite(fleet.where.site).name}.`);
    return true;
  }

  /** A fleet can cross only if some ship of it can move: an emplacement stays where it was built. */
  canMove(fleet: SystemFleet): boolean {
    return this.shipsOf(fleet).some((s) => (SHIP_CLASSES[s.classId]?.maxSpeed.value ?? 0) > 0);
  }

  // ------------------------------------------------------------------ time

  /** Advance every place by one step of the simulation, and move the fleets that are due to move. */
  step(): void {
    if (this.result) return;
    this.time = ++this.tick * SIM_DT;
    for (const sim of this.sims.values()) sim.step();
    for (const fleet of this.fleets.values()) {
      const w = fleet.where;
      if (w.state === 'awaited' && w.at <= this.time) {
        this.arrive(fleet, w.site, fresh(fleet.spec.ships), undefined);
      } else if (w.state === 'crossing' && w.arriveAt <= this.time) {
        this.arrive(fleet, w.to, w.carried.map((c) => ({ ...c, barriers: 1, travelSeconds: w.arriveAt - w.departedAt })), w.from, false, w.orders);
      } else if (w.state === 'present') {
        if (!this.simShips(w.site, w.simFleetId).length) {
          fleet.where = { state: 'lost', site: w.site };
          this.note(fleet.spec.side, `${fleet.spec.name} is lost at ${getSite(w.site).name}.`);
        } else if (w.leaveAt !== undefined && w.leaveAt <= this.time) this.depart(fleet, w.site, w.simFleetId, w.to!);
      }
    }
    if (this.tick % Math.round(STRATEGY_SECONDS / SIM_DT) === 0) this.strategy();
    this.checkEnd();
  }

  private depart(fleet: SystemFleet, site: string, simFleetId: string, to: string): void {
    const sim = this.sims.get(site)!;
    // What cannot move stays, as a fleet of its own that keeps this one's name; what can goes.
    const o = sim.fleets.get(simFleetId)?.orders;
    const orders: PortableOrders | undefined = o && { formation: o.formation, spacing: o.spacing, focusFire: o.focusFire, primaryFire: o.primaryFire, priority: o.priority, protectCapitals: o.protectCapitals, fightersDeployed: o.fightersDeployed, pointDefenceMissiles: o.pointDefenceMissiles };
    const going = sim.removeFleet(simFleetId);
    if (!going.length) {
      // The last mobile ship may have been lost during spin-up.
      if (fleet.where.state === 'present') fleet.where.to = fleet.where.leaveAt = undefined;
      return;
    }
    // The original site keeps the actual stations and their carrier wings
    // in place. A split must never respawn a platform or recharge it.
    if (sim.fleets.has(simFleetId)) {
      const left: SystemFleet = {
        spec: { ...fleet.spec, id: `${fleet.spec.id}+${fleet.arrivals}`, name: `${fleet.spec.name} (emplacements)`, ships: sim.fleets.get(simFleetId)!.spec.ships },
        where: { state: 'present', site, simFleetId }, arrivals: 1,
      };
      this.fleets.set(left.spec.id, left);
    }
    const reaper = fleet.spec.faction === 'reaper';
    const seconds = hopSeconds(siteDistanceKm(site, to, this.config.year), reaper);
    fleet.where = { state: 'crossing', from: site, to, departedAt: this.time, arriveAt: this.time + seconds, carried: going, orders };
    this.note(fleet.spec.side, `${fleet.spec.name} has left ${getSite(site).name} for ${getSite(to).name}.`);
  }

  private arrive(fleet: SystemFleet, site: string, carried: CarriedShip[], from: string | undefined, inPlace = false, orders?: PortableOrders): void {
    let sim = this.sims.get(site);
    if (!sim) {
      const s = getSite(site), index = [...this.sims.keys()].length;
      sim = new BattleSimulation({
        id: `${this.config.id}:${site}`, name: `${this.config.name} — ${s.name}`, scenarioId: this.config.id,
        seed: (this.config.seed * 7919 + index * 104_729 + site.length) | 0, rules: this.config.rules, fleets: [],
        environment: s.environment, maxDuration: Number.MAX_SAFE_INTEGER, perspectiveSide: this.config.perspectiveSide,
        objective: this.config.description, openEnded: true, ...(this.config.ftl ? { ftlApproach: 'manual', ftlTransit: true } : {}), worldState: { system_site: site, ...(this.config.features?.[site] ? { system_feature: this.config.features[site] } : {}) },
      }, this.names, this.serials);
      this.sims.set(site, sim);
    }
    const n = this.arrivalsAt.get(site) ?? 0;
    this.arrivalsAt.set(site, n + 1);
    // Those there at the start stand about the place's centre, the two sides either side of it. A fleet that
    // arrives comes in on the bearing it came from, well out, and heads for the centre.
    const starting = this.time === 0 || inPlace;
    let x: number, z: number, y: number;
    if (starting) {
      const row = this.fleetsAt(site).filter((f) => f.spec.side === fleet.spec.side).length;
      x = (row % 2 ? 1 : -1) * Math.ceil(row / 2) * 16;
      // Keep the first station on the reference plane. Separate the wings
      // into high and low watches without tilting the player's map.
      y = row === 0 ? 0 : (row % 2 ? 1 : -1) * (4 + 2 * (Math.floor((row - 1) / 2) % 3));
      z = (fleet.spec.side === this.config.perspectiveSide ? -1 : 1) * (STATION_RANGE + Math.floor(row / 2) * 6);
    } else {
      const here = sitePosition(site, this.config.year), there = from ? sitePosition(from, this.config.year) : { x: here.x, z: here.z + 1 };
      const bearing = Math.atan2(there.x - here.x, there.z - here.z) + (n % 5 - 2) * 0.16;
      // Incoming task forces cross the orbital plane on different inclinations.
      // Conserve the approach range and aim for the local origin in all axes.
      y = (n % 2 ? -1 : 1) * (.07 + .035 * (n % 3)) * ARRIVAL_RANGE;
      const planar = Math.sqrt(ARRIVAL_RANGE ** 2 - y ** 2);
      x = Math.sin(bearing) * planar;
      z = Math.cos(bearing) * planar;
    }
    const length = Math.hypot(x, y, z) || 1;
    const simFleetId = `${fleet.spec.id}@${fleet.arrivals}`;
    const spec: FleetSpec = {
      id: simFleetId, name: fleet.spec.name, faction: fleet.spec.faction, side: fleet.spec.side, ships: [], formation: fleet.spec.formation,
      position: { x, y, z }, heading: starting ? { x: 0, y: 0, z: z < 0 ? 1 : -1 } : { x: -x / length, y: -y / length, z: -z / length },
      playerControlled: fleet.spec.playerControlled, techOverride: fleet.spec.techOverride,
      ...(fleet.spec.oculus !== undefined ? { oculus: fleet.spec.oculus } : {}),
    };
    if (orders) spec.initialOrder = orders;
    sim.addFleet(spec, carried, !starting);
    // The orders it was under where it came from, where they mean anything here.
    const made = sim.fleets.get(simFleetId);
    if (orders && made) Object.assign(made.orders, orders);
    fleet.arrivals++;
    fleet.where = { state: 'present', site, simFleetId };
    this.lastContact.set(fleet.spec.id, this.time);
    if (this.time > 0 && !inPlace) this.note(fleet.spec.side, `${fleet.spec.name} has arrived at ${getSite(site).name}.`);
  }

  /** Where the fleets nobody commands go: to the nearest place with an enemy in it, else to the place the battle is for. */
  private strategy(): void {
    for (const fleet of this.fleets.values()) {
      const w = fleet.where;
      if (w.state !== 'present' || fleet.spec.playerControlled || w.leaveAt !== undefined) continue;
      const enemy: Side = fleet.spec.side === 'A' ? 'B' : 'A';
      if (this.holds(enemy, w.site)) { this.lastContact.set(fleet.spec.id, this.time); continue; }
      if (this.time - (this.lastContact.get(fleet.spec.id) ?? 0) < IDLE_SECONDS || !this.canMove(fleet) || fleet.spec.garrison) continue;
      // Only the side that is attacking goes looking: the defenders' unled fleets hold what they have.
      if (fleet.spec.side === this.config.perspectiveSide) continue;
      let best: string | undefined, bestDistance = Infinity;
      for (const site of this.sims.keys()) {
        if (site === w.site || !this.holds(enemy, site)) continue;
        const d = siteDistanceKm(w.site, site, this.config.year);
        if (d < bestDistance) { best = site; bestDistance = d; }
      }
      // The ship the enemy's battle turns on draws every fleet that is free to go, wherever it is.
      const goal = this.config.goal, prize = goal && goal.side === enemy ? this.goalShipAt() : undefined;
      if (prize && this.sims.has(prize) && prize !== w.site) best = prize;
      const to = best ?? (w.site !== this.config.objectiveSite ? this.config.objectiveSite : undefined);
      if (to) this.orderJump(fleet.spec.id, to);
    }
  }

  private checkEnd(): void {
    const goal = this.config.goal;
    if (goal) {
      const at = this.goalShipAt();
      if (at !== 'awaited') this.goalSeen = true;
      if (at === goal.site) this.goalSeconds += SIM_DT;
      if (this.goalSeconds >= goal.seconds) { this.result = { winner: goal.side, time: this.time, reason: goal.done }; return; }
      if (this.goalSeen && at === 'lost') { this.result = { winner: goal.side === 'A' ? 'B' : 'A', time: this.time, reason: goal.lost }; return; }
    }
    const alive = (side: Side): boolean => [...this.fleets.values()].some((f) => f.spec.side === side && f.where.state !== 'lost' && this.shipsOf(f).length > 0);
    const a = alive('A'), b = alive('B');
    if (a && b) return;
    const winner: Side | 'draw' = a ? 'A' : b ? 'B' : 'draw';
    this.result = { winner, time: this.time, reason: winner === 'draw' ? 'Neither side has a ship left in the system.' : winner === this.config.perspectiveSide ? 'The enemy has no ship left in the system.' : 'You have no ship left in the system.' };
  }

  private note(side: Side, text: string): void {
    this.log.push({ t: this.time, side, text });
    if (this.log.length > 200) this.log.splice(0, this.log.length - 200);
  }
}
