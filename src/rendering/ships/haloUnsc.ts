import * as THREE from 'three';
import { at, rot, taperedBox, zCylinder } from '../geometry';
import { finish, parts, type Parts } from './crossover';
import { finPanel, mirrorX, wingPanel } from './fighterKit';
import { loft, type LoftStation } from './loft';
import type { BuiltShip } from './types';

/**
 * Models for the classes in data/haloUnsc.ts, by class id. Merged into the model registry (ships/index.ts).
 *
 * Each hull is laid out from the pictures the owner's reference atlas holds of that class; the catalogue entry
 * and the picture ids are given on each builder. They are procedural geometry written here: no mesh or texture is
 * taken from anything, and nothing of a picture is used but what it shows. The pictures are mostly one or two
 * oblique views, so on every hull the sides the pictures do not show (most undersides and sterns, and every plan
 * view but the Halberd's) are reconstruction, in the manner of the sides they do show. The proportions of breadth
 * and height to length are read off the pictures and are approximate.
 *
 * The UNSC's look, from the atlas's guidance: functional armour blocks, a visible axial gun, hangars, clustered
 * engines, and gaps and protrusions that are each class's own. What makes each recognisable is said on its builder.
 * A weapon is drawn where its hardpoint is: MAC bores, missile pod banks, launch tubes, hangar mouths.
 *
 * Everything is in shares of the hull's length, +z the bow, y up. `complete` scales the whole to the catalogue
 * length and centres it, as the Marathon and the Infinity are (ships/halo.ts).
 */

type Ring = readonly (readonly [number, number])[];

/**
 * The paint of a UNSC hull's markings: the pale bands, hull numbers and deck lines the pictures show on gunmetal
 * armour. The expansion hulls use a cooler, less metallic paint than Marathon and Infinity.
 */
const MARKING = new THREE.MeshStandardMaterial({ color: 0xbfc5c2, metalness: 0.3, roughness: 0.62 });

/** Scale to the class's length, centre, and give the accent mesh the marking paint. */
function complete(p: Parts, lengthUnits: number, engines: THREE.Vector3[], muzzle: THREE.Vector3, scales?: number[]): BuiltShip {
  const built = finish(p, 'unsc', lengthUnits, engines, muzzle, scales);
  const accent = built.group.getObjectByName('accent') as THREE.Mesh | undefined;
  if (accent) accent.material = MARKING;
  return built;
}

const st = (z: number, w: number, top: number, bottom = top, y = 0, x = 0): LoftStation => ({ z, w, top, bottom, y, x });
/** An armour slab through stations: a rectangle with its edges cut off, flat shaded. */
const slab = (stations: LoftStation[], chamfer = 0.3): THREE.BufferGeometry => loft(stations, { section: 'chamfer', chamfer });
/** A straight slab from z0 to z1 spanning y0 to y1, of half-width w, centred at x. */
const bar = (w: number, y0: number, y1: number, z0: number, z1: number, x = 0, chamfer = 0.3): THREE.BufferGeometry =>
  slab([st(z0, w, (y1 - y0) / 2, (y1 - y0) / 2, (y0 + y1) / 2, x), st(z1, w, (y1 - y0) / 2, (y1 - y0) / 2, (y0 + y1) / 2, x)], chamfer);
/** A plain box by its extents. */
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): THREE.BufferGeometry =>
  at(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

/**
 * A closed solid through cross-sections of any outline, flat shaded. Every ring has the same number of points,
 * given anticlockwise seen from the bow, starting low to starboard (as loft.ts orders its own); a ring whose
 * points coincide closes the solid to a point. For the sections a chamfered rectangle cannot make: a roof, a wedge.
 */
export function polyLoft(rings: readonly { z: number; pts: Ring }[]): THREE.BufferGeometry {
  const o = [...rings].sort((a, b) => a.z - b.z), n = o[0].pts.length, positions: number[] = [], indices: number[] = [];
  for (const r of o) for (const [x, y] of r.pts) positions.push(x, y, r.z);
  for (let i = 0; i < o.length - 1; i++) {
    for (let j = 0; j < n; j++) {
      const a = i * n + j, b = i * n + (j + 1) % n, c = (i + 1) * n + j, d = (i + 1) * n + (j + 1) % n;
      indices.push(a, b, c, b, d, c);
    }
  }
  const cap = (ring: number, forward: boolean): void => {
    const centre = positions.length / 3, pts = o[ring].pts;
    positions.push(pts.reduce((s, q) => s + q[0], 0) / n, pts.reduce((s, q) => s + q[1], 0) / n, o[ring].z);
    for (let j = 0; j < n; j++) {
      const a = ring * n + j, b = ring * n + (j + 1) % n;
      if (forward) indices.push(centre, a, b); else indices.push(centre, b, a);
    }
  };
  cap(0, false);
  cap(o.length - 1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

/** A roof section: flat below at −b, walls up to s, then sloping in to a ridge of half-width r at height t. */
const roof = (w: number, s: number, t: number, r: number, b: number, y = 0): Ring =>
  [[w, y - b], [w, y + s], [r, y + t], [-r, y + t], [-w, y + s], [-w, y - b]];

/** Drive nozzles on a stern: a dark bell and a lit disc inside it, [x, y, radius] each (as ships/halo.ts has them). */
function nozzles(p: Parts, list: readonly (readonly [number, number, number])[], z: number): { nodes: THREE.Vector3[]; scales: number[] } {
  const nodes: THREE.Vector3[] = [], scales: number[] = [], largest = Math.max(...list.map((n) => n[2]));
  for (const [x, y, r] of list) {
    p.hullDark.push(at(zCylinder(r * 1.18, r, r * 1.5, 12, true), x, y, z + r * 0.6));
    p.engine.push(at(zCylinder(r * 0.86, r * 0.86, r * 0.12, 12), x, y, z + r * 0.2));
    nodes.push(new THREE.Vector3(x, y, z));
    scales.push(0.45 + 0.55 * r / largest);
  }
  return { nodes, scales };
}

/** A MAC barrel along the axis from z0 to its muzzle at z1: a dark tube, a pale collar at the muzzle, a lit bore. */
function mac(p: Parts, x: number, y: number, z0: number, z1: number, r: number): void {
  p.hullDark.push(at(zCylinder(r, r, z1 - z0, 8), x, y, (z0 + z1) / 2));
  p.hull.push(at(zCylinder(r * 1.3, r * 1.3, r * 1.6, 8, true), x, y, z1 - r * 1.4));
  p.engine.push(at(zCylinder(r * 0.62, r * 0.62, r * 0.2, 8), x, y, z1 + r * 0.02));
}

/**
 * A bank of Archer pods on a flank: a dark panel standing just proud of the plating at x, and on it a grid of pale
 * cell caps, `cols` along the hull and `rows` up it. (y, z) is the bank's middle; `cell` the pitch of the grid.
 */
function podBank(p: Parts, side: number, x: number, y: number, z: number, cols: number, rows: number, cell: number): void {
  const len = cols * cell, height = rows * cell, t = cell * 0.22;
  p.hullDark.push(box(Math.min(side * x, side * (x + t)), Math.max(side * x, side * (x + t)), y - height / 2 - cell * 0.15, y + height / 2 + cell * 0.15, z - len / 2 - cell * 0.15, z + len / 2 + cell * 0.15));
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const cz = z - len / 2 + (i + 0.5) * cell, cy = y - height / 2 + (j + 0.5) * cell, x0 = side * (x + t), x1 = side * (x + t * 1.6);
    p.accent.push(box(Math.min(x0, x1), Math.max(x0, x1), cy - cell * 0.32, cy + cell * 0.32, cz - cell * 0.32, cz + cell * 0.32));
  }
}

/** A hangar mouth in a flank at x: a dark recess `len` long and `h` high about (y, z), lit along its sill. */
function hangar(p: Parts, side: number, x: number, y: number, z: number, len: number, h: number, t = 0.004): void {
  const x0 = side * (x - t), x1 = side * (x + t * 0.5), l0 = side * (x + t * 0.5), l1 = side * (x + t * 0.9);
  p.hullDark.push(box(Math.min(x0, x1), Math.max(x0, x1), y - h / 2, y + h / 2, z - len / 2, z + len / 2));
  p.windows.push(box(Math.min(l0, l1), Math.max(l0, l1), y - h * 0.4, y - h * 0.26, z - len * 0.4, z + len * 0.4));
}

/** A Shiva launch tube on a deck: a raised collar with a dark hatch and a pale ring, at (x, y, z), of radius r. */
function silo(p: Parts, x: number, y: number, z: number, r: number): void {
  p.hull.push(at(new THREE.CylinderGeometry(r * 1.25, r * 1.5, r * 0.9, 8), x, y + r * 0.45, z));
  p.accent.push(at(new THREE.CylinderGeometry(r * 1.02, r * 1.02, r * 0.16, 8), x, y + r * 0.96, z));
  p.hullDark.push(at(new THREE.CylinderGeometry(r * 0.7, r * 0.7, r * 0.16, 8), x, y + r * 1.04, z));
}

/** A point-defence turret: a small drum with two short barrels pointing ahead; `down` hangs it under the hull. */
function turret(p: Parts, x: number, y: number, z: number, r: number, down = false): void {
  const s = down ? -1 : 1;
  p.hullDark.push(at(new THREE.CylinderGeometry(r, r * 1.2, r * 0.9, 8), x, y + s * r * 0.45, z));
  for (const dx of [-0.4, 0.4]) p.hullDark.push(at(zCylinder(r * 0.16, r * 0.16, r * 1.8, 5), x + dx * r, y + s * r * 0.6, z + r * 1.1));
}

/** A row of running lights along a flank. */
function lights(p: Parts, side: number, x: number, y: number, z0: number, z1: number, count: number, size = 0.004): void {
  for (let i = 0; i < count; i++) p.windows.push(at(new THREE.BoxGeometry(size * 0.6, size, size * 2.4), side * x, y, z0 + (z1 - z0) * (i + 0.5) / count));
}

/** Flush flank markings. One outward-facing quad per stroke, merged into the parent material.
 * x is the distance from the centre plane. shear gives a slant for hazard bands. */
export function flank(side: number, x: number, y: number, z: number, h: number, w: number, shear = 0): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) - side * shear * pos.getY(i) / h);
  return at(g.rotateY(side * Math.PI / 2), side * x, y, z);
}

/** Small two-digit yard stencils use the last two digits of each class's atlas ID.
 * Their backplates sit on the outer armour. Both sides read left to right. */
export function registry(p: Parts, side: number, code: string, x: number, y: number, z: number, h: number): void {
  const segments = ['012345', '12', '01643', '01623', '5612', '05623', '056423', '012', '0123456', '015623'];
  const layout = [[0, 0.44], [0.24, 0.22], [0.24, -0.22], [0, -0.44], [-0.24, -0.22], [-0.24, 0.22], [0, 0]];
  for (let i = 0; i < 2; i++) for (const segment of segments[Number(code[i])]) {
    const [dx, dy] = layout[Number(segment)];
    p.accent.push(flank(side, x, y + dy * h, z - side * h * (dx + (i - 0.5) * 0.78), h * (dx ? 0.37 : 0.124), h * (dx ? 0.135 : 0.52)));
  }
}

// End plates and centreline tension rails on the three frigate families.
// Spacing leaves the gap between the upper and lower prongs visible from the side.
function frigateSpine(p: Parts, code: string, x: number, y: number, z: number, height: number): void {
  for (const side of SIDES) {
    const beam = side * (x + 0.002);
    p.hull.push(at(taperedBox(0.012, height * 0.92, 0.091, 0.88, 0.94), beam, y, z));
    registry(p, side, code, x + 0.009, y, z, height * 0.48);
    for (let i = 0; i < 4; i++) {
      const atZ = 0.064 + i * 0.058;
      p.hullDark.push(at(new THREE.BoxGeometry(0.009, height * 0.66, 0.006), side * x, y, atZ));
      p.hull.push(at(new THREE.BoxGeometry(0.007, height * 0.34, 0.048), side * x, y, atZ + 0.029));
      p.windows.push(flank(side, x + 0.004, y - 0.005, atZ + 0.01, 0.003, 0.006));
    }
    p.hullDark.push(at(taperedBox(0.012, 0.014, 0.185, 0.74), side * (x * 0.48), y + height * 0.49, 0.154));
  }
}

