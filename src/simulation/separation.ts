import { TRAVEL_BRAKE, TRAVEL_THRUST } from './travel';
import { v3, type Vec3 } from '@/core/vec3';
import type { ShipState } from './types';

/** Hulls on converging courses aim to pass this many clearances apart. */
export const SAFE_PASSING_MARGIN = 1.25;
const LANE_WIDTH = 4.8;

function laneRequest(reach: number, radius: number, otherRadius: number, clearance: number,
  dist: number, approach: number, maxSpeed: number): number {
  const width = Math.min(reach, LANE_WIDTH * clearance);
  const near = Math.min(1, (width - dist) / (width - clearance));
  const share = Math.min(1.6, 2 * otherRadius / (otherRadius + radius));
  const closing = Math.max(0, Math.min(1, approach / Math.max(.001, maxSpeed * dist)));
  return near * near * share * (1.7 + 1.5 * closing);
}

/** One immutable broad-phase snapshot per tick. Local clearance is a thrust
 * request, never a positional correction or an extra source of velocity.
 *
 * Members are stored as parallel typed arrays (position, velocity, radius and so on by member index) and the grid
 * cells hold member indices, so the pair loop reads packed numbers instead of chasing an object per neighbour. The
 * arithmetic is the vector code it replaced, operation for operation, and neighbours are visited in the same order:
 * results are bit-identical. */
export class SeparationField {
  /**
   * The occupied grid, sorted: x slab -> its occupied y columns in ascending order -> each column's occupied z cells
   * in ascending order -> member indices in ship order. A query walks only cells that exist, in ascending x, y, z.
   */
  private slabStart: Int32Array;
  private minX = 0;
  private spanX = 0;
  private columnX: Int32Array; private columnY: Int32Array; private columnStart: Int32Array;
  private columnCount = 0;
  private zStarts: Int32Array;
  private zStride = 0;
  private zBase = 0;
  private cellX: Int32Array; private cellY: Int32Array; private cellZ: Int32Array;
  /** In grid order, one contiguous record per candidate: position, signed radius
   * (negative for fighters), velocity and response time. Scanning a column does
   * not chase eight independent buffers in arbitrary roster order. */
  private neighbour: Float64Array;
  private order: Int32Array; private scratch: Int32Array; private offsets: Int32Array;
  private index = new Map<string, number>();
  private nextQuery = 0;
  private indexed = 0;
  private ids: string[] = [];
  private posX: Float64Array; private posY: Float64Array; private posZ: Float64Array;
  private velX: Float64Array; private velY: Float64Array; private velZ: Float64Array;
  private radius: Float64Array;
  private thrust: Float64Array;
  private responseTime: Float64Array;
  private reaper: Uint8Array;
  private fighter: Uint8Array;
  /** 0 for the first side seen, 1 for the other. */
  private side: Uint8Array;
  /** Unit vector to the hull's enemy target; `aimed` is 0 where there is none. */
  private aimed: Uint8Array;
  private aimX: Float64Array; private aimY: Float64Array; private aimZ: Float64Array;
  private cellSize = 1.5;
  private maxRadius = 0;
  private readonly sideRadius = new Float64Array(2);
  private maxStoppingDistance = 0;
  // The large-fleet sweep uses grid-order reaches and prefix counts, plus
  // two (ordinary and own-side) force vectors per roster member. Allocate
  // only when a field actually reaches the size at which the sweep pays off.
  private paired = false;
  private readonly frequencies = new Int32Array(7);
  private reachSq = new Float64Array(0);
  private force = new Float64Array(0);
  private incoming = new Int32Array(0);
  private split = new Uint8Array(0);

  /** Diagnostic count for bounded-neighbour performance tests. */
  pairChecks = 0;

