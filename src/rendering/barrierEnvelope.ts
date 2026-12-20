import * as THREE from 'three';
import { applyReaperPose, captureReaperRig } from './reaperMotion';
import type { BuiltShip } from './ships';

// Each short length of hull gets a separate cross section. A broad engine
// block can no longer lift the field above the prow or a narrow waist.
const BANDS = 48, SIDES = 24, CELLS = 24;
const X = Float64Array.from({ length: SIDES }, (_, i) => Math.cos(2 * Math.PI * i / SIDES));
const Y = Float64Array.from({ length: SIDES }, (_, i) => Math.sin(2 * Math.PI * i / SIDES));

/** Sample in template space, including the reach of articulated Reaper arms.
 * Keep a bounded set of occupied boxes in each band. Long triangles may
 * cross a band without putting a vertex in it, so clip their edges too. */
function sample(built: BuiltShip) {
  const root = built.group;
  const local = new THREE.Matrix4(), inverse = new THREE.Matrix4();
  const box = new THREE.Box3(), v = new THREE.Vector3();
  let articulated = false;
  const parts: { vertices: Float32Array; index: THREE.BufferAttribute | null }[] = [];
  function add(group: THREE.Group, limbsOnly: boolean) {
    group.updateWorldMatrix(true, true);
    inverse.copy(group.matrixWorld).invert();
    group.traverse(obj => {
      if (obj.userData.reaperRig === 'shoulder') articulated = true;
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (limbsOnly) {
        let joint = obj.parent;
        while (joint && !joint.userData.reaperRig) joint = joint.parent;
        if (!joint) return;
      }
      local.multiplyMatrices(inverse, mesh.matrixWorld);
      const a = mesh.geometry.getAttribute('position');
      const vertices = new Float32Array(a.count * 3);
      for (let i = 0; i < a.count; i++) {
        v.fromBufferAttribute(a, i).applyMatrix4(local);
        box.expandByPoint(v);
        vertices[i * 3] = v.x;
        vertices[i * 3 + 1] = v.y;
        vertices[i * 3 + 2] = v.z;
      }
      parts.push({ vertices, index: mesh.geometry.index });
    });
  }
  add(root, false);
  if (articulated) {
    const group = root.clone(true);
    const rig = captureReaperRig(group, 'envelope');
    // Small Reapers have a faster, wider steering tuck. Sample travel
    // on both banks, not just the largest firing pose. Their extremities
    // can cross the plane of the next section during a turn.
    const small = built.lengthUnits < 3;
    for (let phase = 0; phase < (small ? 8 : 4); phase++) {
      const fire = phase === 1 || phase === 2 || phase >= 6;
      rig.phase = phase * 1.348;
      rig.stance = rig.shoulders.map(() => fire ? 1 : 0);
      applyReaperPose(rig, { small, drive: 1.15, steering: phase >= 6 ? 0 : phase % 2 ? 1 : -1,
        engaged: fire, fire, charging: false }, (phase === 3 ? 1 : phase) * 5, .1);
      add(group, true);
    }
  }

  const size = box.getSize(v);
  const pad = Math.max(.0001, size.z * .005, Math.max(size.x, size.y) * (articulated ? .042 : .014));
  const z0 = box.min.z - pad;
  const dz = (size.z + 2 * pad) / BANDS;
  const sx = CELLS / Math.max(.00001, size.x);
  const cells = new Array<THREE.Box2 | undefined>(BANDS * CELLS);
  function record(band: number, x: number, y: number) {
    const k = Math.min(CELLS - 1, Math.max(0, Math.floor((x - box.min.x) * sx)));
    const cell = cells[band * CELLS + k] ??= new THREE.Box2();
    if (x < cell.min.x) cell.min.x = x;
    if (x > cell.max.x) cell.max.x = x;
    if (y < cell.min.y) cell.min.y = y;
    if (y > cell.max.y) cell.max.y = y;
  }

  for (const { vertices: a, index } of parts) {
    const bands = new Uint8Array(a.length / 3);
    for (let i = 0; i < bands.length; i++) {
      bands[i] = Math.floor((a[3 * i + 2] - z0) / dz);
      record(bands[i], a[i * 3], a[i * 3 + 1]);
    }
    const clip = (i: number, j: number) => {
      if (bands[i] === bands[j]) return;
      const lo = Math.min(bands[i], bands[j]), hi = Math.max(bands[i], bands[j]);
      i *= 3; j *= 3;
      for (let k = lo + 1; k <= hi; k++) {
        const t = (z0 + k * dz - a[i + 2]) / (a[j + 2] - a[i + 2]);
        const x = a[i] + t * (a[j] - a[i]), y = a[i + 1] + t * (a[j + 1] - a[i + 1]);
        record(k - 1, x, y);
        record(k, x, y);
      }
    };
    const indices = index?.array, count = indices?.length ?? bands.length;
    for (let i = 0; i + 2 < count; i += 3) {
      const p = indices?.[i] ?? i, q = indices?.[i + 1] ?? i + 1, r = indices?.[i + 2] ?? i + 2;
      if (bands[p] === bands[q] && bands[q] === bands[r]) continue;
      clip(p, q); clip(q, r); clip(r, p);
    }
  }

  const limits = new Float64Array((BANDS + 1) * SIDES).fill(-Infinity);
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    if (!cell) continue;
    const offset = Math.floor(i / CELLS) * SIDES;
    for (let s = 0; s < SIDES; s++) {
      const d = X[s] * (X[s] > 0 ? cell.max.x : cell.min.x)
        + Y[s] * (Y[s] > 0 ? cell.max.y : cell.min.y) + pad;
      // Both ends enclose the whole band, including off-axis fittings.
      limits[offset + s] = Math.max(limits[offset + s], d);
      limits[offset + SIDES + s] = Math.max(limits[offset + SIDES + s], d);
    }
  }

  // Bridge gaps on disconnected assemblies. Blend only outwards, so a
  // shoulder never pushes the field inside an adjoining panel or wingtip.
  let first = 0;
  while (first < BANDS && !Number.isFinite(limits[first * SIDES])) first++;
  for (let k = 0; k < first; k++) limits.copyWithin(k * SIDES, first * SIDES, (first + 1) * SIDES);
  for (let k = first + 1; k <= BANDS; k++) {
    if (!Number.isFinite(limits[k * SIDES])) limits.copyWithin(k * SIDES, (k - 1) * SIDES, k * SIDES);
  }
  const smooth = limits.slice();
  for (let i = SIDES; i < BANDS * SIDES; i++) {
    // Reserve half a band of fore/aft movement at the joints so a
    // moving claw never passes through a steeply tapering section.
    const adjacent = articulated ? Math.max(limits[i - SIDES], limits[i + SIDES])
      : .5 * (limits[i - SIDES] + limits[i + SIDES]);
    smooth[i] = Math.max(limits[i], .5 * (limits[i] + adjacent));
  }
  return { limits: smooth, z0, dz };
}

