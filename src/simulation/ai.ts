import { crossScreen, trimHeavyCourse, type ScreenLeg } from './lineFlight';
import { fighterRun, flightFor, flyWing, mobileCapital, screenSweep, type Flight } from './fighterFlight';
import { TARGET_BLOCK, type TargetBlocks } from './targetBlocks';
import { bayInBattle, bayOfFighter } from './carrierBays';
import { canonHarvest, CONVOY_GAP, convoyLine, harvestAuxiliary, harvestPreference } from './reaperDoctrine';
import { hardcoreReaperTargetFactor } from './reaperHardcore';
import type { Rng } from '@/core/rng';
import { add, addScaled, clampLength, distance, dot, length, lengthSq, normalize, rotateY, scale, sub, v3, type Vec3 } from '@/core/vec3';
import { FACTIONS, type FactionDoctrine } from '@/data/factions';
import { isMassEffectFaction } from '@/data/types';
import { BARRIER_EFFICIENCY } from '@/data/weapons';
import type { RuleSet } from '@/timelines/rules';
import { armourReduction, hitProbability, throughArmour } from './damage';
import { slotToWorld } from './formations';
import { BATTLESPACE_SCALE as S } from './constants';
import { assignAttackBearings, swingAmount, swingStation, type AttackBearing, type BearingMember } from './manoeuvre';
import { carriesCapitalRounds, isCapitalShip, priorityMultiplier } from './fireControl';
import type { FleetState, ShipState } from './types';

/** Fleet orders own translation; ship controllers trim their firing station and
 * track their target independently. No controller injects time-driven orbits. */
export interface AiContext {
  time: number;
  rng: Rng;
  rules: RuleSet;
  ships: ShipState[];
  fleets: Map<string, FleetState>;
  enemiesOf(side: 'A' | 'B'): ShipState[];
  /** x, y, z of each hull of `enemiesOf(side)`, in its order and current to this moment, where the context keeps
   * them (the battle does, during a step's ship pass). Absent otherwise, and in bare test contexts. */
  enemyBlocks?(side: 'A' | 'B'): TargetBlocks | undefined;
  enemyPositions?(side: 'A' | 'B'): Float64Array | undefined;
  alliesOf(side: 'A' | 'B'): ShipState[];
  getShip(id: string): ShipState | undefined;
  /** The fire already aimed at this ship, as the share of it destroyed each second (see FOCUS_SECONDS). Absent in
   * bare test contexts. */
  targetLoad?(id: string): number;
  /** Tell the context that a hull changed its target, so the load it reports stays current between refreshes. */
  noteTarget?(ship: ShipState, previous: string | undefined): void;
}

export interface MovementGoal {
  position: Vec3;
  /** Desired speed fraction (0..1) of max speed. */
  speedFraction: number;
  /** Facing is independent of translation: spinal guns can track while braking. */
  face?: Vec3;
  /** Shared local-clearance thrust, combined within class acceleration limits. */
  avoidanceAcceleration?: Vec3;
  /** Closing sprint: multiplies top speed and thrust while a hull's target is beyond its guns (1 or absent: none). */
  sprint?: number;
}

/** How far off a bay's mouth a returning fighter holds, as a share of its carrier's length. */
export const BAY_STANDOFF = 0.35;

/** How far ahead of a hull under the player's helm its goal is put: far past any stopping distance, so that it never slows for it. */
export const HELM_REACH = 400 * S;

export const doctrineOf = (ship: ShipState): FactionDoctrine => FACTIONS[ship.faction].doctrine;
const isCombatant = (s: ShipState): boolean => s.alive && !s.escaped && s.role !== 'fighter';
const validEnemy = (ship: ShipState, target: ShipState | undefined): target is ShipState =>
  !!target && target.alive && !target.escaped && target.side !== ship.side;
const attackOrder = (fleet: FleetState): boolean => {
  const order = fleet.orders.order;
  return order === 'attack' || order === 'attack_target' || order === 'advance' || order === 'intercept';
};

export function centroid(ships: ShipState[]): Vec3 | undefined {
  if (ships.length === 0) return undefined;
  const c = v3();
  let w = 0;
  for (const s of ships) {
    const weight = Math.max(1, s.pointValue);
    c.x += s.pos.x * weight;
    c.y += s.pos.y * weight;
    c.z += s.pos.z * weight;
    w += weight;
  }
  return scale(c, 1 / w);
}

/** Bearing off the bow, in radians, at which a hull fighting on the beam holds its target. */
export const BEAM_BEARING = 80 * Math.PI / 180;
/** A hull fights on the beam when the batteries of one side out-shoot everything that bears ahead by this factor. */
export const BEAM_ADVANTAGE = 1.15;

export interface BatteryAspect {
  /** How the hull presents itself once in range when it has no target to judge by: bow-on, or one side toward it. */
  aspect: 'bow' | 'beam';
  /** The hull never turns a side to its target under this rule (it has its own, or fights bow-on by nature). */
  bowOnly: boolean;
  /** Damage per second that bears ahead, and on each beam. */
  bow: number; port: number; starboard: number;
  /** Range at which every battery of the stronger beam bears (0 if the hull has none). */
  beamRange: number;
}

const aspects = new WeakMap<ShipState, BatteryAspect>();

/**
 * Which way a hull's guns point. Summed once per hull from its mounts: damage per second of the anti-ship weapons
 * that bear dead ahead, and of those that bear on each beam. Cruisers and carriers carry most of their fire in side
 * batteries, which never bore while every hull stood bow-on to its target: an Alliance cruiser fought with its one
 * spinal gun and left three quarters of its fire unused; a dreadnought's spinal gun out-shoots one side of its
 * broadside, so it stays bow-on. Imperium and Chaos hulls keep their own broadside rule (see combatFacing).
 */
export function batteryAspect(ship: ShipState): BatteryAspect {
  let found = aspects.get(ship);
  if (found) return found;
  let bow = 0, port = 0, starboard = 0, portRange = Infinity, starboardRange = Infinity;
  for (const w of ship.weapons) {
    if (w.def.antiSmall || w.def.cooldown <= 0) continue;
    const dps = w.def.damage / w.def.cooldown, half = w.def.arc * Math.PI / 360;
    const off = (bearing: number) => Math.abs(Math.atan2(Math.sin(w.facing - bearing), Math.cos(w.facing - bearing)));
    if (off(0) <= half) bow += dps;
    if (off(BEAM_BEARING) <= half) { starboard += dps; starboardRange = Math.min(starboardRange, w.def.range); }
    if (off(-BEAM_BEARING) <= half) { port += dps; portRange = Math.min(portRange, w.def.range); }
  }
  const beam = Math.max(port, starboard);
  const own = ship.faction === 'imperium' || ship.faction === 'chaos' || ship.faction === 'reaper' || ship.role === 'fighter';
  found = { aspect: !own && beam > bow * BEAM_ADVANTAGE ? 'beam' : 'bow', bowOnly: own || beam <= 0, bow, port, starboard,
    beamRange: beam <= 0 ? 0 : starboard >= port ? starboardRange : portRange };
  aspects.set(ship, found);
  return found;
}

/**
 * Seconds the guns that bear `bearing` radians off this hull's bow can expect to need to destroy `target` from
 * fresh, firing from six tenths of their range: its barriers at the rate those guns wear barriers down, then its
 * hull at the rate they get through its armour. Regeneration is left out. Infinity if nothing bears.
 */
export function secondsToDestroy(ship: ShipState, target: ShipState, bearing: number): number {
  let barrierRate = 0, hullRate = 0, leakRate = 0;
  for (const w of ship.weapons) {
    const def = w.def;
    if (def.antiSmall || def.cooldown <= 0) continue;
    if (Math.abs(Math.atan2(Math.sin(w.facing - bearing), Math.cos(w.facing - bearing))) > def.arc * Math.PI / 360) continue;
    const beam = def.kind === 'thanix' || def.kind === 'reaper_beam';
    // One hit: a round, or a whole beam burst (its catalogue damage is per second of the burst).
    const hit = def.damage * (beam ? def.beamDuration ?? 1.5 : 1);
    // Rounds that miss destroy nothing: a frigate's gun lands three times in ten on a Reaper destroyer.
    const perSecond = hit / def.cooldown * hitProbability(ship, target, def, def.range * 0.6, 0);
    const stopped = Math.min(1, BARRIER_EFFICIENCY[def.damageType] * def.barrierEfficiencyMultiplier);
    // A HADES round keeps part of its energy for a warhead that goes off inside, past the armour.
    const inside = def.kind === 'mass_accelerator' ? Math.max(0, Math.min(0.8, def.internalWarheadFraction ?? 0)) : 0;
    const outer = hit * (1 - inside);
    const through = (throughArmour(outer, armourReduction(target.armour, def)) + hit * inside) / hit;
    barrierRate += perSecond * stopped;
    leakRate += perSecond * (1 - stopped) * through;
    hullRate += perSecond * through;
  }
  if (hullRate <= 0) return Infinity;
  if (target.maxBarriers <= 0 || barrierRate <= 0) return target.maxHull / hullRate;
  const barriersDown = target.maxBarriers / barrierRate;
  const leaked = leakRate * barriersDown;
  return leaked >= target.maxHull ? target.maxHull / leakRate : barriersDown + (target.maxHull - leaked) / hullRate;
}

/** The aspect each hull last chose, and against which target. */
const presentations = new WeakMap<ShipState, { targetId: string; aspect: BatteryAspect['aspect'] }>();