  constructor(ships: readonly ShipState[], byId?: ReadonlyMap<string, ShipState>) {
    // Leave room for launched wings. Reuse the packed snapshot until reinforcements outgrow it.
    const n = ships.length + Math.max(16, ships.length >>> 2);
    this.neighbour = new Float64Array(n * 8);
    this.slabStart = new Int32Array(Math.max(n, 256) + 1);
    // Cap the optional depth index at 128 bytes per slot regardless of scenario extent.
    this.zStarts = new Int32Array(n * 32);
    this.columnX = new Int32Array(n); this.columnY = new Int32Array(n); this.columnStart = new Int32Array(n + 1);
    this.cellX = new Int32Array(n); this.cellY = new Int32Array(n); this.cellZ = new Int32Array(n);
    this.order = new Int32Array(n); this.scratch = new Int32Array(n); this.offsets = new Int32Array(Math.max(n, 256));
    this.posX = new Float64Array(n); this.posY = new Float64Array(n); this.posZ = new Float64Array(n);
    this.velX = new Float64Array(n); this.velY = new Float64Array(n); this.velZ = new Float64Array(n);
    this.radius = new Float64Array(n); this.thrust = new Float64Array(n); this.responseTime = new Float64Array(n);
    this.reaper = new Uint8Array(n); this.fighter = new Uint8Array(n); this.side = new Uint8Array(n); this.aimed = new Uint8Array(n);
    this.aimX = new Float64Array(n); this.aimY = new Float64Array(n); this.aimZ = new Float64Array(n);
    this.refresh(ships, byId);
  }

  /** Call only between ticks. Returns the replacement field if capacity needs to grow. */
  refresh(ships: readonly ShipState[], lookup?: ReadonlyMap<string, ShipState>): SeparationField {
    if (ships.length > this.order.length) return new SeparationField(ships, lookup);
    this.nextQuery = 0;
    this.sideRadius.fill(0);
    this.maxRadius = this.maxStoppingDistance = this.pairChecks = this.columnCount = 0;
    const byId = lookup ?? new Map(ships.map(ship => [ship.id, ship]));
    let count = 0;
    for (const ship of ships) {
      if (!ship.alive || ship.escaped) continue;
      const i = count++;
      const engine = 0.25 + 0.75 * ship.subsystems.engines;
      const acceleration = Math.max(0.001, (ship.braking ? TRAVEL_BRAKE : ship.travel ? TRAVEL_THRUST : ship.acceleration) * engine);
      const target = ship.faction === 'reaper' && ship.targetId ? byId.get(ship.targetId) : undefined;
      // Losses shift every later row. The physics pass normally visits
      // hulls in roster order, so leave the index stale until a random read.
      if (this.ids[i] !== ship.id) {
        this.ids[i] = ship.id;
        if (i < this.indexed) this.indexed = i;
      }
      this.posX[i] = ship.pos.x; this.posY[i] = ship.pos.y; this.posZ[i] = ship.pos.z;
      const vx = ship.vel.x, vy = ship.vel.y, vz = ship.vel.z;
      this.velX[i] = vx; this.velY[i] = vy; this.velZ[i] = vz;
      const radius = Math.max(0.02, ship.radiusKm);
      this.radius[i] = radius;
      this.thrust[i] = acceleration;
      const speedSq = vx * vx + vy * vy + vz * vz;
      this.responseTime[i] = Math.sqrt(speedSq) / acceleration;
      this.reaper[i] = ship.faction === 'reaper' ? 1 : 0;
      this.fighter[i] = ship.role === 'fighter' ? 1 : 0;
      this.side[i] = ship.side === 'A' ? 0 : 1;
      this.aimed[i] = 0;
      if (target?.alive && !target.escaped && target.side !== ship.side) {
        // normalize(sub(target.pos, ship.pos)), operation for operation.
        const dx = target.pos.x - ship.pos.x, dy = target.pos.y - ship.pos.y, dz = target.pos.z - ship.pos.z;
        const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
        this.aimed[i] = 1;
        if (l > 1e-9) { const inverse = 1 / l; this.aimX[i] = dx * inverse; this.aimY[i] = dy * inverse; this.aimZ[i] = dz * inverse; }
        else { this.aimX[i] = 0; this.aimY[i] = 0; this.aimZ[i] = 1; }
      }
      this.maxRadius = Math.max(this.maxRadius, radius);
      if (!this.fighter[i]) this.sideRadius[this.side[i]] = Math.max(this.sideRadius[this.side[i]], radius);
      this.maxStoppingDistance = Math.max(this.maxStoppingDistance, speedSq / (2 * acceleration));
    }
    this.ids.length = count;
    if (this.indexed > count) this.indexed = count;
    this.cellSize = Math.max(1.5, this.maxRadius * 2.5);
    const { cellX, cellY, cellZ, order, scratch } = this;
    for (let i = 0; i < count; i++) {
      cellX[i] = Math.floor(this.posX[i] / this.cellSize);
      cellY[i] = Math.floor(this.posY[i] / this.cellSize);
      cellZ[i] = Math.floor(this.posZ[i] / this.cellSize);
      scratch[i] = i;
    }
    // Stable least-significant key first. The fallback caps memory for very widely separated fleets.
    if (!this.sortAxis(cellZ, scratch, order, count) || !this.sortAxis(cellY, order, scratch, count)
      || !this.sortAxis(cellX, scratch, order, count)) {
      for (let i = 0; i < count; i++) order[i] = i;
      order.subarray(0, count).sort((a, b) => cellX[a] - cellX[b] || cellY[a] - cellY[b] || cellZ[a] - cellZ[b] || a - b);
    }
    // Each (x, y) column owns a contiguous range of z-sorted members, including same-cell ties.
    let minZ = cellZ[0], maxZ = cellZ[0];
    const neighbour = this.neighbour;
    this.minX = cellX[order[0]];
    const width = count ? cellX[order[count - 1]] - this.minX + 1 : 0;
    this.spanX = width < this.slabStart.length ? width : 0;
    let cursor = 0, lastX = NaN, lastY = NaN;
    for (let j = 0; j < count; j++) {
      const i = order[j];
      const row = j * 8;
      neighbour[row] = this.posX[i];
      neighbour[row + 1] = this.posY[i];
      neighbour[row + 2] = this.posZ[i];
      neighbour[row + 3] = this.fighter[i] ? -this.radius[i] : this.radius[i];
      neighbour[row + 4] = this.velX[i];
      neighbour[row + 5] = this.velY[i];
      neighbour[row + 6] = this.velZ[i];
      neighbour[row + 7] = this.responseTime[i];
      minZ = Math.min(minZ, cellZ[i]); maxZ = Math.max(maxZ, cellZ[i]);
      if (cellX[i] !== lastX) {
        lastX = cellX[i]; lastY = NaN;
        if (this.spanX) {
          while (cursor <= lastX - this.minX) this.slabStart[cursor++] = this.columnCount;
        }
      }
      if (cellY[i] !== lastY) {
        lastY = cellY[i];
        this.columnX[this.columnCount] = lastX;
        this.columnY[this.columnCount] = lastY;
        this.columnStart[this.columnCount++] = j;
      }
    }
    this.columnStart[this.columnCount] = count;
    this.slabStart[this.spanX] = this.columnCount;
    // Most formations have many empty depth cells. Prefix boundaries give both ends of
    // a depth interval in two reads. On very sparse maps fall back to the sorted members.
    const stride = maxZ - minZ + 2;
    this.zStride = this.columnCount * stride <= this.zStarts.length ? stride : 0;
    this.zBase = minZ;
    if (this.zStride) {
      let slot = 0;
      for (let k = 0; k < this.columnCount; k++) {
        const base = slot - minZ, end = this.columnStart[k + 1];
        for (let j = this.columnStart[k]; j < end; j++) {
          const target = base + cellZ[order[j]];
          while (slot <= target) this.zStarts[slot++] = j;
        }
        const limit = (k + 1) * stride;
        while (slot < limit) this.zStarts[slot++] = end;
      }
    }
    this.paired = this.sweepPairs(count);
    return this;
  }

