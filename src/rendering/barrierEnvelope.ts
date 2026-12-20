import * as THREE from 'three';
import { applyReaperPose, captureReaperRig } from './reaperMotion';
import type { BuiltShip } from './ships';

/**
 * Fit one continuous convex field around the whole assembly. An ellipsoid
 * fitted to the overall dimensions can cut through the corners of a drive,
 * the tips of a wing, or an outstretched claw. Instead take the supports of
 * the assembly along the axes and diagonals of its own normalised frame.
 * Combine the 26 half-spaces with a smooth eighth-power norm, then expand it
 * just far enough to pass outside *every* sample. The resulting surface and
 * its gradient are cheap to query without intersecting individual triangles.
 */
const AXES = [
  1, 0, 0,   0, 1, 0,   0, 0, 1,
  1, 1, 0,   1, -1, 0,  0, 1, 1,  0, 1, -1,  1, 0, 1,  1, 0, -1,
  1, 1, 1,   1, 1, -1,  1, -1, 1, 1, -1, -1,
];

// Sample every fitting in template-local space irrespective of material name.
// Keep a small grid of occupied boxes. The field is convex, so its maximum on
// a box is attained at a corner. This keeps the fit conservative and limits
// the expensive part to 24*24 boxes even on a hundred-thousand-vertex rig.
function samples(built: BuiltShip) {
  const root = built.group;
  const local = new THREE.Matrix4(), inverse = new THREE.Matrix4();
  const box = new THREE.Box3(), rest = new THREE.Box3(), bounds = new THREE.Box3();
  let articulated = false;
  root.updateWorldMatrix(true, true);
  inverse.copy(root.matrixWorld).invert();
  root.traverse(obj => {
    if (obj.userData.reaperRig === 'shoulder') articulated = true;
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    local.multiplyMatrices(inverse, mesh.matrixWorld);
    rest.union(bounds.copy(mesh.geometry.boundingBox!).applyMatrix4(local));
  });

  const N = 24;
  const size = rest.getSize(new THREE.Vector3());
  // Leave room for deployment of the claws. Points beyond the grid are
  // still kept in full in the outermost cells.
  if (articulated) rest.expandByVector(size.multiplyScalar(.16));
  rest.getSize(size);
  const sx = N / Math.max(.00001, size.x), sz = N / Math.max(.00001, size.z);
  const cells = new Array<THREE.Box3 | undefined>(N * N);
  const v = new THREE.Vector3();
  function add(group: THREE.Group, limbsOnly: boolean) {
    group.updateWorldMatrix(true, true);
    inverse.copy(group.matrixWorld).invert();
    group.traverse(obj => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (limbsOnly) {
        let joint = obj.parent;
        while (joint && !joint.userData.reaperRig) joint = joint.parent;
        if (!joint) return;
      }
      local.multiplyMatrices(inverse, mesh.matrixWorld);
      const a = mesh.geometry.getAttribute('position');
      for (let i = 0; i < a.count; i++) {
        v.fromBufferAttribute(a, i).applyMatrix4(local);
        const ix = Math.max(0, Math.min(N - 1, Math.floor((v.x - rest.min.x) * sx)));
        const iz = Math.max(0, Math.min(N - 1, Math.floor((v.z - rest.min.z) * sz)));
        (cells[iz * N + ix] ??= new THREE.Box3()).expandByPoint(v);
      }
    });
  }
  add(root, false);
  if (articulated) {
    // Travel and full firing stance bound the shoulder swing. Vary the
    // rig phase to capture both sides, leaving room for servo oscillation.
    const group = root.clone(true);
    const rig = captureReaperRig(group, 'envelope');
    for (const phase of [0, 1, 2]) {
      rig.phase = phase * 2.1;
      rig.stance = rig.shoulders.map(() => phase ? 1 : 0);
      applyReaperPose(rig, { small: built.lengthUnits < 3, drive: 1.15,
        engaged: !!phase, fire: !!phase, charging: false }, phase * 8, .1);
      add(group, true);
    }
  }
  const points: number[] = [];
  for (const cell of cells) {
    if (!cell) continue;
    box.union(cell);
    for (let i = 0; i < 8; i++) points.push((i & 1 ? cell.max : cell.min).x,
      (i & 2 ? cell.max : cell.min).y, (i & 4 ? cell.max : cell.min).z);
  }
  return { points, box, articulated };
}

export class BarrierEnvelope {
  readonly geometry: THREE.BufferGeometry;
  private readonly centre = new THREE.Vector3();
  private readonly radii = new THREE.Vector3();
  private readonly inverse = new THREE.Vector3();
  private readonly positive = new Float64Array(AXES.length / 3);
  private readonly negative = new Float64Array(AXES.length / 3);
  private readonly bound: number;
  private readonly level: number;
  private readonly from = new THREE.Vector3();
  private readonly along = new THREE.Vector3();