const SIDES = [1, -1] as const;

/**
 * UNSC Charon-class light frigate (atlas HALO-009; pictures HALOIMG-101, a three-quarter view of the Forward Unto
 * Dawn from below her port bow, and HALOIMG-102, from under her keel).
 *
 * What makes her: the bow is two prongs one above the other, the upper a long box, the lower a shorter, deeper
 * pod, with the MAC's twin rails running out of the gap between them; behind, a tall narrow body with a long
 * sponson down each flank; and slung under the middle of the ship a hangar as big as either prong. The stern is a
 * block of engines between two armour fins that rake down and aft. Plan, deck and stern are reconstruction.
 */
export function buildUnscCharon(): BuiltShip {
  const p = parts();
  frigateSpine(p, '09', 0.044, 0.073, 0.405, 0.071);
  // Braced lower cargo frame and loading rails.
  for (const side of SIDES) {
    for (const z of [-0.314, -0.116]) {
      p.hull.push(at(rot(new THREE.BoxGeometry(0.018, 0.14, 0.018), 0.11, 0, side * 0.18), side * 0.082, -0.1, z));
      p.accent.push(flank(side, 0.094, -0.145, z + 0.004, 0.018, 0.016, 0.002));
    }
    p.hullDark.push(bar(0.009, -0.186, -0.166, -0.333, -0.094, side * 0.064));
  }
  // Upper prong: a long box to the bow, cut off square, with a pale band where she carries her number.
  p.hull.push(slab([st(-0.03, 0.045, 0.036, 0.034, 0.073), st(0.455, 0.043, 0.036, 0.034, 0.073), st(0.5, 0.034, 0.026, 0.026, 0.07)]));
  p.accent.push(bar(0.0462, 0.037, 0.111, 0.33, 0.356));
  // Two short blades stand out ahead of its upper corners.
  for (const side of SIDES) p.hullDark.push(box(side * 0.03 - 0.003, side * 0.03 + 0.003, 0.094, 0.104, 0.47, 0.5));
  // Lower prong: shorter and deeper.
  p.hull.push(slab([st(-0.03, 0.05, 0.036, 0.046, -0.066), st(0.31, 0.05, 0.036, 0.046, -0.066), st(0.37, 0.036, 0.024, 0.03, -0.062)]));
  p.accent.push(bar(0.0512, -0.111, -0.031, 0.21, 0.228));
  // The MAC between them: its housing on the lower prong's back, and two rails out to the muzzle.
  p.hullDark.push(bar(0.026, -0.03, 0.02, 0.02, 0.3, 0, 0.2));
  for (const side of SIDES) mac(p, side * 0.013, -0.006, 0.26, 0.47, 0.0085);
  // The body: tall and narrow, the dark structure showing where the prongs join it.
  p.hullDark.push(bar(0.04, -0.09, 0.1, -0.06, 0.03));
  p.hull.push(slab([st(-0.32, 0.07, 0.108, 0.086, 0), st(-0.05, 0.07, 0.108, 0.086, 0), st(0.0, 0.058, 0.1, 0.08, 0)]));
  for (const side of SIDES) {
    // The sponson down each flank, its five hatches, its lights.
    p.hull.push(slab([st(-0.3, 0.034, 0.03, 0.034, 0.004, side * 0.098), st(-0.02, 0.034, 0.03, 0.034, 0.004, side * 0.098), st(0.04, 0.02, 0.018, 0.02, 0.004, side * 0.084)]));
    for (let i = 0; i < 5; i++) p.hullDark.push(box(side * 0.132 - 0.0015, side * 0.132 + 0.0015, -0.016, 0.018, -0.27 + i * 0.05, -0.234 + i * 0.05));
    lights(p, side, 0.1335, -0.024, -0.28, -0.02, 5);
    // Archer pods in the body's shoulder, above the sponson.
    podBank(p, side, 0.07, 0.07, -0.09, 6, 2, 0.017);
    // The stern's armour fins: slabs standing off the engine block, raked down and aft.
    p.hull.push(at(rot(slab([st(-0.1, 0.012, 0.06, 0.1), st(0.02, 0.012, 0.07, 0.085), st(0.07, 0.01, 0.04, 0.04)], 0.4), 0.18, 0, side * -0.16), side * 0.118, 0.0, -0.4));
    p.hullDark.push(box(Math.min(side * 0.08, side * 0.112), Math.max(side * 0.08, side * 0.112), -0.03, 0.03, -0.44, -0.36));
  }
  // The hangar slung under the middle: a box with its forward face cut back, lit doors in its sides.
  p.hull.push(slab([st(-0.35, 0.068, 0.045, 0.062, -0.125), st(-0.1, 0.068, 0.045, 0.062, -0.125), st(-0.05, 0.058, 0.04, 0.024, -0.12)], 0.22));
  for (const side of SIDES) hangar(p, side, 0.068, -0.14, -0.22, 0.17, 0.05);
  for (const x of [-0.03, 0.03]) p.windows.push(box(x - 0.003, x + 0.003, -0.189, -0.187, -0.31, -0.14));
  // Bridge on the body's back, a mast behind it, and the point defence.
  p.hull.push(slab([st(-0.25, 0.03, 0.018, 0.018, 0.126), st(-0.17, 0.026, 0.016, 0.018, 0.126)], 0.35));
  p.windows.push(box(-0.02, 0.02, 0.13, 0.136, -0.17, -0.167));
  p.hullDark.push(box(-0.002, 0.002, 0.14, 0.175, -0.236, -0.226));
  turret(p, 0, 0.144, -0.2, 0.011);
  turret(p, 0, 0.108, -0.1, 0.009);
  // The engine block and its four drives.
  p.hullDark.push(slab([st(-0.49, 0.074, 0.09, 0.085), st(-0.32, 0.066, 0.1, 0.082)], 0.3));
  const { nodes, scales } = nozzles(p, [[0.036, 0.036, 0.034], [-0.036, 0.036, 0.034], [0.04, -0.042, 0.022], [-0.04, -0.042, 0.022]], -0.5);
  return complete(p, 4.9, nodes, new THREE.Vector3(0, -0.006, 0.47), scales);
}

/**
 * UNSC Paris-class heavy frigate (atlas HALO-028; pictures HALOIMG-126, the Savannah from above her starboard
 * quarter, and HALOIMG-127 and 128, both side views).
 *
 * The same two-pronged bow as the Charon and the MAC between, and there the likeness ends. She has no hangar
 * under her: her middle is a narrow waist with the bridge standing on it, and her after third is all armour, two
 * great slabs standing off the flanks with a pale stripe down each, so that from above she is an arrow, narrow at
 * the bow and broad at the stern. A keel fin hangs under the stern. One barrel, not two rails. Her underside and
 * what the armour stands on are reconstruction.
 */
export function buildUnscParis(): BuiltShip {
  const p = parts();
  frigateSpine(p, '28', 0.038, 0.054, 0.373, 0.058);
  // Stepped blast shields to either side of the identification band.
  for (const side of SIDES) {
    for (const z of [-0.394, -0.282]) {
      p.hull.push(at(new THREE.BoxGeometry(0.025, 0.13, 0.068), side * 0.154, -0.004, z));
      for (let j = 0; j < 4; j++) p.hullDark.push(flank(side, 0.167, 0.049 - j * 0.014, z, 0.006, 0.044));
    }
    p.hullDark.push(bar(0.013, 0.044, 0.071, -0.415, -0.247, side * 0.09));
    for (let j = 0; j < 4; j++) p.hull.push(at(new THREE.BoxGeometry(0.073, 0.01, 0.022), side * 0.098, 0.064, -0.4 + j * 0.045));
  }
  // Upper prong, long and slight; lower prong, shorter.
  p.hull.push(slab([st(-0.02, 0.04, 0.03, 0.028, 0.054), st(0.45, 0.037, 0.028, 0.026, 0.054), st(0.5, 0.028, 0.018, 0.02, 0.05)]));
  p.accent.push(bar(0.0412, 0.027, 0.085, 0.24, 0.262));
  p.hull.push(slab([st(-0.04, 0.044, 0.03, 0.036, -0.058), st(0.3, 0.042, 0.03, 0.034, -0.058), st(0.36, 0.03, 0.02, 0.022, -0.054)]));
  // The MAC: one heavy barrel between the prongs, in a housing that runs back into the waist.
  p.hullDark.push(bar(0.022, -0.03, 0.028, -0.02, 0.26, 0, 0.25));
  mac(p, 0, -0.002, 0.2, 0.455, 0.0145);
  // The waist, with the dark structure showing at its fore end, and the bridge tower on it.
  p.hullDark.push(bar(0.036, -0.085, 0.08, -0.03, 0.03));
  p.hull.push(slab([st(-0.16, 0.052, 0.086, 0.09, 0), st(-0.03, 0.048, 0.086, 0.088, 0), st(0.0, 0.04, 0.08, 0.08, 0)]));
  p.hull.push(slab([st(-0.125, 0.03, 0.03, 0.03, 0.116), st(-0.02, 0.026, 0.026, 0.03, 0.116), st(0.01, 0.018, 0.012, 0.03, 0.116)], 0.35));
  p.hull.push(slab([st(-0.11, 0.02, 0.014, 0.014, 0.158), st(-0.05, 0.017, 0.012, 0.014, 0.158)], 0.35));
  p.windows.push(box(-0.014, 0.014, 0.156, 0.162, -0.05, -0.047));
  p.hullDark.push(box(-0.002, 0.002, 0.17, 0.192, -0.098, -0.09));
  // The stern hull, and the keel fin hooked under it.
  p.hull.push(slab([st(-0.47, 0.07, 0.08, 0.094), st(-0.16, 0.07, 0.086, 0.094), st(-0.13, 0.056, 0.08, 0.086)]));
  p.hull.push(slab([st(-0.4, 0.014, 0.0, 0.03, -0.09), st(-0.33, 0.018, 0.0, 0.086, -0.09), st(-0.25, 0.016, 0.0, 0.092, -0.09), st(-0.19, 0.012, 0.0, 0.04, -0.09), st(-0.16, 0.01, 0.0, 0.012, -0.09)], 0.3));
  for (const side of SIDES) {
    // The stern armour: a thick slab standing off the flank, deepest aft, cut back to nothing at its fore end, striped.
    p.hull.push(slab([st(-0.475, 0.015, 0.07, 0.08, 0, side * 0.134), st(-0.44, 0.016, 0.096, 0.116, 0, side * 0.136), st(-0.27, 0.016, 0.096, 0.116, 0, side * 0.136), st(-0.21, 0.014, 0.07, 0.08, 0, side * 0.13), st(-0.155, 0.01, 0.02, 0.03, 0, side * 0.116)], 0.45));
    p.accent.push(box(Math.min(side * 0.1365, side * 0.1535), Math.max(side * 0.1365, side * 0.1535), -0.114, 0.094, -0.345, -0.315));
    // What it stands on: dark structure between the hull and the slab.
    p.hullDark.push(box(Math.min(side * 0.066, side * 0.124), Math.max(side * 0.066, side * 0.124), -0.06, 0.05, -0.43, -0.22));
    // A second, smaller plate low on the waist.
    p.hull.push(slab([st(-0.13, 0.008, 0.03, 0.04, -0.04, side * 0.062), st(0.0, 0.008, 0.026, 0.034, -0.04, side * 0.056), st(0.04, 0.006, 0.012, 0.014, -0.04, side * 0.05)], 0.4));
    // Archer pods: one long bank in the waist's shoulder each side, above that plate.
    podBank(p, side, 0.051, 0.05, -0.075, 10, 2, 0.014);
    lights(p, side, 0.1525, -0.08, -0.43, -0.37, 2);
    lights(p, side, 0.1525, -0.08, -0.3, -0.24, 2);
  }
  // The Shiva tube on the stern hull's back, and the point defence.
  silo(p, 0, 0.084, -0.3, 0.014);
  turret(p, 0, 0.086, -0.4, 0.011);
  turret(p, 0, 0.174, -0.08, 0.008);
  turret(p, 0, -0.094, -0.1, 0.01, true);
  p.hullDark.push(slab([st(-0.495, 0.064, 0.07, 0.082), st(-0.465, 0.07, 0.078, 0.09)], 0.3));
  const { nodes, scales } = nozzles(p, [[0.036, 0.014, 0.038], [-0.036, 0.014, 0.038], [0.04, -0.058, 0.02], [-0.04, -0.058, 0.02]], -0.5);
  return complete(p, 5.35, nodes, new THREE.Vector3(0, -0.002, 0.455), scales);
}

