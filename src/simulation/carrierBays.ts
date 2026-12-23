import { add, rotateY, scale, v3, type Vec3 } from '@/core/vec3';
import type { ShipState } from './types';

/**
 * Where a carrier's fighters leave it and come back to it: the mouths of its bays, as its model has them.
 *
 * Fighters used to appear four abreast in the space ahead of their carrier's bow and, to rearm, flew to its
 * centre. They now leave by a bay and return to one. A bay is a point on the hull in the hull's own frame, in
 * shares of its length (x to starboard, y up, z ahead), and the way a craft leaving it is thrown.
 */
export interface Bay { at: Vec3; out: Vec3 }

const pair = (x: number, y: number, z: number, ox: number, oy: number, oz: number): Bay[] => {
  const n = Math.hypot(ox, oy, oz);
  return [1, -1].map((side) => ({ at: v3(side * x, y, z), out: v3((side * ox) / n, oy / n, oz / n) }));
};

const BAYS: Record<string, Bay[]> = {
  // The Alliance carrier launches down its two prongs, either side of the open channel.
  alliance_carrier: pair(0.11, -0.01, 0.4, 0.05, 0, 1),
  // The Praetor's flight decks stand either side of its beam; their mouths are at their forward ends.
  turian_praetor: pair(0.085, -0.004, 0.19, 0.12, 0, 1),
  // The UNSC's carriers (18 Dec 2026): at the lit hangar mouths their models draw.
  unsc_epoch: pair(0.065, -0.055, 0.08, 0.6, -0.2, 0.75),
  unsc_orion: pair(0.09, -0.027, 0.082, 0.6, -0.2, 0.75),
  // The Covenant's carriers (18 Dec 2026).
  covenant_ruma: pair(0.16, 0.005, -0.2, 1, 0, 0.35),
  covenant_cso: pair(0.08, -0.019, -0.2, 0.6, -0.3, 0.75),
};
/** Any other ship that carries fighters: a bay low on either flank, a little forward of amidships, thrown out and ahead. */
const FLANK = pair(0.06, -0.04, 0.08, 0.5, -0.25, 0.85);

export function baysOf(classId: string): readonly Bay[] {
  return BAYS[classId] ?? FLANK;
}

/** A bay's mouth and the way out of it, in the battle's space, for a carrier where it is now. */
export function bayInBattle(carrier: Pick<ShipState, 'pos' | 'heading' | 'lengthKm' | 'classId'>, index: number): { at: Vec3; out: Vec3 } {
  const bays = baysOf(carrier.classId), bay = bays[((index % bays.length) + bays.length) % bays.length];
  const bearing = Math.atan2(carrier.heading.x, carrier.heading.z);
  return { at: add(carrier.pos, rotateY(scale(bay.at, carrier.lengthKm), bearing)), out: rotateY(bay.out, bearing) };
}

/** The bay a fighter uses: the one on the side of the wing its place in the wing is on. */
export function bayOfFighter(fighter: Pick<ShipState, 'slot'>): number {
  return fighter.slot.x >= 0 ? 0 : 1;
}