/**
 * How a hull presents itself to this target: one side toward it if its broadside would destroy this target sooner
 * than the guns that bear ahead, by BEAM_ADVANTAGE; bow-on otherwise. Judged once per target.
 *
 * The first version of this rule compared damage per second alone and so turned every Alliance dreadnought and
 * cruiser beam-on to a Reaper. Their broadside batteries throw more metal than the spinal gun, but its rounds are
 * the ones that get through Reaper armour: against a Sovereign a dreadnought's broadside reaches the hull at a
 * seventh of its strength and its spinal gun at nine tenths. Beam-on, four dreadnoughts needed ten minutes to
 * destroy a Sovereign that neither moved nor fired, and the main guns fired 25 times between them.
 */
export function aspectAgainst(ship: ShipState, target: ShipState): BatteryAspect['aspect'] {
  return selectAspect(ship, target, batteryAspect(ship));
}

function selectAspect(ship: ShipState, target: ShipState, battery: BatteryAspect): BatteryAspect['aspect'] {
  if (battery.bowOnly) return 'bow';
  const last = presentations.get(ship);
  if (last && last.targetId === target.id) return last.aspect;
  const ahead = secondsToDestroy(ship, target, 0);
  const abeam = Math.min(secondsToDestroy(ship, target, BEAM_BEARING), secondsToDestroy(ship, target, -BEAM_BEARING));
  const aspect = abeam * BEAM_ADVANTAGE < ahead ? 'beam' : 'bow';
  presentations.set(ship, { targetId: target.id, aspect });
  return aspect;
}

const fireRates = new WeakMap<ShipState, { targetId: string; rate: number }>();

/** The share of `target` this hull can expect to destroy each second with its best battery (one over the
 * seconds it would need alone). Judged once per target. */
export function fireOn(ship: ShipState, target: ShipState): number {
  const last = fireRates.get(ship);
  if (last && last.targetId === target.id) return last.rate;
  let seconds = secondsToDestroy(ship, target, 0);
  if (!batteryAspect(ship).bowOnly) seconds = Math.min(seconds, secondsToDestroy(ship, target, BEAM_BEARING), secondsToDestroy(ship, target, -BEAM_BEARING));
  const rate = seconds === Infinity ? 0 : 1 / seconds;
  fireRates.set(ship, { targetId: target.id, rate });
  return rate;
}

/** The aspect the hull is fighting in: the one it chose against its last target, or its untargeted default. */
export function fightingAspect(ship: ShipState): BatteryAspect['aspect'] {
  return presentations.get(ship)?.aspect ?? batteryAspect(ship).aspect;
}

/** Principal battery, in simulation units. Turrets/PD never set a capital's
 * standoff, and spent torpedoes never keep their carrier outside gun range. */
export function shipEngagementRange(ship: ShipState): number {
  const battery = batteryAspect(ship);
  return (presentations.get(ship)?.aspect ?? battery.aspect) === 'beam' ? battery.beamRange : bowRange(ship);
}

// Read the current mounts and ammunition, even if this ship was queried
// earlier in the same simulation step. A reload or refit can change range.
function bowRange(ship: ShipState): number {
  // One pass, no temporary arrays: this is asked for every hull every tick. The battery is the spinal mounts if
  // any have ammunition, else any anti-ship mount, else anything usable; the answer is its longest range.
  const light = ship.role === 'fighter' || ship.role === 'frigate';
  let usable = 2 * S, available = 2 * S, spinal = 2 * S;
  let anyAvailable = false, anySpinal = false;
  const mounts = ship.weapons;
  for (let i = 0; i < mounts.length; i++) {
    const w = mounts[i], def = w.def;
    if (!(w.ammo === undefined || w.ammo > 0)) continue;
    if (def.antiSmall) {
      if (!anyAvailable) usable = Math.max(usable, def.range);
      continue;
    }
    // A light hull's first loaded torpedo mount sets its range outright.
    if (light && def.kind === 'disruptor_torpedo') return def.range;
    if (def.arc < 90 && def.kind !== 'disruptor_torpedo' && def.kind !== 'missile') {
      anySpinal = true;
      spinal = Math.max(spinal, def.range);
    } else if (!anySpinal) {
      anyAvailable = true;
      available = Math.max(available, def.range);
    }
  }
  return anySpinal ? spinal : anyAvailable ? available : usable;
}

/** `range` is the hull's engagement range, for a caller that already has it. */
export function engagementBand(ship: ShipState, range = shipEngagementRange(ship)): { min: number; preferred: number; max: number } {
  switch (ship.role) {
    case 'dreadnought': return { min: range * 0.72, preferred: range * 0.84, max: range * 0.93 };
    case 'carrier': return { min: range * 0.80, preferred: range * 0.90, max: range * 0.96 };
    case 'reaper_capital': return { min: range * 0.50, preferred: range * 0.68, max: range * 0.86 };
    case 'reaper_destroyer': return { min: range * 0.45, preferred: range * 0.64, max: range * 0.84 };
    case 'cruiser': return { min: range * 0.62, preferred: range * 0.76, max: range * 0.91 };
    case 'frigate': return { min: range * 0.56, preferred: range * 0.72, max: range * 0.89 };
    case 'fighter': return { min: range * 0.40, preferred: range * 0.70, max: range * 0.88 };
  }
}

function formationCore(ships: readonly ShipState[]): ShipState[] {
  // The mobile line sets the approach speed. An installation has no engine.
  if (ships.some(s => s.maxSpeed === 0) && ships.some(s => s.maxSpeed > 0))
    ships = ships.filter(s => s.maxSpeed > 0);
  const capitals = ships.filter(s => s.role === 'dreadnought' || s.role === 'reaper_capital');
  if (capitals.length) return capitals;
  const cruisers = ships.filter(s => s.role === 'cruiser' || s.role === 'reaper_destroyer');
  return cruisers.length ? cruisers : [...ships];
}

/** Value-weighted principal range of the battle line, rather than the longest
 * gun in an otherwise short-range fleet. All fallback distances scale too. */
export function fleetEngagementRange(fleetShips: ShipState[]): number {
  const core = formationCore(fleetShips.filter(s => s.role !== 'fighter'));
  let weight = 0;
  let total = 0;
  for (const s of core) {
    const w = Math.max(1, s.pointValue);
    total += shipEngagementRange(s) * w;
    weight += w;
  }
  return weight ? total / weight : 20 * S;
}

export { priorityMultiplier };

/**
 * Concentration of fire. A target has its share of attackers when the hulls already aiming at it would, between
 * them, destroy it within this many seconds (see `fireOn`); until then one more attacker is as welcome as the
 * first, and after it each further one is worth less. Without any such rule a whole fleet chose one target (88 of
 * 88 Alliance hulls on one Reaper at the Battle of Earth, none of them in range of it) and flew at it past enemies
 * they could have been shooting.
 *
 * The first version of the rule counted attackers by point value against twice the target's own, from the first
 * attacker on. That spread fire thinner than barriers regenerate: in a large battle 372 hulls aimed at 49 Reaper
 * destroyers, seven or eight each, and four fifths of the barrier damage they did came back. Ten seconds is short beside
 * the minute or two in which a Reaper's barriers refill, so fire that meets the mark outruns regeneration.
 */
export const FOCUS_SECONDS = 10;

/** Share of its main battery's range inside which a hull counts an enemy as one it can fight now. */
export const IN_REACH = 0.97;

export function scoreTarget(ctx: AiContext, shooter: ShipState, fleet: FleetState, target: ShipState, mainRange: number): number {
  return scoreAt(ctx, shooter, fleet, target, mainRange, distance(shooter.pos, target.pos));
}

function scoreAt(ctx: AiContext, shooter: ShipState, fleet: FleetState, target: ShipState, mainRange: number, dist: number): number {
  const d = doctrineOf(shooter);
  const threat = Math.log2(1 + target.pointValue) / 12;
  const wounded = 1 - target.hull / target.maxHull;
  let score = 0.4 + threat * d.threatPriority * 2 + wounded * d.finishWounded + (target.barriers <= 0 ? 0.25 : 0);
  // Reachable targets dominate remote threats, even when the latter are the
  // fleet focus. This keeps flank escorts firing instead of crossing the line.
  const relativeRange = dist / Math.max(mainRange, S);
  const intercepting = (shooter.role === 'frigate' || shooter.role === 'reaper_destroyer' || shooter.role === 'fighter') &&
    ctx.fleets.get(target.fleetId)?.orders.order === 'retreat';
  // A screen intercepts reachable withdrawing ships while the main gun line
  // maintains its capital focus. Global focus bias otherwise keeps every fast
  // escort on a distant dreadnought until the last cruiser has almost escaped.
  if (intercepting) score = (1 + wounded * 0.2) / (1 + relativeRange * relativeRange);
  else score *= relativeRange <= 1 ? 1.15 : 1 / (relativeRange * relativeRange);
  if (target.role === 'fighter' && shooter.role !== 'fighter') score *= 0.05;
  // Let the wing clear its local screen. A fleet focus alone should
  // rarely draw it past an equally close escort to chase a dreadnought.
  if (shooter.role === 'fighter') {
    if (target.role === 'fighter') score *= 5;
    else if (isCapitalShip(target) && fleet.orders.priority === 'default' && fleet.orders.order !== 'attack_target') score *= .19;
  }
  // The fleet's focus draws only the hulls that can already hit it; a commanded target draws them all.
  const commandedFocus = fleet.orders.order === 'attack_target' && fleet.orders.targetId === target.id;
  if (!intercepting && fleet.orders.focusFire && fleet.focusTargetId === target.id && (relativeRange <= 1 || commandedFocus)) score *= 1 + d.focusFire * 2;
  // Spread the fleet's fire: a target that already has its share of attackers is worth less to one more.
  if (ctx.targetLoad && !commandedFocus && target.role !== 'fighter') {
    // Fire is concentrated until it is enough: the hulls already on a target count against it only once they
    // would destroy it within FOCUS_SECONDS without this one.
    const others = Math.max(0, ctx.targetLoad(target.id) - (shooter.targetId === target.id ? fireOn(shooter, target) : 0));
    score /= 1 + Math.max(0, others * FOCUS_SECONDS - 1);
  }
  if (shooter.faction === 'reaper' && fleet.orders.priority === 'default' &&
      fleet.orders.order !== 'attack_target' && !intercepting && canonHarvest(ctx)) {
    score *= harvestPreference(ctx, shooter, target);
  }
  score *= priorityMultiplier(fleet.orders.priority, target);
  if (fleet.orders.protectCapitals && (shooter.role === 'frigate' || shooter.role === 'cruiser')) {
    const tgt = target.targetId ? ctx.getShip(target.targetId) : undefined;
    if (tgt && (tgt.role === 'dreadnought' || tgt.role === 'carrier') && tgt.side === shooter.side) score *= 1.8;
  }
  score *= hardcoreReaperTargetFactor(ctx.rules, shooter, target, dist, mainRange);
  return score;
}