/**
 * UNSC Halberd-class light destroyer (atlas HALO-035; pictures HALOIMG-143, the Pioneer from below her port bow;
 * HALOIMG-144, a tactical display that shows her plan; HALOIMG-145, an untextured model from her port bow).
 *
 * Nothing like a frigate: one long wedge. Her upper hull is a roof, a ridge with a long sloping face down each
 * side, narrowing to the bow in plan and in profile to a chisel, with the two MAC barrels standing out through
 * its face; in plan she is an arrowhead. Under the after half hangs a dark, square-cut lower hull with a bay open
 * in its forward face; a stepped superstructure stands on the ridge aft, and a fin stands up and out from each
 * quarter. A band of paint crosses the roof abaft amidships (red in the picture; the palette has no red, so it
 * is drawn in the pale marking). Deck detail and the stern are reconstruction.
 */
export function buildUnscHalberd(): BuiltShip {
  const p = parts();
  // The roof: ridge and two long sloping faces, to a point at the bow.
  const upper: { z: number; pts: Ring }[] = [
    { z: -0.46, pts: roof(0.1, 0.016, 0.07, 0.028, 0.022) }, { z: -0.3, pts: roof(0.108, 0.018, 0.076, 0.028, 0.024) }, { z: 0.0, pts: roof(0.096, 0.016, 0.068, 0.022, 0.022) },
    { z: 0.3, pts: roof(0.066, 0.013, 0.05, 0.015, 0.02) }, { z: 0.43, pts: roof(0.044, 0.01, 0.036, 0.011, 0.018) },
    // The bow is a chisel: the ridge falls to a lip that stands out ahead of it, and the guns come out through that face.
    { z: 0.486, pts: roof(0.03, 0.002, 0.004, 0.008, 0.016) },
  ];
  p.hull.push(polyLoft(upper));
  // Paired intake shoulders follow the long rake of the roof.
  for (const side of SIDES) {
    p.hull.push(slab([st(-0.086, 0.019, 0.015, 0.019, 0.046, side * 0.06), st(0.2, 0.012, 0.012, 0.012, 0.04, side * 0.042), st(0.33, 0.006, 0.007, 0.01, 0.032, side * 0.03)]));
    p.hullDark.push(at(rot(taperedBox(0.012, 0.006, 0.24, 0.56), 0.031, -side * 0.063, 0), side * 0.055, 0.0585, 0.038));
    registry(p, side, '35', 0.086, -0.061, -0.136, 0.035);
    p.accent.push(flank(side, 0.086, -0.06, -0.178, 0.043, 0.008, -0.015));
  }
  // The band of paint across the roof.
  p.accent.push(polyLoft([{ z: -0.165, pts: roof(0.1025, 0.0185, 0.0735, 0.0265, 0.0245) }, { z: -0.135, pts: roof(0.1015, 0.0185, 0.0725, 0.026, 0.0245) }]));
  // The two MACs in the point of the bow.
  p.hullDark.push(bar(0.022, -0.006, 0.02, 0.38, 0.462, 0, 0.3));
  for (const side of SIDES) mac(p, side * 0.011, 0.007, 0.36, 0.5, 0.0072);
  // The lower hull under the after half: dark and square, cut back at its fore end, a bay lit in that face.
  p.hullDark.push(slab([st(-0.46, 0.072, 0.0, 0.085, -0.02), st(-0.02, 0.072, 0.0, 0.085, -0.02), st(0.07, 0.06, 0.0, 0.03, -0.02)], 0.2));
  p.windows.push(box(-0.04, 0.04, -0.074, -0.05, 0.026, 0.03));
  // Armour on the lower hull's flanks, and the Archer pods above it in the roof's side.
  for (const side of SIDES) {
    p.hull.push(slab([st(-0.4, 0.007, 0.03, 0.03, -0.062, side * 0.078), st(-0.08, 0.007, 0.03, 0.03, -0.062, side * 0.078), st(-0.03, 0.005, 0.016, 0.016, -0.062, side * 0.075)], 0.4));
    hangar(p, side, 0.0845, -0.064, -0.25, 0.1, 0.026, 0.003);
    // Pods laid on the sloping face: two rows of dark hatches with pale caps, tilted with the roof.
    for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) {
      const z = -0.285 + i * 0.022, u = 0.38 + j * 0.2, x = 0.104 - (0.104 - 0.027) * u, y = 0.018 + (0.074 - 0.018) * u;
      p.hullDark.push(at(rot(new THREE.BoxGeometry(0.016, 0.004, 0.017), 0, 0, side * -0.63), side * (x + 0.0015), y + 0.002, z));
      p.accent.push(at(rot(new THREE.BoxGeometry(0.01, 0.005, 0.011), 0, 0, side * -0.63), side * (x + 0.002), y + 0.003, z));
    }
    // A fin from each quarter, up and out, raked aft.
    p.hull.push(at(rot(slab([st(-0.1, 0.007, 0.004, 0.0, 0.0), st(-0.085, 0.007, 0.115, 0.0, 0.0), st(-0.03, 0.007, 0.1, 0.0, 0.0), st(0.08, 0.005, 0.004, 0.0, 0.0)], 0.3), 0, 0, side * -0.55), side * 0.06, 0.034, -0.39));
    lights(p, side, 0.0795, -0.094, -0.4, -0.1, 5);
  }
  // The superstructure on the ridge aft, in two steps with the bridge on top; the Shiva tube ahead of it; a mast;
  // and point defence under the lower hull.
  p.hull.push(slab([st(-0.455, 0.034, 0.03, 0.012, 0.074), st(-0.31, 0.032, 0.028, 0.012, 0.074), st(-0.27, 0.026, 0.008, 0.01, 0.074)], 0.4));
  p.hull.push(slab([st(-0.43, 0.022, 0.018, 0.0, 0.102), st(-0.35, 0.018, 0.014, 0.0, 0.102)], 0.4));
  p.windows.push(box(-0.013, 0.013, 0.106, 0.112, -0.35, -0.347));
  silo(p, 0, 0.069, -0.21, 0.011);
  p.hullDark.push(box(-0.0018, 0.0018, 0.118, 0.155, -0.41, -0.403));
  turret(p, 0.03, -0.105, -0.2, 0.01, true);
  turret(p, -0.03, -0.105, -0.2, 0.01, true);
  // An aerial under the bow.
  p.hullDark.push(at(rot(zCylinder(0.0016, 0.0026, 0.09, 5), 0.5, 0, 0), 0, -0.05, 0.2));
  p.hullDark.push(slab([st(-0.5, 0.08, 0.05, 0.09, -0.01), st(-0.455, 0.09, 0.06, 0.1, -0.01)], 0.3));
  const { nodes, scales } = nozzles(p, [[0.04, 0.012, 0.03], [-0.04, 0.012, 0.03], [0.04, -0.062, 0.024], [-0.04, -0.062, 0.024]], -0.505);
  return complete(p, 4.85, nodes, new THREE.Vector3(0, 0.007, 0.5), scales);
}

/**
 * UNSC Halcyon-class light cruiser, the Pillar of Autumn's class (atlas HALO-004; pictures HALOIMG-088 and 089,
 * both the same view of her starboard side).
 *
 * A tall slab-sided hull of six-sided section in four parts, as the side view has them: a blunt head with aerials
 * out ahead of it; a narrower neck with a band of paint round it; a long body with a square notch cut in its back,
 * a belt of armour with raked ends high on each flank and a dark band of bays below it; and a stern block taller
 * than the rest, raked at its fore edge. A long blister hangs under the body. One MAC bore in the head. The side
 * view is all the atlas has: her plan, her breadth, her stern and the armour standing off her quarters are
 * reconstruction.
 */
