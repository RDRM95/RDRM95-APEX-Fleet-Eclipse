import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { taperedTube, zCylinder } from '../geometry';
import { paletteFor } from '../materials';
import type { BuiltShip } from './types';

/**
 * Reaper hulls based on the owner's v2 atlas. Each class has its own mantle
 * and limb stations. Individual segments are cast around a dark tendon with
 * an offset dorsal rail, overlapping shields and a recurved terminal hook.
 * The bifurcated crest and AU sails remain visible in fleet LOD.
 *
 * Mesh names are a contract with the rig (reaperMotion.ts), the LOD policy
 * (lod.ts), the barrier shell (barriers.ts) and the damage tint
 * (battleView.ts): structural meshes are `hull`, `hullDark` and `carapace`;
 * `plates`, `lights`, `seams` and `eye` are detail meshes dropped at range.
 */

interface ReaperOpts {
  /** Body length in render units (the limbs reach a further ~armLengthFactor forward). */
  length: number;
  arms: number;
  armLengthFactor: number;
  bodyRadiusFactor: number;
  /**
   * Radius factor the emitter, iris, muzzle and shutters were laid out with.
   * Kept separate from the slimmer carapace so the eye, muzzle and engine
   * anchors stay where the simulation and the beam code expect them.
   */
  anchorRadiusFactor?: number;
  tint?: number;
  spines?: boolean;
  variant?: 'sovereign' | 'harbinger' | 'destroyer' | 'ascendant';
}

// ---------------------------------------------------------------------------
// Materials. The shared Reaper palette is cloned once with vertex colours so
// every Reaper plate can carry its own albedo offset while all Reapers of all
// classes still share the same handful of material objects (createBatch in
// instancedFleet.ts merges by material). The Oculus keeps the plain palette.
interface ReaperMaterials {
  hull: THREE.MeshStandardMaterial;
  hullDark: THREE.MeshStandardMaterial;
  shell: THREE.MeshStandardMaterial;
  seam: THREE.MeshStandardMaterial;
  iris: THREE.MeshStandardMaterial;
}
let sharedMaterials: ReaperMaterials | undefined;
function reaperMaterials(): ReaperMaterials {
  if (sharedMaterials) return sharedMaterials;
  const p = paletteFor('reaper');
  const vertexTinted = (m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
    const c = m.clone();
    c.vertexColors = true;
    return c;
  };
  sharedMaterials = {
    hull: vertexTinted(p.hull),
    hullDark: vertexTinted(p.hullDark),
    shell: vertexTinted(p.accent),
    // Thin pale-blue seams and the warm iris are the two Reaper-only slots.
    seam: new THREE.MeshStandardMaterial({ color: 0x5096bd, emissive: 0x56bfff, emissiveIntensity: 1.22, roughness: 0.45, metalness: 0.1 }),
    iris: new THREE.MeshStandardMaterial({ color: 0xffb060, emissive: 0xffb060, emissiveIntensity: 4.5, roughness: 0.3, metalness: 0 }),
  };
  return sharedMaterials;
}

// ---------------------------------------------------------------------------
// Deterministic helpers. No Math.random: the same class always builds the
// same hull, so templates, instancing batches and screenshots are repeatable.
function hash(seed: number, i: number, j = 0): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i + 1, 0xc2b2ae35) ^ Math.imul(j + 1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Crease angle for armour shells: faces that meet at less than this shade as one curved plate; lips stay hard. */
const ARMOUR_CREASE = THREE.MathUtils.degToRad(38);
/** Limb sleeves are eight-sided: a wider crease rounds them under light while ring lips and end caps stay hard. */
const SLEEVE_CREASE = THREE.MathUtils.degToRad(52);

/**
 * Shade a geometry and give every vertex the same albedo factor (±6 % around 1). `flat` true is faceted (mechanical
 * parts), false keeps the geometry's own smooth normals, and 'curved' smooths within ARMOUR_CREASE so a plate reads
 * as a curved shell with crisp edges.
 */
function tinted(g: THREE.BufferGeometry, k: number | ((p: THREE.Vector3) => number), flat: boolean | 'curved' | 'round' = true): THREE.BufferGeometry {
  const geom = flat === 'curved' ? toCreasedNormals(g, ARMOUR_CREASE) : flat === 'round' ? toCreasedNormals(g, SLEEVE_CREASE) : flat && g.index ? g.toNonIndexed() : g;
  if (flat === true) geom.computeVertexNormals();
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const n = pos.count;
  const col = new Float32Array(n * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const f = typeof k === 'number' ? k : k(p.fromBufferAttribute(pos, i));
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = f;
  }
  geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (!geom.attributes.uv) geom.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return geom;
}

/** Warm metal visible through the dark organic plating. Tint only the
 * recessed bearings, so the static and articulated meshes share one coat. */
function bearingAlloy(part: THREE.BufferGeometry) {
  const rgb = part.getAttribute('color');
  for (let i = 0; i < rgb.count; i++) {
    const tone = rgb.getX(i);
    rgb.setXYZ(i, 3.5 * tone, 1.32 * tone, 0.42 * tone);
  }
  return part;
}

/** Merge that keeps the vertex-colour attribute (geometry.ts `merge` strips it). */
function mergeTinted(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const parts = geoms.filter(g => g.attributes.position && g.attributes.position.count > 0).map(g => (g.index ? g.toNonIndexed() : g));
  for (const g of parts) {
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') g.deleteAttribute(k);
    const n = g.attributes.position.count;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  }
  return mergeGeometries(parts, false) ?? new THREE.BufferGeometry();
}

// ---------------------------------------------------------------------------
// Lofted carapace sections. θ = 0 is the dorsal line, increasing toward +x
// (starboard), π is the ventral line. Each half is a superellipse so the
// aft blade can carry a sharp dorsal ridge while the hood stays boxy.
interface Section { z: number; w: number; hTop: number; hBot: number; cy: number; cx: number; nTop: number; nBot: number }
/**
 * A capital's mantle against its section table: half-width and height above the centre line, in body radii (see
 * buildReaper). The owner's reference atlas (3 Dec 2026) shows the mantle as a broad, shallow spear: as wide as it
 * was made on 15 Nov, but a little under half as tall above the centre line, with a peaked back.
 */
export const MANTLE = {
  girth: 1.4,
  crown: 0.68,
  /** Limb spread is cut by this, so the knees stay about where they were. */
  spread: 0.64,
  /** Limb reach is cut by this: the limbs were longer than the body they hang from. */
  reach: 0.7,
};

const sec = (z: number, w: number, hTop: number, hBot: number, extra: Partial<Section> = {}): Section =>
  ({ z, w, hTop, hBot, cy: 0, cx: 0, nTop: 2.2, nBot: 2.2, ...extra });

function sectionAt(sections: Section[], z: number): Section {
  if (z <= sections[0].z) return sections[0];
  for (let i = 0; i < sections.length - 1; i++) {
    const a = sections[i], b = sections[i + 1];
    if (z <= b.z) {
      const t = (z - a.z) / (b.z - a.z);
      const l = (x: number, y: number) => x + (y - x) * t;
      return { z, w: l(a.w, b.w), hTop: l(a.hTop, b.hTop), hBot: l(a.hBot, b.hBot), cy: l(a.cy, b.cy), cx: l(a.cx, b.cx), nTop: l(a.nTop, b.nTop), nBot: l(a.nBot, b.nBot) };
    }
  }
  return sections[sections.length - 1];
}

function sectionPoint(s: Section, theta: number, scale: number, out: THREE.Vector3): THREE.Vector3 {
  const sn = Math.sin(theta), cs = Math.cos(theta);
  const n = cs >= 0 ? s.nTop : s.nBot;
  const x = s.w * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / n);
  const y = cs >= 0 ? s.hTop * Math.pow(cs, 2 / n) : -s.hBot * Math.pow(-cs, 2 / n);
  return out.set(s.cx + x * scale, s.cy + y * scale, s.z);
}

type Scale = number | ((z: number, theta: number) => number);
const scaleAt = (s: Scale, z: number, th: number): number => (typeof s === 'number' ? s : s(z, th));