/**
 * Pick the hull to fight. Two rules come before the score:
 *  - a hull that has an enemy hull inside its main battery's range fights one of those. It does not keep, or
 *    choose, a target it cannot hit while there is one it can (a player's or a fleet's commanded target excepted);
 *  - a hull keeps its target for a few seconds and changes only for a clearly better one, so it does not dither.
 * Fighters are no reason for a warship to stop: they count as in range only for other fighters.
 */
/** Fighters fly in wings of this many. */
export const WING_SIZE = 4;
interface WingMember {
  number: number;
  ids: string[];
  battery?: BatteryAspect;
  flight: Flight;
}
const wings = new WeakMap<ShipState, WingMember>();

function memberOf(ship: ShipState): WingMember {
  const cached = wings.get(ship);
  if (cached) return cached;
  const dash = ship.id.lastIndexOf('-'), number = Number(ship.id.slice(dash + 1));
  const ids: string[] = [];
  if (dash > 0 && Number.isInteger(number) && number > 0) {
    // Keep only the search keys. A wing can launch more fighters or lose
    // its leader between any two queries, even during a single tick.
    const prefix = ship.id.slice(0, dash + 1);
    const first = Math.floor((number - 1) / WING_SIZE) * WING_SIZE + 1;
    for (let k = 0; k < WING_SIZE; k++) ids.push(prefix + (first + k));
  }
  const wing = { number, ids, battery: undefined,
    flight: flightFor(Math.floor(((number || 1) - 1) / WING_SIZE)) };
  wings.set(ship, wing);
  return wing;
}

/** The first present, active fighter of this block of WING_SIZE consecutive launch numbers. */
function activeLeader(ctx: AiContext, wing: WingMember): ShipState | undefined {
  for (let k = 0; k < wing.ids.length; k++) {
    const mate = ctx.getShip(wing.ids[k]);
    if (mate && mate.alive && !mate.escaped && !mate.rearming && mate.role === 'fighter') return mate;
  }
  return undefined;
}

export function wingLeader(ctx: AiContext, ship: ShipState): ShipState | undefined {
  return activeLeader(ctx, memberOf(ship));
}

/**
 * Wing formation. A wing-mate flies on its leader: the second craft off the leader's right quarter, the third off
 * the left, the fourth further out on the right, each a rank behind the last. Before this a wing shared a target
 * and nothing else: each craft flew its own pass, and a wing-mate was within a kilometre of its leader a fifth of
 * the time it was attacking. Distances in simulation units (0.4 to the kilometre).
 */
export const WING_SPACING = 0.16;
/** A wing-mate further than this from its place flies its own attack until the wing comes together again. */
export const WING_REJOIN = 6;
/** A wing-mate out of place may fly this much faster than its combat speed to regain it. */
export const WING_CATCH_UP = 1.3;

/** Where this craft belongs in its leader's formation right now, or undefined if it leads or has no leader. */
export function wingStation(ctx: AiContext, ship: ShipState): { leader: ShipState; station: Vec3 } | undefined {
  return stationOf(ctx, ship, memberOf(ship));
}

function stationOf(ctx: AiContext, ship: ShipState, mine: WingMember, targetId?: string) {
  const leader = activeLeader(ctx, mine);
  if (!leader || leader === ship || (targetId !== undefined && leader.targetId !== targetId)) return undefined;
  const theirs = wings.get(leader);
  if (!theirs?.ids.length) return undefined;
  // Places are counted from the leader, so a wing that has lost craft closes up.
  const place = mine.number - theirs.number;
  if (place < 1) return undefined;
  const side = place % 2 === 1 ? 1 : -1, rank = Math.ceil(place / 2);
  const right = normalize(v3(leader.heading.z, 0, -leader.heading.x));
  const station = addScaled(addScaled(leader.pos, right, side * rank * WING_SPACING), leader.heading, -rank * WING_SPACING * 0.8);
  return { leader, station };
}

