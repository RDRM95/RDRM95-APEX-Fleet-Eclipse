import { isMassEffectFaction } from '@/data/types';
import type { EffectiveWeapon } from '@/timelines/rules';
import type { ShipState } from './types';

// Only the line ships' conventional batteries participate. Special AU rounds,
// fighter strafing, defensive mounts and crossover matchups retain their own tuning.
const fleetBatteries = new Set([
  'alliance_dn_main', 'alliance_cruiser_main', 'alliance_broadside', 'alliance_dorsal_turret',
  'cerberus_cruiser_main', 'cerberus_rapid_battery',
  'turian_dn_main', 'turian_cruiser_main', 'asari_dn_main', 'asari_cruiser_main',
  'salarian_dn_main', 'salarian_cruiser_main', 'ascension_main',
  'geth_dn_main', 'geth_cruiser_main', 'quarian_heavy_main',
]);

export function fleetMassSolution(shooter: ShipState, target: ShipState, weapon: EffectiveWeapon): boolean {
  return weapon.kind === 'mass_accelerator' && !weapon.antiSmall && fleetBatteries.has(weapon.id)
    && shooter.role !== 'fighter' && shooter.role !== 'frigate'
    && target.role !== 'fighter' && target.role !== 'frigate'
    && isMassEffectFaction(shooter.faction) && isMassEffectFaction(target.faction);
}

/** A failed roll usually skims the barrier. Retain the original random draw
 * and a real, unguided trajectory that can encounter another hull. */
export function massMissRadius(shooter: ShipState, target: ShipState, weapon: EffectiveWeapon, draw: number): number {
  return fleetMassSolution(shooter, target, weapon)
    ? target.radiusKm * (1.19 + .59 * draw * draw) + .01
    : target.radiusKm * (1.6 + draw * 3) + .05;
}

/** A head-on fleet approach is easier for the game crew to follow than a
 * crossing one. Keep a residual penalty for closure. One check at release,
 * without retargeting in flight or additional searches through the fleet. */
export function apparentMotion(shooter: ShipState, target: ShipState, speed: number): number {
  if (speed <= 0) return 0;
  const x = target.pos.x - shooter.pos.x, y = target.pos.y - shooter.pos.y, z = target.pos.z - shooter.pos.z;
  const spanSq = x*x + y*y + z*z;
  if (spanSq < 1e-9) return speed;
  const drift = x*(target.vel.x - shooter.vel.x) + y*(target.vel.y - shooter.vel.y) + z*(target.vel.z - shooter.vel.z);
  const axialShare = Math.min(1, drift*drift / (spanSq * speed*speed));
  return speed * (1 - .5 * axialShare);
}