  private sortAxis(axis: Int32Array, input: Int32Array, output: Int32Array, count: number): boolean {
    if (!count) return true;
    let lo = axis[0], hi = lo;
    for (let i = 1; i < count; i++) {
      lo = Math.min(lo, axis[i]); hi = Math.max(hi, axis[i]);
    }
    const offsets = this.offsets, span = hi - lo + 1;
    if (span > offsets.length) return false;
    offsets.fill(0, 0, span);
    for (let i = 0; i < count; i++) offsets[axis[i] - lo]++;
    let start = 0;
    for (let i = 0; i < span; i++) {
      const size = offsets[i]; offsets[i] = start; start += size;
    }
    for (let i = 0; i < count; i++) {
      const member = input[i];
      output[offsets[axis[member] - lo]++] = member;
    }
    return true;
  }

  /** Lower bound for widely separated forces beyond the bounded direct slab index. */
  private firstColumn(x: number): number {
    let lo = 0, hi = this.columnCount;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.columnX[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  // Scratch for the passing direction (no vector is allocated per pair).
  private px = 0;
  private py = 0;
  private pz = 0;

  /** Stable passing side. Collinear arrival paths have no geometric normal;
   * choosing opposite vertical lanes breaks that symmetry without random noise. */
  private passingDirection(a: number, b: number, dx: number, dy: number, dz: number): void {
    // A Reaper never backs away from the enemy to clear another hull, it sidesteps. The one exception: while it is
    // advancing, it may brake for a hull of its own side (it slows, it does not reverse).
    const tx = this.aimX[a], ty = this.aimY[a], tz = this.aimZ[a];
    const aimed = this.reaper[a] === 1 && this.aimed[a] === 1
      && !(this.side[a] === this.side[b] && this.velX[a] * tx + this.velY[a] * ty + this.velZ[a] * tz > 0);
    if (aimed) {
      const along = dx * tx + dy * ty + dz * tz;
      if (along < 0) { dx = dx - tx * along; dy = dy - ty * along; dz = dz - tz * along; }
    }
    if (dx * dx + dy * dy + dz * dz < 1e-8) {
      const sign = this.ids[a] < this.ids[b] ? 1 : -1;
      dx = 0; dy = sign; dz = 0;
      if (aimed) {
        const along = dx * tx + dy * ty + dz * tz;
        dx = dx - tx * along; dy = dy - ty * along; dz = dz - tz * along;
      }
      if (dx * dx + dy * dy + dz * dz < 1e-8) { dx = sign; dy = 0; dz = 0; }
    }
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l > 1e-9) { const inverse = 1 / l; this.px = dx * inverse; this.py = dy * inverse; this.pz = dz * inverse; }
    else { this.px = 0; this.py = 0; this.pz = 1; }
  }

  // Closest approach and clearance pressure are symmetric. Compute them
  // once, then resolve each hull's own thrust, passing direction and side.
  private qx = 0; private qy = 0; private qz = 0;
  private pressure = 0; private warning = 0; private evasion = 0; private timeSq = 0;

  private predict(dx: number, dy: number, dz: number, rx: number, ry: number, rz: number,
    dist: number, clearance: number, influence: number, approach: number, horizon: number): boolean {
    const relativeSpeedSq = rx * rx + ry * ry + rz * rz;
    const closestAt = relativeSpeedSq > 1e-8 ? Math.max(0, Math.min(horizon, approach / relativeSpeedSq)) : 0;
    const qx = dx + rx * closestAt, qy = dy + ry * closestAt, qz = dz + rz * closestAt;
    const closestDistance = Math.sqrt(qx * qx + qy * qy + qz * qz);
    const safe = clearance * SAFE_PASSING_MARGIN;
    if (closestDistance >= safe && dist >= influence) return false;
    this.qx = qx; this.qy = qy; this.qz = qz;
    this.pressure = dist < influence ? (influence - dist) / Math.max(clearance * 0.08, dist - clearance) : 0;
    this.warning = closestAt > 0 && closestDistance < clearance
      ? (1 - closestDistance / clearance) * (horizon - closestAt) / Math.max(0.5, horizon * 0.3) : 0;
    // Preserve the order of operations: time squared times each ship's own
    // thrust is the denominator for opening up the predicted miss distance.
    const timeLeft = Math.max(0.5, closestAt);
    this.timeSq = timeLeft * timeLeft;
    this.evasion = closestAt > 0 && closestDistance < safe ? 2 * (safe - closestDistance) : 0;
    return this.pressure > 0 || this.evasion > 0;
  }

  private resolve(a: number, b: number, dx: number, dy: number, dz: number, direction: number): void {
    const thrust = this.thrust[a];
    const anticipation = Math.max(this.warning, this.evasion / (this.timeSq * thrust));
    if (this.pressure >= anticipation) this.passingDirection(a, b, dx, dy, dz);
    else this.passingDirection(a, b, direction * this.qx, direction * this.qy, direction * this.qz);
    const push = thrust * Math.min(20, Math.max(this.pressure, anticipation));
    this.px *= push; this.py *= push; this.pz *= push;
  }

  private accumulate(a: number, b: number, dx: number, dy: number, dz: number, direction: number): void {
    this.resolve(a, b, dx, dy, dz, direction);
    const base = a * 6 + (this.split[a] && this.side[a] === this.side[b] ? 3 : 0);
    this.force[base] += this.px; this.force[base + 1] += this.py; this.force[base + 2] += this.pz;
  }

  /**
   * In a large fleet, most hulls query the same number of grid cells around
   * themselves. Walk the upper triangle of those neighbourhoods just once.
   * For row j, earlier neighbours contributed in grid order as we visited
   * rows 0..j-1. Later ones now contribute in the same ascending order.
   * This matters: even changing the addition order can alter a seeded battle.
   *
   * Only the cell radius is shared. The actual reach, fighter right of way,
   * thrust and Reaper split remain directional. Outlying cell radii, small
   * engagements and sparse maps retain individual queries.
   */
  private sweepPairs(count: number): boolean {
    if (count < 768 || !this.zStride || !this.spanX) return false;
    if (this.reachSq.length < count) {
      const n = this.order.length;
      this.reachSq = new Float64Array(n);
      this.force = new Float64Array(n * 6);
      this.incoming = new Int32Array(n + 1);
      this.split = new Uint8Array(n);
    }
    const { reachSq, neighbour, incoming, order, split, frequencies, scratch } = this;
    let radius = 0, hits = 0;
    frequencies.fill(0);
    for (let j = 0; j < count; j++) {
      const a = order[j], p = j * 8;
      const vx = neighbour[p + 4], vy = neighbour[p + 5], vz = neighbour[p + 6];
      const stop = (vx * vx + vy * vy + vz * vz) / (2 * this.thrust[a]);
      const reach = (Math.abs(neighbour[p + 3]) + this.maxRadius) * 1.6 + Math.min(6, (stop + this.maxStoppingDistance) * 1.5);
      // Cell size >= max(1.5, 2.5 * maxRadius) bounds the search at six cells.
      const r = Math.ceil(reach / this.cellSize);
      scratch[a] = r;
      if (++frequencies[r] > hits) { radius = r; hits = frequencies[r]; }
      reachSq[j] = reach * reach;
      split[a] = +(this.aimed[a] === 1 && vx * this.aimX[a] + vy * this.aimY[a] + vz * this.aimZ[a] > 0);
    }
    if (hits * 4 < count * 3) return false;
    this.force.fill(0, 0, count * 6);
    incoming.fill(0, 0, count + 1);
    const { zStride, zStarts, columnY } = this;
    let col = 0, earlier = 0;
    for (let j = 0; j < count; j++) {
      if (j === this.columnStart[col + 1]) col++;
      const a = order[j], p = j * 8;
      const sx = neighbour[p], sy = neighbour[p + 1], sz = neighbour[p + 2], sizeA = neighbour[p + 3];
      const vx = neighbour[p + 4], vy = neighbour[p + 5], vz = neighbour[p + 6], response = neighbour[p + 7];
      const reachA = reachSq[j];
      const absA = Math.abs(sizeA);
      const x1 = this.cellX[a] + radius, y0 = this.cellY[a] - radius, y1 = this.cellY[a] + radius;
      const cz = this.cellZ[a] - this.zBase;
      const zLo = Math.max(0, cz - radius), zHi = Math.min(zStride - 1, cz + radius + 1);
      const limit = this.slabStart[Math.min(this.spanX, x1 + 1 - this.minX)];
      let later = 0;
      earlier += incoming[j];
      for (let k = col; k < limit; k++) {
        if (columnY[k] < y0 || columnY[k] > y1) continue;
        const base = k * zStride;
        const start = k === col ? j + 1 : zStarts[base + zLo];
        const end = zStarts[base + zHi];
        if (start >= end) continue;
        // Count the same broad-phase candidates as the individual query.
        // Each later row in [start, end) also sees us as an earlier row.
        later += end - start;
        incoming[start]++; incoming[end]--;
        for (let i = start; i < end; i++) {
          const q = i * 8;
          const dx = sx - neighbour[q], dy = sy - neighbour[q + 1], dz = sz - neighbour[q + 2];
          const distSq = dx * dx + dy * dy + dz * dz;
          // A pair can be active in either direction. Only load the
          // second reach here if the first one would exclude this pair.
          if (distSq > reachA && distSq > reachSq[i]) continue;
          const sizeB = neighbour[q + 3];
          const dist = Math.sqrt(distSq);
          const clearance = (absA + Math.abs(sizeB)) * 1.08;
          const influence = clearance + Math.max(.08, clearance * .55);
          const rx = vx - neighbour[q + 4], ry = vy - neighbour[q + 5], rz = vz - neighbour[q + 6];
          const approach = -(dx * rx + dy * ry + dz * rz);
          // The projection also excludes receding pairs beyond influence.
          // On a rounded equality predict clamps closestAt to zero. That
          // gives neither pressure nor evasion outside the near field.
          const horizon = Math.min(6, Math.max(1.5, (response + neighbour[q + 7]) * .5));
          if (dist >= influence && distSq - approach * horizon > influence * dist) continue;
          if (!this.predict(dx, dy, dz, rx, ry, rz, dist, clearance, influence, approach, horizon)) continue;
          const b = order[i], reachB = reachSq[i];
          if (distSq <= reachA && (sizeA < 0 || sizeB > 0)) this.accumulate(a, b, dx, dy, dz, 1);
          if (distSq <= reachB && (sizeB < 0 || sizeA > 0)) this.accumulate(b, a, -dx, -dy, -dz, -1);
        }
      }
      scratch[a] = scratch[a] === radius ? earlier + later : -1;
    }
    return true;
  }

  private findIndex(id: string): number | undefined {
    // Fast path for a skipped hull. Transit, losses and newly launched
    // wings may interrupt sequential reads. Check identity even on a hit
    // because retired IDs can remain in the map until compaction.
    if (this.ids[this.nextQuery + 1] === id) return this.nextQuery + 1;
    if (this.indexed < this.ids.length) {
      if (this.index.size > this.order.length) {
        this.index.clear();
        this.indexed = 0;
      }
      for (let i = this.indexed; i < this.ids.length; ++i) this.index.set(this.ids[i], i);
      this.indexed = this.ids.length;
    }
    return this.index.get(id);
  }

  // A paired sweep has already resolved emergency steering, including the
  // separate own-side force. The extra room requested on a firing run can
  // only come from friendly non-fighters, in the original grid order.
  private laneForce(self: number, maxSpeed: number): Vec3 {
    const sx = this.posX[self], sy = this.posY[self], sz = this.posZ[self];
    const svx = this.velX[self], svy = this.velY[self], svz = this.velZ[self];
    const selfRadius = this.radius[self], selfThrust = this.thrust[self];
    const stop = (svx * svx + svy * svy + svz * svz) / (2 * selfThrust);
    const reach = (selfRadius + this.maxRadius) * 1.6 + Math.min(6, (stop + this.maxStoppingDistance) * 1.5);
    const selfSide = this.side[self];
    // Use the largest eligible hull to bound the scan. Round outward at
    // cell boundaries, but retain the exact reach and clearance tests below.
    const widest = (selfRadius + this.sideRadius[selfSide]) * 1.08;
    // Centre the search on the actual ship, not its entire grid cell.
    // The outward margin covers boundary rounding. Position and reach
    // only restrict candidate cells, never the order or force calculation.
    const width = Math.min(reach, LANE_WIDTH * widest) + 1e-6;
    const { cellSize, zStride, neighbour, columnY, zStarts, order, side } = this;
    const zLo = Math.max(0, Math.floor((sz - width) / cellSize) - this.zBase);
    const zHi = Math.min(zStride - 1, Math.floor((sz + width) / cellSize) - this.zBase + 1);
    const first = this.slabStart[Math.max(0, Math.floor((sx - width) / cellSize) - this.minX)];
    const limit = this.slabStart[Math.min(this.spanX, Math.floor((sx + width) / cellSize) + 1 - this.minX)];
    const yLo = Math.floor((sy - width) / cellSize), yHi = Math.floor((sy + width) / cellSize);
    const reachSq = reach * reach;
    let laneX = 0, laneY = 0, laneZ = 0;
    for (let k = first; k < limit; k++) {
      if (columnY[k] < yLo || columnY[k] > yHi) continue;
      const base = k * zStride, end = zStarts[base + zHi];
      for (let j = zStarts[base + zLo]; j < end; j++) {
        const row = j * 8, size = neighbour[row + 3];
        if (size < 0) continue;
        const dx = sx - neighbour[row], dy = sy - neighbour[row + 1], dz = sz - neighbour[row + 2];
        const distSq = dx * dx + dy * dy + dz * dz;
        const clearance = (selfRadius + size) * 1.08;
        const dist = Math.sqrt(distSq);
        if (dist >= LANE_WIDTH * clearance || distSq > reachSq || order[j] === self || side[order[j]] !== selfSide) continue;
        const rx = svx - neighbour[row + 4], ry = svy - neighbour[row + 5], rz = svz - neighbour[row + 6];
        const approach = -(dx * rx + dy * ry + dz * rz);
        const request = laneRequest(reach, selfRadius, size, clearance, dist, approach, maxSpeed);
        this.passingDirection(self, this.order[j], dx, dy, dz);
        laneX += this.px * request; laneY += this.py * request; laneZ += this.pz * request;
      }
    }
    const f = this.force, p = self * 6;
    return this.withLanes(self, f[p], f[p + 1], f[p + 2], f[p + 3], f[p + 4], f[p + 5], laneX, laneY, laneZ);
  }

  acceleration(ship: ShipState, openLanes = false): Vec3 {
    // The simulation normally visits live hulls in refresh order. Recheck
    // identity for transit skips, new launches and out-of-order queries.
    const next = this.nextQuery;
    const self = this.ids[next] === ship.id ? next : this.findIndex(ship.id);
    if (self === undefined || this.ids[self] !== ship.id) return v3();
    this.nextQuery = self + 1;
    if (this.paired && this.scratch[self] >= 0) {
      this.pairChecks += this.scratch[self];
      if (openLanes) return this.laneForce(self, ship.maxSpeed);
      const force = this.force, p = self * 6;
      return this.finish(self, force[p], force[p + 1], force[p + 2], force[p + 3], force[p + 4], force[p + 5], this.split[self] === 1);
    }
    const posX = this.posX, posY = this.posY, posZ = this.posZ, velX = this.velX, velY = this.velY, velZ = this.velZ;
    const radii = this.radius, response = this.responseTime;
    const sx = posX[self], sy = posY[self], sz = posZ[self];
    const svx = velX[self], svy = velY[self], svz = velZ[self];
    const selfRadius = radii[self], selfThrust = this.thrust[self], selfResponse = response[self];
    const stop = (svx * svx + svy * svy + svz * svz) / (2 * selfThrust);
    const reach = (selfRadius + this.maxRadius) * 1.6 + Math.min(6, (stop + this.maxStoppingDistance) * 1.5);
    const radius = Math.ceil(reach / this.cellSize);
    const cx = this.cellX[self], cy = this.cellY[self], cz = this.cellZ[self];
    let fx = 0, fy = 0, fz = 0;
    // For a Reaper advancing on its target, what its own side asks of it is kept apart and may brake it; the rest
    // is made lateral below.
    let ownX = 0, ownY = 0, ownZ = 0;
    let laneX = 0, laneY = 0, laneZ = 0;
    const split = this.reaper[self] === 1 && this.aimed[self] === 1
      && svx * this.aimX[self] + svy * this.aimY[self] + svz * this.aimZ[self] > 0;
    const selfSide = this.side[self];
    const reachSq = reach * reach;
    const neighbour = this.neighbour;
    const isFighter = this.fighter[self] === 1;
    let checks = 0;
    // Cells are visited in ascending x, y, z and members in ship order, so forces add up in a fixed order. Only
    // occupied cells are walked: a hull typically has a dozen or two neighbours in a block of several hundred cells.
    const x1 = cx + radius, y0 = cy - radius, y1 = cy + radius, z0 = cz - radius, z1 = cz + radius;
    const zLo = Math.max(0, z0 - this.zBase), zHi = Math.min(this.zStride - 1, z1 - this.zBase + 1);
    const first = this.spanX ? this.slabStart[Math.max(0, cx - radius - this.minX)] : this.firstColumn(cx - radius);
    const limit = this.spanX ? this.slabStart[Math.min(this.spanX, x1 + 1 - this.minX)] : this.firstColumn(x1 + 1);
    for (let k = first; k < limit; k++) {
      if (this.columnY[k] < y0 || this.columnY[k] > y1) continue;
      let start: number, end: number;
      if (this.zStride) {
        const base = this.zStride * k;
        start = this.zStarts[base + zLo]; end = this.zStarts[base + zHi];
      } else {
        start = this.columnStart[k]; end = this.columnStart[k + 1];
        while (start < end && this.cellZ[this.order[start]] < z0) start++;
        while (end > start && this.cellZ[this.order[end - 1]] > z1) end--;
      }
      checks += end - start;
      for (let j = start; j < end; j++) {
        const row = j * 8;
        const size = neighbour[row + 3];
        // A hull does not give way to a fighter: the fighter is the one that can turn. A carrier's own wing,
        // forming up and landing on it, otherwise pushed it kilometres off its station.
        if (size < 0 && !isFighter) continue;
        // The broad phase includes many nearby grid cells that are still outside
        // reaction distance. Reject them without a sqrt.
        const dx = sx - neighbour[row];
        const dy = sy - neighbour[row + 1];
        const dz = sz - neighbour[row + 2];
        const distSq = dx * dx + dy * dy + dz * dz;
        // Look up the roster ID only for coincident positions and active
        // pushes. Distinct ships can occupy exactly the same point.
        if (distSq > reachSq || (distSq === 0 && this.order[j] === self)) continue;
        const dist = Math.sqrt(distSq);
        const clearance = (selfRadius + Math.abs(size)) * 1.08;
        const influence = clearance + Math.max(0.08, clearance * 0.55);
        const rx = svx - neighbour[row + 4], ry = svy - neighbour[row + 5], rz = svz - neighbour[row + 6];
        // If separation is already increasing, closestAt is zero. Only the immediate
        // clearance pressure can matter. Keep the original square root at the boundary.
        const approach = -(dx * rx + dy * ry + dz * rz);
        // Hold a little extra passing room while on a firing run. Reuse
        // the existing neighbours. Only friendly line hulls contribute,
        // weighted by size so an escort yields to its capital.
        if (openLanes && size > 0 && dist < LANE_WIDTH * clearance && this.side[this.order[j]] === selfSide) {
          const request = laneRequest(reach, selfRadius, size, clearance, dist, approach, ship.maxSpeed);
          this.passingDirection(self, this.order[j], dx, dy, dz);
          laneX += this.px * request; laneY += this.py * request; laneZ += this.pz * request;
        }
        if (approach <= 0 && dist >= influence) continue;
        const horizon = Math.min(6, Math.max(1.5, (selfResponse + neighbour[row + 7]) * 0.5));
        // Project the entire approach onto the current line of centres. If
        // even at the horizon this projection exceeds influence, the true
        // distance cannot reach the smaller passing margin anywhere earlier.
        // Multiplying by dist avoids a divide. The two thresholds are well
        // separated (influence >= 1.55 * clearance, safe = 1.25 * clearance).
        if (dist >= influence && distSq - approach * horizon > influence * dist) continue;
        if (!this.predict(dx, dy, dz, rx, ry, rz, dist, clearance, influence, approach, horizon)) continue;
        const other = this.order[j];
        this.resolve(self, other, dx, dy, dz, 1);
        if (split && this.side[other] === selfSide) { ownX += this.px; ownY += this.py; ownZ += this.pz; }
        else { fx += this.px; fy += this.py; fz += this.pz; }
      }
    }
    this.pairChecks += checks - 1; // Exclude the querying hull itself.
    return openLanes ? this.withLanes(self, fx, fy, fz, ownX, ownY, ownZ, laneX, laneY, laneZ)
      : this.finish(self, fx, fy, fz, ownX, ownY, ownZ, split);
  }

  private withLanes(self: number, fx: number, fy: number, fz: number, ownX: number, ownY: number, ownZ: number,
    laneX: number, laneY: number, laneZ: number): Vec3 {
    const selfThrust = this.thrust[self];
    if (laneX || laneY || laneZ) {
      // Urgent avoidance gets priority over discretionary spacing.
      const demand = Math.sqrt(laneX * laneX + laneY * laneY + laneZ * laneZ);
      const ax = fx + ownX, ay = fy + ownY, az = fz + ownZ;
      const spare = Math.max(0, selfThrust * .82 - Math.sqrt(ax * ax + ay * ay + az * az));
      const gain = Math.min(selfThrust, spare / demand);
      ownX += laneX * gain; ownY += laneY * gain; ownZ += laneZ * gain;
    }
    return this.finish(self, fx, fy, fz, ownX, ownY, ownZ, true);
  }

  private finish(self: number, fx: number, fy: number, fz: number, ownX: number, ownY: number, ownZ: number, combine: boolean): Vec3 {
    // Several neighbours may cancel one another into an away component. Keep
    // Reaper avoidance tactical and lateral even in a crowded capital line.
    if (this.reaper[self] === 1 && this.aimed[self] === 1) {
      const tx = this.aimX[self], ty = this.aimY[self], tz = this.aimZ[self];
      const away = fx * tx + fy * ty + fz * tz;
      if (away < 0) { fx = fx - tx * away; fy = fy - ty * away; fz = fz - tz * away; }
    }
    return combine ? v3(fx + ownX, fy + ownY, fz + ownZ) : v3(fx, fy, fz);
  }
}
