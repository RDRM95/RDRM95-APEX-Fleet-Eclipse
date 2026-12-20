import type { Sourced } from '@/core/provenance';

export const MASS_EFFECT_FACTION_IDS = ['alliance', 'turian', 'asari', 'salarian', 'quarian', 'geth', 'cerberus', 'reaper'] as const;
export const CONVERGENCE_FACTION_IDS = ['galactic_empire', 'super_earth', 'starfleet', 'sangheili'] as const;
export type ConvergenceFactionId = (typeof CONVERGENCE_FACTION_IDS)[number];
export const CROSSOVER_FACTION_IDS = ['unsc', 'covenant', 'imperium', 'chaos', 'skynet', ...CONVERGENCE_FACTION_IDS] as const;
export const SANDBOX_FACTION_IDS = ['prothean', 'past_cycle', 'player_civ', 'axiom_guard', 'exile_hegemony', 'terminus_compact'] as const;
export type MassEffectFactionId = (typeof MASS_EFFECT_FACTION_IDS)[number];
export type CrossoverFactionId = (typeof CROSSOVER_FACTION_IDS)[number];
export type SandboxFactionId = (typeof SANDBOX_FACTION_IDS)[number];
export type FactionId = MassEffectFactionId | CrossoverFactionId | SandboxFactionId;

export const isCrossoverFaction = (id: string): id is CrossoverFactionId => (CROSSOVER_FACTION_IDS as readonly string[]).includes(id);
export const isMassEffectFaction = (id: string): id is MassEffectFactionId => (MASS_EFFECT_FACTION_IDS as readonly string[]).includes(id);
export const isSandboxFaction = (id: string): id is SandboxFactionId => (SANDBOX_FACTION_IDS as readonly string[]).includes(id);

export type ShipRole =
  | 'fighter'
  | 'frigate'
  | 'cruiser'
  | 'dreadnought'
  | 'carrier'
  | 'reaper_destroyer'
  | 'reaper_capital';

export type WeaponKind =
  | 'mass_accelerator'
  | 'thanix'
  | 'gardian'
  | 'missile'
  | 'disruptor_torpedo'
  | 'reaper_beam';

export type DamageType = 'kinetic' | 'thanix_stream' | 'laser' | 'warhead' | 'reaper_beam';

/**
 * A weapon whose look and sound belong to its own family, where its kind's would be wrong: another setting's guns
 * are not Mass Effect's, and are neither drawn nor heard as them. The view and the sound engine read this and
 * nothing in the simulation does.
 *
 * - `mac`: a UNSC magnetic accelerator cannon's slug.
 * - `archer`: a UNSC missile from a pod, fired in salvoes.
 * - `plasma_torpedo`: a Covenant guided bolt of plasma.
 * - `energy_projector`: a Covenant ship's heavy beam.
 * - `pulse_laser`: a Covenant point-defence or light anti-ship laser, in pulses.
 * - `plasma_cannon`: a Covenant turret's unguided plasma bolts.
 * - `javelin`: an Alliance Javelin rack's ripple of disruptor torpedoes.
 * - `overload`: a torpedo that brings barriers down and does little to a hull.
 */
export type WeaponSignature = 'mac' | 'archer' | 'plasma_torpedo' | 'energy_projector' | 'pulse_laser' | 'plasma_cannon' | 'javelin' | 'overload';

