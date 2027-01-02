import type { Rng } from '@/core/rng';
import { BARRIER_EFFICIENCY } from '@/data/weapons';
import { isMassEffectFaction } from '@/data/types';
import type { EffectiveWeapon } from '@/timelines/rules';
import type { ShipState, Subsystems } from './types';
import { apparentMotion, fleetMassSolution } from './massSolution';

export interface DamageOutcome {
  /** Damage absorbed by kinetic barriers. */
  barrierDamage: number;
  /** Damage that reached the hull after armour. */
  hullDamage: number;
  /** Barriers reached zero on this hit. */
  barriersCollapsed: boolean;
  /** Subsystem knocked down (if any). */
  subsystem?: { name: keyof Subsystems; level: number };
  destroyed: boolean;
  /** Yield reserved for the internal stage even when the round fails to enter. */
  payloadDamage?: number;
  heroGraze?: boolean;
  internalDetonated?: boolean;
  internalWarheadDamage?: number;
}

/** Share of a hit that reaches the hull however thick the armour. */
export const ARMOUR_FLOOR = 0.15;

/** The flat amount armour takes off one hit of this weapon, before the floor. */
export function armourReduction(armour: number, weapon: Pick<EffectiveWeapon, 'armourBypass' | 'penetration'>): number {
  return Math.max(0, armour * (1 - weapon.armourBypass) * Math.max(0, 1.2 - weapon.penetration));
}

/** What is left of `amount` after armour has taken `reduction` off it: never less than ARMOUR_FLOOR of it. */
export function throughArmour(amount: number, reduction: number): number {
  return Math.min(amount, Math.max(amount * ARMOUR_FLOOR, amount - reduction));
}

/** The hull Normandy keeps while she has a fleet around her. Alone, she can be lost like any ship. */
export const NORMANDY_FLOOR = 0.4;

/**
 * Resolve a quantity of incoming damage against a ship.
 *
 * Kinetic barriers absorb a damage-type dependent fraction of each hit until
 * their capacity is exhausted. Both ordinary slugs and Reaper metal streams
 * drain the field before reaching the hull, even though a stream is drawn
 * continuously. Lasers bypass the field. Armour then reduces what passes
 * through by a flat amount scaled by the weapon's penetration, and ablates
 * slowly. The remainder strikes the hull and may disable a subsystem.
 */
export function applyDamage(target: ShipState, raw: number, weapon: EffectiveWeapon, rng: Rng, now: number, covered = false): DamageOutcome {
  const out: DamageOutcome = { barrierDamage: 0, hullDamage: 0, barriersCollapsed: false, destroyed: false };
  if (!target.alive || raw <= 0) return out;
  target.lastHitAt = now;

  let amount = raw;
  // A warhead that overloads barriers goes off against one that is up: all of it is stopped there, and the barrier
  // loses several times what it stopped.
  const overload = weapon.barrierOverload && weapon.barrierOverload > 0 ? weapon.barrierOverload : 0;
  const eff = overload ? 1 : BARRIER_EFFICIENCY[weapon.damageType] * weapon.barrierEfficiencyMultiplier;
  if (target.barriers > 0 && eff > 0) {
    const cost = overload || 1;
    const absorbed = Math.min(target.barriers / cost, amount * eff);
    target.barriers -= absorbed * cost;
    amount -= absorbed;
    // What the barrier lost, which for an overloading warhead is more than the strike it stopped.
    out.barrierDamage = absorbed * cost;
    if (target.barriers <= 0.01) {
      target.barriers = 0;
      out.barriersCollapsed = true;
    }
  }
  if (amount <= 0) return out;

  let hullDamage = throughArmour(amount, armourReduction(target.armour, weapon));
  // A deployed squad screen shelters the team from direct fire. Blasts
  // still reach around it and a walker's feet crush the entire position.
  if (target.squadStatus === 'cover' && weapon.damageType !== 'warhead') hullDamage *= .6;
  return applyHullLoss(target, hullDamage, out, rng, now, covered);
}

/** A NOVA pulse clears the current shields and hull in one game event. Share the
 * normal Normandy floor, hit statistics and death handling without overkill points. */
export function applyNovaDamage(target: ShipState, rng: Rng, now: number, covered: boolean): DamageOutcome {
  const out = { barrierDamage: target.barriers, hullDamage: 0, barriersCollapsed: target.barriers > 0, destroyed: false };
  target.lastHitAt = now;
  target.barriers = 0;
  return applyHullLoss(target, target.hull, out, rng, now, covered);
}

function applyHullLoss(target: ShipState, hullDamage: number, out: DamageOutcome, rng: Rng, now: number, covered: boolean): DamageOutcome {
  // A close shave still spends the actual barrier and leaves a real scar.
  // Clamp before ablation, scoring and death. Never heal an almost-lost ship.
  // She is battered, never a burning wreck still flying: the cover holds at NORMANDY_FLOOR.
  if (covered && target.isNormandy) {
    const limit = Math.max(0, Math.min(target.maxHull * .065, (target.hull - target.maxHull * NORMANDY_FLOOR) * .2, target.hull - 1));
    if (hullDamage > limit) { hullDamage = limit; out.heroGraze = true; }
  }
  // Ablation: armour wears down under sustained fire.
  target.armour = Math.max(0, target.armour - hullDamage * 0.002);

  target.hull -= hullDamage;
  out.hullDamage = hullDamage;
  target.stats.damageTaken += hullDamage;

  // Subsystem damage: proportional to how large the hit was relative to the hull.
  const severity = hullDamage / target.maxHull;
  if (severity > 0.03 && rng.chance(Math.min(0.6, severity * 4))) {
    const which = rng.pick(['engines', 'weapons', 'sensors'] as const);
    const drop = Math.min(0.5, severity * 3);
    target.subsystems[which] = Math.max(0.1, target.subsystems[which] - drop);
    out.subsystem = { name: which, level: target.subsystems[which] };
  }

  if (target.hull <= 0) {
    target.hull = 0;
    target.alive = false;
    target.destroyedAt = now;
    out.destroyed = true;
  }
  return out;
}

