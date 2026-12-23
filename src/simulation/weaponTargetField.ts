import { TRAVEL_BRAKE } from './travel';
import { distanceSq, type Vec3 } from '@/core/vec3';
import { FleetGrid } from './projectileBroadphase';
import type { ShipState, Side } from './types';

/** Mounts on one hull ask the same question a few metres apart. */
interface Neighbourhood {
  side: Side;
  range: number;
  x: number; y: number; z: number;
  list: number[];
}

/** Maximum distance (km) between queries sharing a neighbourhood. */
const SLACK = 1.5;
const CELL_SIZE = 4;
const SLOTS = 8;

/**
 * Positions are snapshotted before ships move. The broad phase expands by
 * their maximum displacement this tick; callers still evaluate current
 * positions and break ties by the original ship index. Newly launched craft
 * are visited separately because they were absent from this snapshot.
 */
export class WeaponTargetField {
  private readonly grids = { A: new FleetGrid(), B: new FleetGrid() };
  private readonly maxTravel = { A: 0, B: 0 };
  private initialLength = 0;
  private snapX = new Float64Array(0);
  private snapY = new Float64Array(0);
  private snapZ = new Float64Array(0);
  private readonly slots: Neighbourhood[] = [];
  private used = 0;
  private visiting = false;
  private nextSlot = 0;
  private lastSide?: Side;
  private lastX = 0; private lastY = 0; private lastZ = 0;
  private lastRange = 0;
  private lastFound = false;
  candidateChecks = 0;

  constructor(private ships: readonly ShipState[], dt: number, sprint = 1) {
    this.refresh(ships, dt, sprint);
  }

  /** Rebuild between ticks without retaining any ship references from the
   * previous roster. The sprint allowance includes the fastest closing hull. */
  refresh(ships: readonly ShipState[], dt: number, sprint = 1): this {
    this.ships = ships;
    this.initialLength = ships.length;
    this.used = this.nextSlot = this.candidateChecks = 0;
    this.lastSide = undefined;
    if (this.snapX.length < ships.length) {
      const capacity = Math.ceil(ships.length * 1.25);
      this.snapX = new Float64Array(capacity);
      this.snapY = new Float64Array(capacity);
      this.snapZ = new Float64Array(capacity);
    }
    const { A, B } = this.grids;
    A.clear(ships.length); B.clear(ships.length);
    let a = 0, b = 0;
    for (let i = 0; i < ships.length; i++) {
      const ship = ships[i];
      if (!ship.alive || ship.escaped) continue;
      const p = ship.pos;
      this.snapX[i] = p.x; this.snapY[i] = p.y; this.snapZ[i] = p.z;
      // Bound the actual momentum plus one powered tick. The ordinary
      // twofold sprint is no longer an upper bound for a fast approach.
      let speed = ship.maxSpeed * sprint;
      if (ship.vel) {
        const { x, y, z } = ship.vel;
        const squared = x*x + y*y + z*z;
        const dv = dt * Math.max(TRAVEL_BRAKE, (ship.acceleration ?? 0) * 6);
        if (speed <= dv || squared > (speed-dv)*(speed-dv)) speed = Math.max(speed, Math.sqrt(squared) + dv);
      }
      const travel = speed * dt;
      if (ship.side === 'A') { A.add(i, p); a = Math.max(a, travel); }
      else { B.add(i, p); b = Math.max(b, travel); }
    }
    this.maxTravel.A = a; this.maxTravel.B = b;
    A.build(ships, CELL_SIZE, this.snapX, this.snapZ);
    B.build(ships, CELL_SIZE, this.snapX, this.snapZ);
    return this;
  }

  forRange(side: Side, origin: Vec3, range: number, visit: (ship: ShipState, index: number) => void): void {
    const enemy: Side = side === 'A' ? 'B' : 'A';
    const list = this.candidates(side, enemy, origin, range);
    if (list?.length) {
      const outer = this.visiting;
      this.visiting = true;
      try {
        for (let j = 0; j < list.length; j++) {
          const i = list[j];
          this.candidateChecks++;
          visit(this.ships[i], i);
        }
      } finally {
        this.visiting = outer;
      }
    }
    for (let i = this.initialLength; i < this.ships.length; i++) {
      const ship = this.ships[i];
      if (ship.side === enemy && ship.alive && !ship.escaped) {
        this.candidateChecks++;
        visit(ship, i);
      }
    }
  }