/** Quad grid: rows run along the first parameter, columns along the second. Default winding faces rowDir × colDir. */
function grid(rows: number, cols: number, point: (i: number, j: number, out: THREE.Vector3) => void, flip = false): THREE.BufferGeometry {
  const pos = new Float32Array((rows + 1) * (cols + 1) * 3);
  const v = new THREE.Vector3();
  const idx: number[] = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
    point(i, j, v);
    const k = (i * (cols + 1) + j) * 3;
    pos[k] = v.x; pos[k + 1] = v.y; pos[k + 2] = v.z;
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = i * (cols + 1) + j, b = a + cols + 1;
    if (flip) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Smooth closed loft of the carapace core between two stations. */
function loft(sections: Section[], z0: number, z1: number, nz: number, nt: number, scale: Scale): THREE.BufferGeometry {
  const skin = grid(nz, nt, (i, j, out) => {
    const z = z0 + (z1 - z0) * i / nz, th = (j / nt) * Math.PI * 2;
    sectionPoint(sectionAt(sections, z), th, scaleAt(scale, z, th), out);
  });
  // The circumferential seam is duplicated at nt. Seal both ends without
  // welding across the seam or introducing a row of coincident triangles.
  const faces = Array.from(skin.getIndex()!.array), last = nz * (nt + 1);
  for (let j = 1; j < nt - 1; j++) faces.push(0,j,j+1, last,last+j+1,last+j);
  skin.setIndex(faces);
  return skin;
}

/** Thick partial shell over the carapace: outer and inner skins plus four rims so every plate edge casts a lip shadow. */
function shell(sections: Section[], z0: number, z1: number, t0: number, t1: number, nz: number, nt: number, outer: Scale, thick: number): THREE.BufferGeometry {
  const pt = (z: number, th: number, out: THREE.Vector3) => sectionPoint(sectionAt(sections, z), th, scaleAt(outer, z, th), out);
  const inner = (z: number, th: number, out: THREE.Vector3) => {
    pt(z, th, out);
    const s = sectionAt(sections, z);
    const dx = out.x - s.cx, dy = out.y - s.cy, len = Math.hypot(dx, dy) || 1;
    out.x -= dx / len * thick; out.y -= dy / len * thick;
  };
  const zAt = (i: number) => z0 + (z1 - z0) * i / nz, thAt = (j: number) => t0 + (t1 - t0) * j / nt;
  return mergeGeometries([
    grid(nz, nt, (i, j, o) => pt(zAt(i), thAt(j), o)),
    grid(nz, nt, (i, j, o) => inner(zAt(i), thAt(j), o), true),
    grid(1, nt, (i, j, o) => (i === 0 ? pt(z0, thAt(j), o) : inner(z0, thAt(j), o)), true),
    grid(1, nt, (i, j, o) => (i === 0 ? pt(z1, thAt(j), o) : inner(z1, thAt(j), o))),
    grid(1, nz, (i, j, o) => (i === 0 ? pt(zAt(j), t0, o) : inner(zAt(j), t0, o))),
    grid(1, nz, (i, j, o) => (i === 0 ? pt(zAt(j), t1, o) : inner(zAt(j), t1, o)), true),
  ].map(g => g.toNonIndexed()), false)!;
}

/** Sweep along a curve with a stable frame, for faceted limb sleeves, plate rings and claws. */
class Sweep {
  private frames: { tangents: THREE.Vector3[]; normals: THREE.Vector3[]; binormals: THREE.Vector3[] };
  private readonly res = 32;
  constructor(readonly curve: THREE.Curve<THREE.Vector3>, readonly flatten = 1) {
    this.frames = curve.computeFrenetFrames(this.res, false);
  }
  point(t: number, v: number, r: number, out: THREE.Vector3): THREE.Vector3 {
    const k = Math.min(this.res, Math.max(0, Math.round(t * this.res)));
    const N = this.frames.normals[k], B = this.frames.binormals[k];
    const c = -Math.cos(v), s = Math.sin(v) * this.flatten;
    const p = this.curve.getPointAt(Math.min(1, Math.max(0, t)));
    return out.set(p.x + r * (c * N.x + s * B.x), p.y + r * (c * N.y + s * B.y), p.z + r * (c * N.z + s * B.z));
  }
  /** Open faceted tube between two parameters. */
  sleeve(t0: number, t1: number, segs: number, radial: number, rFn: (t: number) => number): THREE.BufferGeometry {
    return grid(segs, radial, (i, j, o) => { const t = t0 + (t1 - t0) * i / segs; this.point(t, (j / radial) * Math.PI * 2, rFn(t), o); });
  }
  /** Annular lip at one parameter, from an outer to an inner radius. `back` faces toward t = 0. */
  lip(t: number, rOuter: number, rInner: number, radial: number, back: boolean): THREE.BufferGeometry {
    return grid(1, radial, (i, j, o) => this.point(t, (j / radial) * Math.PI * 2, i === 0 ? rOuter : rInner, o), back);
  }
  /** Overlapping armour ring: a short tapered sleeve standing proud of the limb with a lip at each end. */
  ring(t0: number, t1: number, radial: number, base: (t: number) => number, standoff: (t: number) => number): THREE.BufferGeometry {
    const r = (t: number) => base(t) * standoff(t);
    return mergeGeometries([
      this.sleeve(t0, t1, 1, radial, r),
      this.lip(t0, r(t0), base(t0) * 0.96, radial, true),
      this.lip(t1, r(t1), base(t1) * 0.96, radial, false),
    ].map(g => g.toNonIndexed()), false)!;
  }
}

function cylinderBetween(a: THREE.Vector3, b: THREE.Vector3, r: number, segments: number): THREE.BufferGeometry {
  const dir = b.clone().sub(a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r, r, len, segments, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

function cylinderAlong(centre: THREE.Vector3, axis: THREE.Vector3, r: number, len: number, segments: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, len, segments, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize()));
  g.translate(centre.x, centre.y, centre.z);
  return g;
}

/** Diamond-section keel following a polyline: the dorsal ridge and the Harbinger's fin bases. */
function keel(points: THREE.Vector3[], width: (t: number) => number, height: (t: number) => number): THREE.BufferGeometry {
  const n = points.length - 1;
  return grid(n, 4, (i, j, o) => {
    const p = points[i], w = width(i / n), h = height(i / n);
    const k = j % 4;
    o.set(p.x + (k === 1 ? w : k === 3 ? -w : 0), p.y + (k === 0 ? h : k === 2 ? -h * 0.35 : 0), p.z);
  });
}

// ---------------------------------------------------------------------------

/** A swept, bevelled shield, built in the moving bone's own space. The
 * across axis fixes the lip orientation when the centreline inflects.
 * Short dark returns tuck underneath each raised cutting edge. */
type Scute = [centre: THREE.Vector3, halfWidth: number, depth: number];
function blade(ribs: Scute[], across: THREE.Vector3, tone = 1): THREE.BufferGeometry {
  const shape = [[0, 1], [0.74, 0.61], [1, 0.08], [0.66, -0.58], [0, -0.74], [-0.66, -0.58], [-1, 0.08], [-0.74, 0.61]];
  const frames = ribs.map(([centre, w, d], i) => {
    const tangent = ribs[Math.min(i + 1, ribs.length - 1)][0].clone().sub(ribs[Math.max(0, i - 1)][0]).normalize();
    const high = tangent.clone().cross(across).normalize();
    return { centre, crown: high.clone().multiplyScalar(d), rim: high.cross(tangent).multiplyScalar(w) };
  });
  // The caps are triangle fans. Keep their normals independent from the sides.
  const count = ribs.length - 1;
  const body = grid(count, 8, (i, j, out) => {
    const { centre, crown, rim } = frames[i];
    const [u, v] = shape[j % 8];
    out.copy(centre).addScaledVector(rim, u).addScaledVector(crown, v);
  });
  const index = body.getIndex()!;
  const faces = Array.from(index.array);
  for (let j = 1; j < 7; j++) {
    const b = 9 * count;
    faces.push(0, j, j + 1, b, b + j + 1, b + j);
  }
  body.setIndex(faces);
  const plate = tinted(body, tone, 'round');
  const color = plate.getAttribute('color');
  const uv = plate.getAttribute('uv');
  const finish = [1.04, 1.12, 1.33, 0.42, 0.24, 0.42, 1.33, 1.12, 1.04];
  for (let i = 0; i < faces.length; i++) {
    uv.setXY(i, -1 - Math.floor(faces[i] / 9) / count, (faces[i] % 9) / 8);
    const f = tone * finish[faces[i] % 9];
    color.setXYZ(i, f * 0.99, f * 0.95, f * 1.13);
  }
  return plate;
}

/**
 * The dorsal spear rises as the body tapers, with a shallow saddle behind
 * the shoulders. Keep the abdomen, eye and all six bearings in rig space.
 * Apply the same continuous section transform to every layer, including
 * the dark core under the scutes. Normals use the inverse transpose.
 */
function shapeMantle(parts: THREE.BufferGeometry[], L: number, R: number, high: boolean, vanguard: boolean): (z: number) => number {
  const lift = (z: number) => {
    const t = Math.max(0, -z / L) / 0.465;
    return R * (high ? 1.34 : vanguard ? 2.15 : 1.92) * (0.76 * t * t + 0.24 * t);
  };
  const span = (z: number) => {
    const t = -z / L;
    return 1 + (high ? 0.37 : vanguard ? 0.88 : 0.79) * smooth(0.025, 0.296, t)
      + (high ? 0.012 : 0.10) * smooth(-0.113, 0.005, t);
  };
  const normal = new THREE.Vector3();
  const e = L * 0.0001;
  for (const part of parts) {
    const p = part.getAttribute('position'), n = part.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i);
      if (z > L * 0.113) continue;
      const x = p.getX(i), width = span(z);
      p.setXYZ(i, x * width, p.getY(i) + lift(z), z);
      if (n) {
        normal.fromBufferAttribute(n, i);
        normal.x /= width;
        normal.z -= (normal.x * x * (span(z + e) - span(z - e)) + normal.y * (lift(z + e) - lift(z - e))) / (2 * e);
        normal.normalize();
        n.setXYZ(i, normal.x, normal.y, normal.z);
      }
    }
    part.boundingBox = part.boundingSphere = null;
  }
  return lift;
}

