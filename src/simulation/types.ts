import type { Vec3 } from '@/core/vec3';
import type { DamageType, FactionId, ShipRole } from '@/data/types';
import type { EffectiveWeapon, RuleSet, TechModifiers } from '@/timelines/rules';

export type Side = 'A' | 'B';

export type FormationType =
  | 'defensive_screen'
  | 'line_abreast'
  | 'strike_wedge'
  | 'capital_column'
  | 'fighter_screen'
  | 'dispersed'
  | 'pincer'
  | 'carrier_shell'
  | 'wall' | 'globe' | 'crescent' | 'echelon';

export type FormationSpacing = 'close' | 'standard' | 'wide';
export const FORMATION_SPACING: Record<FormationSpacing, number> = { close: 0.75, standard: 1, wide: 1.4 };

export const FORMATION_LABELS: Record<FormationType, string> = {
  defensive_screen: 'Defensive screen',
  line_abreast: 'Broad defensive line',
  strike_wedge: 'Concentrated strike group',
  capital_column: 'Capital ship formation',
  fighter_screen: 'Fighter interception screen',
  dispersed: 'Dispersed formation',
  pincer: 'Pincer wings',
  carrier_shell: 'Carrier shell',
  wall: 'Battle wall', globe: 'Escort globe', crescent: 'Crescent',
  echelon: 'Stepped echelon',
};

export type OrderType =
  | 'attack'
  | 'attack_target'
  | 'defend_position'
  | 'hold_formation'
  | 'advance'
  | 'withdraw'
  | 'escort'
  | 'intercept'
  | 'retreat';

export type TargetPriority = 'default' | 'reaper_destroyers' | 'reaper_capitals' | 'capitals' | 'escorts' | 'fighters';

export interface FleetOrders {
  /** Arm or cancel the opening FTL approach. */
  ftl?: boolean;
  /** Hold the anchor while the ships move into their assigned slots. */
  ftlWait?: boolean;
  order: OrderType;
  /** Target ship id for attack_target / escort / intercept. */
  targetId?: string;
  /** Position for defend_position. */
  position?: Vec3;
  formation: FormationType;
  /** Distance between stations, subject to hull clearance. */
  spacing?: FormationSpacing;
  focusFire: boolean;
  /** Hold organic dreadnought spinal guns; PD, escorts and Reapers stay active. */
  primaryFire?: 'free' | 'hold';
  priority: TargetPriority;
  protectCapitals: boolean;
  fightersDeployed: boolean;
  /** GARDIAN concentrates on missiles rather than fighters. */
  pointDefenceMissiles: boolean;
}

export interface ShipSpec {
  classId: string;
  count: number;
  /** Optional named vessels (e.g. "SSV Kilimanjaro") assigned in order. */
  names?: string[];
}

/** A malformed save must never start an unbounded deployment loop. */
export function assertShipCounts(config: BattleConfig): void {
  for (const fleet of config.fleets) for (const group of fleet.ships) {
    if (!Number.isSafeInteger(group.count) || group.count < 0) {
      throw new RangeError('Invalid ship count for ' + group.classId);
    }
  }
}

export interface FleetSpec {
  /** Optional one-use UNSC fleet command in a custom crossover engagement. */
  novaBomb?: boolean;
  id: string;
  name: string;
  faction: FactionId;
  side: Side;
  ships: ShipSpec[];
  formation: FormationType;
  /** Fleet centre at deployment (km). */
  position: Vec3;
  /** Initial facing (unit vector). */
  heading: Vec3;
  initialOrder?: Partial<FleetOrders>;
  /** Seconds after battle start when the fleet arrives (0 = present at start). */
  arrivalTime?: number;
  /** It has a line of approach of its own, from where it deploys: it closes along that, not on a level it is given. */
  approach?: boolean;
  /** Player can command this fleet. */
  playerControlled?: boolean;
  /** Scenario-level technology override for this fleet (e.g. Reaper-upgraded geth). Merged over the faction's rules. */
  techOverride?: Partial<TechModifiers>;
  /**
   * Oculus carried by each ship of this fleet that carries Oculus, in place of its class's own number; with this
   * set they are launched under any rules, up to OCULUS_FLEET_LIMIT in the fleet. Unset: the class's own number,
   * launched only under Reaper Hardcore rules and no more than 24 to a fleet, as it always was (the established
   * scenarios are measured without them).
   */
  oculus?: number;
}