  /** A distant priority target must not pull a travelling ship through
   * another battle line. Newly launched fighters never define this limit. */
  inContact(ship: ShipState, reach: number): boolean {
    const enemy = ship.side === 'A' ? 'B' : 'A';
    const grid = enemy === 'A' ? this.grids.A : this.grids.B;
    if (!grid.count) return false;
    // A yes/no check should not materialise a neighbourhood or evict the
    // mount cache. Cells are from tick start, distances use live positions.
    const r = reach + (enemy === 'A' ? this.maxTravel.A : this.maxTravel.B) + 1e-6;
    const p = ship.pos;
    if (p.y + r < grid.minY || p.y - r > grid.maxY) return false;
    const z0 = Math.max(grid.z0, Math.floor((p.z-r)/CELL_SIZE));
    const z1 = Math.min(grid.z1, Math.floor((p.z+r)/CELL_SIZE));
    if (z1 < z0) return false;
    const x0 = Math.max(grid.x0, Math.floor((p.x-r)/CELL_SIZE));
    const x1 = Math.min(grid.x1, Math.floor((p.x+r)/CELL_SIZE));
    if (x1 < x0) return false;
    const squared = reach * reach;
    if ((x1-x0+1)*(z1-z0+1) > Math.min(2048, grid.count) ||
        !Number.isSafeInteger(x0) || !Number.isSafeInteger(x1) ||
        !Number.isSafeInteger(z0) || !Number.isSafeInteger(z1)) {
      for (let j = 0; j < grid.count; j++) {
        const other = this.ships[grid.members[j]];
        if (other.alive && !other.escaped && other.role !== 'fighter' && distanceSq(p, other.pos) <= squared) return true;
      }
    } else {
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        for (let i = grid.first(x, z); i >= 0; i = grid.next[i]-1) {
          const other = this.ships[i];
          if (other.alive && !other.escaped && other.role !== 'fighter' && distanceSq(p, other.pos) <= squared) return true;
        }
      }
    }
    return false;
  }

  /** The centre check often repeats for every identical mount. Only cache
   * the snapshot result; a launch can change the answer between calls. */
  hasCandidates(side: Side, origin: Vec3, range: number): boolean {
    const enemy: Side = side === 'A' ? 'B' : 'A';
    if (side !== this.lastSide || range !== this.lastRange || origin.x !== this.lastX
      || origin.y !== this.lastY || origin.z !== this.lastZ) {
      this.lastFound = !!this.candidates(side, enemy, origin, range)?.length;
      this.lastSide = side; this.lastRange = range;
      this.lastX = origin.x; this.lastY = origin.y; this.lastZ = origin.z;
    }
    if (this.lastFound) return true;
    for (let i = this.initialLength; i < this.ships.length; i++) {
      const ship = this.ships[i];
      if (ship.side === enemy && ship.alive && !ship.escaped) return true;
    }
    return false;
  }

  private candidates(side: Side, enemy: Side, origin: Vec3, range: number): number[] | undefined {
    const grid = enemy === 'A' ? this.grids.A : this.grids.B;
    const reach = range + (enemy === 'A' ? this.maxTravel.A : this.maxTravel.B) + 1e-6;
    const ox = origin.x, oy = origin.y, oz = origin.z;
    // The opening approach is primarily along Z. Compare its squared gap
    // before loading either lateral bound. Keep the full sum in XYZ order.
    const bz = oz < grid.minZ ? grid.minZ - oz : oz > grid.maxZ ? oz - grid.maxZ : 0;
    if (bz * bz > reach * reach) return undefined;
    const bx = ox < grid.minX ? grid.minX - ox : ox > grid.maxX ? ox - grid.maxX : 0;
    const by = oy < grid.minY ? grid.minY - oy : oy > grid.maxY ? oy - grid.maxY : 0;
    if (!(bx * bx + by * by + bz * bz <= reach * reach)) return undefined;
    for (let i = 0; i < this.used; i++) {
      const slot = this.slots[i];
      if (slot.side !== side || slot.range !== range) continue;
      const dx = ox - slot.x, dy = oy - slot.y, dz = oz - slot.z;
      if (dx * dx + dy * dy + dz * dz <= SLACK * SLACK) return slot.list;
    }

    // The next identical centre check must see the current cache contents,
    // including the same conservative fringe as a fresh lookup.
    this.lastSide = undefined;
    const cursor = this.nextSlot;
    this.nextSlot = (cursor + 1) % SLOTS;
    if (this.used < SLOTS) this.used++;
    const slot = this.slots[cursor] ??= { side, range, x: ox, y: oy, z: oz, list: [] };
    slot.side = side; slot.range = range; slot.x = ox; slot.y = oy; slot.z = oz;
    // A visitor may issue its own queries, evicting an outer query's list.
    if (this.visiting) slot.list = [];
    const list = slot.list;
    list.length = 0;
    const wide = reach + SLACK;
    const wideSq = wide * wide;
    const x0 = Math.floor((ox - wide) / CELL_SIZE), x1 = Math.floor((ox + wide) / CELL_SIZE);
    const z0 = Math.floor((oz - wide) / CELL_SIZE), z1 = Math.floor((oz + wide) / CELL_SIZE);
    const count = (x1 - x0 + 1) * (z1 - z0 + 1);
    const { snapX, snapY, snapZ } = this;
    if (!(count <= 2048) || !Number.isSafeInteger(x0) || !Number.isSafeInteger(x1)
      || !Number.isSafeInteger(z0) || !Number.isSafeInteger(z1)) {
      for (let j = 0; j < grid.count; j++) {
        const i = grid.members[j];
        const dx = snapX[i] - ox, dy = snapY[i] - oy, dz = snapZ[i] - oz;
        if (dx * dx + dy * dy + dz * dz <= wideSq) list.push(i);
      }
    } else {
      const xmax = Math.min(x1, grid.x1), zmax = Math.min(z1, grid.z1);
      for (let x = Math.max(x0, grid.x0); x <= xmax; x++) {
        for (let z = Math.max(z0, grid.z0); z <= zmax; z++) {
          for (let i = grid.first(x, z); i >= 0; i = grid.next[i] - 1) {
            const dx = snapX[i] - ox, dy = snapY[i] - oy, dz = snapZ[i] - oz;
            if (dx * dx + dy * dy + dz * dz <= wideSq) list.push(i);
          }
        }
      }
    }
    return list;
  }
}
