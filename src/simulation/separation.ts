import { v3, type Vec3 } from '@/core/vec3';
import type { ShipState } from './types';

/** Hulls on converging courses aim to pass this many clearances apart. */
export const SAFE_PASSING_MARGIN = 1.25;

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
  private maxStoppingDistance = 0;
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
    this.maxRadius = this.maxStoppingDistance = this.pairChecks = this.columnCount = 0;
    const byId = lookup ?? new Map(ships.map(ship => [ship.id, ship]));
    let count = 0;
    for (const ship of ships) {
      if (!ship.alive || ship.escaped) continue;
      const i = count++;
      const engine = 0.25 + 0.75 * ship.subsystems.engines;
      const acceleration = Math.max(0.001, ship.acceleration * engine);
      const target = ship.faction === 'reaper' && ship.targetId ? byId.get(ship.targetId) : undefined;
      // Most ticks retain the same live order. Update just the changed suffix after casualties.
      if (this.ids[i] !== ship.id) {
        this.ids[i] = ship.id;
        this.index.set(ship.id, i);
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
      this.maxStoppingDistance = Math.max(this.maxStoppingDistance, speedSq / (2 * acceleration));
    }
    this.ids.length = count;
    // Retired IDs can remain until the next compaction. Queries confirm the live
    // ID at the cached index, so retired rows can never impersonate their replacements.
    if (this.index.size > this.order.length) {
      this.index.clear();
      for (let i = 0; i < count; i++) this.index.set(this.ids[i], i);
    }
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

  acceleration(ship: ShipState): Vec3 {
    const self = this.index.get(ship.id);
    if (self === undefined || this.ids[self] !== ship.id) return v3();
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
        if (approach <= 0 && dist >= influence) continue;
        const horizon = Math.min(6, Math.max(1.5, (selfResponse + neighbour[row + 7]) * 0.5));
        // Project the entire approach onto the current line of centres. If
        // even at the horizon this projection exceeds influence, the true
        // distance cannot reach the smaller passing margin anywhere earlier.
        // Multiplying by dist avoids a divide. The two thresholds are well
        // separated (influence >= 1.55 * clearance, safe = 1.25 * clearance).
        if (dist >= influence && distSq - approach * horizon > influence * dist) continue;
        const relativeSpeedSq = rx * rx + ry * ry + rz * rz;
        const closestAt = relativeSpeedSq > 1e-8 ? Math.max(0, Math.min(horizon, approach / relativeSpeedSq)) : 0;
        const qx = dx + rx * closestAt, qy = dy + ry * closestAt, qz = dz + rz * closestAt;
        const closestDistance = Math.sqrt(qx * qx + qy * qy + qz * qz);
        const safe = clearance * SAFE_PASSING_MARGIN;
        if (closestDistance >= safe && dist >= influence) continue;
        const pressure = dist < influence ? (influence - dist) / Math.max(clearance * 0.08, dist - clearance) : 0;
        const warning = closestAt > 0 && closestDistance < clearance
          ? (1 - closestDistance / clearance) * (horizon - closestAt) / Math.max(0.5, horizon * 0.3) : 0;
        // The thrust that opens the predicted miss to a safe margin in the time left, as a multiple of this
        // hull's own thrust. Small while the pass is seconds away and rising as it nears, so a hull starts to
        // give way while it still can instead of when the other is alongside.
        const timeLeft = Math.max(0.5, closestAt);
        const evasion = closestAt > 0 && closestDistance < safe
          ? 2 * (safe - closestDistance) / (timeLeft * timeLeft * selfThrust) : 0;
        const anticipation = Math.max(warning, evasion);
        const strength = Math.max(pressure, anticipation);
        if (strength <= 0) continue;
        const other = this.order[j];
        if (pressure >= anticipation) this.passingDirection(self, other, dx, dy, dz);
        else this.passingDirection(self, other, qx, qy, qz);
        const push = selfThrust * Math.min(20, strength);
        if (split && this.side[other] === selfSide) { ownX = ownX + this.px * push; ownY = ownY + this.py * push; ownZ = ownZ + this.pz * push; }
        else { fx = fx + this.px * push; fy = fy + this.py * push; fz = fz + this.pz * push; }
      }
    }
    this.pairChecks += checks - 1; // Exclude the querying hull itself.
    // Several neighbours may cancel one another into an away component. Keep
    // Reaper avoidance tactical and lateral even in a crowded capital line.
    if (this.reaper[self] === 1 && this.aimed[self] === 1) {
      const tx = this.aimX[self], ty = this.aimY[self], tz = this.aimZ[self];
      const away = fx * tx + fy * ty + fz * tz;
      if (away < 0) { fx = fx - tx * away; fy = fy - ty * away; fz = fz - tz * away; }
    }
    return split ? v3(fx + ownX, fy + ownY, fz + ownZ) : v3(fx, fy, fz);
  }
}