/** A HADES penetrator must first reach the hull. Its reserved warhead then
 * detonates inside, bypassing the exterior barrier/armour. Both stages share
 * the existing shot budget; this is not an extra arbitrary damage multiplier.
 */
export function applyProjectileDamage(target: ShipState, raw: number, weapon: EffectiveWeapon, rng: Rng, now: number, covered = false): DamageOutcome {
  const fraction = weapon.kind === 'mass_accelerator' ? Math.max(0, Math.min(0.8, weapon.internalWarheadFraction ?? 0)) : 0;
  if (fraction === 0) return applyDamage(target, raw, weapon, rng, now, covered);
  const kinetic = applyDamage(target, raw * (1 - fraction), weapon, rng, now, covered);
  kinetic.payloadDamage = raw * fraction;
  if (kinetic.hullDamage <= 0) return kinetic;
  // A glancing strike cannot seed a second detonation inside the ship.
  if (covered && target.isNormandy) { kinetic.heroGraze = true; return kinetic; }
  const internal = applyDamage(target, kinetic.payloadDamage, { ...weapon, damageType: 'warhead', armourBypass: 1, barrierEfficiencyMultiplier: 0 }, rng, now);
  return {
    hullDamage: kinetic.hullDamage + internal.hullDamage,
    barrierDamage: kinetic.barrierDamage,
    barriersCollapsed: kinetic.barriersCollapsed,
    destroyed: kinetic.destroyed || internal.destroyed,
    subsystem: internal.subsystem ?? kinetic.subsystem,
    payloadDamage: kinetic.payloadDamage,
    internalDetonated: true,
    internalWarheadDamage: internal.hullDamage,
  };
}

function fleetCapital(ship: ShipState): boolean {
  return ship.maxSpeed > 0 && isMassEffectFaction(ship.faction) &&
    (ship.role === 'dreadnought' || ship.role === 'carrier' || ship.role === 'reaper_capital');
}

/**
 * Probability that a shot from `shooter` with `weapon` hits `target` at
 * distance `dist` (km). Combines base accuracy, target profile, range falloff,
 * electronic warfare, crew quality and sensor damage.
 */
export function hitProbability(
  shooter: ShipState,
  target: ShipState,
  weapon: EffectiveWeapon,
  dist: number,
  closingSpeed: number,
  rulesId?: string,
): number {
  const rangeFrac = Math.min(1, dist / weapon.range);
  const tracking = fleetMassSolution(shooter, target, weapon);
  const motion = tracking ? apparentMotion(shooter, target, closingSpeed) : closingSpeed;
  // Ease the last fifth of the curve for conventional fleet salvos. This
  // preserves ordinary engagement ranges and their barrier pressure.
  let falloff = tracking ? 0.45 - 0.5 * Math.max(0, rangeFrac - 0.8) : 0.45;
  // In these two modes, ease up to one fifth of the long-range penalty
  // between steady capitals. Keep the ordinary 60% range used by the AI.
  if ((rulesId === 'prime_apex' || rulesId === 'reaper_hardcore') && rangeFrac > 0.6 &&
      weapon.antiCapital && !weapon.antiSmall &&
      (tracking || weapon.id === 'apex_hyper_ma' || weapon.kind === 'thanix' || weapon.kind === 'reaper_beam') &&
      fleetCapital(shooter) && fleetCapital(target)) {
    // Small formation corrections keep most of the bonus. It fades on a
    // fast approach and disappears entirely for a full sideways dodge.
    const apparent = tracking ? motion : apparentMotion(shooter, target, closingSpeed);
    const steady = Math.max(0, 1 - (apparent / target.maxSpeed) ** 2);
    falloff *= 1 - Math.min(0.2, rangeFrac - 0.6) * steady;
  }
  const rangeFactor = 1 - falloff * rangeFrac * rangeFrac;
  // Target profile: big slow ships are easy to hit; fighters very hard for capital guns.
  let profile: number;
  if (weapon.antiSmall) {
    profile = Math.min(1.3, 0.55 + target.signature * 1.2);
  } else {
    profile = Math.min(1.6, Math.sqrt(target.signature) * 1.05);
    if (target.role === 'fighter') profile *= 0.08;
  }
  const ecm = 1 - target.ecm * 0.6;
  const crew = 0.75 + 0.3 * shooter.crewQuality;
  const sensors = 0.5 + 0.5 * shooter.subsystems.sensors;
  // Fast-moving targets are harder for slow projectiles.
  const relSpeedPenalty =
    weapon.projectileSpeed === Infinity ? 1 : Math.max(0.55, 1 - motion / weapon.projectileSpeed);
  const p = weapon.accuracy * rangeFactor * profile * ecm * crew * sensors * relSpeedPenalty;
  return Math.max(0.01, Math.min(0.98, p));
}