  constructor(built: BuiltShip) {
    const { points, box, articulated } = samples(built);
    box.getCenter(this.centre);
    box.getSize(this.radii).multiplyScalar(.5).clampScalar(this.radii.z * .05, Infinity);
    this.inverse.set(1, 1, 1).divide(this.radii);
    for (let i = 0; i < points.length; i += 3) {
      const x = points[i] = (points[i] - this.centre.x) * this.inverse.x;
      const y = points[i + 1] = (points[i + 1] - this.centre.y) * this.inverse.y;
      const z = points[i + 2] = (points[i + 2] - this.centre.z) * this.inverse.z;
      for (let j = 0, k = 0; j < AXES.length; j += 3, k++) {
        const d = x * AXES[j] + y * AXES[j + 1] + z * AXES[j + 2];
        this.positive[k] = Math.max(this.positive[k], d);
        this.negative[k] = Math.max(this.negative[k], -d);
      }
    }
    for (let k = 0; k < this.positive.length; k++) {
      this.positive[k] = 1 / Math.max(.45, this.positive[k]);
      this.negative[k] = 1 / Math.max(.45, this.negative[k]);
    }
    let outer = 0;
    for (let i = 0; i < points.length; i += 3)
      outer = Math.max(outer, this.field(points[i], points[i + 1], points[i + 2]));
    this.level = outer * (articulated ? 1.085 : 1.055) ** 8;
    this.bound = Math.sqrt(3) * this.level ** (1 / 8);
    // Closed, indexed surface. Analytic normals keep the rim smooth across
    // longitude seams and at both poles, even on very long hulls.
    const sphere = new THREE.SphereGeometry(1, 48, 28);
    const p = sphere.getAttribute('position'), n = sphere.getAttribute('normal');
    const v = new THREE.Vector3(), gradient = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const f = this.field(v.x, v.y, v.z, gradient);
      v.multiplyScalar((this.level / f) ** (1 / 8)).multiply(this.radii).add(this.centre);
      gradient.multiply(this.inverse).normalize();
      p.setXYZ(i, v.x, v.y, v.z);
      n.setXYZ(i, gradient.x, gradient.y, gradient.z);
    }
    sphere.computeBoundingBox();
    sphere.computeBoundingSphere();
    this.geometry = sphere;
  }

  private field(x: number, y: number, z: number, gradient?: THREE.Vector3): number {
    let sum = 0;
    if (gradient) gradient.set(0, 0, 0);
    for (let j = 0, k = 0; j < AXES.length; j += 3, k++) {
      const d = x * AXES[j] + y * AXES[j + 1] + z * AXES[j + 2];
      const inv = d > 0 ? this.positive[k] : this.negative[k];
      const a = d * inv, a2 = a * a, a4 = a2 * a2;
      sum += a4 * a4;
      if (gradient) {
        const weight = a4 * a2 * a * inv;
        gradient.x += weight * AXES[j];
        gradient.y += weight * AXES[j + 1];
        gradient.z += weight * AXES[j + 2];
      }
    }
    return sum;
  }

  /**
   * Replace a local contact with the field entry along the ray from the
   * emitter. Simulation contacts outside the fitted shape can be glancing
   * misses in render space. Resolve those to the closest visible bearing.
   * No temporary allocations, including for continuous beam endpoints.
   */
  project(point: THREE.Vector3, origin?: THREE.Vector3): THREE.Vector3 {
    const p = this.from.copy(point).sub(this.centre).multiply(this.inverse);
    const d = this.along;
    if (origin) d.subVectors(origin, point).multiply(this.inverse);
    if (origin && d.lengthSq() > 1e-10) {
      d.normalize();
      if (this.field(p.x, p.y, p.z) > this.level) p.addScaledVector(d, -p.dot(d));
      if (this.field(p.x, p.y, p.z) <= this.level) {
        let lo = 0, hi = 2 * this.bound;
        for (let i = 0; i < 14; i++) {
          const mid = (lo + hi) * .5;
          if (this.field(p.x + d.x * mid, p.y + d.y * mid, p.z + d.z * mid) > this.level) hi = mid;
          else lo = mid;
        }
        return point.copy(p).addScaledVector(d, hi).multiply(this.radii).add(this.centre);
      }
      p.addScaledVector(d, .12);
    }
    if (p.lengthSq() < 1e-12) p.set(0, 0, 1);
    return point.copy(p).multiplyScalar((this.level / this.field(p.x, p.y, p.z)) ** (1 / 8))
      .multiply(this.radii).add(this.centre);
  }
}