export function buildUnscHalcyon(): BuiltShip {
  const p = parts();
  const hex = 0.42;
  // Stern block: the tallest part, its fore edge raked.
  p.hull.push(slab([st(-0.47, 0.132, 0.14, 0.142), st(-0.27, 0.138, 0.148, 0.146), st(-0.225, 0.126, 0.112, 0.13)], hex));
  // The body, with the dark structure under its raised decks so that the notch in its back shows dark.
  p.hullDark.push(slab([st(-0.24, 0.112, 0.098, 0.122), st(0.3, 0.108, 0.094, 0.118)], hex));
  p.hull.push(slab([st(-0.235, 0.124, 0.112, 0.128), st(0.02, 0.124, 0.112, 0.128)], hex));
  p.hull.push(slab([st(0.085, 0.124, 0.112, 0.128), st(0.295, 0.118, 0.106, 0.124)], hex));
  p.hull.push(slab([st(0.02, 0.124, 0.084, 0.128), st(0.085, 0.124, 0.084, 0.128)], hex));
  // Neck, and the band of paint round it.
  p.hullDark.push(slab([st(0.29, 0.084, 0.09, 0.1), st(0.36, 0.084, 0.09, 0.1)], hex));
  p.accent.push(slab([st(0.305, 0.087, 0.093, 0.103), st(0.323, 0.087, 0.093, 0.103)], hex));
  // Head: blunt, stepped back to a dark nose with the MAC bore in it.
  p.hull.push(slab([st(0.35, 0.1, 0.098, 0.108), st(0.455, 0.096, 0.094, 0.104), st(0.475, 0.07, 0.07, 0.08)], hex));
  p.hullDark.push(slab([st(0.47, 0.056, 0.05, 0.062), st(0.492, 0.046, 0.04, 0.05)], 0.3));
  mac(p, 0, 0.004, 0.44, 0.498, 0.02);
  // Aerials out ahead of the head, and under it.
  for (const side of SIDES) p.hullDark.push(at(zCylinder(0.0022, 0.003, 0.06, 5), side * 0.05, -0.07, 0.47));
  p.hullDark.push(at(rot(zCylinder(0.002, 0.003, 0.09, 5), 0.6, 0, 0), 0, -0.13, 0.4));
  p.hull.push(slab([st(0.38, 0.03, 0.016, 0.0, 0.098), st(0.43, 0.026, 0.012, 0.0, 0.098)], 0.35));
  p.windows.push(box(-0.02, 0.02, 0.102, 0.108, 0.43, 0.433));
  for (const side of SIDES) {
    // The armour belt high on the flank: a long thick plate with raked ends, standing out from the body.
    p.hull.push(slab([st(-0.21, 0.01, 0.008, 0.008, 0.07, side * 0.128), st(-0.165, 0.016, 0.04, 0.04, 0.046, side * 0.134), st(0.22, 0.016, 0.04, 0.04, 0.046, side * 0.134), st(0.275, 0.008, 0.008, 0.008, 0.02, side * 0.124)], 0.3));
    // The dark band below it, and its bays.
    p.hullDark.push(box(Math.min(side * 0.122, side * 0.1265), Math.max(side * 0.122, side * 0.1265), -0.066, -0.008, -0.2, 0.26));
    for (let i = 0; i < 5; i++) {
      p.hull.push(box(Math.min(side * 0.1265, side * 0.1285), Math.max(side * 0.1265, side * 0.1285), -0.062, -0.012, -0.2 + i * 0.092, -0.192 + i * 0.092));
      p.windows.push(box(Math.min(side * 0.1265, side * 0.1275), Math.max(side * 0.1265, side * 0.1275), -0.05, -0.046, -0.17 + i * 0.092, -0.148 + i * 0.092));
    }
    // A block of armour standing off each quarter, so that she is broadest at the stern.
    p.hull.push(slab([st(-0.45, 0.012, 0.07, 0.07, 0.01, side * 0.152), st(-0.3, 0.012, 0.07, 0.07, 0.01, side * 0.152), st(-0.26, 0.008, 0.03, 0.03, 0.01, side * 0.146)], 0.4));
    // A second, lower belt under the band.
    p.hull.push(slab([st(-0.22, 0.008, 0.02, 0.02, -0.092, side * 0.126), st(0.2, 0.008, 0.02, 0.02, -0.092, side * 0.126), st(0.26, 0.006, 0.006, 0.006, -0.08, side * 0.122)], 0.3));
    // Archer batteries on the belt, forward.
    podBank(p, side, 0.15, 0.046, 0.03, 8, 3, 0.014);
    registry(p, side, '04', 0.165, -0.002, -0.37, 0.045);
    for (const z of [-0.139, 0.17]) {
      p.hull.push(at(rot(new THREE.BoxGeometry(0.018, 0.088, 0.033), -0.4, 0, 0), side * 0.146, 0.05, z));
      p.hullDark.push(flank(side, 0.156, 0.05, z, 0.066, 0.011, -0.028));
    }
    for (let j = 0; j < 5; j++) {
      const z = -0.153 + 0.092 * j;
      p.hull.push(flank(side, 0.1272, -0.031, z, 0.03, 0.057));
      p.windows.push(flank(side, 0.1282, -0.018, z, 0.004, 0.05));
    }
    p.hull.push(at(taperedBox(0.046, 0.032, 0.156, 0.62), side * 0.061, 0.135, -0.373));
    // Lifeboat hatches low on the stern block and lights along it.
    for (let i = 0; i < 5; i++) p.hullDark.push(box(Math.min(side * 0.137, side * 0.14), Math.max(side * 0.137, side * 0.14), -0.05, -0.026, -0.45 + i * 0.036, -0.428 + i * 0.036));
    lights(p, side, 0.1645, 0.05, -0.43, -0.31, 4);
    // Fins under the head.
    p.hullDark.push(at(rot(slab([st(-0.03, 0.004, 0.0, 0.03), st(0.02, 0.004, 0.0, 0.05), st(0.045, 0.003, 0.0, 0.012)], 0.3), 0, 0, side * 0.5), side * 0.05, -0.1, 0.4));
  }
  // The blister under the body.
  p.hull.push(slab([st(-0.3, 0.06, 0.0, 0.03, -0.128), st(-0.2, 0.068, 0.0, 0.054, -0.128), st(0.06, 0.068, 0.0, 0.054, -0.128), st(0.14, 0.05, 0.0, 0.02, -0.128)], 0.3));
  for (const side of SIDES) lights(p, side, 0.0685, -0.16, -0.18, 0.04, 6);
  // The Shiva tubes on the stern block's back, and the point defence.
  silo(p, 0.03, 0.146, -0.34, 0.013);
  silo(p, -0.03, 0.146, -0.34, 0.013);
  turret(p, 0, 0.148, -0.42, 0.012);
  turret(p, 0, 0.112, 0.2, 0.012);
  turret(p, 0, 0.112, -0.1, 0.012);
  turret(p, 0, -0.182, -0.05, 0.012, true);
  // The drive: a dark cowl, two primaries and four secondaries.
  p.hullDark.push(slab([st(-0.497, 0.12, 0.12, 0.126), st(-0.465, 0.13, 0.136, 0.14)], hex));
  const { nodes, scales } = nozzles(p, [[0.058, 0.04, 0.05], [-0.058, 0.04, 0.05], [0.09, -0.07, 0.026], [-0.09, -0.07, 0.026], [0.032, -0.082, 0.026], [-0.032, -0.082, 0.026]], -0.5);
  return complete(p, 11.7063, nodes, new THREE.Vector3(0, 0.004, 0.498), scales);
}

/**
 * UNSC Epoch-class heavy carrier (atlas HALO-037; pictures HALOIMG-149, a painting from above her port bow;
 * HALOIMG-150, a grey model from above her starboard bow; HALOIMG-151, from below her port bow).
 *
 * Three things one over another. A broad thin flight deck, widest amidships and stepping in toward both ends.
 * On it, down the middle, a spine of armour blocks with gaps between, tallest aft, with a small bridge tower. And
 * under it a narrower lower hull, so that the deck overhangs it like eaves, with the hangar bays lit in the
 * shadow underneath. The bow is a hooded frame with the two MAC bores inside it. The stern is reconstruction.
 */
export function buildUnscEpoch(): BuiltShip {
  const p = parts();
  // The lower hull.
  p.hull.push(slab([st(-0.48, 0.066, 0.0, 0.07, -0.006), st(0.3, 0.066, 0.0, 0.07, -0.006), st(0.42, 0.05, 0.0, 0.056, -0.006)], 0.3));
  p.hullDark.push(slab([st(-0.44, 0.04, 0.0, 0.022, -0.074), st(0.2, 0.04, 0.0, 0.022, -0.074), st(0.3, 0.03, 0.0, 0.008, -0.074)], 0.3));
  // The flight deck, in three widths.
  p.hull.push(bar(0.084, -0.018, 0.004, -0.47, 0.44, 0, 0.5));
  p.hull.push(slab([st(-0.4, 0.084, 0.004, 0.018), st(-0.36, 0.114, 0.004, 0.018), st(0.16, 0.114, 0.004, 0.018), st(0.22, 0.084, 0.004, 0.018)], 0.5));
  p.hull.push(slab([st(-0.33, 0.114, 0.004, 0.018), st(-0.29, 0.142, 0.004, 0.018), st(-0.02, 0.142, 0.004, 0.018), st(0.04, 0.114, 0.004, 0.018)], 0.5));
  // Deck lines: a pale stripe down each wing of the deck and bars across it.
  for (const side of SIDES) {
    p.accent.push(box(side * 0.097 - 0.003, side * 0.097 + 0.003, 0.004, 0.0052, -0.36, 0.15));
    for (const z of [-0.3, -0.16, -0.02]) p.accent.push(box(Math.min(side * 0.086, side * 0.136), Math.max(side * 0.086, side * 0.136), 0.004, 0.0052, z - 0.003, z + 0.003));
  }
  // The spine: armour blocks with the dark structure showing between them.
  p.hullDark.push(bar(0.03, 0.0, 0.04, -0.47, 0.42, 0, 0.2));
  const blocks: [number, number, number, number][] = [[-0.475, -0.33, 0.054, 0.106], [-0.31, -0.16, 0.048, 0.09], [-0.14, -0.01, 0.044, 0.07], [0.01, 0.2, 0.042, 0.058], [0.22, 0.4, 0.046, 0.054]];
  for (const [z0, z1, w, top] of blocks) p.hull.push(slab([st(z0, w, top, 0.0, 0.004), st(z1 - 0.02, w, top, 0.0, 0.004), st(z1, w * 0.86, top * 0.8, 0.0, 0.004)], 0.32));
  p.accent.push(bar(0.0472, 0.004, 0.0585, 0.3, 0.318));
  // The bridge tower on the third block.
  p.hull.push(slab([st(-0.12, 0.022, 0.034, 0.0, 0.074), st(-0.06, 0.018, 0.03, 0.0, 0.074)], 0.35));
  p.windows.push(box(-0.014, 0.014, 0.092, 0.098, -0.06, -0.057));
  p.hullDark.push(box(-0.002, 0.002, 0.108, 0.145, -0.1, -0.092));
  // The hooded bow: a frame round a dark face, the two MAC bores in it.
  p.hull.push(slab([st(0.4, 0.056, 0.05, 0.062, 0.0), st(0.47, 0.058, 0.052, 0.064, 0.0), st(0.5, 0.05, 0.042, 0.054, 0.0)], 0.38));
  p.hullDark.push(bar(0.04, -0.044, 0.032, 0.48, 0.502, 0, 0.3));
  for (const side of SIDES) mac(p, side * 0.02, -0.008, 0.42, 0.506, 0.0125);
  for (const side of SIDES) {
    // Numbered island, deck elevators and broken centreline landing cues.
    registry(p, side, '37', 0.043, 0.033, 0.093, 0.028);
    for (const z of [-0.23, -0.09]) {
      p.hullDark.push(at(new THREE.BoxGeometry(0.028, 0.003, 0.079), side * 0.118, 0.004, z));
      p.hull.push(at(new THREE.BoxGeometry(0.024, 0.002, 0.068), side * 0.118, 0.0055, z));
      for (const dz of [-0.027, 0.027]) p.accent.push(at(new THREE.BoxGeometry(0.018, 0.002, 0.006), side * 0.118, 0.007, z + dz));
    }
    for (let i = 0; i < 12; i++) p.accent.push(at(new THREE.BoxGeometry(0.004, 0.002, 0.025), side * 0.068, 0.0045, -0.314 + i * 0.049));
    // Hangar bays under the eaves: four each side, lit in the shadow.
    for (const z of [-0.2, -0.06, 0.08, 0.22]) hangar(p, side, 0.066, -0.036, z, 0.1, 0.03, 0.003);
    // Archer batteries in the flanks of the after blocks.
    podBank(p, side, 0.054, 0.056, -0.4, 6, 3, 0.012);
    podBank(p, side, 0.048, 0.05, -0.235, 6, 3, 0.012);
    lights(p, side, 0.1405, -0.004, -0.3, -0.04, 6, 0.003);
    lights(p, side, 0.0665, -0.064, -0.44, 0.28, 12, 0.003);
  }
  // Point defence along the deck and under the hull.
  for (const [x, z] of [[0.1, -0.2], [-0.1, -0.2], [0.07, 0.3], [-0.07, 0.3], [0.1, 0.08], [-0.1, 0.08]]) turret(p, x, 0.004, z, 0.008);
  turret(p, 0, 0.11, -0.4, 0.009);
  turret(p, 0, -0.096, -0.2, 0.009, true);
  // The drive: two primaries and four secondaries in a dark block.
  p.hullDark.push(slab([st(-0.5, 0.07, 0.05, 0.07, 0.0), st(-0.47, 0.078, 0.07, 0.076, 0.0)], 0.3));
  const { nodes, scales } = nozzles(p, [[0.034, -0.012, 0.036], [-0.034, -0.012, 0.036], [0.05, 0.05, 0.016], [-0.05, 0.05, 0.016], [0.02, 0.058, 0.016], [-0.02, 0.058, 0.016]], -0.505);
  return complete(p, 25.63, nodes, new THREE.Vector3(0, -0.008, 0.506), scales);
}

/**
 * UNSC Moncton-class orbital weapon platform (atlas HALO-041; picture HALOIMG-160, one view of the station over a
 * planet with ships passing it).
 *
 * A gun with a station round it. The gun is the long barrel: a dark tube in a frame of pale collars, closest
 * together at the muzzle. At its breech is the hub, with a broad flat platform round it in the plane of the
 * barrel, and through the hub at right angles to everything a thin spar far longer than the hub is wide. The one
 * picture shows the barrel, the platform and the spar and not how they join: the hub, the breech and the far side
 * are reconstruction. The class's length is taken as the barrel's, breech to muzzle.
 */