export type Environment =
  | 'earth_orbit'
  | 'palaven_orbit'
  | 'thessia_orbit'
  | 'rannoch_orbit'
  | 'surkesh_orbit'
  | 'citadel'
  | 'deep_space'
  | 'relay';

export interface CarriedShip {
  classId: string;
  name?: string;
  /** Unset for fresh deployments. Preserves the first SR-2's identity across sites. */
  isNormandy?: boolean;
  hull: number;
  armour?: number;
  barriers: number;
  ammo: (number | undefined)[];
  cooldowns?: number[];
  travelSeconds?: number;
  stats?: ShipState['stats'];
  subsystems?: ShipState['subsystems'];
  hangar?: number;
}

export interface BattleConfig {
  /** Only editable ground scenarios carry a deployment. */
  groundPlan?: import('./groundPlan').GroundPlan;
  /** A local engagement in a wider system. The system decides victory. */
  openEnded?: boolean;
  /** The first SR-2 always carries Shepard. False removes both protection and Joker’s emergency escape. */
  normandyPlotArmour?: boolean;
  engagementRange?: 'standard' | 'extended' | 'deep';
  /** Absent for authored encounters, shorter approaches and legacy replays. */
  ftlApproach?: 'auto' | 'manual' | 'off' | 'command';
  /** New custom engagements travel through the corridor. Older saves retain their instant exit. */
  ftlTransit?: boolean;
  id: string;
  name: string;
  scenarioId: string;
  /** Explicit scenario metadata used by the Strict Lore launch boundary. */
  alternateHistory?: boolean;
  seed: number;
  rules: RuleSet;
  fleets: FleetSpec[];
  environment: Environment;
  /** Battle ends by attrition judgement at this time (s). */
  maxDuration: number;
  /** Fleets on this side are the "player"/perspective side for results. */
  perspectiveSide: Side;
  /** Human-readable description of objective. */
  objective: string;
  /** Optional narrative label for world-state choices used by the scenario. */
  worldState?: Record<string, string>;
}

export interface WeaponState {
  index: number;
  hardpointIndex: number;
  mount: number;
  def: EffectiveWeapon;
  cooldown: number;
  /** Local offset in km. */
  offset: Vec3;
  facing: number;
  /** For beams: remaining burst time and current target. */
  beamRemaining: number;
  beamTargetId?: string;
  beamHit: boolean;
  /** Stable contact on the target's rotating hull, local kilometres. */
  beamLocalHit?: Vec3;
  /** Glancing contact strength, 0.58–1. The weapon's main damage model is unchanged. */
  beamGlance?: number;
  /** World-space termination point of an active beam (km). */
  beamEnd?: Vec3;
  /** World-space origin of the active beam (km). */
  beamStart?: Vec3;
  /** Rounds remaining for magazine-limited weapons (undefined = unlimited). */
  ammo?: number;
  /** Shots left in the current point-defence burst (burst weapons only). */
  burstLeft?: number;
  /** Seconds until a spent burst recovers. */
  burstRecover: number;
}

export interface Subsystems {
  engines: number; // 0..1
  weapons: number;
  sensors: number;
}

export interface ShipStats {
  damageDealt: number;
  damageTaken: number;
  shotsFired: number;
  hits: number;
  kills: number;
}

