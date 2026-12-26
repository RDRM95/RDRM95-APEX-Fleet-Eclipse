import { addScaled, dot, type Vec3 } from '@/core/vec3';
import type { AiContext } from './ai';
import { BATTLESPACE_SCALE as S } from './constants';
import type { FleetState, ShipState } from './types';

// These weights and the convoy gap are simulation choices. The Codex identifies
// each class's role, without specifying numerical preferences or formations.
export const canonHarvest = (ctx: AiContext): boolean =>
  ctx.rules.id === 'canon_me3' || ctx.rules.id === 'strict_lore';

export const harvestAuxiliary = (ship: Pick<ShipState, 'classId'>): boolean =>
  ship.classId === 'reaper_processor' || ship.classId === 'reaper_transport';

/** Use the normal candidate pass, including its range, lock and saturation rules.
 * A destroyer can see what a cruiser is chasing by ID, without scanning its allies. */
export function harvestPreference(ctx: AiContext, ship: ShipState, target: ShipState): number {
  if (ship.role === 'reaper_capital') {
    if (target.role === 'dreadnought' || target.classId.includes('platform')) return 3;
    return 1;
  }
  if (ship.classId === 'reaper_oculus') return target.role === 'fighter' ? 3 : 1;
  if (ship.classId !== 'reaper_destroyer') return 1;

  if (target.role !== 'cruiser' && target.role !== 'frigate') return 0.55;
  const protectedShip = target.targetId && ctx.getShip(target.targetId);
  if (protectedShip && protectedShip.side === ship.side && protectedShip.alive && !protectedShip.escaped &&
      (protectedShip.role === 'reaper_capital' || harvestAuxiliary(protectedShip))) return 4;
  return 2;
}

export const CONVOY_GAP = 10 * S;

/** A separately deployed convoy (e.g. Harvest Convoy) follows the escort's
 * progress on its own lane. Its hulls keep their individual slots behind this
 * line. If all escorts are gone it stops, instead of attacking on its own. */
export function convoyLine(ctx: AiContext, fleet: FleetState): Vec3 | undefined {
  const origin = dot(fleet.anchor, fleet.heading);
  let advance = 0, count = 0;
  for (const escort of ctx.alliesOf(fleet.spec.side)) {
    if (!escort.alive || escort.escaped || escort.faction !== 'reaper' ||
        escort.role === 'fighter' || harvestAuxiliary(escort)) continue;
    advance += dot(escort.pos, fleet.heading) - origin;
    count++;
  }
  return count && advance > 0 ? addScaled(fleet.anchor, fleet.heading, advance / count) : undefined;
}