export function buildReaper(opts: ReaperOpts): BuiltShip {
  const base = paletteFor('reaper');
  const m = reaperMaterials();
  // Harbinger alone uses amber illumination. Never mutate the shared palette.
  const p = opts.tint ? { ...base, engine: base.engine.clone(), windows: base.windows.clone() } : base;
  if (opts.tint) { p.engine.color.setHex(opts.tint); p.engine.emissive.setHex(opts.tint); p.windows.color.setHex(opts.tint); p.windows.emissive.setHex(opts.tint); }
  const L = opts.length;
  const R = L * opts.bodyRadiusFactor;
  const A = L * (opts.anchorRadiusFactor ?? opts.bodyRadiusFactor);
  const n = opts.arms;
  const destroyer = opts.variant === 'destroyer';
  const ascendant = opts.variant === 'ascendant';
  const harbinger = opts.variant === 'harbinger';
  const seed = Math.round(L * 1000) ^ (n * 7919) ^ (harbinger ? 0x5a5a : 0);
  const rnd = (i: number, j = 0) => hash(seed, i, j);
  const group = new THREE.Group();
  const TAU = Math.PI * 2;
  // The normalised bounds (and so the eye, muzzle and engine anchors the beam
  // and glow code rely on) reproduce the previous build: tail tip at the old
  // tail emitter, forward claw tips at the old claw reach.
  const aftZ = -0.44 * L - 0.25 * A;
  const vanguard = opts.variant === 'sovereign';
  const sovereign = !destroyer && !harbinger && !ascendant;
  const armFactor = opts.armLengthFactor * (destroyer ? 1 : sovereign ? 0.658 : MANTLE.reach);
  const fwdZ = 0.1 * L + L * armFactor + 0.255 * A;
  /** Longitudinal station from a body-length fraction; the aft half is remapped onto the tail extent. */
  const zf = (frac: number): number => (frac >= 0 ? frac * L : aftZ * (-frac / 0.5));

  // --- Carapace core: a tall thin aft blade swelling into a boxy hood.
  // How much broader and taller than the section table a capital's mantle is built. The table alone gave a body
  // 278 m wide under limbs spread over 725 m (38 %): a dart carrying a claw. The underside is left where it was,
  // so the emitter, which hangs below it, and everything laid out from it stay put.
  const GIRTH = destroyer ? 1 : MANTLE.girth;
  const CROWN = destroyer ? 1 : MANTLE.crown;
  // The hull the limbs were laid out on. The limb roots are still taken from it, so every limb, bearing and rig
  // pivot is where it was; where the new abdomen is narrower than this, the shoulder bearings stand proud of it.
  const S0: Section[] = [
    sec(-0.500, 0.025, 0.05, 0.02, { nTop: 1.4, nBot: 1.8 }),
    sec(-0.450, 0.09, 0.26, 0.12, { nTop: 1.4, nBot: 2.0 }),
    sec(-0.370, 0.19, 0.48, 0.24, { nTop: 1.5, nBot: 2.1 }),
    sec(-0.270, 0.33, 0.68, 0.40, { nTop: 1.6, nBot: 2.2 }),
    sec(-0.170, 0.50, 0.84, 0.58, { nTop: 1.8, nBot: 2.3 }),
    sec(-0.080, 0.70, 1.00, 0.76, { nTop: 2.1, nBot: 2.4 }),
    sec(-0.010, 0.90, 1.12, 0.90, { nTop: 2.5, nBot: 2.5 }),
    sec(0.070, 1.00, 1.08, 0.96, { nTop: 2.8, nBot: 2.7 }),
    sec(0.150, 0.96, 0.96, 0.93, { nTop: 2.8, nBot: 2.7 }),
    sec(0.215, 0.84, 0.76, 0.84, { nTop: 2.7, nBot: 2.6 }),
    sec(0.252, 0.62, 0.50, 0.66, { nTop: 2.8, nBot: 2.8 }),
    sec(0.268, 0.30, 0.22, 0.34, { nTop: 3.0, nBot: 3.0 }),
    sec(0.272, 0.05, 0.04, 0.06, { nTop: 3.0, nBot: 3.0 }),
  ].map(s => {
    const fill = smooth(-0.5, -0.12, s.z), girth = destroyer ? 1 : 1.4;
    return { ...s, z: zf(s.z), w: s.w * R * (1 + (girth - 1) * fill), hTop: s.hTop * R * (1 + ((destroyer ? 1 : 1.3) - 1) * fill), hBot: s.hBot * R };
  });
  // The mantle as the references show it. A capital: twin blades at the tail, a long concave flare to angular
  // shoulders where it is widest, then a narrower, deeper, rounder abdomen down to the limb roots; the back is
  // peaked along a ridge and shallow, the belly deepens toward the emitter. A destroyer: a kite-shaped shield, flaring
  // from the tail's point to wing tips over the forward legs. Width and crown are shares of GIRTH and CROWN body
  // radii; depth below the centre line is in body radii, and under the hood is where it was, so the emitter and
  // everything laid out from it stay put.
  const TABLE: [number, number, number, number, number, number][] = destroyer ? [
    [-0.500, 0.03, 0.06, 0.02, 1.3, 1.8], [-0.440, 0.10, 0.22, 0.10, 1.3, 2.0], [-0.350, 0.26, 0.40, 0.22, 1.3, 2.1],
    [-0.250, 0.50, 0.56, 0.38, 1.35, 2.2], [-0.150, 0.82, 0.70, 0.56, 1.4, 2.3], [-0.060, 1.18, 0.82, 0.74, 1.45, 2.4],
    [0.010, 1.45, 0.92, 0.90, 1.5, 2.5], [0.050, 1.26, 0.94, 0.96, 1.8, 2.7], [0.100, 1.02, 0.92, 0.95, 2.3, 2.7],
    [0.150, 0.96, 0.90, 0.93, 2.7, 2.7], [0.215, 0.84, 0.76, 0.84, 2.7, 2.6], [0.252, 0.62, 0.50, 0.66, 2.8, 2.8],
    [0.268, 0.30, 0.22, 0.34, 3.0, 3.0], [0.272, 0.05, 0.04, 0.06, 3.0, 3.0],
  ] : [
    [-0.500, 0.02, 0.05, 0.03, 1.3, 1.8], [-0.430, 0.06, 0.15, 0.07, 1.3, 2.0], [-0.340, 0.14, 0.33, 0.14, 1.3, 2.1],
    [-0.250, 0.27, 0.62, 0.24, 1.35, 2.2], [-0.160, 0.52, 0.78, 0.36, 1.4, 2.3], [-0.085, 0.80, 0.90, 0.50, 1.5, 2.4],
    [-0.025, 0.97, 0.98, 0.66, 1.6, 2.5], [0.015, 1.00, 1.00, 0.80, 1.7, 2.6], [0.060, 0.88, 0.98, 0.92, 2.0, 2.7],
    [0.110, 0.76, 0.95, 0.95, 2.3, 2.7], [0.160, 0.70, 0.90, 0.93, 2.5, 2.7], [0.215, 0.62, 0.76, 0.84, 2.6, 2.6],
    [0.252, 0.46, 0.52, 0.66, 2.8, 2.8], [0.268, 0.22, 0.24, 0.34, 3.0, 3.0], [0.272, 0.04, 0.05, 0.06, 3.0, 3.0],
  ];
  const S: Section[] = TABLE.map(([z, w, hTop, hBot, nTop, nBot]) => {
    const stern = 1 - smooth(-0.45, 0.04, z);
    const arc = smooth(-0.5, -0.23, z) * (1 - smooth(-0.23, 0.1, z));
    // The base of the spine sits high behind the destroyer's face. Harbinger
    // has a heavy trapezoidal brow. The AU hull flares into a crown of sails.
    const beam = destroyer ? 1 : ascendant ? 1 + arc * 0.86 :
      harbinger ? 1.07 + 0.31 * arc + 0.14 * smooth(0.05, 0.22, z) : 1 + 0.03 * arc;
    const cy = R * (destroyer ? 0.72 : ascendant ? 0.38 : harbinger ? 0.12 : 0.24) * arc;
    return sec(zf(z), w * R * GIRTH * beam, hTop * R * CROWN * (1 + stern * 0.16), hBot * R,
      { cy, nTop: nTop + (harbinger ? 0.34 : 0), nBot });
  });
  /** Where the mantle is widest: the shoulders. */
  const shoulderZ = zf(destroyer ? 0.010 : 0.015);
  // Ventral cavity: the hood underside between the limb roots is recessed.
  const recess = (z: number, th: number): number => {
    let d = th - Math.PI; d = Math.atan2(Math.sin(d), Math.cos(d));
    const ang = 1 - smooth(0.30, 0.52, Math.abs(d));
    const zf = smooth(-0.06 * L, -0.01 * L, z) * (1 - smooth(0.165 * L, 0.205 * L, z));
    return 1 - 0.22 * ang * zf;
  };
  const hullGeom = tinted(loft(S, destroyer ? zf(-0.323) : aftZ, 0.272 * L, 28, 20, recess), pt => 1.03 - 0.07 * smooth(-R, R, -pt.y), false);
  const core = [hullGeom];

  const carapace: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];
  const detail: THREE.BufferGeometry[] = [];
  const seams: THREE.BufferGeometry[] = [];
  const lights: THREE.BufferGeometry[] = [];

  // --- The mantle's armour, laid out as the references show it: a raised spine plate down the back; either side
  // of it a dark panel crossed by ribs; outside that the pale rim plates, which wrap the mantle's edge and end at
  // the shoulders in a hard step that overhangs the abdomen; and plain bands under the edge. All are segmented at a
  // pitch of tens of metres, so the 2 km hull reads as plated.
  const bandPitch = L * (destroyer ? 0.075 : 0.04);
  // The tail aft of this is the twin blades' (below); the back's plates start where the blades end.
  const tineZ = zf(destroyer ? -0.274 : -0.3);
  const bandZ0 = tineZ - L * 0.01, panelZ0 = Math.max(zf(-0.33), bandZ0 + L * 0.01), panelZ1 = shoulderZ - L * 0.012;
  const run = (z0: number, z1: number, pitch: number, salt: number, each: (a: number, b: number, i: number) => void): void => {
    let z = z0, i = 0;
    while (z < z1 - pitch * 0.25) {
      const next = Math.min(z1, z + pitch * (0.8 + 0.4 * rnd(salt, i)));
      each(z, next, i);
      z = next; i++;
    }
  };
  // Spine plate.
  run(bandZ0, shoulderZ, bandPitch * 1.5, 3, (a, b, i) => carapace.push(tinted(shell(S, a, b + bandPitch * 0.1, -0.36, 0.36, 1, 4, 1.05, R * 0.04), 1.02 + 0.08 * rnd(10, i), 'curved')));
  for (const side of [-1, 1]) {
    const th = (a: number, b: number): [number, number] => (side > 0 ? [a, b] : [-b, -a]);
    // Rim plates: the whole flank at the tail, the edge alone once the panel opens.
    run(bandZ0, panelZ0, bandPitch * 1.3, 4 + side, (a, b, i) => carapace.push(tinted(shell(S, a, b + bandPitch * 0.08, ...th(0.42, 1.9), 1, 5, 1.04 + 0.02 * (i % 2), R * 0.035), 0.96 + 0.1 * rnd(11 + side, i), 'curved')));
    run(panelZ0, shoulderZ, bandPitch * 1.15, 6 + side, (a, b, i) => carapace.push(tinted(shell(S, a, b + bandPitch * 0.08, ...th(1.04, 1.9), 1, 4, 1.05 + 0.025 * (i % 2), R * 0.04), 0.96 + 0.1 * rnd(13 + side, i), 'curved')));
    // The shoulder: the last rim plate carried forward at the mantle's full width over the narrowing abdomen.
    const wide = sectionAt(S, shoulderZ).w;
    carapace.push(tinted(shell(S, shoulderZ, shoulderZ + L * (destroyer ? 0.05 : 0.07), ...th(1.04, 1.86), 2, 4, (z) => 1.07 * wide / sectionAt(S, z).w * (1 - 0.1 * smooth(shoulderZ, shoulderZ + L * 0.07, z)), R * 0.05), 1.05, 'curved'));
    // The dark panel and its ribs.
    dark.push(tinted(shell(S, panelZ0, panelZ1, ...th(0.4, 1.06), 6, 3, 1.012, R * 0.02), 0.96, 'curved'));
    run(panelZ0 + bandPitch * 0.3, panelZ1, bandPitch * 0.78, 8 + side, (a, b) => carapace.push(tinted(shell(S, a, a + (b - a) * 0.22, ...th(0.4, 1.06), 1, 3, 1.034, R * 0.022), 1.0, 'curved')));
    // Plain bands under the edge.
    run(zf(destroyer ? -0.314 : -0.44), zf(-0.015), bandPitch * 1.4, 15 + side, (a, b, i) => carapace.push(tinted(shell(S, a, b + bandPitch * 0.08, ...th(1.98, 2.62), 1, 3, 1.03 + 0.02 * (i % 2), R * 0.035), 0.94 + 0.1 * rnd(16 + side, i), 'curved')));
  }
  // Inlaid paired gills behind the shoulder. The lamellae follow the
  // actual section table so their shadow stays anchored to the flank.
  for (const side of [-1, 1]) {
    const field = (t: number, phase: number, raise: number): THREE.Vector3 => {
      const z = zf((destroyer ? -0.132 : -0.167) + phase * (destroyer ? 0.157 : 0.207) - 0.028 * t);
      return sectionPoint(sectionAt(S, z), side * (1.481 + 0.571 * t), raise, new THREE.Vector3());
    };
    const inset = (a: number, b: number, depth: number, n: number) =>
      grid(n, 3, (i, j, o) => o.copy(field(j / 3, a + (b - a) * i / n, depth)), side < 0);
    dark.push(tinted(inset(0, 1, 1.121, 7), 0.24));
    for (let i = 0; i < 7; i++) {
      const u = (i + 0.25) / 7;
      carapace.push(tinted(inset(u, u + 0.036, 1.142, 1), 0.9 + 0.08 * (i % 2), 'curved'));
      seams.push(tinted(inset(u + 0.05, u + 0.056, 1.127, 1), 1));
    }
  }
  const bands = 7;
  // Dorsal ridge: a raised keel along the spine, embedded into the blade's top edge.
  const ridgePts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const z = destroyer ? zf(-0.318) + (0.174 * L - zf(-0.318)) * i / 16 :
      zf(-0.46) + (0.46 * L + 0.2 * L) * i / 16;
    const s = sectionAt(S, z);
    ridgePts.push(new THREE.Vector3(0, s.cy + s.hTop * 0.95, z));
  }
  carapace.push(tinted(keel(ridgePts, t => R * (0.035 + 0.085 * Math.min(1, t * 1.4)), t => R * (0.07 + 0.2 * Math.min(1, t * 1.4)) * (1 - 0.55 * smooth(0.75, 1, t))), 1.05));
  // Broad paired fins grow from the shoulders, tapering into articulated
  // layers. The negative space is open to the sky from both sides.
  for (const side of [-1, 1]) {
    const along = new THREE.Vector3(1, 0, 0);
    const plate = (stations: number[][], tone: number, across = along) => blade(
      stations.map(([z, x, y, w, d]): Scute => [new THREE.Vector3(side * R * x, R * y, zf(z)), w * R, d * R]), across, tone);
    if (destroyer) {
      // Two prongs and a swept back, chipped lower spur, v2 REF-024.
      core.push(plate([
        [-0.492, 0.131, 0.012, 0.060, 0.086], [-0.39, 0.166, 0.43, 0.081, 0.15],
        [-0.29, 0.245, 0.88, 0.16, 0.24], [-0.18, 0.44, 1.16, 0.34, 0.33],
        [-0.04, 0.78, 0.82, 0.51, 0.35], [0.066, 0.87, 0.39, 0.33, 0.24],
      ], 1.08, new THREE.Vector3(1, 0, 0)));
      carapace.push(plate([[-0.193, 1.54, 0.48, 0.02, 0.019], [-0.114, 1.13, 0.56, 0.27, 0.16],
        [-0.038, 0.89, 0.55, 0.57, 0.24], [0.08, 0.72, 0.20, 0.44, 0.31]], 1.17));
      dark.push(plate([[-0.14, 1.33, 0.36, 0.034, 0.04], [0, 1.05, 0.2, 0.42, 0.26],
        [0.105, 0.67, -0.17, 0.26, 0.12]], 0.72));
    } else if (ascendant) {
      // Three swept, separate lamellae on each flank. Their tips turn up
      // around an axial channel, with a thinner inner return below each.
      for (let i = 0; i < 3; i++) {
        const z = 0.065 - i * 0.096, x = 1.1 - i * 0.32, y = 0.14 + 0.33 * i;
        carapace.push(plate([
          [z - 0.355, x + 1.75, y + 0.82, 0.015, 0.02], [z - 0.305, x + 1.62, y + 0.55, 0.138, 0.16],
          [z - 0.22, x + 1.34, y + 0.31, 0.26, 0.25], [z - 0.12, x + 0.92, y + 0.08, 0.42, 0.32],
          [z - 0.04, x + 0.28, y, 0.46, 0.29], [z + 0.036, x - 0.25, y - 0.21, 0.18, 0.125],
        ], 0.92 + i * 0.1));
        dark.push(plate([[z - 0.293, x + 1.69, y + 0.41, 0.022, 0.04],
          [z - 0.173, x + 1.19, y - 0.13, 0.23, 0.18], [z - 0.055, x + 0.32, y - 0.20, 0.35, 0.32],
          [z, x - 0.34, y - 0.23, 0.29, 0.16]], 0.7));
      }
    } else {
      // A short, sharp overhang hides the shoulder socket from above.
      // Its leading rim folds over the upper arm, tapering into the keel.
      const lip = harbinger ? 1.77 : vanguard ? 1.77 : 1.5;
      if (vanguard) {
        // The vanguard carries a pair of swept flukes under its long, serrated collar.
        // The dark inner face and pale return tuck into the same rib as the lip.
        const axis = new THREE.Vector3(1, -0.36 * side, 0);
        dark.push(plate([
          [-0.149, 0.61, 0.13, 0.24, 0.24], [-0.089, 1.05, 0.041, 0.38, 0.34],
          [-0.009, 1.59, -0.11, 0.275, 0.189], [0.029, 1.699, -0.216, 0.014, 0.025],
        ], 1.17, axis));
        carapace.push(plate([
          [-0.168, 0.66, 0.375, 0.049, 0.1], [-0.087, 1.094, 0.233, 0.256, 0.21],
          [-0.002, 1.677, 0.008, 0.19, 0.115], [0.052, 1.717, -0.147, 0.02, 0.02],
        ], 1.37, axis));
        // Forked dorsal fairing and a strip of luminous tissue along the inside edge.
        carapace.push(plate([
          [-0.465, 0.109, 0.072, 0.024, 0.036], [-0.334, 0.159, 0.393, 0.097, 0.153],
          [-0.184, 0.197, 0.683, 0.136, 0.179], [-0.076, 0.193, 0.814, 0.128, 0.148],
          [0.038, 0.043, 0.791, 0.026, 0.037],
        ], 1.21, axis));
        const edge = [[-0.448, 0.111, 0.081], [-0.334, 0.124, 0.542],
          [-0.184, 0.159, 0.855], [-0.076, 0.16, 0.951], [0.012, 0.047, 0.891]];
        seams.push(taperedTube(new THREE.CatmullRomCurve3(edge.map(([z,x,y]) =>
          new THREE.Vector3(side * R * x, R * y, zf(z)))), t => R * (0.002 + 0.016 * Math.sin(Math.PI * t)), 11, 4));
      }
      carapace.push(plate([
        [-0.25, 0.318, 0.29, 0.07, 0.12], [-0.158, 0.681, 0.356, 0.156, 0.195],
        [-0.076, lip * 0.73, 0.282, 0.27, 0.246], [-0.024, lip, 0.138, 0.129, 0.124],
        [-0.011, lip + 0.167, 0.031, 0.017, 0.021],
      ], 1.14, new THREE.Vector3(1, -0.4 * side, 0)));
      const x = harbinger ? 1.39 : 1.22;
      const crest = [[-0.295, 0.18, 0.40, 0.058, 0.06], [-0.197, x * 0.35, 0.491, 0.198, 0.09],
        [-0.12, x * 0.63, 0.50, 0.30, 0.154], [-0.041, x * 0.84, 0.456, 0.29, 0.18],
        [0.046, x * 0.96, 0.39, 0.22, 0.19], [0.119, x * 0.96, 0.19, 0.02, 0.03]];
      carapace.push(plate(crest, harbinger ? 0.92 : 1.17, new THREE.Vector3(1, -0.39 * side, 0)));
    }
  }
  // On a destroyer the pair of prongs is the structural tail. Both
  // prongs share the hull batch, leaving the centreline open to space.
  const hullMesh = new THREE.Mesh(core.length === 1 ? hullGeom : mergeTinted(core), m.hull);
  hullMesh.name = 'hull';
  group.add(hullMesh);
  // Split tail: two tall thin blades with a dark slit between them, over the spinal housing.
  if (!destroyer) {
    const at0 = sectionAt(S, tineZ), bladeTop = at0.hTop * 1.06 + at0.cy;
    for (const side of [-1, 1]) {
      const tine: Section[] = [
        sec(aftZ - R * 0.02, R * 0.014, R * 0.06, R * 0.02, { nTop: 3, nBot: 3, cx: side * R * 0.05 }),
        sec((aftZ + tineZ) / 2, R * 0.04, bladeTop * 0.62, R * 0.07, { nTop: 3, nBot: 3, cx: side * R * 0.11 }),
        sec(tineZ, R * 0.06, bladeTop, R * 0.1, { nTop: 3, nBot: 3, cx: side * R * 0.19 }),
      ];
      carapace.push(tinted(loft(tine, tine[0].z, tineZ, 3, 8, 1), side > 0 ? 1.08 : 1.03));
    }
    dark.push(tinted(loft([
      sec(aftZ, R * 0.02, R * 0.03, R * 0.02),
      sec((aftZ + tineZ) / 2, R * 0.085, bladeTop * 0.44, R * 0.1, { nTop: 3, nBot: 2.5 }),
      sec(tineZ + L * 0.012, R * 0.15, bladeTop * 0.8, R * 0.13, { nTop: 3, nBot: 2.5 }),
    ], aftZ, tineZ + L * 0.012, 3, 8, 1), 0.96));
  }

  // Under the mantle: the folded arms along the belly, each from a bearing at the flank, lying forward and inward
  // with a pale tip; and a chain of lights down the keel.
  if (!destroyer) {
    for (const side of [-1, 1]) {
      const folds = harbinger || ascendant ? [-0.2, -0.125, -0.05] : [-0.196, -0.09];
      for (const [i, frac] of folds.entries()) {
        const z = zf(frac), s = sectionAt(S, z), reach = L * (0.1 + 0.012 * i);
        const root = sectionPoint(s, Math.PI - side * 0.8, 0.96, new THREE.Vector3());
        const bend = harbinger ? 0.49 : 0.34;
        const point = (u: number, x: number, y: number) =>
          root.clone().add(new THREE.Vector3(side * x * R, -y * R, u * reach));
        const girth = (t: number) => R * (0.14 - 0.07 * t) * (0.7 + 0.3 * s.w / (R * GIRTH));
        const axis = new THREE.Vector3(-1, 0.45 * side, 0);
        const knee = point(0.51, bend, 0.28);
        carapace.push(blade([[root, girth(0), girth(0)],
          [point(0.19, bend * 0.65, 0.14), R * 0.21, R * 0.17], [knee, R * 0.13, R * 0.09]], axis, 0.97));
        carapace.push(blade([[knee, R * 0.12, R * 0.1], [point(0.7, bend * 0.86, 0.41), R * 0.157, R * 0.13],
          [point(0.93, 0.04, 0.43), R * 0.102, R * 0.08], [point(1.14, -0.37, 0.33), R * 0.013, R * 0.012]], axis, 1.42));
        dark.push(tinted(new THREE.SphereGeometry(girth(0) * 1.25, 6, 4).translate(root.x, root.y, root.z), 0.98, false));
      }
    }
    for (let i = 0; i < 9; i++) {
      const z = zf(-0.4) + (zf(-0.03) - zf(-0.4)) * i / 9, s = sectionAt(S, z + L * 0.012);
      seams.push(new THREE.BoxGeometry(R * 0.03, R * 0.02, L * 0.022).translate(0, s.cy - s.hBot * 1.01, z + L * 0.012));
    }
  }

  // --- Hood: stepped overlapping shells, largest and proudest aft, each split at
  // a different angle on each side so the two flanks are not mirror copies.
  const hoodShells = [
    { z0: -0.06, z1: 0.05, arc: 2.6, outer: 1.10, k: 1.04 },
    { z0: 0.03, z1: 0.125, arc: 2.5, outer: 1.065, k: 0.97 },
    { z0: 0.105, z1: 0.19, arc: 2.35, outer: 1.035, k: 1.02 },
    { z0: 0.17, z1: 0.236, arc: 1.9, outer: 1.015, k: 0.95 },
    { z0: 0.226, z1: 0.269, arc: 2.1, outer: 1.045, k: 1.0 },
  ];
  const hoodThick = R * 0.05;
  hoodShells.forEach((h, idx) => {
    // Panel seams at different angles on each flank; every panel is one planar
    // facet row with its own standoff so the hood steps like stacked armour.
    const b1 = 0.5 + 0.7 * rnd(20 + idx, 1), b2 = 0.5 + 0.7 * rnd(20 + idx, 2);
    const gap = 0.043;
    const pieces: [number, number][] = [[-h.arc, -b2 - gap], [-b2 + gap, -gap], [gap, b1 - gap], [b1 + gap, h.arc]];
    pieces.forEach(([t0, t1], piece) => {
      const nt = Math.max(2, Math.round((t1 - t0) / 0.26));
      const outer = h.outer + 0.03 * (rnd(30 + idx, piece) - 0.5);
      carapace.push(tinted(shell(S, h.z0 * L, h.z1 * L, t0, t1, 1, nt, outer, hoodThick), h.k + 0.03 * (rnd(35 + idx, piece) - 0.5), 'curved'));
    });
    // A thin pale seam along each exposed forward lip.
    const lipZ = h.z1 * L - hoodThick * 0.4;
    const pts: THREE.Vector3[] = [];
    for (let j = 0; j <= 10; j++) pts.push(sectionPoint(sectionAt(S, lipZ), -h.arc * 0.72 + (h.arc * 1.44) * j / 10, h.outer + 0.004, new THREE.Vector3()));
    seams.push(taperedTube(new THREE.CatmullRomCurve3(pts), () => R * 0.009, 10, 4));
  });

  // --- Ventral cavity furniture: ring ribs, longitudinal rails and round mechanical ports.
  const cavity = (extra: number) => (z: number, th: number) => recess(z, th) + extra;
  // Harbinger has a series of interlocking sternum guards. The destroyer
  // carries short paired rib ends, leaving a deep central channel.
  const ribs = harbinger ? 7 : destroyer ? 5 : 4;
  for (let i = 0; i < ribs; i++) {
    const z = L * (0.005 + 0.135 * i / (ribs - 1));
    const half = L * (harbinger ? 0.009 : 0.008);
    if (destroyer) {
      for (const side of [-1, 1]) {
        const mid = Math.PI + side * (0.24 + i * 0.018);
        detail.push(tinted(shell(S, z - half, z + half, mid - 0.19, mid + 0.19, 1, 3, cavity(0.086), R * 0.045), 1.08));
      }
    } else {
      const arc = harbinger ? 0.61 - 0.035 * i : 0.44;
      const reach = harbinger ? (i % 2 ? 0.067 : 0.1) : 0.055;
      detail.push(tinted(shell(S, z - half, z + half, Math.PI - arc, Math.PI + arc, 1, 6, cavity(reach), R * 0.03), 0.95));
    }
  }
  for (const side of [-1, 1]) {
    const th = Math.PI + side * 0.21;
    detail.push(tinted(shell(S, -0.03 * L, 0.175 * L, th - 0.03, th + 0.03, 4, 1, cavity(0.045), R * 0.03), 1.04));
    for (let i = 0; i < 2; i++) {
      const z = L * (0.035 + i * 0.085), pth = Math.PI + side * 0.34;
      const s = sectionAt(S, z);
      const c = sectionPoint(s, pth, recess(z, pth) - 0.02, new THREE.Vector3());
      const axis = new THREE.Vector3(c.x - s.cx, c.y - s.cy, 0).normalize();
      dark.push(tinted(cylinderAlong(c, axis, R * 0.085, R * 0.09, 10), 0.94));
      const rim = new THREE.TorusGeometry(R * 0.085, R * 0.014, 4, 10);
      rim.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis));
      rim.translate(c.x + axis.x * R * 0.045, c.y + axis.y * R * 0.045, c.z);
      detail.push(tinted(rim, 1.05));
    }
  }

  // The chevron is set into the carapace between the dark gills. Two
  // tapered banks per side and a bright broken edge form a luminous V.
  for (const side of [-1, 1]) {
    const project = (u: number, v: number, height: number) => {
      const z = zf((destroyer ? -0.035 : -0.096) + 0.078 * u + 0.041 * v);
      const theta = side * (0.13 + v * 0.94);
      return sectionPoint(sectionAt(S, z), theta, height, new THREE.Vector3());
    };
    const stripe = (u: number, v: number, width: number, height: number) => grid(1, 6,
      (i, j, out) => out.copy(project(u + width * i, v * j / 6, height)), side < 0);
    dark.push(tinted(stripe(0, 1, 0.77, 1.129), 0.61));
    for (let k = 0; k < (harbinger ? 3 : 2); k++) {
      seams.push(stripe(0.1 + k * 0.205, 0.75 - 0.125 * k, harbinger ? 0.036 : 0.112, 1.142));
    }
    // Arched cheek guard turning over the outer edge of the mask.
    const brow = (x: number, y: number, z: number, w: number, depth: number): Scute =>
      [new THREE.Vector3(side * R * x, R * y, L * z), R * w, R * depth];
    const axes = new THREE.Vector3(1, -0.79 * side, 0);
    const flank = harbinger ? 1.14 : destroyer ? 0.97 : ascendant ? 1.07 : 0.91;
    carapace.push(blade([
      brow(flank, 0.19, 0.107, 0.11, 0.09), brow(flank * 0.81, 0.426, 0.16, 0.33, 0.17),
      brow(flank * 0.61, 0.433, 0.226, 0.25, 0.169), brow(0.393, 0.282, 0.255, 0.185, 0.15),
      brow(harbinger ? 0.35 : 0.224, destroyer ? -0.015 : -0.178, 0.276, 0.055, 0.036),
    ], axes, 1.03));
    if (destroyer) {
      for (let i = 0; i < 3; i++) {
        seams.push(new THREE.OctahedronGeometry(A * (i === 0 ? 0.048 : 0.029))
          .translate(side * A * (0.1 + i * 0.112), -A * (0.11 + 0.071 * i), L * (0.273 - i * 0.0018)));
      }
    }
  }

  // --- Limbs. Articulated, rigid mechanical limbs: every segment is solid metal
  // moving only about shoulder/elbow bearings. Pivots are lightweight Transform
  // nodes named for the rig; the geometry is never deformed or skinned.
  // Static merged stand-ins keep distant/bulk Reapers at two limb draw calls.
  const armLen = L * armFactor;
  // Positions around the hood, maximum bend, vertical offset and relative
  // reach. The two smaller capital outriggers fold against the flanks.
  const stations = destroyer ? [
    { th: 1.89, z: 0.023, spread: 2.34, drop: 0.30, root: 0.57, span: 0.83 },
    { th: 2.66, z: 0.131, spread: 1.80, drop: 0.16, root: 0.51, span: 1 },
  ] : harbinger ? [
    { th: 1.80, z: 0.072, spread: 1.34, drop: 0.26, root: 0.61, span: 0.97 },
    { th: 2.64, z: 0.136, spread: 1.14, drop: 0.23, root: 0.53, span: 1 },
  ] : ascendant ? [
    { th: 1.51, z: 0.012, spread: 2.25, drop: -0.09, root: 0.49, span: 0.84 },
    { th: 2.04, z: 0.074, spread: 1.82, drop: 0.12, root: 0.6, span: 0.99 },
    { th: 2.77, z: 0.14, spread: 1.53, drop: 0.31, root: 0.54, span: 1 },
  ] : vanguard ? [
    { th: 1.54, z: 0.03, spread: 1.13, drop: 0.25, root: 0.395, span: 0.59 },
    { th: 2.06, z: 0.093, spread: 1.42, drop: 0.62, root: 0.62, span: 0.942 },
    { th: 2.71, z: 0.145, spread: 0.88, drop: 0.53, root: 0.48, span: 1 },
  ] : [
    { th: 1.52, z: 0.03, spread: 0.84, drop: 0.34, root: 0.37, span: 0.63 },
    { th: 2.01, z: 0.093, spread: 1.12, drop: 0.39, root: 0.55, span: 0.965 },
    { th: 2.66, z: 0.145, spread: 0.945, drop: 0.48, root: 0.50, span: 1 },
  ];
  const staticArms: THREE.BufferGeometry[] = [];
  const staticSeams: THREE.BufferGeometry[] = [];
  const bake = (g: THREE.BufferGeometry, offset: THREE.Vector3): THREE.BufferGeometry => g.clone().translate(offset.x, offset.y, offset.z);
  const radial = 8;
  for (let i = 0; i < n; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const st = stations[Math.floor(i / 2)];
    const th = side * st.th;
    const z = st.z * L;
    const s = sectionAt(S0, z);
    const root = sectionPoint(s, th, 0.9, new THREE.Vector3());
    const outward = new THREE.Vector3(root.x - s.cx, (root.y - s.cy) * 0.9, 0).normalize();
    const fwd = new THREE.Vector3(0, 0, 1);
    const joint = new THREE.Vector3().crossVectors(outward, fwd).normalize();
    const forwardPair = Math.floor(i / 2) === stations.length - 1;
    const reach = forwardPair ? (fwdZ - root.z) / 1.005 : armLen * st.span;
    const crescent = !destroyer && !harbinger && !ascendant && i < 2;
    const elbowZ = destroyer ? 0.37 : harbinger || crescent ? 0.5 : 0.462;
    const upperEnd = outward.clone().multiplyScalar(R * st.spread).add(new THREE.Vector3(0, -R * (sovereign ? 0.25 : 0.025), reach * elbowZ));
    const lowerEnd = outward.clone().multiplyScalar(-R * st.spread * (destroyer ? 0.16 : vanguard ? 0.5 : 0.33))
      .add(new THREE.Vector3(0, -R * st.drop, reach * (0.82 - elbowZ)));
    const rootR = R * st.root;
    const upperR = (t: number) => rootR * (0.67 - 0.28 * t);
    const lowerR = (t: number) => rootR * (sovereign ? 0.46 - 0.23 * t : 0.37 - 0.19 * t);
    // Both curves share the hinge axis. Scales cannot drift apart from
    // the bone, even when a single plate crosses an inflection.
    const shield = (curve: THREE.Curve<THREE.Vector3>, ribs: number[][], tone: number) => blade(
      ribs.map(([t, high, w, d]): Scute => [
        curve.getPointAt(t).addScaledVector(outward, high * rootR), w * rootR, d * rootR,
      ]), joint, tone);

    const pivot = new THREE.Group();
    pivot.name = 'reaper-shoulder';
    pivot.userData = { reaperRig: 'shoulder', index: i, side: Math.sign(outward.x) || 1, destroyer, hinge: joint.toArray() };
    pivot.position.copy(root);
    group.add(pivot);

    const upperCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(),
      outward.clone().multiplyScalar(R * st.spread * (destroyer ? 0.76 : 0.69))
        .addScaledVector(fwd, reach * elbowZ * (destroyer ? 0.24 : 0.38)),
      upperEnd,
    ]);
    const upper = new Sweep(upperCurve, 0.88);
    const upperParts = [
      tinted(upper.sleeve(0, 1, 6, 6, upperR), 0.31, 'round'),
      shield(upperCurve, [[0, 0, 0.49, 0.53], [0.18, 0.36, 0.98, 0.61],
        [0.38, 0.48, destroyer ? 1.31 : 0.88, 0.59], [0.62, 0.5, destroyer ? 0.97 : 0.65, 0.43],
        [destroyer ? 0.96 : 0.79, 0.51, 0.13, 0.18]], 1.14),
      shield(upperCurve, [[0.51, 0.19, 0.45, 0.29], [0.72, 0.31, 0.69, 0.41],
        [0.94, 0.38, 0.48, 0.29], [1, 0.37, 0.28, 0.17]], 0.91),
      tinted(upper.ring(0.28, 0.345, 6, upperR, () => 1.18), 0.68, 'round'),
    ];
    if (!crescent) {
      // The dark socket behind each shield is fed by a pair of lighter ribs.
      for (let k = 0; k < 2; k++) {
        const t = 0.51 + k * 0.075;
        upperParts.push(tinted(upper.ring(t, t + 0.033, 6, upperR, () => 1.14), 1.04, 'round'));
      }
    }
    const upperGeom = mergeTinted(upperParts);
    const upperMesh = new THREE.Mesh(upperGeom, m.shell);
    upperMesh.name = 'reaper-arm-plate';
    pivot.add(upperMesh);
    staticArms.push(bake(upperGeom, root));
    // Bearing recessed in the hood.
    const bearing = bearingAlloy(tinted(cylinderAlong(outward.clone().multiplyScalar(rootR * 0.3), joint, rootR * 0.71, rootR * 1.49, radial), 0.65));
    const bearingMesh = new THREE.Mesh(bearing, m.shell);
    bearingMesh.name = 'reaper-joint';
    pivot.add(bearingMesh);
    staticArms.push(bake(bearing, root));
    const filament = (curve: THREE.Curve<THREE.Vector3>, coords: number[][]) =>
      taperedTube(new THREE.CatmullRomCurve3(coords.map(([t, high]) =>
        curve.getPointAt(t).addScaledVector(outward, high * rootR))), t => rootR * (0.024 - 0.013 * t), 5, 4);
    const stripe = filament(upperCurve, [[0.39, 1.09], [0.62, 0.962], [0.75, 0.786]]);
    const upperSeamGeom = vanguard ? mergeGeometries([
      stripe, filament(upperCurve, [[0.08, 0.73], [0.178, 0.989], [0.38, 1.09]]),
    ])! : stripe;
    const upperSeam = new THREE.Mesh(upperSeamGeom, m.seam);
    upperSeam.name = 'reaper-arm-seam';
    pivot.add(upperSeam);
    staticSeams.push(bake(upperSeamGeom, root));

    const elbow = new THREE.Group();
    elbow.name = 'reaper-elbow';
    elbow.userData = { reaperRig: 'elbow', index: i, side: Math.sign(outward.x) || 1, destroyer, hinge: joint.toArray() };
    elbow.position.copy(upperEnd);
    pivot.add(elbow);
    const elbowWorld = root.clone().add(upperEnd);

    // The distal plate folds back over a separate tension rail. Open sky
    // remains visible through the gap as the limb swings out.
    const lowerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(), lowerEnd.clone().multiplyScalar(0.47).addScaledVector(outward, rootR * 0.29), lowerEnd,
    ]);
    const lower = new Sweep(lowerCurve, 0.84);
    const lowerParts = [
      tinted(lower.sleeve(0, 1, 5, 6, lowerR), 0.36, 'round'),
      shield(lowerCurve, [[0.015, 0.23, 0.34, 0.28], [0.245, 0.34, destroyer ? 0.96 : 0.62, 0.46],
        [0.59, 0.26, 0.51, 0.38], [0.88, 0.15, 0.30, 0.2], [1, 0.16, 0.068, 0.09]], 1.23),
      shield(lowerCurve, [[0, -0.23, 0.2, 0.17], [0.28, -0.62, 0.16, 0.11],
        [0.65, -0.65, 0.105, 0.079], [0.99, -0.07, 0.12, 0.12]], 0.55),
      bearingAlloy(tinted(lower.ring(0.81, 0.91, 6, lowerR, () => 1.5), 1.42, 'round')),
    ];
    const hook = (z: number, offset: number) => lowerEnd.clone().addScaledVector(fwd, reach * z)
      .addScaledVector(outward, -offset * rootR);
    lowerParts.push(blade([[hook(-0.05, -0.08), rootR * 0.17, rootR * 0.13],
      [hook(0.031, 0.08), rootR * 0.31, rootR * 0.27], [hook(0.094, 0.38), rootR * 0.077, rootR * 0.11]], joint, 0.89));
    const lowerGeom = mergeTinted(lowerParts);
    const lowerMesh = new THREE.Mesh(lowerGeom, m.shell);
    lowerMesh.name = 'reaper-arm-tip';
    elbow.add(lowerMesh);
    staticArms.push(bake(lowerGeom, elbowWorld));
    // Mechanical knuckle: a cylinder across the joint axis with two piston rods bridging the bend.
    const knuckleR = upperR(1) * 1.21;
    const knuckleParts = [tinted(cylinderAlong(new THREE.Vector3(), joint, knuckleR, knuckleR * 2.37, radial), 0.56)];
    const lowerDir = lowerEnd.clone().normalize();
    const upperDir = upperEnd.clone().normalize();
    for (const sgn of [-1, 1]) {
      const boss = joint.clone().multiplyScalar(sgn * knuckleR * 1.22);
      knuckleParts.push(bearingAlloy(tinted(cylinderAlong(boss, joint, knuckleR * 0.774, knuckleR * 0.194, 8), 1.64)));
      const hub = boss.clone().addScaledVector(joint, sgn * knuckleR * 0.091);
      knuckleParts.push(tinted(cylinderAlong(hub, joint, knuckleR * 0.42, knuckleR * 0.089, 6), 0.31));
      const a = upperDir.clone().multiplyScalar(-reach * 0.07).addScaledVector(outward, knuckleR * 1.05).addScaledVector(joint, sgn * knuckleR * 0.55);
      const b = lowerDir.clone().multiplyScalar(reach * 0.08).addScaledVector(outward, knuckleR * 0.95).addScaledVector(joint, sgn * knuckleR * 0.55);
      knuckleParts.push(bearingAlloy(tinted(cylinderBetween(a, b, knuckleR * 0.16, 5), 1.28)));
      knuckleParts.push(tinted(cylinderBetween(a, a.clone().lerp(b, 0.45), knuckleR * 0.24, 5), 0.67));
    }
    const knuckleGeom = mergeTinted(knuckleParts);
    const knuckle = new THREE.Mesh(knuckleGeom, m.shell);
    knuckle.name = 'reaper-joint';
    elbow.add(knuckle);
    staticArms.push(bake(knuckleGeom, elbowWorld));
    const lowerSeamGeom = filament(lowerCurve, [[0.25, 0.824], [0.59, 0.662], [0.83, 0.448]]);
    const lowerSeam = new THREE.Mesh(lowerSeamGeom, m.seam);
    lowerSeam.name = 'reaper-arm-seam';
    elbow.add(lowerSeam);
    staticSeams.push(bake(lowerSeamGeom, elbowWorld));
    const rake = vanguard ? (crescent ? 2.49 : 1.58) : crescent ? 2.15 : destroyer ? 0.49 : harbinger ? 1.37 : ascendant ? 1.82 : 1.14;
    const clawGeom = blade([[hook(0.009, 0.15), rootR * 0.13, rootR * 0.19],
      [hook(0.063, 0.25), rootR * 0.23, rootR * 0.31], [hook(0.128, 0.51 * rake), rootR * 0.17, rootR * 0.225],
      [hook(0.168, 0.76 * rake), rootR * 0.079, rootR * 0.119],
      [hook(crescent ? 0.161 : 0.185, rake), rootR * 0.007, rootR * 0.009]], joint, 1.38);
    const claw = new THREE.Mesh(clawGeom, m.shell);
    claw.name = 'reaper-claw';
    elbow.add(claw);
    staticArms.push(bake(clawGeom, elbowWorld));
  }
  const staticHull = new THREE.Mesh(mergeTinted(staticArms), m.shell);
  staticHull.name = 'reaper-static-arms';
  staticHull.visible = false;
  group.add(staticHull);
  const staticLights = new THREE.Mesh(mergeTinted(staticSeams), m.seam);
  staticLights.name = 'reaper-static-seams';
  staticLights.visible = false;
  group.add(staticLights);

  // --- Weapon aperture: the single dominant emitter in a dark faceted cowl, lower-forward.
  const eyeZ = L * 0.2;
  const eyeY = -A * 0.85;
  const cowl = tinted(zCylinder(A * 0.30, A * 0.38, A * 0.32, 12, true), 0.95);
  cowl.translate(0, eyeY, eyeZ - A * 0.01);
  // Leave the lens visible even when the high-detail iris is culled.
  const trim = new THREE.RingGeometry(A * 0.148, A * 0.3, 12);
  dark.push(cowl, tinted(trim.translate(0, eyeY, eyeZ + A * 0.15), 0.94));
  const lensGeom = new THREE.SphereGeometry(A * 0.2, 12, 7);
  lensGeom.scale(1, 1, 0.55);
  const eye = new THREE.Mesh(lensGeom, p.engine);
  eye.position.set(0, eyeY, eyeZ);
  eye.name = 'eye';
  group.add(eye);
  // Iris: a bright warm ring just inside the cowl so the eye reads at distance.
  const iris = new THREE.Mesh(new THREE.TorusGeometry(A * 0.23, A * 0.022, 4, 18), m.iris);
  iris.position.set(0, eyeY, eyeZ + A * 0.1);
  iris.name = 'eye';
  group.add(iris);
  if (harbinger) {
    // Harbinger's own face: four lesser eyes in a row above the emitter, two a side.
    for (const x of [-0.62, -0.34, 0.34, 0.62]) {
      const lesser = new THREE.SphereGeometry(A * 0.075, 6, 4);
      lesser.scale(1, 0.7, 0.5);
      lesser.translate(x * A, eyeY + A * (0.34 - 0.1 * Math.abs(x)), eyeZ + A * (0.16 - 0.14 * Math.abs(x)));
      lights.push(lesser);
      dark.push(tinted(zCylinder(A * 0.1, A * 0.12, A * 0.1, 8).translate(x * A, eyeY + A * (0.34 - 0.1 * Math.abs(x)), eyeZ + A * (0.11 - 0.14 * Math.abs(x))), 0.95));
    }
  }
  // Armoured shutters expose the emitter as it charges. These never alter
  // weapon timing or the collision model: just hinged plates above the eye.
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * TAU;
    const shutter = new THREE.Group();
    shutter.name = 'reaper-shutter';
    shutter.userData = { reaperRig: 'shutter', index: i };
    shutter.position.set(Math.cos(angle) * A * 0.13, eyeY + Math.sin(angle) * A * 0.13, eyeZ + A * 0.16);
    shutter.rotation.z = angle;
    const plate = new THREE.Mesh(tinted(new THREE.BoxGeometry(A * 0.18, A * 0.065, A * 0.19), 0.97), m.hullDark);
    plate.name = 'aperture-shutter';
    plate.position.set(A * 0.065, 0, 0);
    shutter.add(plate);
    group.add(shutter);
  }

  // Five short jointed facial mandibles around the cowl, distinct from the
  // locomotor limbs. The head moves in very small increments, like heavy actuators.
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI * 0.88 + (Math.PI * 0.76 * i / 4);
    const r = A * 0.56;
    const jointGroup = new THREE.Group();
    jointGroup.name = 'reaper-mandible';
    jointGroup.userData = { reaperRig: 'mandible', index: i, side: Math.cos(a) >= 0 ? 1 : -1, destroyer };
    jointGroup.position.set(Math.cos(a) * r, eyeY + A * 0.1 + Math.sin(a) * A * 0.16, L * 0.225);
    const central = i === 2 && !destroyer && !harbinger && !ascendant;
    const length = (central ? 0.335 : destroyer ? 0.221 : 0.113) * L * (1 - 0.093 * Math.abs(i - 2));
    const spread = Math.cos(a) * A;
    const point = (z: number, x: number, y: number) =>
      new THREE.Vector3(spread * x, -A * (y + (central ? 0.56 * Math.sin(z * 2.27) + 0.212 : 0)), z * length);
    const thickness = central ? 0.176 : destroyer ? 0.134 : 0.11;
    const axis = new THREE.Vector3(-1, -0.33 * Math.cos(a), 0).normalize();
    const mandible = (nodes: number[][], tone: number) => blade(nodes.map(([z, x, y, w, d]): Scute =>
      [point(z, x, y), w * A * thickness, d * A * thickness]), axis, tone);
    const feelerParts = [
      mandible([[0, 0, central ? -0.142 : 0.057, 0.74, 0.63], [0.22, 0.22, 0.255, 1, 0.77],
        [0.48, 0.28, 0.32, 0.65, 0.7]], 0.62),
      mandible([[0.406, 0.27, 0.303, 0.53, 0.6], [0.56, 0.319, 0.32, 0.91, 0.79],
        [0.791, 0.217, 0.28, 0.62, 0.59], [1, 0.02, 0.157, 0.046, 0.045]], 1.21),
    ];
    if (central) {
      // Two overlapping cheek plates taper into one hooked central fang.
      for (const side of [-1, 1]) {
        const fork = (z: number, x: number, y: number) => point(z, 0, y).addScaledVector(new THREE.Vector3(side, 0, 0), A * x);
        feelerParts.push(blade([[fork(0.182, 0.108, 0.221), A * 0.073, A * 0.09],
          [fork(0.419, 0.134, 0.277), A * 0.102, A * 0.096], [fork(0.679, 0.114, 0.31), A * 0.06, A * 0.082],
          [fork(0.834, 0.075, 0.27), A * 0.014, A * 0.009]], axis, 0.82));
      }
    }
    const feeler = new THREE.Mesh(mergeTinted(feelerParts), m.shell);
    feeler.name = 'reaper-mandible-tip';
    jointGroup.add(feeler);
    group.add(jointGroup);
  }

  // --- Emitters: a dim tail housing glow and a few small crimson running lights.
  const tailGlow = zCylinder(R * 0.06, R * 0.03, R * 0.4, 6);
  tailGlow.translate(0, 0, zf(-0.44));
  if (!destroyer) lights.push(tailGlow);
  else for (const side of [-1, 1]) {
    seams.push(new THREE.OctahedronGeometry(0.038 * R).translate(side * R * 0.131, 0.012 * R, zf(-0.491)));
  }
  const light = (z: number, th: number, scale: number) => {
    const s = sectionAt(S, z);
    const c = sectionPoint(s, th, scale, new THREE.Vector3());
    const g = new THREE.BoxGeometry(R * 0.035, R * 0.035, R * 0.11);
    g.translate(c.x, c.y, c.z);
    lights.push(g);
  };
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) light(L * (-0.02 + i * 0.075), side * 1.35, 1.12);
    light(zf(-0.22), side * 0.55, 1.07);
    if (!destroyer) light(zf(-0.34), side * 0.6, 1.07);
  }
  // Pale seams along two of the band gaps on the blade.
  for (const side of [-1, 1]) {
    const pts: THREE.Vector3[] = [];
    for (let j = 0; j <= 8; j++) {
      const z = destroyer ? zf(-0.26) + (0.21 * L) * j / 8 : zf(-0.40) + (0.36 * L) * j / 8;
      pts.push(sectionPoint(sectionAt(S, z), side * (TAU / bands) * 1.0, 1.045, new THREE.Vector3()));
    }
    seams.push(taperedTube(new THREE.CatmullRomCurve3(pts), () => R * 0.011, 8, 4));
  }

  const carapaceMesh = new THREE.Mesh(mergeTinted(carapace), m.shell);
  carapaceMesh.name = 'carapace';
  group.add(carapaceMesh);
  const darkMesh = new THREE.Mesh(mergeTinted(dark), m.hullDark);
  darkMesh.name = 'hullDark';
  group.add(darkMesh);
  const plateMesh = new THREE.Mesh(mergeTinted(detail), m.shell);
  plateMesh.name = 'plates';
  group.add(plateMesh);
  const seamMesh = new THREE.Mesh(mergeTinted(seams), m.seam);
  seamMesh.name = 'seams';
  group.add(seamMesh);
  const lightMesh = new THREE.Mesh(mergeTinted(lights), p.windows);
  lightMesh.name = 'lights';
  group.add(lightMesh);

  const lift = sovereign || harbinger ? shapeMantle(
    [hullMesh.geometry, carapaceMesh.geometry, darkMesh.geometry, plateMesh.geometry, seamMesh.geometry, lightMesh.geometry],
    L, R, harbinger, vanguard,
  ) : () => 0;
  group.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(group);
  // Scale the inner skeleton once. Engine nodes, the aperture and refits
  // are in outer-root coordinates, as are mounts supplied by the simulation.
  const overall = destroyer ? 1.6 : ascendant ? 300 : opts.spines ? 24 : 20;
  const fit = overall / Math.max(1e-6, bounds.max.z - bounds.min.z);
  const centreZ = (bounds.max.z + bounds.min.z) / 2;
  // Normalise the *whole articulated skeleton* under a single internal
  // rig transform. Baking transforms into each mesh would break local joints,
  // while scaling the outer root would also affect simulation placement.
  const model = new THREE.Group();
  model.name = 'reaper-model-root';
  while (group.children.length) model.add(group.children[0]);
  model.position.z = -centreZ * fit;
  model.scale.setScalar(fit);
  group.add(model);
  const point = (x: number, y: number, z: number) => new THREE.Vector3(x * fit, y * fit, (z - centreZ) * fit);
  return {
    group,
    engineNodes: [point(0, lift(-L * 0.46), -L * 0.46), point(0, eyeY, eyeZ + A * 0.1)],
    // The aperture sprite is kept small: the emitter itself is the light source.
    glowScales: [0.1, 0.55],
    lengthUnits: overall,
    muzzle: point(0, eyeY, eyeZ + A * 0.15),
    glowColor: opts.tint ?? 0xff5a1f,
  };
}

