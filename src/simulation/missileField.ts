import { distance, type Vec3 } from '@/core/vec3';
import type { Missile, Side } from './types';

// Missiles stay put throughout the ship pass. Only appends and interceptions can
// change the set. Partition by side and X before testing full 3D distance.
const WIDTH = 6;
export class MissileField {
  private readonly columns = { A: new Map<number, number[]>(), B: new Map<number, number[]>() };
  private readonly pool: number[][] = [];
  private used = 0;
  private indexed = 0;
  private readonly hits: number[] = [];

  reset(): void {
    this.columns.A.clear();
    this.columns.B.clear();
    this.used = this.indexed = 0;
  }

  /** Borrowed until the next query. Preserve launch order, including exact ties. */
  nearby(missiles: readonly Missile[], side: Side, p: Vec3, range: number): readonly number[] {
    const hits = this.hits;
    hits.length = 0;
    for (; this.indexed < missiles.length; this.indexed++) {
      const m = missiles[this.indexed];
      if (!m.alive) continue;
      const x = Math.floor(m.pos.x / WIDTH);
      const grid = this.columns[m.side];
      let column = grid.get(x);
      if (!column) {
        column = this.pool[this.used++] ??= [];
        column.length = 0;
        grid.set(x, column);
      }
      column.push(this.indexed);
    }
    const grid = this.columns[side === 'A' ? 'B' : 'A'];
    if (!grid.size) return hits;
    const lo = Math.floor((p.x - range - 1e-6) / WIDTH);
    const hi = Math.floor((p.x + range + 1e-6) / WIDTH);
    if (!Number.isSafeInteger(lo) || !Number.isSafeInteger(hi) || hi - lo > 64) {
      for (let i = 0; i < missiles.length; i++) {
        const m = missiles[i];
        if (m.alive && m.side !== side && distance(p, m.pos) <= range) hits.push(i);
      }
      return hits;
    }
    for (let x = lo; x <= hi; x++) {
      const column = grid.get(x);
      if (column) for (let j = 0; j < column.length; j++) {
        const i = column[j], m = missiles[i];
        if (m.alive && distance(p, m.pos) <= range) hits.push(i);
      }
    }
    if (lo !== hi && hits.length > 1) hits.sort((a, b) => a - b);
    return hits;
  }
}
