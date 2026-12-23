import type { Vec3 } from '@/core/vec3';
import type { ShipState, Side } from './types';

/**
 * One side's X/Z grid. Store original ship indices, not objects or references
 * into last tick's roster. Most formations fit in a small rectangular array.
 * A widely separated fleet instead gets one map entry per occupied cell.
 */
export class FleetGrid {
  members = new Uint32Array(0);
  next = new Uint32Array(0);
  count = 0;
  minX = Infinity; minY = Infinity; minZ = Infinity;
  maxX = -Infinity; maxY = -Infinity; maxZ = -Infinity;
  x0 = 0; x1 = 0; z0 = 0; z1 = 0;
  private stride = 0;
  private heads = new Uint32Array(0);
  private sparse?: Map<number, Map<number, number>>;

  clear(capacity: number): void {
    if (this.next.length < capacity) {
      const length = Math.min(0xffff_ffff, Math.ceil(capacity * 1.25));
      this.members = new Uint32Array(length);
      this.next = new Uint32Array(length);
    }
    this.count = 0;
    this.minX = this.minY = this.minZ = Infinity;
    this.maxX = this.maxY = this.maxZ = -Infinity;
  }

  add(i: number, p: Vec3): void {
    this.members[this.count++] = i;
    if (p.x < this.minX) this.minX = p.x;
    if (p.x > this.maxX) this.maxX = p.x;
    if (p.y < this.minY) this.minY = p.y;
    if (p.y > this.maxY) this.maxY = p.y;
    if (p.z < this.minZ) this.minZ = p.z;
    if (p.z > this.maxZ) this.maxZ = p.z;
  }

  /** Optional packed axes contain the same snapshot as the ship list. */
  build(ships: readonly ShipState[], size: number, snapX?: Float64Array, snapZ?: Float64Array): void {
    this.x0 = Math.floor(this.minX / size); this.x1 = Math.floor(this.maxX / size);
    this.z0 = Math.floor(this.minZ / size); this.z1 = Math.floor(this.maxZ / size);
    this.sparse = undefined;
    if (!this.count) return;
    const stride = this.stride = this.z1 - this.z0 + 1;
    const area = (this.x1 - this.x0 + 1) * stride;
    // Only compact offsets index the array. Never truncate world coordinates
    // into a 32-bit key or allocate storage proportional to empty space.
    if (!Number.isSafeInteger(area) || area > Math.max(1024, this.count * 16) || area > 4_194_304) {
      const rows = this.sparse = new Map<number, Map<number, number>>();
      for (let j = this.count - 1; j >= 0; j--) {
        const i = this.members[j], p = ships[i].pos;
        const x = Math.floor(p.x / size), z = Math.floor(p.z / size);
        let row = rows.get(x);
        if (!row) rows.set(x, row = new Map());
        this.next[i] = row.get(z) ?? 0;
        row.set(z, i + 1);
      }
      return;
    }
    if (this.heads.length < area) this.heads = new Uint32Array(Math.ceil(area * 1.25));
    else this.heads.fill(0, 0, area);
    // Reverse insertion keeps each cell in original ship order. The stored
    // head and next links are one-based so zero-initialised storage represents empty cells.
    const heads = this.heads, next = this.next;
    if (snapX && snapZ) {
      // Target acquisition has already snapped each axis. Reading those
      // contiguous numbers avoids a second pass through cold ship objects.
      for (let j = this.count - 1; j >= 0; j--) {
        const i = this.members[j];
        const key = (Math.floor(snapX[i] / size) - this.x0) * stride + (Math.floor(snapZ[i] / size) - this.z0);
        next[i] = heads[key];
        heads[key] = i + 1;
      }
      return;
    }
    for (let j = this.count - 1; j >= 0; j--) {
      const i = this.members[j], p = ships[i].pos;
      const key = (Math.floor(p.x / size) - this.x0) * stride + (Math.floor(p.z / size) - this.z0);
      next[i] = heads[key];
      heads[key] = i + 1;
    }
  }

  /** Queried coordinates must already be clipped to this grid's bounds. */
  first(x: number, z: number): number {
    if (this.sparse) return (this.sparse.get(x)?.get(z) ?? 0) - 1;
    return this.heads[(x - this.x0) * this.stride + (z - this.z0)] - 1;
  }
}

/**
 * Collision snapshot taken after movement. Expand by the largest enemy hit
 * radius, including the fighter allowance. Leave exact geometry to the caller.
 */
export class ProjectileBroadphase {
  private readonly grids = { A: new FleetGrid(), B: new FleetGrid() };
  private readonly maximumRadius = { A: 0, B: 0 };
  private cellSize = 2;
  candidateChecks = 0;

  constructor(private ships: readonly ShipState[]) {
    this.refresh(ships);
  }

  refresh(ships: readonly ShipState[]): this {
    this.ships = ships;
    this.candidateChecks = 0;
    const { A, B } = this.grids;
    A.clear(ships.length); B.clear(ships.length);
    let a = 0, b = 0;
    for (let i = 0; i < ships.length; i++) {
      const ship = ships[i];
      if (!ship.alive || ship.escaped) continue;
      const radius = ship.radiusKm * (ship.role === 'fighter' ? 2.5 : 1);
      if (ship.side === 'A') { A.add(i, ship.pos); a = Math.max(a, radius); }
      else { B.add(i, ship.pos); b = Math.max(b, radius); }
    }
    this.maximumRadius.A = a; this.maximumRadius.B = b;
    this.cellSize = Math.max(2, Math.max(a, b) * 2.5);
    A.build(ships, this.cellSize); B.build(ships, this.cellSize);
    return this;
  }

  forSegment(side: Side, from: Vec3, to: Vec3, visit: (ship: ShipState, index: number) => void): void {
    const enemy: Side = side === 'A' ? 'B' : 'A';
    const grid = this.grids[enemy];
    if (!grid.count) return;
    const radius = this.maximumRadius[enemy], size = this.cellSize;
    const x0 = Math.floor((Math.min(from.x, to.x) - radius) / size);
    const x1 = Math.floor((Math.max(from.x, to.x) + radius) / size);
    const z0 = Math.floor((Math.min(from.z, to.z) - radius) / size);
    const z1 = Math.floor((Math.max(from.z, to.z) + radius) / size);
    const cells = (x1 - x0 + 1) * (z1 - z0 + 1);

    // Keep the historical full scan for long segments. Also avoid iterating
    // past the precision at which adding 1 no longer advances a coordinate.
    if (!(cells <= 1024) || !Number.isSafeInteger(x0) || !Number.isSafeInteger(x1)
      || !Number.isSafeInteger(z0) || !Number.isSafeInteger(z1)) {
      for (let j = 0; j < grid.count; j++) {
        const i = grid.members[j];
        this.candidateChecks++;
        visit(this.ships[i], i);
      }
      return;
    }
    const xmax = Math.min(x1, grid.x1), zmax = Math.min(z1, grid.z1);
    for (let x = Math.max(x0, grid.x0); x <= xmax; x++) {
      for (let z = Math.max(z0, grid.z0); z <= zmax; z++) {
        for (let i = grid.first(x, z); i >= 0; i = grid.next[i] - 1) {
          this.candidateChecks++;
          visit(this.ships[i], i);
        }
      }
    }
  }
}