export function buildUnscMoncton(): BuiltShip {
  const p = parts();
  // The barrel, and the rails along it.
  p.hullDark.push(bar(0.026, -0.026, 0.026, -0.2, 0.495, 0, 0.42));
  for (const [x, y] of [[0.034, 0.034], [-0.034, 0.034], [0.034, -0.034], [-0.034, -0.034]]) p.hullDark.push(box(x - 0.004, x + 0.004, y - 0.004, y + 0.004, -0.1, 0.47));
  // Collars: spaced along the barrel and crowded at the muzzle.
  for (const [z, w, len] of [[-0.04, 0.046, 0.05], [0.07, 0.044, 0.04], [0.17, 0.044, 0.04], [0.26, 0.046, 0.04], [0.335, 0.05, 0.034], [0.39, 0.054, 0.034], [0.445, 0.058, 0.04]]) {
    p.hull.push(bar(w, -w, w, z - len / 2, z + len / 2, 0, 0.36));
  }
  p.accent.push(bar(0.0592, -0.0592, 0.0592, 0.452, 0.462, 0, 0.36));
  p.hullDark.push(bar(0.04, -0.04, 0.04, 0.46, 0.5, 0, 0.4));
  p.engine.push(at(zCylinder(0.021, 0.021, 0.004, 10), 0, 0, 0.5));
  // The hub and the breech behind it.
  p.hull.push(slab([st(-0.34, 0.07, 0.066, 0.066), st(-0.12, 0.078, 0.072, 0.072), st(-0.08, 0.05, 0.05, 0.05)], 0.36));
  p.hullDark.push(slab([st(-0.5, 0.04, 0.04, 0.04), st(-0.46, 0.052, 0.05, 0.05), st(-0.33, 0.056, 0.052, 0.052)], 0.36));
  p.accent.push(bar(0.0795, -0.0735, 0.0735, -0.2, -0.186, 0, 0.36));
  // The platform round the hub, in the plane of the barrel: a broad eight-sided plate with docking arms on it.
  p.hull.push(at(new THREE.CylinderGeometry(0.2, 0.2, 0.014, 8).rotateY(Math.PI / 8), 0, 0, -0.22));
  p.hullDark.push(at(new THREE.CylinderGeometry(0.168, 0.168, 0.018, 8).rotateY(Math.PI / 8), 0, 0, -0.22));
  p.hull.push(at(new THREE.CylinderGeometry(0.13, 0.13, 0.022, 8).rotateY(Math.PI / 8), 0, 0, -0.22));
  for (const side of SIDES) {
    p.hull.push(bar(0.022, 0.006, 0.03, -0.3, -0.14, side * 0.16, 0.3));
    p.hull.push(bar(0.022, -0.03, -0.006, -0.3, -0.14, side * 0.16, 0.3));
    hangar(p, side, 0.182, 0.018, -0.22, 0.1, 0.016, 0.002);
    lights(p, side, 0.196, 0.009, -0.29, -0.15, 5, 0.003);
    // Radiators either side of the breech.
    p.accent.push(box(Math.min(side * 0.056, side * 0.11), Math.max(side * 0.056, side * 0.11), -0.002, 0.002, -0.46, -0.37));
  }
  // The spar through the hub, with a yard and a light at each end.
  p.hullDark.push(box(-0.008, 0.008, -0.42, 0.42, -0.232, -0.208));
  p.hull.push(box(-0.012, 0.012, -0.2, 0.2, -0.238, -0.202));
  for (const s of [1, -1]) {
    p.hull.push(box(-0.04, 0.04, s * 0.37 - 0.004, s * 0.37 + 0.004, -0.226, -0.214));
    p.windows.push(box(-0.004, 0.004, s * 0.42 - 0.004, s * 0.42 + 0.004, -0.224, -0.216));
    p.windows.push(box(-0.004, 0.004, s * 0.2 - 0.003, s * 0.2 + 0.003, -0.242, -0.238));
  }
  // Four triangular outrigger trusses and an interrupted ring of docking lights.
  for (const s of SIDES) {
    for (const side of SIDES) {
      p.hull.push(at(rot(taperedBox(0.026, 0.225, 0.037, 0.73), 0, 0, side * s * 0.52), side * 0.066, s * 0.119, -0.22));
      p.hullDark.push(at(rot(new THREE.BoxGeometry(0.006, 0.22, 0.021), 0, 0, side * s * 0.52), side * 0.084, s * 0.118, -0.22));
    }
    p.hull.push(at(new THREE.BoxGeometry(0.04, 0.064, 0.046), 0, s * 0.237, -0.22));
    p.accent.push(at(new THREE.BoxGeometry(0.042, 0.013, 0.048), 0, s * 0.242, -0.22));
    for (let i = 0; i < 24; i++) {
      const angle = i * Math.PI / 12;
      p.windows.push(at(rot(new THREE.BoxGeometry(0.014, 0.003, 0.003), 0, angle, 0), 0.174 * Math.sin(angle), 0.008 * s, -0.22 + 0.174 * Math.cos(angle)));
    }
  }
  // Point defence on the hub and the platform.
  for (const [x, z] of [[0.045, -0.15], [-0.045, -0.15], [0.045, -0.3], [-0.045, -0.3]]) turret(p, x, 0.07, z, 0.009);
  for (const [x, z] of [[0.045, -0.15], [-0.045, -0.15], [0.045, -0.3], [-0.045, -0.3]]) turret(p, x, -0.07, z, 0.009, true);
  // It has no drive, so it has no exhaust and is given no engine glow: two dark thruster bells at the breech keep its station.
  for (const side of SIDES) p.hullDark.push(at(zCylinder(0.014, 0.011, 0.02, 8, true), side * 0.024, 0, -0.495));
  return complete(p, 5.36, [], new THREE.Vector3(0, 0, 0.5));
}

/**
 * GA-TL1 Longsword (atlas HALO-078; pictures HALOIMG-227, two views of the craft from above its port side, and
 * HALOIMG-228, from its port quarter).
 *
 * A flat manta, not a jet with wings on: a broad lifting body drawn out ahead into a long chisel nose, the wings
 * growing out of the body's whole length and swept hard back to tips that turn down, two drives buried in the
 * after body, one raked fin. Broader than it is long. Drawn in few faces, as every fighter is (they are drawn by
 * the hundred), and at twice its length, as every fighter is. Its underside is reconstruction.
 */
export function buildUnscLongsword(): BuiltShip {
  const L = 1.28, p = parts();
  const lift = (w: number, t: number, b: number, y = 0): Ring => [[w, y - b * 0.2], [w * 0.5, y + t], [-w * 0.5, y + t], [-w, y - b * 0.2], [-w * 0.55, y - b], [w * 0.55, y - b]];
  // The lifting body and its nose.
  p.hull.push(polyLoft([
    { z: -0.47 * L, pts: lift(0.13 * L, 0.03 * L, 0.03 * L) }, { z: -0.2 * L, pts: lift(0.15 * L, 0.04 * L, 0.036 * L) }, { z: 0.1 * L, pts: lift(0.09 * L, 0.034 * L, 0.03 * L) },
    { z: 0.34 * L, pts: lift(0.04 * L, 0.018 * L, 0.016 * L) }, { z: 0.5 * L, pts: lift(0.004 * L, 0.002 * L, 0.002 * L) },
  ]));
  // Dark glass down each side of the nose.
  p.hullDark.push(polyLoft([{ z: 0.12 * L, pts: lift(0.07 * L, 0.006 * L, 0.004 * L, 0.03 * L) }, { z: 0.3 * L, pts: lift(0.036 * L, 0.006 * L, 0.004 * L, 0.018 * L) }, { z: 0.36 * L, pts: lift(0.01 * L, 0.002 * L, 0.002 * L, 0.012 * L) }]));
  // Wings: the whole length of the body, swept hard, with turned-down tips.
  const wing = at(wingPanel(0.34 * L, 0.56 * L, 0.14 * L, 0.5 * L, 0.03 * L, -0.012 * L), 0.1 * L, 0, 0.18 * L);
  p.hull.push(wing, mirrorX(wing));
  const tip = at(wingPanel(0.11 * L, 0.14 * L, 0.05 * L, 0.11 * L, 0.014 * L, -0.06 * L), 0.44 * L, -0.012 * L, -0.32 * L);
  p.hull.push(tip, mirrorX(tip));
  // The navy's stripe across each wing.
  const stripe = at(wingPanel(0.05 * L, 0.36 * L, 0.3 * L, 0.074 * L, 0.034 * L, -0.002 * L), 0.26 * L, -0.006 * L, -0.06 * L);
  p.accent.push(stripe, mirrorX(stripe));
  // The fin.
  p.hullDark.push(at(finPanel(0.13 * L, 0.2 * L, 0.07 * L, 0.13 * L, 0.014 * L), 0, 0.03 * L, -0.2 * L));
  // The cannon under the nose and the missile bay under the body.
  for (const side of SIDES) p.hullDark.push(at(zCylinder(0.006 * L, 0.008 * L, 0.2 * L, 4), side * 0.03 * L, -0.026 * L, 0.26 * L));
  p.hullDark.push(box(-0.05 * L, 0.05 * L, -0.044 * L, -0.03 * L, -0.2 * L, 0.06 * L));
  // Buried intake trunks follow the sweep of the wing roots.
  for (const side of SIDES) {
    p.hullDark.push(at(rot(taperedBox(0.061 * L, 0.036 * L, 0.27 * L, 0.55), 0.07, -side * 0.19, 0), side * 0.111 * L, 0.024 * L, -0.18 * L));
    for (let i = 0; i < 3; i++) p.hull.push(at(new THREE.BoxGeometry(0.05 * L, 0.012 * L, 0.013 * L), side * (0.112 + i * 0.006) * L, (0.04 + i * 0.003) * L, -(0.178 + i * 0.032) * L));
    p.hullDark.push(at(rot(new THREE.BoxGeometry(0.017 * L, 0.016 * L, 0.225 * L), 0, -side * 0.57, 0), side * 0.354 * L, 0.005 * L, -0.241 * L));
  }
  // Two drives in the after body.
  const nodes: THREE.Vector3[] = [];
  for (const side of SIDES) {
    p.hullDark.push(at(zCylinder(0.04 * L, 0.046 * L, 0.12 * L, 8), side * 0.062 * L, 0.002 * L, -0.44 * L));
    p.engine.push(at(zCylinder(0.03 * L, 0.026 * L, 0.008 * L, 8), side * 0.062 * L, 0.002 * L, -0.5 * L));
    nodes.push(new THREE.Vector3(side * 0.062 * L, 0.002 * L, -0.5 * L));
  }
  return complete(p, L, nodes, new THREE.Vector3(0, -0.026 * L, 0.5 * L));
}

/**
 * UNSC Stalwart-class light frigate (atlas HALO-031; pictures HALOIMG-134, the In Amber Clad from her starboard
 * side, and HALOIMG-135, an untextured model from ahead and from astern).
 *
 * The frigates' forked bow again, read here as three prongs: one long box above, ending in a flared cap, and two
 * shorter ones side by side below it with the MAC between them. What sets her apart is her after half: a broad
 * squat stern with a drive pod standing out from each quarter, two drives to a pod, and two fins splayed down
 * and out under her waist like legs. No hangar under her and no stand-off armour. That the lower prong is two
 * side by side is a reading of the second picture; her plan and underside are reconstruction.
 */
