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