export interface WeaponDef {
  id: string;
  name: string;
  kind: WeaponKind;
  damageType: DamageType;
  /** Damage per shot (or per second for beams). */
  damage: number;
  /** Seconds between shots / bursts. */
  cooldown: number;
  /** Maximum effective range in km (compressed battlespace). */
  range: number;
  /** Projectile speed km/s; Infinity for hitscan beams. */
  projectileSpeed: number;
  /** Base accuracy 0..1 at optimal range against a cruiser-sized target. */
  accuracy: number;
  /** Penetration factor vs armour (0..1+). */
  penetration: number;
  /** Beam burst duration in seconds (beams only). */
  beamDuration?: number;
  /** For missiles: hull HP of the missile and its speed. */
  missileHp?: number;
  /** Heat units generated per shot (ship heat capacity is 100). */
  heat: number;
  /** Rounds carried per mount; undefined = not ammunition-limited. Fighters rearm at their carrier. */
  magazine?: number;
  /** Point-defence lasers fire in heat-limited bursts: `shots` before a `recovery`-second pause. */
  burst?: { shots: number; recovery: number };
  /**
   * A round that gives up its energy over a volume when it strikes: every enemy hull within `radius` km of the
   * impact takes `damage` at the centre, falling with the square of the distance to nothing at the edge, and loses
   * `armourShred` of its armour at the centre, falling the same way. The hull struck takes the round itself.
   */
  blast?: { radius: number; damage: number; armourShred: number };
  /**
   * What the weapon's warhead is, where that changes how its strike is drawn: a nuclear warhead that goes off
   * against whatever stops it. Presentation only: the simulation's damage is the weapon's `damage` and nothing else.
   */
  warhead?: 'nuclear';
  /**
   * A warhead that goes off against a barrier and overloads it. While the target's barrier is up it stops all of
   * the strike (whatever the damage type would otherwise let through) and loses this many times what it stopped;
   * what is left of the strike once the barrier is down goes on to the hull as usual. Unset: the damage type's own
   * rule.
   */
  barrierOverload?: number;
  /**
   * A round that the hull it strikes does not stop. It carries on along its line and strikes each enemy hull it
   * meets, up to `hulls` of them in all; each after the first takes `keep` of what the one before it took.
   * Through its first hull the round is no longer one dart: it and what it has torn loose go on as a spray about
   * its line, and a hull behind is struck if its plating is within `spread` km of that line.
   */
  pierce?: { hulls: number; keep: number; spread: number };
  /**
   * The share of a kinetic barrier's usual stopping power that it keeps against this weapon (1 when unset). At 0
   * the weapon is not stopped by a barrier at all, and does not wear it down: its whole strike is on the hull.
   */
  barrierFactor?: number;
  /** Its own family's look and sound, where its kind's would be wrong (see WeaponSignature). Unset: its kind's. */
  signature?: WeaponSignature;
  /** Whether this weapon can target fighters/missiles. */
  antiSmall: boolean;
  /** Prefer firing at larger targets. */
  antiCapital: boolean;
  /** Firing arc in degrees relative to the hardpoint facing (360 = turret). */
  arc: number;
  provenance: Sourced<string>;
}

export interface HardpointDef {
  weaponId: string;
  /** Local offset on the hull, in metres along ship axes (x right, y up, z forward). */
  offset: [number, number, number];
  /** Facing direction yaw in degrees (0 = forward). */
  facing: number;
  /** Number of identical mounts represented by this hardpoint. */
  count: number;
}

export interface ShipClassDef {
  id: string;
  name: string;
  /** Short label used for auto-generated vessel names. */
  shortName?: string;
  faction: FactionId;
  role: ShipRole;
  /** Whether this class name/design is canonical or an original fan design. */
  designProvenance: Sourced<string>;
  lengthM: Sourced<number>;
  /** Hull integrity points. */
  hull: Sourced<number>;
  /** Armour thickness (flat per-hit reduction, depletes slowly). */
  armour: Sourced<number>;
  /** Kinetic barrier capacity. */
  barriers: Sourced<number>;
  /** Barrier regeneration per second when not recently hit. */
  barrierRegen: Sourced<number>;
  /** Maximum combat manoeuvring speed km/s (compressed). */
  maxSpeed: Sourced<number>;
  /** Acceleration km/s^2. */
  acceleration: Sourced<number>;
  /** Turn rate degrees/s. */
  turnRate: Sourced<number>;
  /** Sensor range km. */
  sensorRange: Sourced<number>;
  /** Target profile multiplier (1 = cruiser). Larger is easier to hit. */
  signature: number;
  /** Electronic warfare rating 0..1 (reduces enemy accuracy). */
  ecm: number;
  /** Crew/VI effectiveness 0..1.5 */
  crewQuality: number;
  hardpoints: HardpointDef[];
  /** Fighters carried (launched at battle start / on order). */
  fighterComplement?: { classId: string; count: number };
  /** Point value for scenario balancing and comparison metrics. */
  pointValue: number;
  description: string;
}