export class BarrierEnvelope {
  readonly geometry = new THREE.BufferGeometry();
  private readonly centre = new THREE.Vector3();
  private readonly limits: Float64Array;
  private readonly z0: number;
  private readonly dz: number;
  private readonly direction = new THREE.Vector3();

  constructor(built: BuiltShip) {
    const { limits, z0, dz } = sample(built);
    this.limits = limits;
    this.z0 = z0;
    this.dz = dz;
    const vertices = new Float32Array((BANDS + 1) * SIDES * 3);
    const indices: number[] = [];
    // Intersect consecutive support planes to get the corners of each
    // ring. Corresponding edges are parallel, so each side quad is planar.
    for (let k = 0; k <= BANDS; k++) {
      for (let s = 0; s < SIDES; s++) {
        const next = (s + 1) % SIDES, i = k * SIDES + s, j = k * SIDES + next;
        const det = X[s] * Y[next] - X[next] * Y[s];
        vertices[3 * i] = (limits[i] * Y[next] - limits[j] * Y[s]) / det;
        vertices[3 * i + 1] = (limits[j] * X[s] - limits[i] * X[next]) / det;
        vertices[3 * i + 2] = z0 + k * dz;
        if (k < BANDS) indices.push(i, j, i + SIDES, j, j + SIDES, i + SIDES);
      }
    }
    const end = BANDS * SIDES;
    for (let i = 1; i < SIDES - 1; i++) indices.push(0, i + 1, i, end, end + i, end + i + 1);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    this.geometry.setIndex(indices);
    this.geometry.computeVertexNormals();
    this.geometry.computeBoundingBox();
    this.geometry.computeBoundingSphere();
    this.geometry.boundingBox!.getCenter(this.centre);
  }

  /** Clip the incoming line against the actual loft, starting at the
   * emitter-facing end. The first occupied interval is the visible contact,
   * even on a hull with a narrow waist. No per-impact temporary objects. */
  project(point: THREE.Vector3, origin?: THREE.Vector3): THREE.Vector3 {
    const d = this.direction;
    if (origin) d.subVectors(origin, point);
    if (!origin || d.lengthSq() < 1e-16) d.subVectors(point, this.centre);
    if (d.lengthSq() < 1e-16) d.set(0, 0, 1);
    d.normalize();
    const { limits, z0, dz } = this;
    const step = d.z > 0 ? -1 : 1;
    const parallel = Math.abs(d.z) < 1e-10;
    const zone = Math.floor((point.z - z0) / dz);
    const begin = parallel ? zone : (d.z > 0 ? BANDS - 1 : 0);
    for (let k = begin; k >= 0 && k < BANDS; k += step) {
      const z = z0 + k * dz;
      const t = parallel ? 0 : (z - point.z) / d.z;
      let lo = parallel ? -Infinity : Math.min(t, t + dz / d.z);
      let hi = parallel ? Infinity : Math.max(t, t + dz / d.z);
      const p = k * SIDES;
      for (let s = 0; s < SIDES && lo <= hi; s++) {
        const slope = (limits[p + s + SIDES] - limits[p + s]) / dz;
        const height = limits[p + s] + (point.z - z) * slope - point.x * X[s] - point.y * Y[s];
        const speed = d.x * X[s] + d.y * Y[s] - d.z * slope;
        if (speed > 1e-12) hi = Math.min(hi, height / speed);
        else if (speed < -1e-12) lo = Math.max(lo, height / speed);
        else if (height < 0) lo = Infinity;
      }
      if (lo <= hi) return point.addScaledVector(d, hi);
      if (parallel) break;
    }
    // Collision spheres extend past slender bows. Bring a glancing miss
    // back to the closest visible bearing on the field instead of empty space.
    if (origin) return this.project(point);
    // The bounding-box centre can itself lie outside an asymmetric ship.
    // Take a real vertex of the nearest section as a final fallback.
    const positions = this.geometry.getAttribute('position');
    const first = Math.max(0, Math.min(BANDS, Math.round((point.z - z0) / dz))) * SIDES;
    let best = first, closest = Infinity;
    for (let i = first; i < first + SIDES; i++) {
      const dist = d.fromBufferAttribute(positions, i).distanceToSquared(point);
      if (dist < closest) { closest = dist; best = i; }
    }
    return point.fromBufferAttribute(positions, best);
  }
}