export interface ShipState {
  groundVariant?: import('./groundPlan').GroundVariant;
  squadStatus?: 'moving' | 'seeking' | 'cover' | 'exposed' | 'blocked';
  /** Fixed Vancouver flight plan. Sent once with the spawn, including to replay mirrors. */
  surfaceRoute?: { lift?: number; land: number; height: number; speed: number; bearing: number };
  /** Only the first deployed SR-2 carries Shepard and Joker. Immutable even after loss. */
  readonly isNormandy?: boolean;
  /** Diverting barrier power to the drive during a sublight approach. */
  travel?: boolean;
  /** Residual drive deceleration following an interrupted run. */
  braking?: boolean;
  /** Keep the opening sprint off after a powered arrival until the first volley. */
  travelApproach?: boolean;
  id: string;
  name: string;
  classId: string;
  faction: FactionId;
  role: ShipRole;
  side: Side;
  fleetId: string;
  pos: Vec3;
  prevPos: Vec3;
  vel: Vec3;
  /** Engine output requested by motion control, 0 = idle or failed. Render-only telemetry. */
  engineThrust?: number;
  /** Inertial unpowered drift is not disguised as engine propulsion. */
  inertialCoast?: boolean;
  heading: Vec3;
  prevHeading: Vec3;
  lengthKm: number;
  radiusKm: number;
  signature: number;
  hull: number;
  maxHull: number;
  armour: number;
  maxArmour: number;
  barriers: number;
  maxBarriers: number;
  barrierRegen: number;
  maxSpeed: number;
  acceleration: number;
  turnRate: number; // rad/s
  sensorRange: number;
  ecm: number;
  crewQuality: number;
  heat: number;
  heatCapacity: number;
  overheated: boolean;
  weapons: WeaponState[];
  subsystems: Subsystems;
  alive: boolean;
  destroyedAt?: number;
  /** The hull's place in its formation while its fleet has not yet joined the battle, where that is not `slot` (ai.ts, `openingSlot`). */
  openingSlot?: Vec3;
  targetId?: string;
  /** Earliest automatic target change; invalid targets and player commands bypass it. */
  targetLockUntil?: number;
  /** Hysteretic range controller state, independent from facing. */
  engagementMode?: 'approach' | 'hold' | 'reposition';
  /** Stable trim from assigned formation station after entering the range band. */
  firingOffset?: Vec3;
  firingTargetId?: string;
  /** Formation slot offset in fleet-local space (km). */
  slot: Vec3;
  withdrawing: boolean;
  /** Left the battlespace (retreated). Still alive, no longer participates. */
  escaped: boolean;
  lastHitAt: number;
  /** Time the ship first fired (for comms). */
  firstShotAt?: number;
  /** Fighter returning to its carrier to reload torpedoes. */
  rearming?: boolean;
  /** Seconds of hangar time left before a rearming fighter relaunches. */
  rearmTimer?: number;
  /** Fighter out of torpedoes: seconds it stays to strafe before it turns for its carrier. */
  stationTimer?: number;
  aiTimer: number;
  stats: ShipStats;
  /** Carrier: fighters not yet launched. */
  hangar?: { classId: string; remaining: number; launchTimer: number };
  /** Fighter: id of carrier (returns there when recalled). */
  carrierId?: string;
  /** Assigned on deployment, independent of targeting or camera state. */
  squadron?: import('./squadrons').Squadron;
  pointValue: number;
  /** Ship-level overrides from player orders. */
  forcedTargetId?: string;
  escortId?: string;
  /** The player's own order to this ship. While it stands the ship follows it and not its fleet's place for it. */
  command?: ShipCommand;
}

/**
 * A player's order to one ship. Positions and headings are in the simulation's own space.
 * - `move`: go to a place and keep it, guns laid on its target as it would lay them from its fleet's place.
 * - `hold`: keep the place it had when the order was given.
 * - `helm`: the player has the helm. Steer for `heading` at `throttle` (0 stopped to 1 full); the hull turns at
 *   its own rate and fights with its own guns.
 * - `line`: keep its place, lay the bow on `point`, and send its piercing rounds down that line as they come
 *   ready, whatever stands on it. For a ship with a piercing gun (the ARTEMIS long rail).
 */
export type ShipCommand =
  | { kind: 'move'; position: Vec3 }
  | { kind: 'hold'; position: Vec3 }
  | { kind: 'helm'; heading: Vec3; throttle: number }
  | { kind: 'line'; position: Vec3; point: Vec3 };

/** A ship order as the player gives it: positions in catalogue kilometres (the simulation scales them), a heading of any length. */
export type ShipOrder =
  | { kind: 'move'; position: Vec3 }
  | { kind: 'hold' }
  | { kind: 'helm'; heading: Vec3; throttle: number }
  | { kind: 'line'; point: Vec3 };

export interface Projectile {
  id: number;
  shooterId: string;
  side: Side;
  weapon: EffectiveWeapon;
  pos: Vec3;
  prevPos: Vec3;
  vel: Vec3;
  ttl: number;
  intendedTargetId: string;
  /** A piercing round (see `WeaponDef.pierce`): the hulls it has gone through, and what share of its blow is left. */
  struck?: string[];
  power?: number;
}