export function buildUnscStalwart(): BuiltShip {
  const p = parts();
  // Upper prong and its flared cap.
  frigateSpine(p, '31', 0.035, 0.058, 0.35, 0.059);
  // Reinforced lower runners along the unusually wide paired prongs.
  for (const side of SIDES) {
    p.hullDark.push(bar(0.01, -0.084, -0.068, 0.02, 0.317, side * 0.046));
    for (const z of [0.079, 0.129, 0.179, 0.229, 0.279]) {
      p.hull.push(at(new THREE.BoxGeometry(0.013, 0.051, 0.038), side * 0.063, -0.048, z));
      p.hullDark.push(flank(side, 0.07, -0.039, z, 0.007, 0.025));
    }
    p.hullDark.push(at(taperedBox(0.03, 0.028, 0.154, 0.45), side * 0.105, 0.057, -0.393));
  }
  p.hull.push(slab([st(-0.02, 0.036, 0.03, 0.03, 0.058), st(0.42, 0.034, 0.028, 0.028, 0.058)]));
  p.hull.push(slab([st(0.41, 0.042, 0.036, 0.034, 0.058), st(0.485, 0.042, 0.036, 0.034, 0.058), st(0.5, 0.034, 0.028, 0.026, 0.058)]));
  p.accent.push(bar(0.0435, 0.023, 0.095, 0.44, 0.456));
  // The two lower prongs, and the MAC between them.
  for (const side of SIDES) p.hull.push(slab([st(-0.03, 0.024, 0.028, 0.032, -0.046, side * 0.04), st(0.33, 0.024, 0.028, 0.032, -0.046, side * 0.04), st(0.39, 0.016, 0.018, 0.02, -0.044, side * 0.038)]));
  p.hullDark.push(bar(0.02, -0.066, -0.01, -0.02, 0.24, 0, 0.25));
  mac(p, 0, -0.03, 0.18, 0.455, 0.013);
  // The waist, the sponson down each flank, and the long low bridge on its back.
  p.hullDark.push(bar(0.034, -0.076, 0.07, -0.05, 0.03));
  p.hull.push(slab([st(-0.22, 0.07, 0.074, 0.086), st(-0.04, 0.066, 0.074, 0.086), st(0.0, 0.054, 0.07, 0.078)]));
  p.hull.push(slab([st(-0.16, 0.034, 0.02, 0.02, 0.094), st(0.0, 0.03, 0.018, 0.02, 0.094), st(0.04, 0.02, 0.008, 0.02, 0.094)], 0.35));
  p.windows.push(box(-0.022, 0.022, 0.098, 0.104, 0.012, 0.015));
  p.hullDark.push(box(-0.002, 0.002, 0.11, 0.15, -0.13, -0.122));
  for (const side of SIDES) {
    p.hull.push(slab([st(-0.2, 0.02, 0.03, 0.03, 0.006, side * 0.086), st(0.06, 0.02, 0.03, 0.03, 0.006, side * 0.082), st(0.1, 0.012, 0.016, 0.016, 0.006, side * 0.07)]));
    for (let i = 0; i < 6; i++) p.hullDark.push(box(side * 0.105 - 0.0015, side * 0.105 + 0.0015, -0.012, 0.02, -0.18 + i * 0.04, -0.152 + i * 0.04));
    // Archer pods in the waist's shoulder.
    podBank(p, side, 0.07, 0.055, -0.07, 6, 2, 0.015);
    // The drive pod standing out from the quarter, with a pale band round it.
    p.hull.push(slab([st(-0.485, 0.034, 0.05, 0.056, -0.004, side * 0.138), st(-0.3, 0.034, 0.05, 0.056, -0.004, side * 0.138), st(-0.24, 0.022, 0.03, 0.034, -0.004, side * 0.126)], 0.34));
    p.accent.push(bar(0.0355, -0.062, 0.048, -0.36, -0.345, side * 0.138, 0.34));
    lights(p, side, 0.173, -0.004, -0.46, -0.3, 4);
    // The fins splayed down and out under the waist.
    p.hull.push(at(rot(slab([st(-0.07, 0.007, 0.0, 0.02), st(-0.03, 0.008, 0.0, 0.12), st(0.02, 0.008, 0.0, 0.1), st(0.06, 0.006, 0.0, 0.016)], 0.3), 0, 0, side * 0.5), side * 0.05, -0.07, -0.1));
  }
  // The stern: a broad squat block between the pods.
  p.hull.push(slab([st(-0.47, 0.104, 0.082, 0.092), st(-0.25, 0.104, 0.086, 0.094), st(-0.21, 0.08, 0.076, 0.086)], 0.34));
  p.hullDark.push(slab([st(-0.495, 0.09, 0.066, 0.078), st(-0.465, 0.1, 0.076, 0.088)], 0.34));
  // Point defence: four mounts, on the stern's back and the bridge.
  for (const [x, z] of [[0.05, -0.32], [-0.05, -0.32], [0.05, -0.42], [-0.05, -0.42]]) turret(p, x, 0.086, z, 0.01);
  const { nodes, scales } = nozzles(p, [[0.138, 0.022, 0.026], [-0.138, 0.022, 0.026], [0.138, -0.032, 0.026], [-0.138, -0.032, 0.026], [0.03, 0.0, 0.02], [-0.03, 0.0, 0.02]], -0.5);
  return complete(p, 4.78, nodes, new THREE.Vector3(0, -0.03, 0.455), scales);
}

/**
 * UNSC Autumn-class heavy cruiser (atlas HALO-005; pictures HALOIMG-090, three of the class over a planet, one
 * stern on; HALOIMG-091, a comic panel; HALOIMG-092, the tabletop game's model from the side).
 *
 * The Halcyon's kind of hull made shorter for its bulk and tidier: one six-sided block from collar to bow, with
 * no neck. The bow is a brow set back over a jaw that stands out under it, the MAC in the jaw. A trench runs down
 * each flank with the bay doors in it, between an upper and a lower belt of armour. The stern is a collar wider
 * than the hull holding two great drives one above the other with small ones round them: that pair is how she is
 * told from astern. Her plan, and the shoulder of armour standing off her after body, are reconstruction.
 */
export function buildUnscAutumn(): BuiltShip {
  const p = parts();
  const hex = 0.42;
  // The hull, and the dark trench in each flank.
  p.hull.push(slab([st(-0.36, 0.104, 0.106, 0.114), st(0.34, 0.1, 0.102, 0.11)], hex));
  // The collar at the stern.
  p.hull.push(slab([st(-0.47, 0.112, 0.118, 0.126), st(-0.33, 0.116, 0.124, 0.13), st(-0.3, 0.104, 0.106, 0.114)], hex));
  p.accent.push(slab([st(-0.4, 0.1175, 0.1255, 0.1315), st(-0.385, 0.1175, 0.1255, 0.1315)], hex));
  // The bow: a jaw standing out under a brow set back.
  p.hull.push(slab([st(0.33, 0.092, 0.0, 0.1, -0.006), st(0.46, 0.074, 0.0, 0.09, -0.006), st(0.5, 0.056, 0.0, 0.07, -0.012)], 0.34));
  p.hull.push(slab([st(0.33, 0.094, 0.098, 0.0, 0.0), st(0.41, 0.09, 0.092, 0.0, 0.0), st(0.435, 0.07, 0.06, 0.0, 0.0)], 0.34));
  p.hullDark.push(bar(0.05, -0.075, -0.02, 0.49, 0.503, 0, 0.3));
  mac(p, 0, -0.046, 0.42, 0.507, 0.021);
  p.accent.push(slab([st(0.36, 0.0945, 0.0985, 0.0, 0.0), st(0.378, 0.094, 0.098, 0.0, 0.0)], 0.34));
  p.windows.push(box(-0.03, 0.03, 0.05, 0.058, 0.432, 0.436));
  for (const side of SIDES) {
    // Upper belt, trench with its bay doors, lower belt.
    p.hull.push(slab([st(-0.27, 0.008, 0.008, 0.008, 0.06, side * 0.106), st(-0.24, 0.012, 0.034, 0.034, 0.05, side * 0.11), st(0.27, 0.012, 0.034, 0.034, 0.05, side * 0.108), st(0.31, 0.008, 0.008, 0.008, 0.04, side * 0.102)], 0.3));
    p.hullDark.push(box(Math.min(side * 0.1, side * 0.1055), Math.max(side * 0.1, side * 0.1055), -0.046, 0.012, -0.26, 0.28));
    for (let i = 0; i < 10; i++) {
      p.hull.push(box(Math.min(side * 0.1055, side * 0.109), Math.max(side * 0.1055, side * 0.109), -0.048, 0.014, -0.245 + i * 0.056, -0.229 + i * 0.056));
      if (i % 2 === 0) p.windows.push(box(Math.min(side * 0.1055, side * 0.1065), Math.max(side * 0.1055, side * 0.1065), -0.036, -0.032, -0.218 + i * 0.056, -0.2 + i * 0.056));
    }
    // A shoulder of armour standing off the after body, as the Marathon carries hers.
    p.hull.push(slab([st(-0.29, 0.008, 0.03, 0.03, 0.0, side * 0.12), st(-0.26, 0.012, 0.085, 0.09, 0.0, side * 0.126), st(-0.1, 0.012, 0.085, 0.09, 0.0, side * 0.126), st(-0.06, 0.008, 0.03, 0.03, 0.0, side * 0.12)], 0.4));
    p.hull.push(slab([st(-0.27, 0.01, 0.022, 0.022, -0.072, side * 0.106), st(0.27, 0.01, 0.022, 0.022, -0.072, side * 0.104), st(0.31, 0.006, 0.006, 0.006, -0.066, side * 0.1)], 0.3));
    registry(p, side, '05', 0.139, 0.006, -0.178, 0.045);
    for (const z of [-0.232, -0.126]) p.accent.push(flank(side, 0.139, 0.005, z, 0.118, 0.009, 0.024));
    // Blunt, split armour down the upper jaw. Leave a deep cut above the lower bore.
    p.hull.push(at(taperedBox(0.021, 0.066, 0.077, 0.65), side * 0.094, 0.046, 0.365));
    p.hullDark.push(flank(side, 0.105, 0.048, 0.352, 0.02, 0.034));
    p.windows.push(flank(side, 0.106, 0.046, 0.352, 0.003, 0.025));
    for (let i = 0; i < 5; i++) p.hull.push(at(new THREE.BoxGeometry(0.032, 0.026, 0.027), side * 0.065, 0.085, 0.052 + i * 0.049));
    // Archer batteries on the upper belt.
    podBank(p, side, 0.12, 0.05, 0.04, 9, 3, 0.013);
    lights(p, side, 0.1185, 0.03, -0.45, -0.34, 4);
  }
  // A raised deck down the back with the bridge at its fore end, and a keel block under.
  p.hull.push(slab([st(-0.3, 0.056, 0.03, 0.0, 0.104), st(-0.06, 0.056, 0.03, 0.0, 0.104), st(-0.02, 0.044, 0.012, 0.0, 0.104)], 0.35));
  p.hull.push(slab([st(0.02, 0.044, 0.02, 0.0, 0.102), st(0.2, 0.042, 0.018, 0.0, 0.102), st(0.26, 0.03, 0.006, 0.0, 0.102)], 0.35));
  p.hull.push(slab([st(-0.2, 0.028, 0.022, 0.0, 0.132), st(-0.1, 0.024, 0.018, 0.0, 0.132)], 0.35));
  p.windows.push(box(-0.018, 0.018, 0.138, 0.144, -0.1, -0.097));
  p.hullDark.push(box(-0.002, 0.002, 0.15, 0.19, -0.17, -0.162));
  p.hullDark.push(slab([st(-0.24, 0.05, 0.0, 0.03, -0.112), st(0.2, 0.05, 0.0, 0.03, -0.112), st(0.28, 0.036, 0.0, 0.008, -0.112)], 0.3));
  for (const [x, y, z] of [[0, 0.124, -0.42], [0, 0.12, 0.1], [0.07, 0.102, 0.29], [-0.07, 0.102, 0.29]]) turret(p, x, y, z, 0.011);
  turret(p, 0, -0.142, -0.1, 0.011, true);
  turret(p, 0, -0.142, 0.1, 0.011, true);
  // The drive: two great nozzles one above the other, six small ones round them.
  p.hullDark.push(slab([st(-0.497, 0.1, 0.108, 0.116), st(-0.465, 0.11, 0.118, 0.124)], hex));
  const { nodes, scales } = nozzles(p, [[0, 0.052, 0.05], [0, -0.058, 0.05], [0.074, 0.07, 0.016], [-0.074, 0.07, 0.016], [0.082, -0.003, 0.016], [-0.082, -0.003, 0.016], [0.074, -0.076, 0.016], [-0.074, -0.076, 0.016]], -0.5);
  return complete(p, 14.25, nodes, new THREE.Vector3(0, -0.046, 0.507), scales);
}

