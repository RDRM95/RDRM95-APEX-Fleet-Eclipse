import { distance, type Vec3 } from '@/core/vec3';
import type { Missile, Side } from './types';

// Missile positions are fixed during the ship pass. Launches append to
// the roster and interceptions only clear alive. Store the immutable XYZ
// next to the original launch index and recheck alive on every match.
const WIDTH = 6;
const STRIDE = 64;
const MASK = STRIDE - 1;
const PLANE = STRIDE * STRIDE;

export class MissileField {
  // Separate X/Z grids per side share a bounded 32 KiB lookup. Wrapping
  // coordinates can add distant candidates, never hide a nearby one.
  private readonly slots = new Uint32Array(2 * PLANE);
  private readonly cells: number[][] = [];
  private used = 0;
  private sides = 0;
  private indexed = 0;
  private readonly hits: number[] = [];

  reset(): void {
    if (this.used) this.slots.fill(0);
    this.sides = this.used = this.indexed = 0;
  }

  /** Borrowed until the next query. Preserve launch order, including exact ties. */
  nearby(missiles: readonly Missile[], side: Side, p: Vec3, range: number): readonly number[] {
    const hits = this.hits;
    hits.length = 0;
    const { cells, slots } = this;
    for (; this.indexed < missiles.length; this.indexed++) {
      const m = missiles[this.indexed];
      if (!m.alive) continue;
      const a = m.side === 'A', q = m.pos;
      this.sides |= a ? 1 : 2;
      const x = Math.floor(q.x / WIDTH), z = Math.floor(q.z / WIDTH);
      const key = (a ? 0 : PLANE) + (x & MASK) * STRIDE + (z & MASK);
      let index = slots[key];
      if (!index) {
        index = slots[key] = ++this.used;
        (cells[index] ??= []).length = 0;
      }
      cells[index].push(q.x, q.y, q.z, this.indexed);
    }
    if (!(this.sides & (side === 'A' ? 2 : 1))) return hits;
    const x0 = Math.floor((p.x - range - 1e-6) / WIDTH), x1 = Math.floor((p.x + range + 1e-6) / WIDTH);
    const z0 = Math.floor((p.z - range - 1e-6) / WIDTH), z1 = Math.floor((p.z + range + 1e-6) / WIDTH);
    // Never visit a wrapped slot twice. Large or non-finite queries use
    // the original ordered scan, also avoiding unbounded cell walks.
    if (!Number.isSafeInteger(x0) || !Number.isSafeInteger(x1) || !Number.isSafeInteger(z0) || !Number.isSafeInteger(z1)
      || x1 - x0 >= STRIDE || z1 - z0 >= STRIDE || (x1 - x0 + 1) * (z1 - z0 + 1) > 64) {
      for (let i = 0; i < missiles.length; i++) {
        const m = missiles[i];
        if (m.alive && m.side !== side && distance(p, m.pos) <= range) hits.push(i);
      }
      return hits;
    }
    const base = side === 'A' ? PLANE : 0;
    for (let x = x0; x <= x1; x++) {
      const slab = base + (x & MASK) * STRIDE;
      for (let z = z0; z <= z1; z++) {
        const list = cells[slots[slab + (z & MASK)]];
        if (!list) continue;
        for (let j = 0; j < list.length; j += 4) {
          const dx = p.x - list[j], dy = p.y - list[j + 1], dz = p.z - list[j + 2];
          if (Math.sqrt(dx * dx + dy * dy + dz * dz) <= range) {
            const i = list[j + 3];
            if (missiles[i].alive) hits.push(i);
          }
        }
      }
    }
    if (hits.length > 1) hits.sort((a, b) => a - b);
    return hits;
  }
}
