import { v3, type Vec3 } from '@/core/vec3';

/** A fighter's encounter radius is at least 20 m, even on a 9 m craft.
 * Use this same bound for deployment, rendezvous and physical collision. */
export const hullRadius = (lengthKm: number) => Math.max(0.02, lengthKm * 0.5);
export const HULL_CLEARANCE = 1.1;

interface Occupant { pos: Vec3; radius: number }

/** Broad phase for an assignment pass. A hash collision adds exact tests
 * but can never hide a neighbour. No grid lives on the per-tick hot path. */
const hash = (x: number, y: number, z: number) =>
  Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);

export class SlotClearance {
  private readonly buckets = new Map<number, Occupant[]>();
  private readonly size: number;
  private maxRadius = 0;

  constructor(largestRadius: number, private readonly verticalTravel = 0.35) {
    this.size = Math.max(0.1, largestRadius * HULL_CLEARANCE * 2);
  }

  reserve(pos: Vec3, radius: number): void {
    const key = hash(Math.floor(pos.x / this.size), Math.floor(pos.y / this.size), Math.floor(pos.z / this.size));
    const bucket = this.buckets.get(key);
    if (bucket) bucket.push({ pos, radius });
    else this.buckets.set(key, [{ pos, radius }]);
    this.maxRadius = Math.max(this.maxRadius, radius);
  }

  /** Zero for open space, otherwise the minimum distance to clear the first
   * obstructing sphere. A fighter inside a supercapital can skip thousands
   * of impossible probes without ever skipping a free station. */
  private penetration(p: Vec3, radius: number): number {
    const bound = (radius + this.maxRadius) * HULL_CLEARANCE;
    const size = this.size;
    const a = Math.floor((p.x + bound) / size), b = Math.floor((p.y + bound) / size), c = Math.floor((p.z + bound) / size);
    for (let i = Math.floor((p.x - bound) / size); i <= a; i++) {
      for (let j = Math.floor((p.y - bound) / size); j <= b; j++) {
        for (let k = Math.floor((p.z - bound) / size); k <= c; k++) {
          const bucket = this.buckets.get(hash(i, j, k));
          if (!bucket) continue;
          for (const other of bucket) {
            const reach = (radius + other.radius) * HULL_CLEARANCE;
            const dx = p.x - other.pos.x, dy = p.y - other.pos.y, dz = p.z - other.pos.z;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < reach * reach) return Math.max(Number.EPSILON, reach - Math.sqrt(d2));
          }
        }
      }
    }
    return 0;
  }

  /** Deterministic golden-angle search in the fleet's local plane. Test in
   * world space when allied fleets or reinforcement lanes can intersect. */
  place(origin: Vec3, radius: number, project?: (v: Vec3) => Vec3): Vec3 {
    let slot = origin;
    const step = Math.max(0.08, radius * HULL_CLEARANCE * 2);
    for (let attempt = 0; ; ) {
      const world = project ? project(slot) : slot;
      const blocked = this.penetration(world, radius);
      if (!blocked) {
        this.reserve(world, radius);
        return slot;
      }
      if (!attempt && blocked > step * 2) attempt = Math.floor((blocked / step) ** 2 - this.verticalTravel ** 2);
      const angle = ++attempt * 2.399963229728653;
      const distance = Math.sqrt(attempt) * step;
      slot = v3(origin.x + Math.cos(angle) * distance, origin.y + Math.sin(attempt * 1.7) * step * this.verticalTravel,
        origin.z + Math.sin(angle) * distance);
    }
  }
}