export function chooseTarget(ctx: AiContext, ship: ShipState, fleet: FleetState): string | undefined {
  if (ship.forcedTargetId) {
    const forced = ctx.getShip(ship.forcedTargetId);
    if (validEnemy(ship, forced)) return forced.id;
    ship.forcedTargetId = undefined;
  }
  // Point defence still works independently. A processor never selects a
  // warship as prey, so a large convoy skips the whole enemy search.
  if (ship.faction === 'reaper' && harvestAuxiliary(ship) && canonHarvest(ctx) && fleet.orders.order === 'attack') return undefined;
  // A spent strike craft can still cover the screen while it waits to
  // rearm. It has no reason to hover by a capital with only its light guns.
  const spent = ship.role === 'fighter' && ship.weapons.some(w => w.def.antiCapital) &&
    !ship.weapons.some(w => w.def.antiCapital && (w.ammo ?? 1) > 0);
  const commanded = fleet.orders.order === 'attack_target' ? fleet.orders.targetId : undefined;
  // A wing attacks one target: every fighter but the leader takes the leader's.
  if (ship.role === 'fighter' && !ship.rearming) {
    const leader = wingLeader(ctx, ship);
    if (leader && leader !== ship) {
      const theirs = leader.targetId ? ctx.getShip(leader.targetId) : undefined;
      if (validEnemy(ship, theirs) && (!spent || !mobileCapital(theirs) || theirs.id === commanded)) {
        if (theirs.id !== ship.targetId) ship.targetLockUntil = ctx.time + 5;
        return theirs.id;
      }
    }
  }
  const current = ship.targetId ? ctx.getShip(ship.targetId) : undefined;
  const range = shipEngagementRange(ship);
  const sensor = ship.sensorRange * (0.4 + 0.6 * ship.subsystems.sensors);
  const active = validEnemy(ship, current);
  const currentDistance = active ? distance(ship.pos, current.pos) : Infinity;
  const currentValid = active && currentDistance <= sensor * 1.7 &&
    (!spent || !mobileCapital(current) || current.id === commanded);
  // A hull with capital-killing rounds aboard hunts capital ships (see keptForCapitals in fireControl): it takes an
  // enemy capital ship as its target wherever its fleet can see one, and fights the escorts it passes with its
  // other batteries. A commanded target, or a fleet priority that names escorts or fighters, comes first.
  const priority = fleet.orders.priority;
  if (!commanded && priority !== 'escorts' && priority !== 'reaper_destroyers' && priority !== 'fighters' && carriesCapitalRounds(ship)) {
    const sight = attackOrder(fleet) ? Infinity : sensor * 1.5;
    const keep = currentValid && isCapitalShip(current) ? current : undefined;
    const held = !!keep && ctx.time < (ship.targetLockUntil ?? 0);
    let prey = keep, preyScore = keep ? scoreAt(ctx, ship, fleet, keep, range, currentDistance) : -Infinity;
    if (!held) for (const e of ctx.enemiesOf(ship.side)) {
      if (e === keep || !isCapitalShip(e) || !validEnemy(ship, e)) continue;
      const separation = distance(ship.pos, e.pos);
      if (separation > sight) continue;
      const candidate = scoreAt(ctx, ship, fleet, e, range, separation);
      if (candidate > (keep && prey === keep ? preyScore * 1.25 : preyScore)) { prey = e; preyScore = candidate; }
    }
    if (prey) {
      if (prey.id !== ship.targetId) ship.targetLockUntil = ctx.time + 5;
      return prey.id;
    }
  }
  // "In range" for choosing: a little inside the gun's reach, so a target on the very edge is not taken and lost.
  const reach = range * IN_REACH;
  // A fighter that carries guns for small craft and nothing else (an interceptor) takes no warship as its target:
  // it has nothing to hurt one with, and a wing that went on to strafe a Reaper was shot down to the last craft.
  // With no small craft left to fight it keeps its place in its fleet. No other craft is all gun: every strike
  // fighter has a torpedo, and an Oculus's weapon is a beam.
  const gunsOnly = ship.role === 'fighter' && ship.weapons.every(w => w.def.antiSmall && w.def.kind === 'mass_accelerator');
  const counts = (e: ShipState): boolean => gunsOnly ? e.role === 'fighter' : ship.role === 'fighter' || e.role !== 'fighter';
  const currentInReach = currentValid && counts(current) && currentDistance <= range;
  const locked = currentValid && ctx.time < (ship.targetLockUntil ?? 0);
  // Loop invariant, hoisted: it does not depend on the candidate.
  const unarmedAgainstFighters = ship.role === 'fighter' && !ship.weapons.some(w => w.def.antiSmall);
  let best = currentValid ? current : undefined;
  let bestScore = best ? scoreAt(ctx, ship, fleet, best, range, currentDistance) : -Infinity;
  let bestInReach = currentInReach;
  // Nothing within its own sensors: an attacking fleet shares its picture, so the hull makes for the nearest
  // enemy hull anywhere. Hulls on the far wing of a large fleet used to have no target until the fleet's slow
  // advance brought one into sensor range, and crept forward at the pace of its slowest capital meanwhile.
  // The nearest is found in the same pass as the choice: a second walk over the enemy for every hull with nothing
  // in sight doubled the cost of choosing while two large fleets were still closing.
  const sharing = attackOrder(fleet);
  let nearest: ShipState | undefined;
  let nearestAt = Infinity;
  const enemies = ctx.enemiesOf(ship.side);
  const packed = ctx.enemyPositions?.(ship.side);
  // A lock permits *only* a promotion from out of reach to in reach.
  // Evaluate the old target first as before: scoring refreshes the shared
  // target loads at a precise tick, even for a ship holding its lock.
  if (locked && best && (bestInReach || best.id === commanded)) return best.id;
  const sx = ship.pos.x, sy = ship.pos.y, sz = ship.pos.z, sight = sensor * 1.5;
  // A packed position beyond reach cannot displace an in-range target,
  // except on command. Keep the same square root and comparisons as the
  // unpacked path so the boundary and ties are bit-identical.
  let reachOnly = locked || (bestInReach && commanded === undefined);
  const blocks = packed && ctx.enemyBlocks?.(ship.side);
  const stride = blocks ? TARGET_BLOCK : enemies.length;
  scan: for (let first = 0; first < enemies.length; first += stride) {
    if (blocks) {
      const lower = blocks.distance(first, ship.pos, gunsOnly);
      // A fleet can share the nearest hull outside sensor range, but only
      // before finding a candidate. Keep exact comparisons at both boundaries.
      if (reachOnly && lower > reach) continue;
      if (lower > sight && !(sharing && !best && lower < nearestAt)) continue;
    }
    const end = Math.min(first + stride, enemies.length);
    for (let i = first; i < end; i++) {
      let separation = 0;
      if (packed) {
        // The same subtraction, squares and root as `distance`, from packed numbers. A hull out of sight that is
        // not the nearest so far (wanted only while nothing has been chosen) is passed over without being fetched.
        const dx = sx - packed[3 * i], dy = sy - packed[3 * i + 1], dz = sz - packed[3 * i + 2];
        separation = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (reachOnly && separation > reach) continue;
        if (separation > sight && !(sharing && !best && separation < nearestAt)) continue;
      }
      const e = enemies[i];
      if (!validEnemy(ship, e)) continue;
      if (!packed) separation = distance(ship.pos, e.pos);
      if (spent && mobileCapital(e) && e.id !== commanded) continue;
      if (sharing && !best && separation < nearestAt && counts(e)) { nearestAt = separation; nearest = e; }
      if (e === current) continue;
      if (separation > sight) continue;
      if (unarmedAgainstFighters && e.role === 'fighter') continue;
      if (gunsOnly && e.role !== 'fighter') continue;
      const inReach = separation <= reach && counts(e);
      // A target in reach always replaces one that is not; one out of reach never replaces one that is.
      const promotes = inReach && !bestInReach && best?.id !== commanded;
      if (bestInReach && !inReach && e.id !== commanded) continue;
      if (locked && !promotes) continue;
      const candidate = scoreAt(ctx, ship, fleet, e, range, separation);
      const threshold = promotes ? -Infinity : currentValid && best?.id === current.id ? bestScore * 1.25 : bestScore;
      if (candidate > threshold) {
        best = e; bestScore = candidate; bestInReach = inReach;
        if (locked) break scan; // The first promotion consumes the only possible replacement.
        if (inReach && commanded === undefined) reachOnly = true;
      }
    }
  }
  if (!best && sharing) best = nearest;
  if (best?.id !== ship.targetId) ship.targetLockUntil = ctx.time + 5;
  return best?.id;
}

/** Each fleet keeps one approach side for its whole battle, not a random
 * individual ship orbit. Identical IDs give identical manoeuvres in replays. */
const approachLanes = new WeakMap<FleetState, number>();
function approachLane(fleet: FleetState): number {
  const cached = approachLanes.get(fleet);
  if (cached !== undefined) return cached;
  let hash = 2166136261;
  for (const c of fleet.spec.id) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  const lane = ((hash >>> 0) % 5 - 2) / 2;
  approachLanes.set(fleet, lane);
  return lane;
}

/**
 * Altitude lanes. Allied fleets that fight side by side do not all come in on one level: the first fleet of a side
 * keeps the altitude it deployed at, and each further fleet, including one that arrives later, takes the next lane
 * above or below it. Fleets on separate levels do not mask each other's fire, and an enemy line facing one of them
 * has the others above or below its guns. A side with a single fleet is unaffected.
 */
export const ALTITUDE_LANES = [0, 1, -1, 0.5, -0.5, 1.5, -1.5] as const;
/** A lane's height is this share of the fleet's engagement range per unit of lane. */
export const ALTITUDE_LANE_STEP = 0.45;
const altitudeLanes = new WeakMap<FleetState, { lane: number; base: number }>();

/** The lane a fleet holds for the battle, from its place among its side's fleets in order of deployment. */
export function altitudeLane(ctx: AiContext, fleet: FleetState): { lane: number; base: number } {
  let cached = altitudeLanes.get(fleet);
  if (!cached) {
    let index = 0;
    for (const other of ctx.fleets.values()) {
      if (other === fleet) break;
      if (other.spec.side === fleet.spec.side) index++;
    }
    // The second side mirrors the first, so opposing fleets of the same rank do not climb together.
    const sign = fleet.spec.side === 'A' ? 1 : -1;
    const step = ALTITUDE_LANES[index % ALTITUDE_LANES.length];
    cached = { lane: step === 0 ? 0 : sign * step, base: fleet.anchor.y };
    altitudeLanes.set(fleet, cached);
  }
  return cached;
}

/**
 * Before a conventional fleet has joined the battle its screen keeps close to its gun line: no hull's station is
 * more than `OPENING_SCREEN_LEAD` ahead of the line, plus `OPENING_SCREEN_DEPTH` of whatever its place in the
 * formation is beyond that.
 *
 * A formation puts its frigates 25 km ahead of its dreadnoughts, and a frigate ran on at once to its own short
 * range: at the Battle of Earth the screen was 40 km ahead of the line within ten seconds. The Reapers therefore
 * met the screen at 55 km while the dreadnoughts were over 100 km off, and a gun line that out-ranges a Reaper
 * never fired first. The fleet now comes on as a fleet, its dreadnoughts open at their range with the screen
 * still outside the Reapers', and the screen runs on when the fleet has opened or been hit.
 */
export const OPENING_SCREEN_LEAD = 5 * S;
export const OPENING_SCREEN_DEPTH = 0.2;
/** However deep the screen, it is drawn in to within this of the lead: a fleet of a thousand hulls has a screen 60 km deep. */
export const OPENING_SCREEN_DEPTH_LIMIT = 5 * S;

/** Over this long after a fleet has opened its hulls come up to their full closing sprint. */
export const OPENING_RELEASE_SECONDS = 8;

/** A hull's place in its formation while its fleet has not yet joined the battle. `lineZ` is how far forward the fleet's gun line stands in the formation. */
export function openingSlot(slot: Vec3, lineZ: number): Vec3 {
  const ahead = slot.z - lineZ - OPENING_SCREEN_LEAD;
  return ahead > 0 ? v3(slot.x, slot.y, lineZ + OPENING_SCREEN_LEAD + Math.min(OPENING_SCREEN_DEPTH_LIMIT, ahead * OPENING_SCREEN_DEPTH)) : slot;
}

/**
 * How far forward in its formation a fleet's gun line stands: the foremost place in its line. A large fleet's line
 * is many ranks deep (160 dreadnoughts stand over 100 km of depth); measured from its middle, the leading ranks
 * themselves were "ahead of the line" and were drawn back with the screen.
 */
export function formationLineZ(members: readonly ShipState[]): number {
  const core = formationCore(members.filter(s => s.role !== 'fighter'));
  return core.length ? core.reduce((front, s) => Math.max(front, s.slot.z), -Infinity) : 0;
}

/** Whether a fleet advances as one formation: a conventional fleet that has not yet joined the battle. */
export const holdsFormation = (fleet: FleetState): boolean => fleet.spec.faction !== 'reaper' && !fleet.opened;

/** The nearest and farthest a Reaper capital chooses to fight, as shares of its engagement range. */
export const REAPER_PRESS = [0.52, 0.86] as const;
const presses = new WeakMap<ShipState, number>();
/** Where in that span one capital fights: fixed for the hull for the whole battle, from its identity alone. */
export function pressOf(ship: ShipState): number {
  let press = presses.get(ship);
  if (press === undefined) {
    let hash = 2166136261;
    for (const c of ship.id) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
    press = ((hash >>> 0) % 1000) / 999;
    presses.set(ship, press);
  }
  return press;
}

