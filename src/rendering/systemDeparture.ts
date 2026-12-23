import { Vector3 } from 'three';
import type { BattleEvent } from '@/simulation/types';
import { KM } from './geometry';

/** A strategic departure can arrive at the renderer after the hulls
 * are gone. Use the positions from the last live tick and the regular
 * instanced FTL pass, including its flash limit and quality budget. */
export function departureTrails(e: Extract<BattleEvent, { type: 'ftl_leave' }>, capacity: number) {
  const axis = new Vector3().copy(e.direction).normalize();
  const count = Math.min(e.wakes.length, capacity);
  if (!count || !axis.lengthSq()) return [];
  return Array.from({ length: count }, (_, i) => {
    const wake = e.wakes[Math.floor(i * e.wakes.length / count)];
    const size = Math.max(.6, wake.lengthKm * KM);
    const stagger = (i * .61803398875) % 1;
    return { axis, origin: new Vector3().copy(wake.pos).multiplyScalar(KM),
      size, start: e.t + stagger * .035, phase: -1, reach: -size * (24 + 8 * stagger) };
  });
}
