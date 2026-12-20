import type { Vec3 } from '@/core/vec3';
import type { ShipState } from './types';

// Consecutive ships often share a formation slot neighbourhood. Keep the
// original order for ties, promotion of the first reachable ship and locks.
// Each entry is [min x,y,z, max x,y,z] for up to 32 enemies.
export const TARGET_BLOCK = 32;
export class TargetBlocks {
  private boxes = new Float64Array(0);
  private roles = new Uint8Array(0);

  /** Build only for large sides. Reuse buffers, including between launches. */
  refresh(ships: readonly ShipState[]): void {
    const n = Math.ceil(ships.length / TARGET_BLOCK);
    if (this.roles.length < n) {
      this.roles = new Uint8Array(n + 8);
      this.boxes = new Float64Array(this.roles.length * 6);
    }
    const boxes = this.boxes;
    for (let k = 0; k < n; ++k) {
      const start = k * TARGET_BLOCK, stop = Math.min(start + TARGET_BLOCK, ships.length);
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      let roles = 0;
      for (let i = start; i < stop; ++i) {
        const ship = ships[i], p = ship.pos;
        x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); z0 = Math.min(z0, p.z);
        x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); z1 = Math.max(z1, p.z);
        roles |= ship.role === 'fighter' ? 1 : 2;
      }
      const j = k * 6;
      boxes[j] = x0; boxes[j + 1] = y0; boxes[j + 2] = z0;
      boxes[j + 3] = x1; boxes[j + 4] = y1; boxes[j + 5] = z1;
      this.roles[k] = roles;
    }
  }

  /** Expand after each move. The old location can safely remain inside
   * until the next tick. Hull losses likewise only loosen the bounds. */
  include(i: number, p: Vec3): void {
    const j = Math.floor(i / TARGET_BLOCK) * 6, boxes = this.boxes;
    if (p.x < boxes[j]) boxes[j] = p.x;
    if (p.y < boxes[j + 1]) boxes[j + 1] = p.y;
    if (p.z < boxes[j + 2]) boxes[j + 2] = p.z;
    if (p.x > boxes[j + 3]) boxes[j + 3] = p.x;
    if (p.y > boxes[j + 4]) boxes[j + 4] = p.y;
    if (p.z > boxes[j + 5]) boxes[j + 5] = p.z;
  }

  /** Lower bound with the same distance rounding as an individual ship. */
  distance(first: number, p: Vec3, fightersOnly: boolean): number {
    const k = first / TARGET_BLOCK;
    if (fightersOnly && !(this.roles[k] & 1)) return Infinity;
    const j = k * 6, b = this.boxes;
    const dx = Math.max(0, b[j] - p.x, p.x - b[j + 3]);
    const dy = Math.max(0, b[j + 1] - p.y, p.y - b[j + 4]);
    const dz = Math.max(0, b[j + 2] - p.z, p.z - b[j + 5]);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
}
