import type { ShipRole } from '@/data/types';
import { isReaperStream } from '@/data/weapons';
import type { EffectiveWeapon } from '@/timelines/rules';
import type { BattleConfig } from './types';

/** Set once on deployment. Leave close defence, missiles and small craft
 * at their own contact distances. Range does not increase projectile speed. */
export function engagementMultiplier(range: BattleConfig['engagementRange'], role: ShipRole,
  weapon: Pick<EffectiveWeapon, 'antiCapital' | 'id' | 'kind'>): number {
  if (role === 'fighter' || (range !== 'extended' && range !== 'deep')) return 1;
  if (!(isReaperStream(weapon.id) || weapon.kind === 'thanix' ||
      (weapon.kind === 'mass_accelerator' && weapon.antiCapital))) return 1;
  return range === 'deep' ? 1.5 : 1.25;
}

/**
 * Fire control for an orbital grid. A platform holds still, knows where every
 * other platform is and shares one plot with them, so its guns are worth
 * firing at distances a ship under way would not try. Only fixed defences in
 * a battle that asked for the grid: every other emplacement is as it was.
 * Rounds fly faster in the same proportion, so a longer shot is not a later one.
 */
export interface PostOptics { range: number; speed: number; accuracy: number; sensors: number }
const PLAIN: PostOptics = { range: 1, speed: 1, accuracy: 0, sensors: 1 };
export const GRID_SENSORS = 1.7;
export function gridOptics(weapon?: Pick<EffectiveWeapon, 'antiCapital' | 'kind'>): PostOptics {
  if (!weapon) return { ...PLAIN, sensors: GRID_SENSORS };
  if (weapon.kind === 'gardian') return { ...PLAIN, range: 1.35 };
  if (weapon.kind === 'missile' || weapon.kind === 'disruptor_torpedo') return { ...PLAIN, range: 1.45, speed: 1.45 };
  return weapon.antiCapital ? { ...PLAIN, range: 1.65, speed: 1.65, accuracy: .06 } : PLAIN;
}