export interface Missile {
  id: number;
  shooterId: string;
  side: Side;
  weapon: EffectiveWeapon;
  pos: Vec3;
  prevPos: Vec3;
  vel: Vec3;
  targetId: string;
  hp: number;
  ttl: number;
  alive: boolean;
}

export interface BeamVisual {
  shooterId: string;
  weaponIndex: number;
  targetId: string;
  /** Point the beam terminates at (km). */
  end: Vec3;
  remaining: number;
  kind: 'thanix' | 'reaper_beam';
  hit: boolean;
}

export interface FleetState {
  /** Runtime stock belongs to the fleet, never to the saved setup or a hull magazine. */
  novaSpent?: boolean;
  guarding?: boolean;
  /** Who is fighting this fleet, where its side has a commander: the commander, or the player who took it.
   * Unset for a fleet the commander leaves alone, such as a garrison or a convoy. See command.ts. */
  commandedBy?: 'command' | 'player';
  /** What the commander has it doing. */
  commandTask?: 'line' | 'flank' | 'reserve' | 'regroup' | 'stand';
  /** A march its side's commander ordered: it covers ground at the pace of an approach. See command.ts. */
  marching?: boolean;
  marchSpeed?: number;
  ftl?: {
    phase: 'ready' | 'charging' | 'transit' | 'used' | 'locked';
    started?: number;
    delta?: Vec3;
    aligned?: number;
    total?: number;
    gapKm?: number;
    until?: number;
    reason?: string;
    distanceKm?: number;
  };
  spec: FleetSpec;
  orders: FleetOrders;
  anchor: Vec3;
  heading: Vec3;
  /** Fleet-level focus target. */
  focusTargetId?: string;
  /** Minimum fleet focus commitment before considering a better live target. */
  focusLockUntil?: number;
  /** Shared tactical observations; movement does not rescan all enemies per ship. */
  enemyCentre?: Vec3;
  engagementRange?: number;
  engagementMode?: 'approach' | 'hold';
  decisionTimer: number;
  arrived: boolean;
  startPoints: number;
  /** Comms cooldowns to avoid spam. */
  commsCooldown: number;
  /** Coordination penalty (Reaper command vulnerability). */
  coordinationPenalty: number;
  /**
   * Whether the fleet has joined the battle: one of its warships has fired on a ship or been hit, or its line has
   * reached its station. Until then a conventional fleet advances as one formation (ai.ts, `openingSlot`).
   */
  opened?: boolean;
  /** When it did (battle seconds). */
  openedAt?: number;
  /** Whether one of the fleet's warships has been hit: such a fleet does not hold its fire for a volley. */
  underFire?: boolean;
  /** While the fleet comes on as one formation beyond its guns: the sprint its anchor and every hull in formation share (1: none). */
  approachSprint?: number;
  /** Shared sublight approach speed, independent of the tactical sprint. */
  travelSpeed?: number;
  /** How fast the fleet's anchor moved along its heading in the last decision (units a second): a hull in formation aims that far ahead of its place. */
  advanceSpeed?: number;
}

// -------------------------------------------------------------------- Events