/** A hull whose station is out of range closes to this share of its engagement range from its target. */
export const CLOSING_RANGE = 0.94;

/**
 * Closing sprint. A hull whose target is beyond its guns drives at up to this multiple of its combat speed and
 * thrust, easing back to combat speed as the target comes into range. Catalogue speeds are combat speeds: at them
 * a cruiser needed 40 s to cross to an enemy that out-ranged it, and half of every large battle was hulls flying
 * toward something they could not yet hit. Reapers do not sprint: they out-range what they fight, were already
 * firing nine tenths of the time, and advance at their own pace.
 */
export const CLOSING_SPRINT = 2;
/** The sprint is full when the target is this many gun ranges away, and nothing at one range. */
export const SPRINT_FULL_AT = 1.5;

/** Sprint multiplier for a hull at `gap` from a target it can engage at `range`. */
export function closingSprint(ship: ShipState, gap: number, range: number): number {
  if (ship.faction === 'reaper' || gap <= range) return 1;
  return 1 + (CLOSING_SPRINT - 1) * Math.min(1, (gap / range - 1) / (SPRINT_FULL_AT - 1));
}

/** The classes that form a fleet's line, in the order `formationCore` falls back through them. */
const lineKind = (s: ShipState): 0 | 1 | 2 =>
  s.role === 'dreadnought' || s.role === 'reaper_capital' ? 0 : s.role === 'cruiser' || s.role === 'reaper_destroyer' ? 1 : 2;
const fullLines = new WeakMap<FleetState, (Vec3 | undefined)[]>();

/**
 * How far the middle of the places of the hulls still in a fleet's line has moved from the middle of the places of
 * every hull that line started with, in formation coordinates. Zero while the line is whole.
 */
function lineShift(ctx: AiContext, fleet: FleetState, core: ShipState[]): Vec3 {
  // The core is all capitals, or all cruisers, or (neither left) every hull.
  const kind = core.every(s => lineKind(s) === 0) ? 0 : core.every(s => lineKind(s) === 1) ? 1 : 2;
  let cached = fullLines.get(fleet);
  if (!cached) { cached = []; fullLines.set(fleet, cached); }
  let full = cached[kind];
  if (!full) {
    // Every hull the fleet deployed with, lost or not. Fighters launch later and are not part of a line.
    let sum = v3(), n = 0;
    for (const s of ctx.ships) {
      if (s.fleetId !== fleet.spec.id || s.role === 'fighter' || (kind !== 2 && lineKind(s) !== kind)) continue;
      if (s.maxSpeed === 0 && core[0].maxSpeed > 0) continue;
      sum = add(sum, s.slot); n++;
    }
    full = n ? scale(sum, 1 / n) : v3();
    cached[kind] = full;
  }
  let now = v3();
  for (const s of core) now = add(now, s.slot);
  return sub(scale(now, 1 / core.length), full);
}

/** Stable fleet fire control and formation translation. Tactical observations
 * are shared; individual movement never rebuilds a global enemy centroid. */
export function fleetDecision(ctx: AiContext, fleet: FleetState, dt: number): void {
  const mine = ctx.ships.filter(s => s.fleetId === fleet.spec.id && isCombatant(s) && !s.withdrawing);
  if (!mine.length) return;
  const core = formationCore(mine);
  const representative = core.reduce((a, b) => a.pointValue >= b.pointValue ? a : b);
  const doctrine = FACTIONS[fleet.spec.faction].doctrine;
  const enemies = ctx.enemiesOf(fleet.spec.side);
  fleet.decisionTimer -= dt;
  const currentFocus = fleet.focusTargetId ? ctx.getShip(fleet.focusTargetId) : undefined;
  const commanded = fleet.orders.targetId ? ctx.getShip(fleet.orders.targetId) : undefined;
  if (fleet.decisionTimer <= 0 || !validEnemy(representative, currentFocus)) {
    fleet.decisionTimer = doctrine.decisionInterval;
    fleet.enemyCentre = centroid(enemies.filter(isCombatant));
    fleet.engagementRange = fleetEngagementRange(mine);
    if (fleet.orders.order === 'attack_target' && validEnemy(representative, commanded)) {
      fleet.focusTargetId = commanded.id;
    } else {
      let best = validEnemy(representative, currentFocus) ? currentFocus : undefined;
      let bestScore = best ? scoreTarget(ctx, representative, fleet, best, fleet.engagementRange) : -Infinity;
      const locked = !!best && ctx.time < (fleet.focusLockUntil ?? 0);
      for (const e of enemies) {
        if (!validEnemy(representative, e) || e.role === 'fighter') continue;
        const reachableReplacement = !!best && distance(representative.pos, best.pos) > fleet.engagementRange * 1.4 && distance(representative.pos, e.pos) < fleet.engagementRange;
        if (locked && !reachableReplacement) continue;
        const score = scoreTarget(ctx, representative, fleet, e, fleet.engagementRange);
        if (score > bestScore * (best ? 1.25 : 1) || !best) { best = e; bestScore = score; }
      }
      if (fleet.focusTargetId !== best?.id) fleet.focusLockUntil = ctx.time + 8;
      fleet.focusTargetId = best?.id;
    }
  }
  const focus = fleet.focusTargetId ? ctx.getShip(fleet.focusTargetId) : undefined;
  const enemyPosition = validEnemy(representative, focus) ? focus.pos : fleet.enemyCentre;
  const myCentre = centroid(core) ?? fleet.anchor;
  // Where the line stands. At full strength that is the anchor, the point the formation was laid out round. As
  // the line loses hulls it is the anchor moved by as much as the middle of the places still filled has moved
  // from the middle of all of them: a fleet reduced to a few hulls on one wing has its line a long way from the
  // anchor. Such a fleet used to judge its distance to the enemy, and steer, from the anchor: its survivors,
  // already in range, were marched sideways after a target that was manoeuvring round them, for minutes.
  const line = add(fleet.anchor, slotToWorld(v3(), fleet.heading, lineShift(ctx, fleet, core)));
  const range = fleet.engagementRange ?? fleetEngagementRange(mine);
  const preferredFactor = core.reduce((sum, s) => { const r = shipEngagementRange(s); return sum + engagementBand(s, r).preferred / r; }, 0) / core.length;
  // Protect the dreadnought gun line even under Advance/Intercept. Those orders
  // close the formation, not the physical hulls into torpedo range.
  const desiredRange = range * preferredFactor;
  const slowest = Math.min(...core.map(s => s.maxSpeed * (0.25 + 0.75 * s.subsystems.engines)));
  let desired: Vec3 | undefined;
  fleet.approachSprint = 1;
  const o = fleet.orders;
  const noRetreat = fleet.spec.faction === 'reaper';
  const withdrawing = !noRetreat && (o.order === 'withdraw' || o.order === 'retreat');
  const convoy = noRetreat && o.order === 'attack' && canonHarvest(ctx) && mine.every(harvestAuxiliary);
  if (fleet.guarding && o.order === 'attack') {
    fleet.engagementMode = 'hold';
  } else if (convoy) {
    desired = convoyLine(ctx, fleet);
    fleet.engagementMode = 'hold';
  } else if (attackOrder(fleet) || (noRetreat && (o.order === 'withdraw' || o.order === 'retreat'))) {
    const enemy = o.order === 'intercept' && validEnemy(representative, commanded) ? commanded.pos : enemyPosition;
    if (enemy) {
      const delta = sub(enemy, line);
      const dist = Math.sqrt(lengthSq(delta));
      const resumeRange = desiredRange + range * 0.07;
      // A Reaper fleet can win by establishing a firing line. Once contact
      // has happened, do not send the whole capital group after one damaged
      // fleeing vessel across empty space. Fast screens can intercept nearby.
      const fleeing = !!focus && (focus.withdrawing ||
        ctx.fleets.get(focus.fleetId)?.orders.order === 'retreat');
      const stopLongChase = !!ctx.rules.special.reaperHardcore && noRetreat &&
        fleet.engagementMode === 'hold' && fleeing && dist > range * 1.7;
      if (!stopLongChase && fleet.engagementMode !== 'approach' && dist > resumeRange)
        fleet.engagementMode = 'approach';
      if (fleet.engagementMode === 'approach' && dist <= desiredRange) fleet.engagementMode = 'hold';
      // A line on its station has joined the battle whether or not a gun has spoken.
      if (fleet.engagementMode === 'hold' && !fleet.opened) { fleet.opened = true; fleet.openedAt = ctx.time; }
      // A fleet coming on as one formation sprints as one: every hull's sprint, by how far the line is beyond its
      // guns. A hull used to sprint by itself for its own range, which is how a screen came to be 40 km ahead.
      if (fleet.engagementMode === 'approach' && holdsFormation(fleet))
        fleet.approachSprint = 1 + (CLOSING_SPRINT - 1) * Math.min(1, Math.max(0, dist / range - 1) / (SPRINT_FULL_AT - 1));
      if (fleet.engagementMode === 'approach') {
        // Canon-style fleet closure: the whole line follows a gentle, stable
        // lateral approach lane, rather than converging on one central point.
        // The bend vanishes as the formation reaches its firing station.
        const forward = normalize(delta);
        const right = normalize(v3(forward.z, 0, -forward.x));
        const lane = approachLane(fleet);
        const remaining = Math.max(0, dist - desiredRange);
        const bend = ctx.rules.special.reaperHardcore ? Math.min(1, remaining / Math.max(1, 2 * range)) : 0;
        desired = add(add(fleet.anchor, scale(forward, remaining)),
          scale(right, lane * range * 0.12 * bend));
        // Climb or descend to this fleet's altitude lane on the way in. The first fleet of a side has lane 0 and
        // goes on as before, straight at its enemy.
        const altitude = altitudeLane(ctx, fleet);
        if (altitude.lane !== 0) desired.y = altitude.base + altitude.lane * range * ALTITUDE_LANE_STEP;
      }
    }
  } else if (o.order === 'defend_position') {
    desired = o.position;
  } else if (withdrawing) {
    const away = fleet.enemyCentre ? normalize(sub(myCentre, fleet.enemyCentre)) : scale(fleet.heading, -1);
    desired = add(fleet.anchor, scale(away, 60 * S));
  } else if (o.order === 'escort' && commanded?.alive && !commanded.escaped) {
    desired = add(commanded.pos, scale(commanded.heading, -4 * S));
  }

  if (desired) {
    const delta = sub(desired, fleet.anchor);
    const dist = Math.sqrt(lengthSq(delta));
    // A formation may lead its slowest capital, but cannot tow its station
    // away faster than the physical ships can catch up.
    let lag = 0;
    // A convoy's assigned separation is not straggling. Counting it as lag
    // would stop the anchor as soon as the transports reached their station.
    const gap = convoy ? CONVOY_GAP : 0;
    for (const s of core) lag += Math.max(0, dot(sub(slotToWorld(fleet.anchor, fleet.heading, s.slot), s.pos), fleet.heading) - gap);
    lag /= core.length;
    const catchup = withdrawing ? 1 : Math.max(0, 1 - lag / Math.max(4 * S, desiredRange * 0.3));
    // Use available thrust to intercept a receding enemy. A permanent 85%
    // formation throttle can otherwise match a slower fleeing capital just
    // outside beam range for an entire battle.
    const receding = validEnemy(representative, focus) && dot(focus.vel, normalize(sub(focus.pos, fleet.anchor))) > slowest * 0.5;
    const pace = receding && attackOrder(fleet) ? 1 : 0.85;
    const step = Math.min(dist, slowest * pace * catchup * dt * (fleet.approachSprint ?? 1));
    if (dist > 1e-6) fleet.anchor = add(fleet.anchor, scale(delta, step / dist));
    fleet.advanceSpeed = dist > 1e-6 && dt > 0 ? (step / dist) * dot(delta, fleet.heading) / dt : 0;
  } else fleet.advanceSpeed = 0;

  // Once the line is on station, freeze its basis. Individual hulls still
  // track targets; rotating a world-space line every tick causes orbital pursuit.
  const canTurn = withdrawing || fleet.engagementMode === 'approach' || o.order === 'escort';
  const faceDir = withdrawing && desired ? sub(desired, fleet.anchor) : enemyPosition ? sub(enemyPosition, line) : undefined;
  if (canTurn && faceDir && faceDir.x * faceDir.x + faceDir.z * faceDir.z > 1e-6) {
    const target = normalize(v3(faceDir.x, 0, faceDir.z));
    const cur = fleet.heading;
    const angle = Math.atan2(cur.x * target.z - cur.z * target.x, cur.x * target.x + cur.z * target.z);
    const radius = Math.max(1, ...core.map(s => Math.sqrt(lengthSq(s.slot))));
    const rate = Math.min(0.12, ...core.map(s => s.turnRate * 0.5), slowest * 0.5 / radius);
    const a = Math.sign(angle) * Math.min(Math.abs(angle), rate * dt);
    const c = Math.cos(a), s = Math.sin(a);
    fleet.heading = normalize(v3(cur.x * c - cur.z * s, 0, cur.x * s + cur.z * c));
  }
}