/** A lozenge section: widest at its waist, narrower above and below. */
const lozenge = (w: number, wt: number, t: number, wb: number, b: number, y = 0): Ring => [[wb, y - b], [w, y], [wt, y + t], [-wt, y + t], [-w, y], [-wb, y - b]];

/**
 * UNSC Vindication-class light battleship (atlas HALO-008; pictures HALOIMG-099, a pale model from above her
 * starboard bow, and HALOIMG-100, a drawing of her starboard side that is cut off at the stern).
 *
 * A long low hull of lozenge section, its upper flanks great flat faces sloping in to a narrow deck, with a
 * stepped superstructure down the deck and a stepped keel under it. What nothing else has is her bow: the hull
 * stops short and a bundle of gun barrels of different lengths runs on ahead of it for a fifth of the ship's
 * length. The two longest are taken here as her MACs and the rest as lighter guns (drawn, not simulated). The
 * side drawing does not show her stern, and nothing shows her underside: both are reconstruction.
 */
export function buildUnscVindication(): BuiltShip {
  const p = parts();
  p.hull.push(polyLoft([
    { z: -0.48, pts: lozenge(0.084, 0.05, 0.038, 0.05, 0.04) }, { z: -0.32, pts: lozenge(0.1, 0.058, 0.046, 0.06, 0.05) }, { z: 0.0, pts: lozenge(0.1, 0.056, 0.05, 0.06, 0.056) },
    { z: 0.22, pts: lozenge(0.084, 0.05, 0.046, 0.046, 0.048) }, { z: 0.3, pts: lozenge(0.066, 0.04, 0.04, 0.034, 0.036) },
  ]));
  // The bow's dark face, where the guns come out between two cheeks of armour.
  p.hullDark.push(polyLoft([{ z: 0.29, pts: lozenge(0.05, 0.03, 0.032, 0.026, 0.03) }, { z: 0.325, pts: lozenge(0.04, 0.024, 0.026, 0.02, 0.024) }]));
  for (const side of SIDES) p.hull.push(slab([st(0.2, 0.008, 0.02, 0.026, 0.0, side * 0.072), st(0.3, 0.008, 0.018, 0.022, 0.0, side * 0.058), st(0.35, 0.006, 0.008, 0.01, 0.0, side * 0.05)], 0.4));
  // The guns. The two longest, high in the bundle, are the MACs; shorter pairs below and outboard.
  for (const side of SIDES) {
    mac(p, side * 0.016, 0.022, 0.26, 0.5, 0.0095);
    p.hull.push(at(zCylinder(0.014, 0.014, 0.1, 8), side * 0.016, 0.022, 0.36));
    p.hullDark.push(at(zCylinder(0.0065, 0.0065, 0.17, 6), side * 0.03, -0.004, 0.375));
    p.hull.push(at(zCylinder(0.01, 0.01, 0.07, 6), side * 0.03, -0.004, 0.345));
    p.hullDark.push(at(zCylinder(0.0055, 0.0055, 0.12, 6), side * 0.014, -0.022, 0.35));
    p.hullDark.push(at(zCylinder(0.004, 0.004, 0.08, 5), side * 0.05, 0.004, 0.34));
  }
  // The superstructure down the deck: three steps, the tallest amidships with a fin on it, and a hooded block forward.
  p.hull.push(slab([st(-0.44, 0.042, 0.018, 0.0, 0.04), st(-0.22, 0.044, 0.02, 0.0, 0.044)], 0.35));
  p.hull.push(slab([st(-0.24, 0.046, 0.034, 0.0, 0.046), st(-0.02, 0.044, 0.032, 0.0, 0.048), st(0.02, 0.036, 0.014, 0.0, 0.048)], 0.35));
  p.hull.push(slab([st(-0.14, 0.006, 0.022, 0.0, 0.08), st(-0.09, 0.006, 0.018, 0.0, 0.08), st(-0.05, 0.004, 0.002, 0.0, 0.08)], 0.3));
  p.hull.push(slab([st(0.03, 0.04, 0.024, 0.0, 0.046), st(0.2, 0.036, 0.02, 0.0, 0.044), st(0.25, 0.024, 0.006, 0.0, 0.042)], 0.35));
  p.windows.push(box(-0.03, 0.03, 0.068, 0.074, -0.022, -0.019));
  for (const side of SIDES) {
    // Layered white-grey cheeks and interrupted lower skids beneath the forward fairing.
    p.hull.push(slab([st(-0.038, 0.014, 0.018, 0.02, -0.019, side * 0.078), st(0.156, 0.014, 0.016, 0.019, -0.019, side * 0.078), st(0.272, 0.008, 0.01, 0.012, -0.012, side * 0.06)]));
    registry(p, side, '08', 0.093, -0.021, 0.091, 0.026);
    p.accent.push(at(rot(new THREE.BoxGeometry(0.035, 0.003, 0.09), 0, 0, side * -0.84), side * 0.077, 0.029, 0.03));
    for (let i = 0; i < 4; i++) p.hullDark.push(at(new THREE.BoxGeometry(0.018, 0.008, 0.008), side * 0.026, 0.081, -0.189 + 0.018 * i));
    // Slots lit in the forward block's flanks.
    for (const z of [0.08, 0.14]) { p.hullDark.push(box(Math.min(side * 0.036, side * 0.0405), Math.max(side * 0.036, side * 0.0405), 0.05, 0.062, z - 0.022, z + 0.022)); p.windows.push(box(Math.min(side * 0.0405, side * 0.0412), Math.max(side * 0.0405, side * 0.0412), 0.052, 0.055, z - 0.018, z + 0.018)); }
    // Archer batteries laid on the sloping upper flank, abaft amidships: three rows of ten.
    for (let i = 0; i < 10; i++) for (let j = 0; j < 3; j++) {
      const z = -0.2 + i * 0.02, u = 0.3 + j * 0.2, x = 0.1 - (0.1 - 0.057) * u, y = 0.048 * u;
      p.hullDark.push(at(rot(new THREE.BoxGeometry(0.013, 0.0035, 0.016), 0, 0, side * -0.84), side * (x + 0.0015), y + 0.0015, z));
      p.accent.push(at(rot(new THREE.BoxGeometry(0.008, 0.0045, 0.01), 0, 0, side * -0.84), side * (x + 0.002), y + 0.002, z));
    }
    // A band of paint on each upper flank forward, and lights along the waist.
    p.accent.push(at(rot(new THREE.BoxGeometry(0.05, 0.002, 0.016), 0, 0, side * -0.84), side * 0.076, 0.0285, 0.1));
    lights(p, side, 0.1, -0.002, -0.3, 0.0, 8, 0.003);
  }
  // The stepped keel: a dark trunk under the middle and a pod under the bow.
  p.hullDark.push(slab([st(-0.3, 0.05, 0.0, 0.018, -0.05), st(-0.26, 0.054, 0.0, 0.036, -0.05), st(0.1, 0.054, 0.0, 0.036, -0.05), st(0.16, 0.04, 0.0, 0.012, -0.05)], 0.3));
  p.hull.push(slab([st(0.04, 0.03, 0.0, 0.02, -0.05), st(0.1, 0.032, 0.0, 0.044, -0.05), st(0.24, 0.028, 0.0, 0.04, -0.05), st(0.29, 0.02, 0.0, 0.012, -0.05)], 0.3));
  p.hullDark.push(at(zCylinder(0.004, 0.004, 0.09, 5), 0, -0.08, 0.31));
  // Shiva tubes aft on the deck, point defence along it and under the keel.
  silo(p, 0.022, 0.058, -0.33, 0.01);
  silo(p, -0.022, 0.058, -0.33, 0.01);
  for (const z of [-0.4, -0.2, 0.1]) turret(p, 0, z < -0.3 ? 0.058 : z < 0 ? 0.08 : 0.07, z, 0.009);
  for (const side of SIDES) turret(p, side * 0.074, 0.02, -0.38, 0.008);
  for (const z of [-0.2, 0.0]) turret(p, 0, -0.086, z, 0.009, true);
  // The drive: three primaries abreast and two secondaries over them.
  p.hullDark.push(polyLoft([{ z: -0.5, pts: lozenge(0.074, 0.044, 0.032, 0.044, 0.034) }, { z: -0.47, pts: lozenge(0.086, 0.052, 0.04, 0.052, 0.042) }]));
  const { nodes, scales } = nozzles(p, [[0, -0.004, 0.028], [0.052, -0.002, 0.024], [-0.052, -0.002, 0.024], [0.026, 0.03, 0.011], [-0.026, 0.03, 0.011]], -0.503);
  return complete(p, 15.8, nodes, new THREE.Vector3(0, 0.022, 0.5), scales);
}

/**
 * UNSC Orion-class assault carrier (atlas HALO-003; pictures HALOIMG-085, a painting from below her port bow;
 * HALOIMG-086, a pale model from above her port bow; HALOIMG-087, the tabletop game's model from the side).
 *
 * A ship under a roof. From the bow back for two thirds of her length a flat slab of armour lies over the hull,
 * broader than what is under it, with a pale stripe across it; at the bow it comes down like a visor over an open
 * jaw. Under its eaves the hull is dark machinery and rows of bays. Abaft the roof the bridge stands up in tiers
 * with two masts, and the stern ends in a banded drive pod on each quarter. A pod with canted fins hangs under
 * her. Her underside abaft the jaw and the stern face are reconstruction.
 */
