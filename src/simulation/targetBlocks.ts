import type { Vec3 } from '@/core/vec3';
import type { ShipState } from './types';

// Consecutive ships often share a formation slot neighbourhood. Keep the
// original order for ties, promotion of the first reachable ship and locks.
// Each entry is [min x,y,z, max x,y,z] for up to 32 enemies.
export const TARGET_BLOCK = 32;
export class TargetBlocks {
  private boxes = new Float64Array(0);
  private threat = new Float64Array(0);
  private roles = new Uint8Array(0);

  /** Build only for large sides. Fill the caller's exact XYZ positions while
   * each hull is already in cache. The supplied buffer must fit the roster. */
  refresh(ships: readonly ShipState[], packed?: Float64Array): void {
    const n = Math.ceil(ships.length / TARGET_BLOCK);
    if (this.roles.length < n) {
      this.roles = new Uint8Array(n + 8);
      this.threat = new Float64Array(this.roles.length);
      this.boxes = new Float64Array(this.roles.length * 6);
    }
    const boxes = this.boxes;
    for (let k = 0; k < n; ++k) {
      const start = k * TARGET_BLOCK, stop = Math.min(start + TARGET_BLOCK, ships.length);
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      let roles = 0, points = 0;
      for (let i = start; i < stop; ++i) {
        const ship = ships[i], p = ship.pos;
        if (packed) {
          const offset = 3 * i;
          packed[offset] = p.x; packed[offset + 1] = p.y; packed[offset + 2] = p.z;
        }
        x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); z0 = Math.min(z0, p.z);
        x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); z1 = Math.max(z1, p.z);
        points = Math.max(points, ship.pointValue);
        roles |= ship.role === 'fighter' ? 1 : 2;
      }
      const j = k * 6;
      boxes[j] = x0; boxes[j + 1] = y0; boxes[j + 2] = z0;
      boxes[j + 3] = x1; boxes[j + 4] = y1; boxes[j + 5] = z1;
      this.roles[k] = roles;
      this.threat[k] = Math.log2(1 + points) / 12;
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

  /** Current roles are fixed during the scan. A loss can only leave an
   * unnecessary positive here until the following refresh. */
  hasNonFighter(first: number): boolean {
    return (this.roles[first / TARGET_BLOCK] & 2) !== 0;
  }

  /** Point values are fixed during the ship pass. Damage, changing
   * barriers and attacker loads are never cached in these bounds. */
  maxThreat(first: number): number {
    return this.threat[first / TARGET_BLOCK];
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