export function shipDecision(ctx: AiContext, ship: ShipState, fleet: FleetState): void {
  const previous = ship.targetId;
  ship.targetId = chooseTarget(ctx, ship, fleet);
  if (ship.targetId !== previous) ctx.noteTarget?.(ship, previous);
  const doctrine = doctrineOf(ship);
  if (ship.faction === 'reaper') { ship.withdrawing = false; return; }
  if (!ship.withdrawing && doctrine.withdrawThreshold > 0 && ship.role !== 'fighter') {
    if (ship.hull / ship.maxHull < doctrine.withdrawThreshold && ship.barriers < ship.maxBarriers * 0.25) ship.withdrawing = true;
  } else if (ship.withdrawing) {
    const recovered = ship.barriers >= ship.maxBarriers * 0.7 || ship.maxBarriers === 0;
    if (recovered && ctx.time - ship.lastHitAt > 8) ship.withdrawing = false;
  }
}

interface Station {
  reference: Vec3;
  bearing?: AttackBearing;
  leg?: ScreenLeg;
}
interface RoleStations {
  formation: FleetState['orders']['formation'];
  shipCount: number;
  byShip: Map<string, Station>;
}

const roleStations = new WeakMap<FleetState, RoleStations>();

/** Formation references are deployment geometry, not the live centroid. Dead
 * members keep their station in this calculation so casualties do not pull the
 * survivors sideways. Rebuild only for assignment changes or new deployments. */
function roleStationsOf(ctx: AiContext, fleet: FleetState): RoleStations {
  let cached = roleStations.get(fleet);
  if (!cached || cached.formation !== fleet.orders.formation || cached.shipCount !== ctx.ships.length) {
    const members = ctx.ships.filter(member => member.fleetId === fleet.spec.id && member.maxSpeed > 0);
    const sums = new Map<string, { centre: Vec3; count: number }>();
    for (const member of members) {
      const key = member.role;
      const value = sums.get(key) ?? { centre: v3(), count: 0 };
      value.centre = add(value.centre, member.slot);
      value.count++;
      sums.set(key, value);
    }
    for (const value of sums.values()) value.centre = scale(value.centre, 1 / value.count);
    const byShip = new Map<string, Station>();
    const byRole = new Map<ShipState['role'], BearingMember[]>();
    for (const member of members) {
      const reference = sums.get(member.role)!.centre;
      byShip.set(member.id, { reference });
      const list = byRole.get(member.role) ?? [];
      list.push({ id: member.id, lateral: member.slot.x - reference.x });
      byRole.set(member.role, list);
    }
    // Attack bearings come from the same deployment geometry, so they are as stable as the stations.
    for (const [role, list] of byRole) for (const [id, bearing] of assignAttackBearings(role, list)) byShip.get(id)!.bearing = bearing;
    cached = { formation: fleet.orders.formation, shipCount: ctx.ships.length, byShip };
    roleStations.set(fleet, cached);
  }
  return cached;
}

/** Which side a hull fighting on the beam has turned to its target, and whether it is turned at all. */
const beamSides = new WeakMap<ShipState, { side: 1 | -1; active: boolean }>();

/**
 * Where a hull points. Bow-on hulls point at their target. A hull that fights on the beam points at it while it
 * closes, and once the target is inside its side batteries' range turns that side toward it: the target sits
 * BEAM_BEARING off the bow, on whichever side is the shorter turn, and stays on that side until it is out of range
 * again. Only the facing changes: where the hull goes is decided as before, so this never becomes an orbit.
 */
function beamFacing(ship: ShipState, target: ShipState, battery = batteryAspect(ship),
  aspect = selectAspect(ship, target, battery), separation?: number): Vec3 {
  if (aspect !== 'beam') { const turned = beamSides.get(ship); if (turned) turned.active = false; return target.pos; }
  const delta = sub(target.pos, ship.pos);
  const dist = separation ?? Math.sqrt(lengthSq(delta));
  let state = beamSides.get(ship);
  if (!state) { state = { side: 1, active: false }; beamSides.set(ship, state); }
  if (state.active && dist > battery.beamRange * 1.06) state.active = false;
  if (!state.active && dist <= battery.beamRange * 0.99) {
    // Starboard is +x of a hull heading +z. Turn the side that is already nearer the target, if it has guns.
    const right = v3(ship.heading.z, 0, -ship.heading.x);
    const nearer: 1 | -1 = dot(delta, right) >= 0 ? 1 : -1;
    state.side = (nearer === 1 ? battery.starboard : battery.port) > 0 ? nearer : (nearer === 1 ? -1 : 1);
    state.active = true;
  }
  if (!state.active || dist < 1e-6) return target.pos;
  // Point the bow BEAM_BEARING away from the target, about the vertical, so that it lies on the chosen beam.
  const flat = normalize(v3(delta.x, 0, delta.z));
  const heading = rotateY(flat, -state.side * BEAM_BEARING);
  return add(ship.pos, v3(heading.x, delta.y / Math.max(dist, 1e-6) * 0.2, heading.z));
}

interface BroadsideBearing {
  flank: 1 | -1;
  active: boolean;
}

const broadsideBearings = new WeakMap<ShipState, BroadsideBearing>();

/** Warhammer hulls bring their actual side batteries to bear after arrival.
 * This changes only gun facing: station translation never becomes an orbit.
 * Other factions retain their existing spinal/forward engagement policy. */