export function buildUnscOrion(): BuiltShip {
  const p = parts();
  // The roof, and its visor over the bow.
  p.hull.push(polyLoft([
    { z: -0.2, pts: roof(0.118, 0.012, 0.04, 0.08, 0.004) }, { z: -0.16, pts: roof(0.126, 0.014, 0.046, 0.088, 0.004) }, { z: 0.38, pts: roof(0.126, 0.014, 0.046, 0.088, 0.004) },
    { z: 0.46, pts: roof(0.118, 0.006, 0.03, 0.076, 0.02) }, { z: 0.5, pts: roof(0.104, 0.002, 0.008, 0.06, 0.03) },
  ]));
  p.accent.push(polyLoft([{ z: 0.2, pts: roof(0.127, 0.0145, 0.047, 0.089, 0.0) }, { z: 0.226, pts: roof(0.127, 0.0145, 0.047, 0.089, 0.0) }]));
  // The hull under it: narrower, dark at the waist, with a pale lower strake.
  p.hullDark.push(slab([st(-0.3, 0.09, 0.0, 0.06, 0.0), st(0.42, 0.09, 0.0, 0.06, 0.0)], 0.2));
  p.hull.push(slab([st(-0.3, 0.094, 0.0, 0.03, -0.056), st(0.36, 0.094, 0.0, 0.03, -0.056), st(0.44, 0.08, 0.0, 0.02, -0.056)], 0.3));
  // The jaw: a dark mouth under the visor, with struts across it like teeth.
  p.hullDark.push(box(-0.09, 0.09, -0.056, -0.004, 0.42, 0.455));
  for (const x of [-0.06, -0.03, 0, 0.03, 0.06]) p.hull.push(box(x - 0.006, x + 0.006, -0.058, -0.006, 0.452, 0.462));
  p.windows.push(box(-0.07, 0.07, -0.05, -0.044, 0.455, 0.457));
  for (const side of SIDES) {
    // The referencing stripe reads across a clear roof, with expansion joints either side.
    for (const z of [-0.133, 0.154, 0.323]) {
      p.hullDark.push(at(new THREE.BoxGeometry(0.08, 0.0016, 0.004), side * 0.048, 0.0464, z));
    }
    for (const z of [-0.112, -0.068, -0.024]) p.accent.push(at(rot(new THREE.BoxGeometry(0.043, 0.002, 0.012), 0, 0.42 * side, 0), side * 0.048, 0.0465, z));
    p.hullDark.push(bar(0.007, 0.04, 0.0473, -0.151, 0.16, side * 0.076));
    for (const z of [-0.215, -0.169, -0.052, 0.039, 0.13, 0.167]) {
      p.hull.push(at(rot(new THREE.BoxGeometry(0.014, 0.071, 0.013), -0.24, 0, 0), side * 0.094, -0.026, z));
    }
    registry(p, side, '03', 0.134, -0.025, -0.446, 0.031);
    // Bays under the eaves, lit; Archer batteries forward of them; lights along the strake.
    for (const z of [-0.12, 0.0, 0.08]) hangar(p, side, 0.09, -0.03, z, 0.07, 0.028, 0.003);
    podBank(p, side, 0.09, -0.03, 0.27, 10, 3, 0.012);
    lights(p, side, 0.0945, -0.07, -0.26, 0.32, 14, 0.003);
    // The drive pod on each quarter, banded.
    p.hull.push(slab([st(-0.49, 0.034, 0.042, 0.046, -0.02, side * 0.098), st(-0.34, 0.036, 0.044, 0.048, -0.02, side * 0.098), st(-0.29, 0.02, 0.024, 0.026, -0.02, side * 0.086)], 0.36));
    p.accent.push(bar(0.0375, -0.0695, 0.0255, -0.4, -0.386, side * 0.098, 0.36));
    // Fins canted out from the pod under her.
    p.hull.push(at(rot(slab([st(-0.05, 0.006, 0.0, 0.014), st(-0.01, 0.007, 0.0, 0.07), st(0.04, 0.007, 0.0, 0.06), st(0.08, 0.005, 0.0, 0.01)], 0.3), 0, 0, side * 0.6), side * 0.03, -0.11, -0.12));
  }
  // The after hull, and the bridge standing on it in tiers with its two masts.
  p.hull.push(slab([st(-0.47, 0.07, 0.03, 0.07, 0.0), st(-0.2, 0.074, 0.034, 0.074, 0.0)], 0.3));
  p.hull.push(slab([st(-0.4, 0.05, 0.03, 0.0, 0.034), st(-0.24, 0.046, 0.028, 0.0, 0.034), st(-0.2, 0.036, 0.01, 0.0, 0.034)], 0.35));
  p.hull.push(slab([st(-0.37, 0.034, 0.026, 0.0, 0.064), st(-0.28, 0.03, 0.024, 0.0, 0.064)], 0.35));
  p.hull.push(slab([st(-0.35, 0.022, 0.02, 0.0, 0.09), st(-0.3, 0.02, 0.018, 0.0, 0.09)], 0.35));
  p.windows.push(box(-0.024, 0.024, 0.076, 0.082, -0.28, -0.277));
  p.windows.push(box(-0.015, 0.015, 0.098, 0.103, -0.3, -0.297));
  for (const side of SIDES) p.hullDark.push(box(side * 0.01 - 0.002, side * 0.01 + 0.002, 0.11, 0.165, -0.34, -0.332));
  // The pod under her.
  p.hull.push(slab([st(-0.22, 0.04, 0.0, 0.02, -0.086), st(-0.18, 0.044, 0.0, 0.05, -0.086), st(-0.04, 0.044, 0.0, 0.05, -0.086), st(0.02, 0.034, 0.0, 0.012, -0.086)], 0.3));
  // Point defence: along the roof's edges, on the bridge and under the pod.
  for (const z of [-0.1, 0.06, 0.2, 0.34]) for (const side of SIDES) turret(p, side * 0.1, 0.044, z, 0.008);
  turret(p, 0, 0.064, -0.42, 0.009);
  turret(p, 0, 0.046, 0.42, 0.008);
  for (const z of [-0.14, -0.08]) turret(p, 0, -0.136, z, 0.008, true);
  // The drive: one in each pod, two between.
  p.hullDark.push(slab([st(-0.497, 0.064, 0.026, 0.064, 0.0), st(-0.465, 0.07, 0.03, 0.07, 0.0)], 0.3));
  const { nodes, scales } = nozzles(p, [[0.098, -0.022, 0.034], [-0.098, -0.022, 0.034], [0.03, -0.02, 0.024], [-0.03, -0.02, 0.024]], -0.5);
  return complete(p, 22.2, nodes, new THREE.Vector3(0, -0.03, 0.46), scales);
}

/**
 * UNSC Sahara-class heavy prowler (atlas HALO-019; pictures HALOIMG-115, the ship from below her port bow, and
 * HALOIMG-116, a comic panel of her underside).
 *
 * Not a warship's shape at all: a manta. A humped faceted body, nearly as broad across its wings as it is long,
 * the wings swept back and down to tips that end in blades hanging like claws, two smaller fins canted up over
 * the stern, a dish on a mast above. Six-sided pods hang under each wing. She is dark all over: her plating is
 * the palette's dark structure, with only her dorsal plates in the fleet's grey. The mine racks under her after
 * body are where her hardpoint is. Her back, seen only edge-on in the pictures, is reconstruction.
 */
export function buildUnscSahara(): BuiltShip {
  const p = parts();
  // The body: a faceted hump, pointed at the bow.
  p.hullDark.push(polyLoft([
    { z: -0.46, pts: lozenge(0.09, 0.04, 0.03, 0.05, 0.028) }, { z: -0.28, pts: lozenge(0.15, 0.07, 0.07, 0.08, 0.05) }, { z: 0.02, pts: lozenge(0.16, 0.07, 0.09, 0.08, 0.056) },
    { z: 0.3, pts: lozenge(0.09, 0.04, 0.056, 0.05, 0.036) }, { z: 0.5, pts: lozenge(0.006, 0.003, 0.004, 0.003, 0.004, -0.004) },
  ]));
  // Dorsal plates in the fleet's grey, and the dark glass of the bridge in the brow.
  p.hull.push(polyLoft([{ z: -0.3, pts: lozenge(0.034, 0.022, 0.01, 0.034, 0.002, 0.066) }, { z: 0.0, pts: lozenge(0.034, 0.022, 0.01, 0.034, 0.002, 0.086) }, { z: 0.2, pts: lozenge(0.02, 0.012, 0.006, 0.02, 0.002, 0.066) }]));
  p.windows.push(box(-0.03, 0.03, 0.05, 0.054, 0.305, 0.308));
  // The wings: swept back and down, each ending in a blade that hangs like a claw.
  const wing = at(wingPanel(0.3, 0.5, 0.16, 0.26, 0.034, -0.09), 0.13, 0.004, 0.2);
  p.hullDark.push(wing, mirrorX(wing));
  // A strip of the fleet's grey along each wing's leading edge: worn metal, the only pale thing on her wings.
  const edge = at(wingPanel(0.3, 0.03, 0.016, 0.26, 0.038, -0.09), 0.13, 0.004, 0.204);
  p.hull.push(edge, mirrorX(edge));
  const claw = at(finPanel(0.17, 0.15, 0.03, 0.06, 0.016, -0.12, true), 0.425, -0.09, -0.07);
  p.hullDark.push(claw, mirrorX(claw));
  // Two fins canted up and out over the stern.
  const fin = at(finPanel(0.11, 0.16, 0.05, 0.1, 0.014, 0.6), 0.07, 0.05, -0.24);
  p.hullDark.push(fin, mirrorX(fin));
  for (const side of SIDES) {
    // An articulated dark leading edge descends into each sharp wingtip.
    p.hullDark.push(slab([st(-0.21, 0.024, 0.018, 0.012, -0.049, side * 0.345), st(-0.072, 0.047, 0.033, 0.022, -0.025, side * 0.283), st(0.13, 0.019, 0.029, 0.017, 0.01, side * 0.155)]));
    p.hullDark.push(slab([st(-0.388, 0.012, 0.026, 0.01, 0.052, side * 0.061), st(-0.15, 0.048, 0.042, 0.02, 0.047, side * 0.084), st(0.252, 0.024, 0.022, 0.012, 0.044, side * 0.064)]));
    for (let i = 0; i < 3; i++) p.hull.push(at(rot(new THREE.BoxGeometry(0.042, 0.007, 0.005), 0, side * -0.54, -side * 0.3), side * 0.274, 0.005, -0.076 - i * 0.026));
    // Six-sided pods under each wing, a light in each.
    for (const [x, z] of [[0.2, 0.0], [0.27, -0.12]]) {
      p.hullDark.push(at(new THREE.CylinderGeometry(0.04, 0.034, 0.03, 6), side * x, -0.05 - (x - 0.13) * 0.3, z));
      p.windows.push(at(new THREE.BoxGeometry(0.012, 0.002, 0.004), side * x, -0.066 - (x - 0.13) * 0.3, z));
    }
    // A pale registration bar under each wing root: the only marking she carries.
    p.accent.push(box(Math.min(side * 0.14, side * 0.18), Math.max(side * 0.14, side * 0.18), -0.0585, -0.057, 0.13, 0.136));
  }
  // The mine racks under the after body: two rows of drums.
  p.hullDark.push(box(-0.05, 0.05, -0.064, -0.05, -0.3, -0.1));
  for (const x of [-0.026, 0.026]) for (let i = 0; i < 3; i++) p.hull.push(at(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 8), x, -0.07, -0.27 + i * 0.07));
  // The dish on its mast, and one point-defence mount on the brow.
  p.hullDark.push(box(-0.003, 0.003, 0.09, 0.15, -0.104, -0.096));
  p.hullDark.push(at(new THREE.CylinderGeometry(0.06, 0.06, 0.006, 12), 0, 0.152, -0.1));
  turret(p, 0, 0.074, 0.2, 0.012);
  // Two small flat drives.
  const nodes: THREE.Vector3[] = [];
  for (const side of SIDES) {
    p.hullDark.push(at(zCylinder(0.03, 0.034, 0.05, 8, true).scale(1, 0.6, 1), side * 0.04, 0.0, -0.47));
    p.engine.push(at(zCylinder(0.024, 0.024, 0.004, 8).scale(1, 0.6, 1), side * 0.04, 0.0, -0.485));
    nodes.push(new THREE.Vector3(side * 0.04, 0.0, -0.495));
  }
  return complete(p, 2.81, nodes, new THREE.Vector3(0, -0.07, -0.2), [0.6, 0.6]);
}

export const UNSC_EXPANSION_BUILDERS: Record<string, () => BuiltShip> = {
  unsc_charon: buildUnscCharon,
  unsc_paris: buildUnscParis,
  unsc_halberd: buildUnscHalberd,
  unsc_halcyon: buildUnscHalcyon,
  unsc_epoch: buildUnscEpoch,
  unsc_moncton: buildUnscMoncton,
  unsc_longsword: buildUnscLongsword,
  unsc_stalwart: buildUnscStalwart,
  unsc_autumn: buildUnscAutumn,
  unsc_vindication: buildUnscVindication,
  unsc_orion: buildUnscOrion,
  unsc_sahara: buildUnscSahara,
};