/** Sovereign, the singular vanguard. Its flukes share the mantle batch in every LOD. */
export const buildSovereign = (): BuiltShip => buildReaper({
  length: 11, arms: 6, armLengthFactor: 0.8, bodyRadiusFactor: 0.092, anchorRadiusFactor: 0.10,
  variant: 'sovereign', tint: 0xff2517,
});

/** Sovereign-class capital ship: a 1.33 km mantle on a 2 km hull. */
export const buildReaperCapital = (): BuiltShip => buildReaper({ length: 11, arms: 6, armLengthFactor: 0.8, bodyRadiusFactor: 0.09, anchorRadiusFactor: 0.10 });

/** Reaper destroyer: 160 m, four heavy legs dominating a compact body. */
export const buildReaperDestroyer = (): BuiltShip => buildReaper({ length: 0.95, arms: 4, armLengthFactor: 0.75, bodyRadiusFactor: 0.185, anchorRadiusFactor: 0.2, variant: 'destroyer' });

/** Extragalactic Ascendant — derived from the unmistakable Sovereign anatomy,
 * keeping material plates and independently articulated appendages.
 * The scale is an AU render datum, not an attempt to match a canon mesh.
 */
export const buildReaperAscendant = (): BuiltShip => {
  const built = buildReaper({ length: 11, arms: 6, armLengthFactor: .87, bodyRadiusFactor: .105, anchorRadiusFactor: .12, spines: true, variant: 'ascendant', tint: 0x9c2932 });
  built.glowColor = 0xb53439;
  built.group.name = 'Ascendant Reaper — extragalactic AU';
  return built;
};

/** Harbinger: broader hood, longer and more splayed limbs, lateral scythes, dorsal fins, amber illumination. */
export const buildHarbinger = (): BuiltShip => buildReaper({ length: 13.2, arms: 4, armLengthFactor: 0.8, bodyRadiusFactor: 0.10, anchorRadiusFactor: 0.115, spines: true, tint: 0xffa040, variant: 'harbinger' });