function combatFacing(ship: ShipState, target: ShipState, station: Vec3,
  battery?: BatteryAspect, aspect?: BatteryAspect['aspect'], separation?: number): Vec3 {
  if (ship.faction !== 'imperium' && ship.faction !== 'chaos') return beamFacing(ship, target, battery, aspect, separation);
  let portRange = 0, starboardRange = 0;
  for (const weapon of ship.weapons) {
    if (weapon.def.antiSmall || !weapon.def.antiCapital || weapon.def.kind !== 'mass_accelerator' ||
      weapon.def.arc < 60 || weapon.def.arc >= 180 || Math.abs(Math.sin(weapon.facing)) < 0.9 ||
      (weapon.ammo !== undefined && weapon.ammo <= 0)) continue;
    if (Math.sin(weapon.facing) > 0) starboardRange = Math.max(starboardRange, weapon.def.range);
    else portRange = Math.max(portRange, weapon.def.range);
  }
  if (!portRange && !starboardRange) {
    broadsideBearings.delete(ship);
    return target.pos;
  }
  const delta = sub(target.pos, ship.pos);
  const dist = Math.sqrt(lengthSq(delta));
  const bearing = normalize(v3(delta.x, 0, delta.z));
  let state = broadsideBearings.get(ship);
  if (!state || !(state.flank === 1 ? starboardRange : portRange)) {
    const starboardHeading = v3(-bearing.z, 0, bearing.x);
    const portHeading = scale(starboardHeading, -1);
    const difference = dot(ship.heading, starboardHeading) - dot(ship.heading, portHeading);
    // Equal turns use a stable per-hull choice, never the simulation RNG.
    const tie = [...ship.id].reduce((value, character) => value + character.charCodeAt(0), 0) % 2 === 0 ? 1 : -1;
    const flank: 1 | -1 = !portRange ? 1 : !starboardRange ? -1 : Math.abs(difference) < 1e-6 ? tie : difference > 0 ? 1 : -1;
    state = { flank, active: false };
    broadsideBearings.set(ship, state);
  }
  const macroRange = state.flank === 1 ? starboardRange : portRange;
  const speed = Math.sqrt(lengthSq(ship.vel));
  const stationDistance = distance(ship.pos, station);
  if (state.active && (dist > macroRange * 1.08 ||
    (stationDistance > Math.max(0.8, ship.maxSpeed * 10) && speed > ship.maxSpeed * 0.45))) state.active = false;
  if (!state.active && dist <= macroRange * 0.96 && speed <= ship.maxSpeed * 0.25 &&
    stationDistance <= Math.max(0.1, ship.maxSpeed * 2)) state.active = true;
  if (!state.active) return target.pos;
  const heading = state.flank === 1 ? v3(-bearing.z, 0, bearing.x) : v3(bearing.z, 0, -bearing.x);
  return add(ship.pos, heading);
}

/** Stable individual fighter attack passes. A four-craft wing shares the
 * launch lane while each pilot gets its own offset. The pass-through leg is
 * latched for seconds, avoiding frame-by-frame oscillation at knife range. */
function fighterAttackGoal(ctx: AiContext, ship: ShipState, target: ShipState): MovementGoal {
  const member = memberOf(ship);
  // Retain the same mount aspect object as the hull controller. Range
  // still reads the current ammunition and mount list on every pass.
  const battery = member.battery ??= batteryAspect(ship);
  const range = selectAspect(ship, target, battery) === 'beam' ? battery.beamRange : bowRange(ship);
  const to = sub(target.pos, ship.pos);
  const dist = Math.sqrt(lengthSq(to));
  const leadSeconds = Math.min(1.8, dist / Math.max(0.2, ship.maxSpeed + Math.sqrt(lengthSq(target.vel))));
  const lead = addScaled(target.pos, target.vel, leadSeconds);
  const flight = member.flight;
  const wing = stationOf(ctx, ship, member, target.id);
  // Switch to moving flight goals before the arrival controller would
  // brake. On the way in, keep the normal launch and wing rendezvous.
  const gate = Math.max(6, ship.maxSpeed ** 2 / Math.max(.01, ship.acceleration) * 2) + target.radiusKm;
  if (wing) {
    const off = distance(ship.pos, wing.station);
    if (off <= WING_REJOIN) {
      const sprint = 1 + (WING_CATCH_UP - 1) * Math.min(1, off / (WING_SPACING * 4));
      if (dist <= gate) return flyWing(ship, wing.leader, wing.station, sprint, target.pos, memberOf(wing.leader).flight);
      const response = Math.max(0.4, ship.maxSpeed / Math.max(1e-6, ship.acceleration));
      return { position: addScaled(wing.station, wing.leader.vel, response), speedFraction: 1, face: lead, sprint };
    }
  }
  if (dist <= gate || (flight.pass?.exit && flight.pass.until > ctx.time))
    return fighterRun(ship, target, lead, dist, ctx.time, flight);
  flight.pass = flight.thrust = undefined;
  const right = normalize(v3(ship.heading.z, 0, -ship.heading.x));
  const lane = Math.max(-1, Math.min(1, ship.slot.x / Math.max(1, 3 * S)));
  return { position: addScaled(lead, right, lane * range * 0.16), speedFraction: 1, face: lead };
}

/** A bounded firing station relative to the fleet line. Different roles use
 * different batteries, but do not alternate between mutually exclusive goals. */
