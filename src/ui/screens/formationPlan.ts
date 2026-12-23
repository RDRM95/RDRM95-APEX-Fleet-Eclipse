import type { Vec3 } from '@/core/vec3';
import { assignSlots, fleetSlotSeed, type SlotShip } from '@/simulation/formations';
import type { FormationSpacing, FormationType } from '@/simulation/types';

/** A read-only preview uses the deployed roster and the simulation's station
 * solver. Neither the combat RNG nor live flight orders enter this path. */
export interface PlanRequest {
  revision: number;
  seed: number;
  groups: {
    fleetId: string;
    formation: FormationType;
    spacing: FormationSpacing;
    ships: SlotShip[];
  }[];
}

export function previewStations(request: PlanRequest) {
  const slots = new Map<string, Vec3>();
  for (const { fleetId, ships, formation, spacing } of request.groups) {
    const targets = assignSlots(ships, formation, fleetSlotSeed(request.seed, fleetId), spacing);
    for (const [id, target] of targets) slots.set(id, target);
  }
  return { revision: request.revision, slots };
}