export type BattleEvent =
  | { t: number; type: 'nova_burst'; fleetId: string; shipId: string; targetId: string; pos: Vec3; radius: number; caught: number; destroyed: number; friendly: number }
  | { t: number; type: 'surface_impact'; shipId: string; pos: Vec3; strength: number }
  | { t: number; type: 'battle_start'; name: string }
  | { t: number; type: 'ship_deployed'; shipId: string; classId: string; faction: FactionId; side: Side; name: string }
  | { t: number; type: 'fleet_arrived'; fleetId: string }
  /** A penetrator's warhead went off inside `targetId`, which the round had reached. `pos` is the hull's centre, `entry` where the round struck. */
  | { t: number; type: 'hades_detonation'; shipId: string; targetId: string; weaponId: string; internalDamage: number; payloadDamage: number; pos: Vec3; entry?: Vec3 }
  /** A round with a blast went off at `pos`: `caught` enemy hulls besides the one struck were inside `radius`, `destroyed` of them were destroyed. */
  | { t: number; type: 'blast'; shipId: string; weaponId: string; pos: Vec3; radius: number; caught: number; destroyed: number }
  | { t: number; type: 'primary_volley_issued'; fleetId: string; side: Side }
  | { t: number; type: 'weapon_fired'; shipId: string; weaponId: string; targetId: string; weaponIndex: number; kind: string }
  | { t: number; type: 'projectile_impact'; shipId: string; targetId: string; damage: number; damageType: DamageType; barrierDamage: number; hullDamage: number; pos: Vec3; glancing?: boolean; weaponId?: string;
      /** Fixed launch point of a spent main round. Its shooter can have moved since firing. */
      trailOrigin?: Vec3;
      /** Immediate post-impact state. A worker frame may contain later hits on the same ship. */
      barriersAfter?: number; barriersCollapsed?: boolean;
      /** Reserved HADES yield. Internal damage is present only for a confirmed detonation and is included in hullDamage. */
      payloadDamage?: number; internalDamage?: number;
      /** A piercing round's strike: how many hulls it had already gone through (0 for the first it met). */ through?: number }
  | { t: number; type: 'barrier_damaged'; shipId: string; remaining: number }
  | { t: number; type: 'barriers_down'; shipId: string;
      /** A projectile_impact already carries this rupture. Other sources include a contact directly. */
      located?: true; pos?: Vec3; from?: Vec3; damage?: number }
  | { t: number; type: 'subsystem_disabled'; shipId: string; subsystem: keyof Subsystems; level: number }
  | { t: number; type: 'ship_destroyed'; shipId: string; killerId?: string; installation?: import('./homeGuard').GroundUnit | 'aurora'; classId: string; faction: FactionId; side: Side; name: string; pos: Vec3; role: ShipRole }
  | { t: number; type: 'missile_intercepted'; missileId: number; interceptorId: string; pos: Vec3 }
  | { t: number; type: 'fighters_launched'; carrierId: string; count: number }
  | { t: number; type: 'ammunition_depleted'; shipId: string; weaponId: string }
  | { t: number; type: 'fighter_rearmed'; shipId: string; carrierId: string }
  | { t: number; type: 'fleet_withdraw'; fleetId: string; side: Side }
  | { t: number; type: 'ship_withdrawing'; shipId: string }
  | { t: number; type: 'ftl_leave'; fleetId: string; side: Side; faction: FactionId; shipIds: string[];
      direction: Vec3; wakes: { pos: Vec3; lengthKm: number }[] }
  | { t: number; type: 'reinforcement_arrival'; fleetId: string; side: Side }
  | { t: number; type: 'normandy_jump'; shipId: string; side: Side; origin: Vec3; direction: Vec3; lengthKm: number }
  | { t: number; type: 'ftl_arrival'; fleetId: string; side: Side; shipIds: string[]; origin: Vec3; delta: Vec3 }
  | { t: number; type: 'order_issued'; fleetId: string; order: string }
  /** A move made by a side's own commander: see command.ts. */
  | { t: number; type: 'manoeuvre'; fleetId: string; side: Side; kind: 'flank' | 'turn_in' | 'reserve' | 'commit' | 'regroup' | 'return' | 'arrival' | 'stand' | 'sortie' }
  | { t: number; type: 'comms'; faction: FactionId; side: Side; text: string }
  | { t: number; type: 'objective_completed'; side: Side; text: string }
  | { t: number; type: 'battle_end'; winner: Side | 'draw'; reason: string };

export interface SideSummary {
  side: Side;
  factions: FactionId[];
  deployed: number;
  destroyed: number;
  survivors: number;
  capitalDeployed: number;
  capitalLost: number;
  reaperCapitalLost: number;
  reaperDestroyersLost: number;
  damageDealt: number;
  damageTaken: number;
  shotsFired: number;
  hits: number;
  pointsDeployed: number;
  pointsLost: number;
  survivalPercent: number;
  /** Damage dealt per point of fleet value lost. */
  tacticalEffectiveness: number;
  lossesByClass: Record<string, { deployed: number; lost: number; name: string }>;
}

export interface BattleResult {
  solDefence?: import('./apexObjectives').SolDefence;
  configId: string;
  scenarioId: string;
  rulesId: string;
  rulesName: string;
  seed: number;
  duration: number;
  winner: Side | 'draw';
  reason: string;
  perspectiveSide: Side;
  outcome: 'victory' | 'defeat' | 'draw';
  sides: Record<Side, SideSummary>;
  eventCount: number;
  objectiveCompleted: boolean;
}