export function movementGoal(ctx: AiContext, ship: ShipState, fleet: FleetState): MovementGoal {
  const candidate = ship.targetId ? ctx.getShip(ship.targetId) : undefined;
  const target = validEnemy(ship, candidate) ? candidate : undefined;
  // A conventional fleet that has not yet joined the battle comes on as one formation, its screen close to its line.
  const inFormation = holdsFormation(fleet) && ship.role !== 'fighter';
  const noRetreat = ship.faction === 'reaper';
  // The player's own order to this ship comes before its fleet's place for it.
  const command = ship.command;
  if (command) {
    if (ship.role === 'fighter') memberOf(ship).flight.pass = undefined;
    if (command.kind === 'helm') {
      const ahead = add(ship.pos, scale(command.heading, HELM_REACH));
      // All stop: the place where the way it has on runs out, so that it slows and does not turn back.
      if (command.throttle <= 0.001) return { position: add(ship.pos, scale(ship.vel, length(ship.vel) / Math.max(1e-9, 2 * ship.acceleration))), speedFraction: 1, face: ahead };
      return { position: ahead, speedFraction: command.throttle, face: ahead };
    }
    if (command.kind === 'line') return { position: command.position, speedFraction: 1, face: command.point };
    return { position: command.position, speedFraction: 1, face: target ? combatFacing(ship, target, command.position) : undefined };
  }
  if (ship.role === 'fighter' && (!fleet.orders.fightersDeployed || ship.rearming) && ship.carrierId) {
    memberOf(ship).flight.pass = undefined;
    const carrier = ctx.getShip(ship.carrierId);
    // It comes back to a bay of its carrier, not to the carrier's middle: to a place just off the bay's mouth,
    // clear of the hull, which a fighter will not fly into. (An Oculus has no bay: it returns to its Reaper.)
    if (carrier?.alive && !carrier.escaped) {
      if (carrier.faction === 'reaper') return { position: carrier.pos, speedFraction: 1 };
      const bay = bayInBattle(carrier, bayOfFighter(ship));
      return { position: add(bay.at, scale(bay.out, carrier.lengthKm * BAY_STANDOFF)), speedFraction: 1 };
    }
    if (ship.rearming) ship.rearming = false;
  }
  if (!noRetreat && fleet.orders.order === 'retreat') {
    const away = fleet.enemyCentre ? normalize(sub(ship.pos, fleet.enemyCentre)) : scale(fleet.heading, -1);
    return { position: add(ship.pos, scale(away, 40 * S)), speedFraction: 1 };
  }
  if (!noRetreat && ship.withdrawing) {
    // Recover behind the line, without a perpetual sinusoidal weave.
    const slotPos = slotToWorld(fleet.anchor, fleet.heading, inFormation && ship.openingSlot ? ship.openingSlot : ship.slot);
    return { position: addScaled(slotPos, fleet.heading, -8 * S), speedFraction: 0.8, face: target?.pos ?? fleet.enemyCentre };
  }
  if (ship.escortId) {
    const escort = ctx.getShip(ship.escortId);
    if (escort?.alive && !escort.escaped) return { position: slotToWorld(escort.pos, escort.heading, scale(ship.slot, 0.35)), speedFraction: 1, face: target?.pos };
  }
  if (noRetreat && fleet.orders.order === 'attack' && !ship.forcedTargetId && harvestAuxiliary(ship) && canonHarvest(ctx)) {
    const slotPos = slotToWorld(fleet.anchor, fleet.heading, inFormation && ship.openingSlot ? ship.openingSlot : ship.slot);
    return { position: addScaled(slotPos, fleet.heading, -CONVOY_GAP), speedFraction: 1, face: fleet.enemyCentre };
  }
  // A fighter on an attack run follows its wing independently of the fleet slot.
  if (!fleet.guarding && ship.role === 'fighter' && target) return fighterAttackGoal(ctx, ship, target);
  const slotPos = slotToWorld(fleet.anchor, fleet.heading, inFormation && ship.openingSlot ? ship.openingSlot : ship.slot);
  const engaging = (!fleet.guarding && attackOrder(fleet)) || (noRetreat && (fleet.orders.order === 'withdraw' || fleet.orders.order === 'retreat'));
  if (engaging && ship.role === 'fighter' && !target && fleet.orders.fightersDeployed) {
    const flight = memberOf(ship).flight;
    if (flight.runs || ship.stationTimer !== undefined || ship.weapons.some(w => w.ammo === 0))
      return screenSweep(ship, slotPos, fleet.heading, ctx.time, flight);
  }
  if (!target || !engaging) return { position: slotPos, speedFraction: 1, face: target ? combatFacing(ship, target, slotPos) : undefined };
  // No hull leaves the formation for its own range before the fleet has opened: it keeps its place and lays its guns.
  if (inFormation) {
    // Its place is moving. A hull steering for where its place is trails it by its own stopping time, and the fleet
    // waits for hulls that trail: the formation crawled. It steers for where its place will be when it gets there.
    const sprint = fleet.approachSprint ?? 1;
    const ahead = Math.max(0, fleet.advanceSpeed ?? 0) * ship.maxSpeed * sprint / Math.max(1e-9, ship.acceleration * sprint);
    let position = addScaled(slotPos, fleet.heading, ahead);
    // A hull ahead of its place lets the formation come up to it: it does not turn back to meet it.
    const behind = dot(sub(position, ship.pos), fleet.heading);
    if (behind < 0) position = addScaled(position, fleet.heading, -behind);
    return { position, speedFraction: 1, face: combatFacing(ship, target, slotPos), sprint };
  }

  // Range and facing use the same presentation for this movement decision.
  // Resolve it once here, including on a change of target.
  const battery = batteryAspect(ship);
  const aspect = selectAspect(ship, target, battery);
  const range = aspect === 'beam' ? battery.beamRange : bowRange(ship);
  const band = engagementBand(ship, range);
  const dist = distance(ship.pos, target.pos);
  const screen = ship.role === 'frigate' || ship.role === 'reaper_destroyer';
  if (screen && ctx.fleets.get(target.fleetId)?.orders.order === 'retreat') {
    // Intercept at the battle edge, then return to the fleet. A Reaper
    // destroyer does not follow a lone escaping frigate indefinitely.
    if (noRetreat && ctx.rules.special.reaperHardcore &&
        distance(fleet.anchor, target.pos) > Math.max(range * 2.4,
          (fleet.engagementRange ?? range) * 1.8)) {
      return { position: slotPos, speedFraction: 1, face: target.pos };
    }
    // Once the enemy abandons the engagement, a fast screen intercepts at its
    // own gun range. Keeping it tethered to the slow capital line can match a
    // fleeing cruiser forever, despite the escort's available closing speed.
    const toward = normalize(sub(target.pos, ship.pos));
    const pursuit = normalize(sub(target.pos, fleet.anchor));
    const local = sub(ship.slot, roleStationsOf(ctx, fleet).byShip.get(ship.id)?.reference ?? ship.slot);
    const spread = clampLength(v3(local.x * 0.35, local.y * 0.35, 0), range * 0.35);
    const right = v3(fleet.heading.z, 0, -fleet.heading.x);
    // Keep a stable escort spread rather than giving every pursuer the same
    // point. Clearance can then protect hulls without holding the entire screen
    // outside its firing envelope while it jostles for that single station.
    let position = add(add(add(target.pos, scale(pursuit, -band.preferred)), scale(right, spread.x)), v3(0, spread.y, 0));
    if (noRetreat && dot(sub(position, ship.pos), toward) < -1e-6) position = ship.pos;
    ship.engagementMode = dist > band.max ? 'approach' : 'hold';
    ship.firingOffset = sub(position, slotPos);
    ship.firingTargetId = target.id;
    return { position, speedFraction: 1, face: target.pos };
  }
  const station = roleStationsOf(ctx, fleet).byShip.get(ship.id);
  const reference = slotToWorld(fleet.anchor, fleet.heading, station?.reference ?? ship.slot);
  const toReference = sub(target.pos, reference);
  const referenceDistance = Math.sqrt(lengthSq(toReference));
  const axialDistance = dot(toReference, fleet.heading);
  if (ship.firingTargetId !== target.id) {
    ship.firingTargetId = target.id;
    ship.engagementMode = dist > band.max ? 'approach' : 'hold';
  }
  if (dist > band.max) ship.engagementMode = 'approach';
  else if (dist < band.min && !noRetreat) ship.engagementMode = 'reposition';
  else if (ship.engagementMode === 'approach' && dist <= band.preferred) ship.engagementMode = 'hold';
  else if (ship.engagementMode === 'reposition' && dist >= band.min) ship.engagementMode = 'hold';

  // Translate a role's line as a whole. Radially projecting every hull onto a
  // target-centred sphere contracted broad wings and erased the depth between
  // battlegroups. A forward translation retains the assigned lateral/vertical
  // stations, and the cached reference prevents the same contraction in depth.
  const normalLeash = screen ? Math.max(range, (fleet.engagementRange ?? range) * 1.1) : range * 0.55;
  // Heavy units advance as a battle line under their fleet anchor. They do
  // not independently charge a target and lose their mutual firing screen.
  // Cruisers can manoeuvre further; frigates and fighters retain wide freedom.
  const lineFraction = ship.role === 'carrier' ? 0.12 :
    ship.role === 'dreadnought' ? 0.24 :
    ship.role === 'reaper_capital' ? 0.35 :
    ship.role === 'cruiser' ? 0.42 : 1;
  const leash = ctx.rules.special.reaperHardcore ? Math.min(normalLeash, range * lineFraction) : normalLeash;
  let advance = Math.min(Math.max(0, referenceDistance - band.preferred), Math.max(0, axialDistance - band.min), leash);
  if (!noRetreat && referenceDistance < band.min) advance = -Math.min(band.min - referenceDistance, range * 0.25);
  let position = addScaled(slotPos, fleet.heading, advance);

  // A flank can still correct an unusable firing solution, within a bounded
  // trim. In-range ships keep their station instead of all seeking precisely
  // the same preferred radius. This is not a new pursuit/retargeting controller.
  const toTarget = sub(target.pos, position);
  const stationDistance = Math.sqrt(lengthSq(toTarget));
  const trimLimit = range * 0.15;
  if (stationDistance > range * 0.97) {
    // A station that leaves the target outside this hull's guns is no station. The class line moves as a block, so
    // in a wide or deep fleet a hull's own place could put it well beyond its range; the old bound of 15 % of range
    // on this correction left such hulls parked just out of reach, not firing. It now closes until it can shoot.
    position = addScaled(position, normalize(toTarget), stationDistance - range * CLOSING_RANGE);
  } else if (!noRetreat && stationDistance < band.min) {
    position = addScaled(position, normalize(toTarget), -Math.min(trimLimit, band.min - stationDistance));
  }
  // A Reaper capital presses its own attack. The class line moves as a block, which left every capital at one
  // distance from the enemy, shoulder to shoulder; each now holds its own share of its range, some driving in
  // close and some standing off, always inside its guns and never nearer than its minimum.
  if (ship.role === 'reaper_capital') {
    const toward = sub(target.pos, position);
    const current = Math.sqrt(lengthSq(toward));
    const wanted = Math.min(range * 0.9, Math.max(band.min, range * (REAPER_PRESS[0] + (REAPER_PRESS[1] - REAPER_PRESS[0]) * pressOf(ship))));
    if (current > 1e-6) position = addScaled(position, toward, (current - wanted) / current);
  }
  // Take the station round the target on this hull's attack bearing: over, under or round the flank, at the
  // range just worked out. The swing opens as the hull closes, so a fleet deploys in formation and fights in depth.
  const bearing = station?.bearing;
  if (bearing) position = swingStation(position, target.pos, bearing, swingAmount(dist, range));
  const onStation = dist <= range && isMassEffectFaction(ship.faction);
  if (onStation && ship.role === 'frigate' && station && bearing) {
    const leg = station.leg ??= { target: '', side: 1 };
    position = crossScreen(ship, target, position, bearing, leg, dist, range, ctx.time);
  }
  ship.firingOffset = sub(position, slotPos);
  if (noRetreat) {
    // A station behind the enemy must not turn into a reverse thrust command
    // or a tangential orbit. Brake in place until forward pressure is needed.
    const toEnemy = normalize(sub(target.pos, ship.pos));
    if (dot(sub(position, ship.pos), toEnemy) < -1e-6) position = ship.pos;
  }
  // A fleet that has just opened lets its screen go by degrees. Released all at once from the close order of the
  // approach, the screens of two fleets side by side crossed at twice their combat speed and two frigates touched.
  const released = noRetreat || fleet.openedAt === undefined ? 1 : Math.min(1, Math.max(0, (ctx.time - fleet.openedAt) / OPENING_RELEASE_SECONDS));
  const face = combatFacing(ship, target, position, battery, aspect, dist);
  if (onStation && (ship.role === 'dreadnought' || ship.role === 'cruiser' || ship.role === 'carrier' || ship.role === 'reaper_capital')) {
    const course = trimHeavyCourse(ship, position);
    if (course !== position && (!noRetreat || dot(sub(course, ship.pos), sub(target.pos, ship.pos)) >= 0)) position = course;
  }
  return { position, speedFraction: 1, face, sprint: 1 + (closingSprint(ship, dist, range) - 1) * released };
}

/** World-space observations, altitude baselines and fighter waypoints expire
 * on a discontinuous move. Retain the targets, orders and formation slots. */
export function resetApproach(fleets: ReadonlyMap<string, FleetState>, ships: readonly ShipState[], moved: ReadonlySet<FleetState>): void {
  for (const fleet of fleets.values()) {
    fleet.decisionTimer = 0;
    fleet.enemyCentre = undefined;
    if (moved.has(fleet)) altitudeLanes.delete(fleet);
    roleStations.delete(fleet);
  }
  for (const ship of ships) {
    // Keep staggered individual targeting timers, including in very large waves.
    if (ship.role !== 'fighter') continue;
    const wing = wings.get(ship);
    if (wing) wing.flight.pass = wing.flight.thrust = undefined;
  }
}
