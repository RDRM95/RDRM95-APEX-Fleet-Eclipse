import * as THREE from 'three';
import { at, rot, taperedTube, zCylinder } from '../geometry';
import { finish, parts, type Parts } from './crossover';
import { loft, loftSurface, loftWidth, type LoftStation } from './loft';
import type { BuiltShip } from './types';

/**
 * Models for the classes in data/haloCovenant.ts, by class id. Merged into the model registry (ships/index.ts).
 *
 * Each hull is laid out from the pictures the owner's reference atlas holds of that class; the catalogue entry
 * and the picture files are given on each builder. They are procedural geometry written here: no mesh or texture
 * is taken from anything, and nothing of a picture is used but what it shows. Where the pictures do not show a
 * side (most undersides, some sterns), that side is reconstruction in the manner of the sides they do show, and
 * each builder says which. One class, the Ruma-pattern light carrier, has no picture in the atlas at all: its
 * builder says so, and it is an adaptation of the carrier family the atlas does show.
 *
 * The Covenant's look, from the atlas's guidance and its pictures: smooth curved shells without plating (the
 * registry lays none on this faction), bulbous prows, hulls in two tiers with a hollow between, weapons as
 * recessed lit features, drives as glowing slots. They wear the palette the CCS and the CAS wear (`finish` with
 * 'covenant', ships/crossover.ts), so the fleet is one fleet: indigo shell, darker structure, paler plates,
 * lilac for drives and weapons, blue-white for lights.
 *
 * Everything is laid out in shares of the hull's length, +z the bow, y up; `complete` scales the whole to the
 * class's length. Every weapon a class has is drawn where its hardpoint is: each feature records itself, and
 * tests/halo-covenant.test.ts holds the class's hardpoints to that record (COVENANT_EXPANSION_MOUNTS).
 */

/** A weapon drawn on a hull: which, where (model shares on the way in, metres once finished), which way and how many. */
export interface Mount { weaponId: string; at: [number, number, number]; facing: number; count: number }
interface Kit { p: Parts; mounts: Mount[] }
const kit = (): Kit => ({ p: parts(), mounts: [] });

/**
 * Where each built class has its weapons, in metres from the middle of the hull as drawn (x to starboard, y up,
 * z toward the bow): filled when the class's model is first built. The class's hardpoints are these.
 */
export const COVENANT_EXPANSION_MOUNTS: Record<string, Mount[]> = {};

/**
 * Scale to the class's length and centre (`finish`, as the CCS and the CAS are), and put the record of the
 * weapons through the same scaling, so that a hardpoint cannot come adrift of the feature drawn for it. A fighter
 * is drawn at twice its class's length (`drawnAt` 2) and its hardpoints are in the class's own metres.
 */
function complete(classId: string, k: Kit, lengthUnits: number, engines: THREE.Vector3[], muzzle: THREE.Vector3, scales?: number[], drawnAt = 1): BuiltShip {
  const box = new THREE.Box3();
  for (const layer of Object.values(k.p)) for (const g of layer) { g.computeBoundingBox(); box.union(g.boundingBox!); }
  const centre = box.getCenter(new THREE.Vector3()), factor = lengthUnits / (box.max.z - box.min.z);
  // A render unit is a hundred metres; hardpoints are in whole metres.
  COVENANT_EXPANSION_MOUNTS[classId] = k.mounts.map((m) => {
    const q = new THREE.Vector3(...m.at).sub(centre).multiplyScalar(factor * 100 / drawnAt);
    return { ...m, at: [Math.round(q.x), Math.round(q.y), Math.round(q.z)] };
  });
  return finish(k.p, 'covenant', lengthUnits, engines, muzzle, scales);
}

const SIDES = [1, -1] as const;
const curve = (points: readonly (readonly [number, number, number])[], closed = false): THREE.CatmullRomCurve3 => new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(q[0], q[1], q[2])), closed);
/** A rounded lobe: half-sizes, centre, and a turn about the vertical. */
const lobe = (rx: number, ry: number, rz: number, x: number, y: number, z: number, yaw = 0): THREE.BufferGeometry => at(rot(new THREE.SphereGeometry(1, 16, 10).scale(rx, ry, rz), 0, yaw, 0), x, y, z);
/** The same in few faces: a light, a lens, a dome too small for more to show. */
const bead = (rx: number, ry: number, rz: number, x: number, y: number, z: number, around = 8, up = 5): THREE.BufferGeometry => at(new THREE.SphereGeometry(1, around, up).scale(rx, ry, rz), x, y, z);
/** A loft's centre line and half-width at a station between those given. */
function stationAt(on: readonly LoftStation[], z: number): { x: number; y: number; w: number; top: number; bottom: number } {
  const o = [...on].sort((a, b) => a.z - b.z);
  let i = 0;
  while (i < o.length - 2 && z > o[i + 1].z) i++;
  const a = o[i], b = o[i + 1], t = Math.min(1, Math.max(0, (z - a.z) / Math.max(1e-6, b.z - a.z)));
  const mix = (p: number, q: number): number => p + (q - p) * t;
  return { x: mix(a.x ?? 0, b.x ?? 0), y: mix(a.y ?? 0, b.y ?? 0), w: mix(a.w, b.w), top: mix(a.top, b.top), bottom: mix(a.bottom ?? a.top, b.bottom ?? b.top) };
}

/**
 * A flattened tube swept along a curve: at each point a rounded section `half` wide across the curve (level, to
 * the side of the way it runs) and `tall` high. For the shapes a loft along the hull cannot make: a hoop, an arm
 * that curls round, a strut. Closed curves join end to start; open ones are capped. Faces outward.
 */
function sweep(line: THREE.CatmullRomCurve3, half: (t: number, at_: THREE.Vector3) => number, tall: (t: number, at_: THREE.Vector3) => number, segments = 32, around = 12, power = 2): THREE.BufferGeometry {
  const closed = line.closed, rings = closed ? segments : segments + 1, positions: number[] = [], indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(), lift = new THREE.Vector3(), e = 2 / power;
  const shaped = (v: number): number => Math.sign(v) * Math.pow(Math.abs(v), e);
  for (let i = 0; i < rings; i++) {
    const t = i / segments, q = line.getPointAt(t), along = line.getTangentAt(t);
    side.crossVectors(up, along);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    lift.crossVectors(along, side).normalize();
    const w = Math.max(1e-4, half(t, q)), h = Math.max(1e-4, tall(t, q));
    for (let j = 0; j < around; j++) {
      const a = j / around * Math.PI * 2, c = w * shaped(Math.cos(a)), s = h * shaped(Math.sin(a));
      positions.push(q.x + side.x * c + lift.x * s, q.y + side.y * c + lift.y * s, q.z + side.z * c + lift.z * s);
    }
  }
  const spans = closed ? segments : segments;
  for (let i = 0; i < spans; i++) for (let j = 0; j < around; j++) {
    const i1 = (i + 1) % rings, a = i * around + j, b = i * around + (j + 1) % around, c = i1 * around + j, d = i1 * around + (j + 1) % around;
    indices.push(a, b, c, b, d, c);
  }
  if (!closed) {
    for (const [ring, forward] of [[0, false], [segments, true]] as const) {
      const centre = positions.length / 3, q = line.getPointAt(ring / segments);
      positions.push(q.x, q.y, q.z);
      for (let j = 0; j < around; j++) {
        const a = ring * around + j, b = ring * around + (j + 1) % around;
        if (forward) indices.push(centre, a, b); else indices.push(centre, b, a);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** One station of a fin: how far out from its root, its reach forward and aft of its line, its half-thickness, and where its line is along and across the hull. */
interface FinStation { h: number; fore: number; aft: number; w: number; z?: number; x?: number }
/**
 * A blade standing on the hull (`dir` +1) or hanging under it (−1): a loft whose length is the blade's height,
 * turned on end. Each station gives the blade's chord at that height.
 */
function fin(stations: readonly FinStation[], dir: 1 | -1, sides = 12, power = 2): THREE.BufferGeometry {
  // Turned a quarter about x: up, the loft's +y points aft; down, it points forward.
  const g = loft(stations.map((s) => dir > 0
    ? { z: s.h, w: s.w, top: s.aft, bottom: s.fore, y: -(s.z ?? 0), x: s.x ?? 0 }
    : { z: s.h, w: s.w, top: s.fore, bottom: s.aft, y: s.z ?? 0, x: s.x ?? 0 }), { sides, power });
  return rot(g, dir > 0 ? -Math.PI / 2 : Math.PI / 2, 0, 0);
}

/** A tooth or a horn: a cone from its root toward a point. */
function tooth(root: readonly [number, number, number], tip: readonly [number, number, number], r: number): THREE.BufferGeometry {
  const a = new THREE.Vector3(...root), b = new THREE.Vector3(...tip), d = b.clone().sub(a), h = d.length();
  const g = new THREE.ConeGeometry(r, h, 6).translate(0, h / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return g.translate(a.x, a.y, a.z);
}

// ------------------------------------------------------------------------------------------- weapons, as drawn

/**
 * An energy projector, looking forward: a dark socket sunk in the hull with `count` lit lenses side by side. On a
 * Covenant ship it is under the prow or the keel, so the socket hangs below what it is set in.
 */
function projector(k: Kit, weaponId: string, x: number, y: number, z: number, r: number, count = 1): void {
  const wide = r * (1 + 0.85 * (count - 1));
  k.p.hullDark.push(lobe(wide * 1.5, r * 1.1, r * 2.4, x, y + r * 0.25, z - r * 0.9));
  k.p.accent.push(at(new THREE.TorusGeometry(1, 0.16, 6, 16).scale(wide * 1.25, r * 1.05, r), x, y, z + r * 0.9));
  for (let i = 0; i < count; i++) k.p.engine.push(bead(r * 0.72, r * 0.72, r * 0.5, x + (i - (count - 1) / 2) * r * 1.7, y, z + r * 1.05, 10, 6));
  k.mounts.push({ weaponId, at: [x, y, z], facing: 0, count });
}

/**
 * A plasma torpedo bank in a flank: a dark oval recess along the hull holding `count` lit ports in a row.
 * `side` is +1 to starboard.
 */
function torpedoBank(k: Kit, x: number, y: number, z: number, r: number, count: number, side: number): void {
  const long = r * (1.1 + count * 0.95);
  k.p.hullDark.push(bead(r * 0.55, r * 1.2, long, x, y, z, 10, 6));
  for (let i = 0; i < count; i++) k.p.engine.push(bead(r * 0.5, r * 0.62, r * 0.62, x + side * r * 0.3, y, z + (i - (count - 1) / 2) * r * 1.9, 8, 5));
  k.mounts.push({ weaponId: 'covenant_plasma_torpedo', at: [x, y, z], facing: side * 90, count });
}

/**
 * A plasma cannon turret: a low dome with two stub barrels trained `yaw` from the bow (toward starboard when
 * positive) and a lit breech between them. `up` is −1 for a turret under the hull.
 */
function plasmaTurret(k: Kit, x: number, y: number, z: number, r: number, yaw: number, count = 1, up = 1): void {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  k.p.hullDark.push(bead(r * 1.3, r * 0.3, r * 1.3, x, y, z, 12, 4));
  k.p.accent.push(bead(r, r * 0.66, r, x, y + up * r * 0.22, z, 12, 6));
  for (const off of [-0.36, 0.36]) {
    k.p.hullDark.push(at(rot(zCylinder(r * 0.14, r * 0.2, r * 1.5, 6), 0, yaw, 0), x + c * off * r + s * r * 1.0, y + up * r * 0.4, z - s * off * r + c * r * 1.0));
  }
  k.p.engine.push(bead(r * 0.3, r * 0.22, r * 0.3, x + s * r * 0.8, y + up * r * 0.5, z + c * r * 0.8, 6, 4));
  k.mounts.push({ weaponId: 'covenant_plasma_cannon', at: [x, y, z], facing: Math.round(yaw * 180 / Math.PI), count });
}

/** Pulse laser turrets: a dark boss carrying `count` small lit lenses in a ring. `up` is −1 under the hull. */
function pulseLasers(k: Kit, x: number, y: number, z: number, r: number, count: number, up = 1): void {
  k.p.hullDark.push(bead(r, r * 0.45, r, x, y + up * r * 0.1, z, 10, 5));
  const lenses = Math.min(count, 8);
  for (let i = 0; i < lenses; i++) {
    const a = (i + 0.5) / lenses * Math.PI * 2;
    k.p.windows.push(bead(r * 0.24, r * 0.24, r * 0.24, x + Math.sin(a) * r * 0.62, y + up * r * 0.42, z + Math.cos(a) * r * 0.62, 6, 4));
  }
  k.mounts.push({ weaponId: 'covenant_pulse_laser', at: [x, y, z], facing: 0, count });
}

// ----------------------------------------------------------------------------------------------- shared detail

/** Lights in a row on a loft's flank, at its widest line or a little above or below it. */
function flankLights(k: Kit, on: readonly LoftStation[], from: number, to: number, count: number, size: number, y = 0, sides: readonly number[] = SIDES): void {
  for (let i = 0; i < count; i++) {
    const z = from + (to - from) * (i + 0.5) / count, o = stationAt(on, z);
    for (const s of sides) k.p.windows.push(bead(size * 0.5, size * 0.6, size, o.x + s * (o.w - size * 0.2), o.y + y, z, 6, 4));
  }
}

/** A strip laid on a round loft's back (or belly) from one plan point to another, following its surface. */
function rib(on: readonly LoftStation[], power: number, from: readonly [number, number], to: readonly [number, number], radius: number, lift = 0.001, under = false): THREE.BufferGeometry {
  const points: [number, number, number][] = [];
  for (let i = 0; i <= 6; i++) {
    const x = from[0] + (to[0] - from[0]) * i / 6, z = from[1] + (to[1] - from[1]) * i / 6;
    points.push([x, loftSurface(on, x, z, power, under) + (under ? -lift : lift), z]);
  }
  return taperedTube(curve(points), (t) => radius * (1 - 0.5 * t), 12, 5);
}

/** Drives as the Covenant's are drawn: lit ovals set in a dark surround at the stern. Returns the glow markers. */
function drives(k: Kit, slots: readonly (readonly [number, number, number, number, number])[]): { nodes: THREE.Vector3[]; scales: number[] } {
  const nodes: THREE.Vector3[] = [], scales: number[] = [], largest = Math.max(...slots.map((s) => Math.max(s[3], s[4])));
  for (const [x, y, z, rx, ry] of slots) {
    k.p.hullDark.push(bead(rx * 1.3, ry * 1.3, rx * 0.9, x, y, z + rx * 0.5, 10, 6));
    k.p.engine.push(bead(rx, ry, rx * 0.45, x, y, z, 10, 6));
    nodes.push(new THREE.Vector3(x, y, z - rx * 0.3));
    scales.push(0.45 + 0.55 * Math.max(rx, ry) / largest);
  }
  return { nodes, scales };
}

// ------------------------------------------------------------------------------------------------------ hulls

/**
 * Seraph fighter, Morsam-pattern (atlas HALO-074 and the family entry HALO-077; pictures
 * morsam_pattern_seraph_30d36d75bc610a.png and _68f17abdd50aaa.png, the craft from ahead of its port bow, and
 * _adb69f348beb8f.jpg, from its starboard quarter; seraph_b2204d270ae887.png, the older tan and purple craft
 * from above).
 *
 * A flat teardrop flown blunt end first: a broad rounded nose split by a notch into two lobes, the body widest a
 * third of the way back, then drawn out to a point astern with its edges cut into steps like a row of plates,
 * and one drive at the point. A raised shell down the middle of its back. Drawn in few faces, as every fighter
 * is (they are drawn by the hundred), and at twice its length, as every fighter is. Its underside is
 * reconstruction: no picture shows it.
 */
export function buildCovenantSeraph(): BuiltShip {
  const k = kit(), p = k.p;
  const body: LoftStation[] = [
    { z: -0.5, w: 0.012, top: 0.012, bottom: 0.008 }, { z: -0.36, w: 0.085, top: 0.036, bottom: 0.02 }, { z: -0.16, w: 0.19, top: 0.066, bottom: 0.036 },
    { z: 0.08, w: 0.27, top: 0.082, bottom: 0.046 }, { z: 0.28, w: 0.26, top: 0.074, bottom: 0.044 }, { z: 0.42, w: 0.19, top: 0.05, bottom: 0.034 }, { z: 0.475, w: 0.1, top: 0.026, bottom: 0.02 },
  ];
  p.hull.push(loft(body, { sides: 10, power: 2.3 }));
  // The two lobes of the nose, either side of the notch, each with its cannon.
  for (const side of SIDES) {
    p.hull.push(loft([{ z: 0.36, w: 0.07, top: 0.04, bottom: 0.03, x: side * 0.12 }, { z: 0.46, w: 0.06, top: 0.032, bottom: 0.026, x: side * 0.105 }, { z: 0.5, w: 0.02, top: 0.012, bottom: 0.012, x: side * 0.095 }], { sides: 6 }));
    p.hullDark.push(at(zCylinder(0.008, 0.012, 0.1, 4), side * 0.19, -0.02, 0.4));
    p.engine.push(at(zCylinder(0.006, 0.006, 0.006, 4), side * 0.19, -0.02, 0.452));
    // The stepped plates along the tail's edge.
    for (const [z, x, w] of [[-0.16, 0.19, 0.05], [-0.33, 0.11, 0.04]] as const) {
      p.hullDark.push(loft([{ z: z - 0.1, w: 0.004, top: 0.004, x: side * (x - 0.045) }, { z: z - 0.02, w, top: 0.012, bottom: 0.008, x: side * (x - 0.02) }, { z: z + 0.04, w: 0.004, top: 0.004, x: side * x }], { sides: 4 }));
    }
  }
  // The shell on its back, and the dark notch in the nose.
  p.accent.push(loft([{ z: -0.34, w: 0.02, top: 0.012, bottom: 0.004, y: 0.034 }, { z: -0.1, w: 0.085, top: 0.036, bottom: 0.004, y: 0.062 }, { z: 0.16, w: 0.1, top: 0.036, bottom: 0.004, y: 0.07 }, { z: 0.34, w: 0.05, top: 0.02, bottom: 0.004, y: 0.056 }], { sides: 8 }));
  p.hullDark.push(loft([{ z: 0.3, w: 0.03, top: 0.03, bottom: 0.03, y: 0.004 }, { z: 0.44, w: 0.04, top: 0.024, bottom: 0.022, y: 0 }, { z: 0.485, w: 0.03, top: 0.014, bottom: 0.014, y: 0 }], { sides: 4 }));
  // The drive at the point of the tail.
  p.hullDark.push(at(zCylinder(0.022, 0.026, 0.05, 6), 0, 0.002, -0.47));
  p.engine.push(at(zCylinder(0.018, 0.016, 0.008, 6), 0, 0.002, -0.498));
  k.mounts.push({ weaponId: 'covenant_fighter_plasma', at: [0, -0.02, 0.4], facing: 0, count: 2 }, { weaponId: 'covenant_fighter_charge', at: [0, -0.03, 0.05], facing: 0, count: 1 });
  return complete('covenant_seraph', k, 0.62, [new THREE.Vector3(0, 0.002, -0.5)], new THREE.Vector3(0, 0, 0.5), undefined, 2);
}

/**
 * SDV-class heavy corvette, Ceudar-pattern (atlas HALO-058; pictures ceudar_pattern_heavy_corvette_82649cbc018bd5.png,
 * the ship from ahead, from astern, from the side and in plan, and _ae3589adc96bbc.png, from off the port bow).
 *
 * Two hulls, one over the other. The upper is a long smooth whale-back, blunt at the bow, with a dome and a tail
 * spike aft and three drives in its stern. The lower is a flat hoop twice as broad as the upper hull: its two
 * arms part behind a flat prow under the upper hull's bow, sweep out and round, and close again astern, behind
 * the drives; teeth line the hoop's inner edge. From the side the pair read as an open jaw, joined aft by two
 * struts that hook down from the upper hull's quarters. The hangar hangs between the hulls. Plan, side and both
 * ends are from the pictures; how the hulls are joined amidships is reconstruction.
 */
export function buildCovenantSdv(): BuiltShip {
  const k = kit(), p = k.p;
  // The hoop: the middle line of its band, bow round to stern and back.
  const half: [number, number][] = [[0.058, 0.4], [0.09, 0.3], [0.128, 0.19], [0.162, 0.08], [0.182, -0.02], [0.186, -0.1], [0.172, -0.19], [0.14, -0.28], [0.1, -0.365], [0.056, -0.44]];
  const path: [number, number, number][] = [[0, 0, 0.462], ...half.map(([x, z]) => [x, 0, z] as [number, number, number]), [0, 0, -0.474], ...half.map(([x, z]) => [-x, 0, z] as [number, number, number]).reverse()];
  const band = (_: number, q: THREE.Vector3): number => 0.03 + 0.012 * THREE.MathUtils.smoothstep(Math.abs(q.z), 0.3, 0.46);
  p.hull.push(sweep(curve(path, true), band, () => 0.011, 72, 12, 2.4));
  // The flat prow where the arms meet, and the stern where they close.
  const prow: LoftStation[] = [{ z: 0.5, w: 0.004, top: 0.003 }, { z: 0.47, w: 0.05, top: 0.01 }, { z: 0.41, w: 0.082, top: 0.012 }, { z: 0.34, w: 0.06, top: 0.01 }, { z: 0.3, w: 0.012, top: 0.004 }];
  p.hull.push(loft(prow, { sides: 14, power: 2.4 }));
  p.hull.push(loft([{ z: -0.5, w: 0.03, top: 0.006 }, { z: -0.475, w: 0.07, top: 0.011 }, { z: -0.43, w: 0.05, top: 0.01 }, { z: -0.41, w: 0.01, top: 0.004 }], { sides: 12, power: 2.4 }));
  // The upper hull.
  const upper: LoftStation[] = [
    { z: 0.484, w: 0.014, top: 0.008, bottom: 0.008, y: 0.04 }, { z: 0.466, w: 0.046, top: 0.022, bottom: 0.016, y: 0.046 }, { z: 0.42, w: 0.072, top: 0.034, bottom: 0.022, y: 0.056 },
    { z: 0.33, w: 0.088, top: 0.04, bottom: 0.028, y: 0.066 }, { z: 0.18, w: 0.096, top: 0.042, bottom: 0.032, y: 0.072 }, { z: 0.04, w: 0.102, top: 0.042, bottom: 0.034, y: 0.074 },
    { z: -0.1, w: 0.106, top: 0.042, bottom: 0.036, y: 0.076 }, { z: -0.22, w: 0.096, top: 0.042, bottom: 0.036, y: 0.078 }, { z: -0.31, w: 0.072, top: 0.038, bottom: 0.032, y: 0.08 },
    { z: -0.365, w: 0.05, top: 0.03, bottom: 0.026, y: 0.082 }, { z: -0.385, w: 0.034, top: 0.022, bottom: 0.02, y: 0.082 },
  ];
  p.hull.push(loft(upper, { sides: 22, power: 2.3 }));
  // The dome and the hump abaft it, and the tail spike.
  p.accent.push(lobe(0.05, 0.036, 0.066, 0, 0.118, -0.17));
  p.hullDark.push(lobe(0.064, 0.016, 0.085, 0, 0.112, -0.17));
  p.accent.push(lobe(0.03, 0.02, 0.05, 0, 0.112, -0.29));
  p.hull.push(loft([{ z: -0.3, w: 0.012, top: 0.014, y: 0.112 }, { z: -0.36, w: 0.008, top: 0.008, y: 0.106 }, { z: -0.415, w: 0.002, top: 0.002, y: 0.094 }], { sides: 8 }));
  p.windows.push(bead(0.008, 0.004, 0.012, 0, 0.154, -0.165));
  // A paler plate down the upper hull's back, and the seam of lights low on its flank that the pictures show.
  p.accent.push(loft([{ z: 0.4, w: 0, top: 0, y: 0.09 }, { z: 0.3, w: 0.03, top: 0.006, bottom: 0.004, y: 0.104 }, { z: 0.1, w: 0.036, top: 0.006, bottom: 0.004, y: 0.112 }, { z: -0.06, w: 0.03, top: 0.006, bottom: 0.004, y: 0.116 }, { z: -0.1, w: 0, top: 0, y: 0.116 }], { sides: 10 }));
  flankLights(k, upper, -0.02, 0.36, 7, 0.006, -0.008);
  // The hangar between the hulls, lit from inside, and the mouth's teeth under the bow.
  const hangar: LoftStation[] = [{ z: 0.3, w: 0.03, top: 0.02, bottom: 0.018, y: 0.026 }, { z: 0.2, w: 0.052, top: 0.024, bottom: 0.022, y: 0.026 }, { z: -0.1, w: 0.062, top: 0.026, bottom: 0.026, y: 0.028 }, { z: -0.3, w: 0.05, top: 0.026, bottom: 0.026, y: 0.03 }, { z: -0.37, w: 0.03, top: 0.02, bottom: 0.02, y: 0.036 }];
  p.hullDark.push(loft(hangar, { sides: 14, power: 3 }));
  for (const side of SIDES) {
    for (const z of [0.16, 0.08, 0, -0.08]) p.windows.push(bead(0.003, 0.006, 0.016, side * (loftWidth(hangar, z) + 0.001), 0.022, z, 6, 4));
    for (let i = 0; i < 5; i++) { const z = 0.4 - i * 0.03, x = side * (0.03 + i * 0.006); p.accent.push(tooth([x, 0.04, z], [x * 1.1, 0.02, z + 0.004], 0.005)); }
    // The teeth along the hoop's inner edge.
    for (let i = 0; i < 9; i++) {
      const z = 0.24 - i * 0.062, q = stationAt(half.map(([x, zz]) => ({ z: zz, w: x, top: 0 })), z);
      p.accent.push(tooth([side * (q.w - 0.026), 0.006, z], [side * (q.w - 0.044), 0.014, z], 0.007));
    }
    // Pylons from the hangar out to the arms, and the struts that hook down from the stern.
    p.hullDark.push(sweep(curve([[side * 0.05, 0.03, 0.03], [side * 0.11, 0.016, 0.02], [side * 0.17, 0.004, 0.0]]), () => 0.026, () => 0.007, 8, 8));
    p.hullDark.push(sweep(curve([[side * 0.05, 0.032, -0.2], [side * 0.1, 0.016, -0.205], [side * 0.15, 0.004, -0.21]]), () => 0.024, () => 0.007, 8, 8));
    p.hull.push(sweep(curve([[side * 0.04, 0.078, -0.33], [side * 0.062, 0.064, -0.4], [side * 0.07, 0.034, -0.44], [side * 0.062, 0.006, -0.455]]), (t) => 0.016 - 0.004 * t, (t) => 0.016 - 0.006 * t, 12, 8));
    // Lights at the hoop's widest points and on its prow.
    p.windows.push(bead(0.004, 0.004, 0.012, side * 0.218, 0.004, -0.08, 6, 4));
    p.windows.push(bead(0.004, 0.003, 0.006, side * 0.03, 0.012, 0.44, 6, 4));
    plasmaTurret(k, side * 0.176, 0.011, 0.0, 0.014, side * 1.3);
  }
  pulseLasers(k, 0, loftSurface(upper, 0, 0.24, 2.3) + 0.002, 0.24, 0.014, 2);
  pulseLasers(k, 0, -0.002, -0.06, 0.016, 2, -1);
  const { nodes, scales } = drives(k, [[0, 0.082, -0.39, 0.02, 0.014], [0.034, 0.08, -0.38, 0.014, 0.011], [-0.034, 0.08, -0.38, 0.014, 0.011]]);
  return complete('covenant_sdv', k, 9.56, nodes, new THREE.Vector3(0, 0.04, 0.486), scales);
}

/**
 * CPV-class heavy destroyer, Sinaris-pattern (atlas HALO-056; pictures sinaris_pattern_heavy_destroyer_6f6d283385a33d.png,
 * a drawing of the ship from her starboard side, and _a3ffee7235844f.png, a model from above her starboard bow;
 * _2d543239ba70bc.png is a ship of the class breaking up and shows little of her shape).
 *
 * A ship in two parts joined by a thin neck. Forward, a broad flat shield of a deck, sloping down to the bow,
 * with a great round belly under it whose crown stands up through a well in the deck as a dome. Aft, a small
 * stern block that carries everything else: a pair of stepped spires standing on it, a pair of long curved
 * blades hanging under it to nearly half the ship's length, and a flat oval wing to either side. She is two
 * thirds as tall as she is long. The side drawing gives the profile; the model picture gives the deck, the dome,
 * the paired spires and the wings. That the blades below are a pair like the spires above is a reading of the
 * model picture, which shows one; her underside and stern are reconstruction.
 */
export function buildCovenantCpv(): BuiltShip {
  const k = kit(), p = k.p;
  // The fore body is laid out level and then pitched bow-down about its after end.
  const pitch = 0.27, lift: [number, number] = [-0.088, 0.14];
  const place = (x: number, y: number, z: number): [number, number, number] => [x, y * Math.cos(pitch) - z * Math.sin(pitch) + lift[0], y * Math.sin(pitch) + z * Math.cos(pitch) + lift[1]];
  const pitched = (g: THREE.BufferGeometry): THREE.BufferGeometry => at(rot(g, pitch, 0, 0), 0, lift[0], lift[1]);
  const deck: LoftStation[] = [
    { z: -0.36, w: 0.022, top: 0.012, bottom: 0.016 }, { z: -0.27, w: 0.05, top: 0.014, bottom: 0.02 }, { z: -0.1, w: 0.11, top: 0.016, bottom: 0.024 }, { z: 0.08, w: 0.152, top: 0.016, bottom: 0.026 },
    { z: 0.23, w: 0.168, top: 0.016, bottom: 0.026 }, { z: 0.32, w: 0.15, top: 0.014, bottom: 0.024 }, { z: 0.355, w: 0.1, top: 0.01, bottom: 0.018 }, { z: 0.365, w: 0.04, top: 0.006, bottom: 0.01 },
  ];
  p.hull.push(pitched(loft(deck, { sides: 24, power: 2.8 })));
  // The belly, its crown through the deck as the dome, and the dark well round the dome.
  p.hull.push(pitched(lobe(0.116, 0.1, 0.15, 0, -0.078, 0.11)));
  p.hullDark.push(pitched(lobe(0.1, 0.012, 0.125, 0, 0.012, 0.08)));
  p.accent.push(pitched(lobe(0.078, 0.046, 0.1, 0, 0.012, 0.08)));
  p.windows.push(pitched(bead(0.012, 0.005, 0.014, 0, 0.056, 0.08)));
  // Paler panels on the deck either side of the well, and the hooked beak under the bow.
  for (const side of SIDES) p.accent.push(pitched(loft([{ z: -0.02, w: 0.004, top: 0.003, x: side * 0.11, y: 0.014 }, { z: 0.14, w: 0.026, top: 0.004, x: side * 0.118, y: 0.015 }, { z: 0.3, w: 0.022, top: 0.004, x: side * 0.1, y: 0.013 }, { z: 0.34, w: 0.004, top: 0.003, x: side * 0.08, y: 0.011 }], { sides: 8 })));
  p.hull.push(pitched(loft([{ z: 0.22, w: 0.05, top: 0.012, bottom: 0.02, y: -0.03 }, { z: 0.32, w: 0.06, top: 0.012, bottom: 0.022, y: -0.034 }, { z: 0.37, w: 0.034, top: 0.008, bottom: 0.014, y: -0.04 }, { z: 0.39, w: 0.006, top: 0.003, bottom: 0.004, y: -0.05 }], { sides: 12 })));
  // The hangar under the bow's lip, lit.
  p.hullDark.push(pitched(lobe(0.12, 0.012, 0.05, 0, -0.024, 0.29)));
  for (let i = 0; i < 9; i++) p.windows.push(pitched(at(new THREE.BoxGeometry(0.004, 0.012, 0.004), (i - 4) * 0.026, -0.026, 0.342 - Math.abs(i - 4) * 0.006)));
  for (const side of SIDES) for (let i = 0; i < 6; i++) { const z = -0.2 + i * 0.085, o = stationAt(deck, z); p.windows.push(pitched(bead(0.003, 0.004, 0.008, side * (o.w - 0.001), -0.004, z, 6, 4))); }
  // The neck.
  p.hullDark.push(loft([{ z: -0.4, w: 0.024, top: 0.024, bottom: 0.026 }, { z: -0.3, w: 0.02, top: 0.02, bottom: 0.022, y: 0.002 }, { z: -0.2, w: 0.022, top: 0.016, bottom: 0.02, y: 0.004 }, { z: -0.12, w: 0.03, top: 0.012, bottom: 0.016, y: -0.012 }], { sides: 10, power: 3 }));
  for (const z of [-0.26, -0.22, -0.18]) for (const side of SIDES) p.windows.push(bead(0.003, 0.004, 0.008, side * 0.021, 0.004, z, 6, 4));
  // The stern block and its collar.
  const stern: LoftStation[] = [{ z: -0.5, w: 0.03, top: 0.03, bottom: 0.034 }, { z: -0.47, w: 0.05, top: 0.044, bottom: 0.05 }, { z: -0.4, w: 0.056, top: 0.046, bottom: 0.054 }, { z: -0.33, w: 0.046, top: 0.04, bottom: 0.044 }, { z: -0.3, w: 0.026, top: 0.026, bottom: 0.028 }];
  p.hull.push(loft(stern, { sides: 16, power: 2.6 }));
  p.accent.push(at(new THREE.TorusGeometry(1, 0.1, 6, 20).scale(0.058, 0.052, 0.05), 0, -0.004, -0.34));
  for (const side of SIDES) {
    // A stepped spire: three storeys, each smaller than the one under it, leaning toward the bow.
    const storey = (h0: number, h1: number, c0: number, c1: number, w0: number, w1: number): THREE.BufferGeometry => fin([
      { h: h0, fore: c0, aft: c0, w: w0, z: -0.4 + h0 * 0.42, x: side * (0.036 + h0 * 0.08) }, { h: h1, fore: c1, aft: c1 * 0.8, w: w1, z: -0.4 + h1 * 0.42, x: side * (0.036 + h1 * 0.08) },
    ], 1, 8, 4);
    p.hull.push(at(storey(0, 0.075, 0.08, 0.064, 0.03, 0.026), 0, 0.03, 0));
    p.hull.push(at(storey(0.075, 0.15, 0.054, 0.04, 0.021, 0.017), 0, 0.03, 0));
    p.hull.push(at(storey(0.15, 0.225, 0.03, 0.005, 0.013, 0.003), 0, 0.03, 0));
    for (const [h, c] of [[0.074, 0.066], [0.149, 0.042]] as const) p.hullDark.push(at(fin([{ h, fore: c, aft: c, w: 0.024 - h * 0.05, z: -0.4 + h * 0.42, x: side * (0.036 + h * 0.08) }, { h: h + 0.004, fore: c, aft: c, w: 0.024 - h * 0.05, z: -0.4 + h * 0.42, x: side * (0.036 + h * 0.08) }], 1, 8, 4), 0, 0.03, 0));
    for (const h of [0.03, 0.055, 0.1, 0.125]) p.windows.push(bead(0.003, 0.003, 0.008, side * (0.036 + h * 0.08 + 0.024 - h * 0.05), 0.03 + h, -0.4 + h * 0.42 + 0.01, 6, 4));
    // A blade below: broadest a quarter of the way down, bowed forward, drawn to a point.
    const blade: FinStation[] = [
      { h: 0, fore: 0.05, aft: 0.05, w: 0.018, z: -0.39 }, { h: 0.07, fore: 0.082, aft: 0.066, w: 0.026, z: -0.375 }, { h: 0.17, fore: 0.088, aft: 0.066, w: 0.026, z: -0.365 },
      { h: 0.29, fore: 0.064, aft: 0.05, w: 0.02, z: -0.375 }, { h: 0.39, fore: 0.034, aft: 0.028, w: 0.012, z: -0.39 }, { h: 0.445, fore: 0.006, aft: 0.006, w: 0.004, z: -0.4 },
    ];
    p.hull.push(at(fin(blade.map((b) => ({ ...b, x: side * (0.04 + b.h * 0.05) })), -1, 14, 2.4), 0, -0.03, 0));
    // The ring of light on each blade's outer face, and the lights down its leading edge.
    p.windows.push(at(rot(new THREE.TorusGeometry(0.03, 0.004, 5, 16), 0, Math.PI / 2, 0), side * 0.074, -0.15, -0.36));
    p.hullDark.push(at(rot(new THREE.CylinderGeometry(0.026, 0.026, 0.004, 14), 0, 0, Math.PI / 2), side * 0.073, -0.15, -0.36));
    for (const h of [0.24, 0.3, 0.36]) p.windows.push(bead(0.002, 0.008, 0.004, side * (0.04 + h * 0.05 + 0.012), -0.03 - h, -0.375 + 0.04, 6, 4));
    // The wing.
    p.hull.push(lobe(0.125, 0.012, 0.052, side * 0.17, 0.014, -0.39));
    p.accent.push(lobe(0.095, 0.008, 0.034, side * 0.175, 0.022, -0.39));
    p.windows.push(bead(0.004, 0.003, 0.008, side * 0.292, 0.014, -0.39, 6, 4));
    // Torpedo banks in the deck's edge, turrets on the deck.
    { const q = place(side * 0.156, -0.004, 0.16); torpedoBank(k, q[0], q[1], q[2], 0.012, 1, side); }
    { const q = place(side * 0.07, 0.018, 0.27); plasmaTurret(k, q[0], q[1], q[2], 0.012, side * 1.1); }
    { const q = place(side * 0.05, 0.02, -0.18); plasmaTurret(k, q[0], q[1], q[2], 0.012, side * 1.35); }
  }
  // The projector under the belly, looking forward; pulse lasers on the dome, the neck and under the stern.
  { const q = place(0, -0.165, 0.2); projector(k, 'covenant_light_lance', q[0], q[1], q[2], 0.012); }
  { const q = place(0, 0.02, -0.12); pulseLasers(k, q[0], q[1], q[2], 0.011, 1); }
  pulseLasers(k, 0, 0.03, -0.25, 0.011, 1);
  pulseLasers(k, 0, -0.058, -0.42, 0.012, 1, -1);
  const { nodes, scales } = drives(k, [[0, -0.004, -0.502, 0.02, 0.022], [0.034, 0.008, -0.488, 0.011, 0.014], [-0.034, 0.008, -0.488, 0.011, 0.014]]);
  const muzzle = place(0, -0.165, 0.22);
  return complete('covenant_cpv', k, 16.64, nodes, new THREE.Vector3(...muzzle), scales);
}

/**
 * CRS-class light cruiser, Zanar-pattern (atlas HALO-053; picture zanar_pattern_light_cruiser_32a27243345907.png,
 * the ship from off her starboard bow, low over a sea. The entry's other picture, _1f787d45b30f04.jpg, is a
 * different and larger cruiser's bow and was not used for this hull).
 *
 * A small ship in three lobes: a bulbous head on a short neck, and behind it a broad flat body that is a raised
 * centre hull between two long pods, each pod layered with plates and standing a little lower and further aft
 * than the centre. Three slim prongs hang under the head, raked. Half as broad as she is long. Her plan is read
 * from one oblique picture; her stern and underside are reconstruction.
 */
export function buildCovenantCrs(): BuiltShip {
  const k = kit(), p = k.p;
  const head: LoftStation[] = [
    { z: 0.5, w: 0.018, top: 0.014, bottom: 0.014, y: -0.006 }, { z: 0.48, w: 0.052, top: 0.036, bottom: 0.034, y: -0.004 }, { z: 0.43, w: 0.078, top: 0.052, bottom: 0.046, y: -0.002 },
    { z: 0.35, w: 0.086, top: 0.056, bottom: 0.048 }, { z: 0.27, w: 0.074, top: 0.05, bottom: 0.042, y: 0.002 }, { z: 0.2, w: 0.05, top: 0.036, bottom: 0.032, y: 0.004 },
    { z: 0.14, w: 0.038, top: 0.028, bottom: 0.026, y: 0.006 }, { z: 0.08, w: 0.05, top: 0.032, bottom: 0.028, y: 0.008 },
  ];
  p.hull.push(loft(head, { sides: 20, power: 2.2 }));
  // The head's plates: a brow and a band behind it.
  p.accent.push(loft([{ z: 0.47, w: 0, top: 0, y: 0.03 }, { z: 0.42, w: 0.05, top: 0.014, bottom: 0.004, y: 0.042 }, { z: 0.33, w: 0.056, top: 0.014, bottom: 0.004, y: 0.046 }, { z: 0.25, w: 0.04, top: 0.01, bottom: 0.004, y: 0.042 }, { z: 0.21, w: 0, top: 0, y: 0.036 }], { sides: 12 }));
  p.hullDark.push(at(new THREE.TorusGeometry(1, 0.08, 6, 20).scale(0.043, 0.032, 0.04), 0, 0.005, 0.16));
  // The three prongs under the head.
  for (const [x, z, h] of [[0, 0.38, 0.085], [0.04, 0.31, 0.07], [-0.04, 0.31, 0.07]] as const) {
    p.hullDark.push(at(fin([{ h: 0, fore: 0.02, aft: 0.02, w: 0.01, z, x }, { h: h * 0.5, fore: 0.014, aft: 0.014, w: 0.007, z: z + 0.016, x: x * 1.3 }, { h, fore: 0.004, aft: 0.004, w: 0.003, z: z + 0.024, x: x * 1.6 }], -1, 8), 0, -0.04, 0));
    p.windows.push(bead(0.003, 0.004, 0.003, x * 1.6, -0.04 - h, z + 0.024, 6, 4));
  }
  // The centre hull and its dome.
  const centre: LoftStation[] = [
    { z: 0.12, w: 0.04, top: 0.03, bottom: 0.028, y: 0.006 }, { z: 0.04, w: 0.085, top: 0.046, bottom: 0.036, y: 0.008 }, { z: -0.1, w: 0.11, top: 0.054, bottom: 0.04, y: 0.01 },
    { z: -0.25, w: 0.105, top: 0.052, bottom: 0.04, y: 0.01 }, { z: -0.38, w: 0.08, top: 0.042, bottom: 0.034, y: 0.01 }, { z: -0.45, w: 0.05, top: 0.03, bottom: 0.026, y: 0.01 },
  ];
  p.hull.push(loft(centre, { sides: 20, power: 2.4 }));
  p.hullDark.push(lobe(0.085, 0.012, 0.12, 0, 0.056, -0.16));
  p.accent.push(lobe(0.064, 0.03, 0.095, 0, 0.058, -0.16));
  p.accent.push(lobe(0.036, 0.018, 0.045, 0, 0.05, -0.34));
  p.windows.push(bead(0.008, 0.004, 0.012, 0, 0.088, -0.15));
  // A thin deck joining the three.
  p.hull.push(loft([{ z: 0.1, w: 0.05, top: 0.01, y: -0.008 }, { z: 0.02, w: 0.16, top: 0.018, y: -0.008 }, { z: -0.2, w: 0.2, top: 0.02, y: -0.008 }, { z: -0.4, w: 0.17, top: 0.016, y: -0.008 }, { z: -0.44, w: 0.1, top: 0.008, y: -0.008 }], { sides: 16, power: 2.6 }));
  for (const side of SIDES) {
    // A pod: rounded forward, its after end past the centre hull's.
    const pod: LoftStation[] = [
      { z: 0.16, w: 0.012, top: 0.008, x: side * 0.122, y: -0.008 }, { z: 0.12, w: 0.052, top: 0.022, bottom: 0.02, x: side * 0.132, y: -0.01 }, { z: 0.03, w: 0.084, top: 0.03, bottom: 0.028, x: side * 0.148, y: -0.012 },
      { z: -0.15, w: 0.094, top: 0.032, bottom: 0.03, x: side * 0.154, y: -0.012 }, { z: -0.33, w: 0.078, top: 0.028, bottom: 0.026, x: side * 0.15, y: -0.012 }, { z: -0.45, w: 0.046, top: 0.02, bottom: 0.02, x: side * 0.142, y: -0.012 }, { z: -0.5, w: 0.014, top: 0.01, x: side * 0.138, y: -0.012 },
    ];
    p.hull.push(loft(pod, { sides: 18, power: 2.4 }));
    // Its plates, one over another, and the dark seams between.
    p.accent.push(loft([{ z: 0.09, w: 0, top: 0, x: side * 0.15, y: 0.006 }, { z: 0.02, w: 0.046, top: 0.012, bottom: 0.004, x: side * 0.162, y: 0.014 }, { z: -0.14, w: 0.05, top: 0.012, bottom: 0.004, x: side * 0.168, y: 0.016 }, { z: -0.2, w: 0, top: 0, x: side * 0.168, y: 0.014 }], { sides: 10 }));
    p.accent.push(loft([{ z: -0.22, w: 0, top: 0, x: side * 0.166, y: 0.012 }, { z: -0.28, w: 0.04, top: 0.01, bottom: 0.004, x: side * 0.162, y: 0.014 }, { z: -0.4, w: 0.03, top: 0.008, bottom: 0.004, x: side * 0.152, y: 0.01 }, { z: -0.46, w: 0, top: 0, x: side * 0.146, y: 0.006 }], { sides: 10 }));
    for (const z of [0.06, -0.04, -0.14, -0.24, -0.34]) { const o = stationAt(pod, z); p.windows.push(bead(0.003, 0.004, 0.008, o.x + side * (o.w - 0.001), o.y, z, 6, 4)); }
    p.windows.push(bead(0.005, 0.004, 0.006, side * 0.124, -0.008, 0.156, 6, 4));
    // The torpedo bank in the pod's flank.
    { const z = -0.06, o = stationAt(pod, z); torpedoBank(k, o.x + side * (o.w - 0.004), o.y - 0.004, z, 0.012, 2, side); }
  }
  pulseLasers(k, 0, loftSurface(head, 0, 0.3, 2.2) + 0.002, 0.3, 0.012, 1);
  pulseLasers(k, 0, loftSurface(centre, 0, -0.1, 2.4, true) - 0.002, -0.1, 0.014, 1, -1);
  const { nodes, scales } = drives(k, [[0, 0.01, -0.455, 0.03, 0.018], [0.138, -0.012, -0.5, 0.014, 0.01], [-0.138, -0.012, -0.5, 0.014, 0.01]]);
  return complete('covenant_crs', k, 3.0, nodes, new THREE.Vector3(0, -0.006, 0.5), scales);
}

/**
 * ORS-class heavy cruiser, Varric-pattern (atlas HALO-044; pictures varric_pattern_heavy_cruiser_49d6cc0a9f9cad.png,
 * the ship from the side, above, below, ahead, astern and three quarters, and _ae4e04e5abfa8c.png, from off her
 * port bow).
 *
 * Two tiers. The after body is low and broad: a round citadel between two shoulder lobes, drawn out astern to a
 * point. From the citadel a long boom runs forward over the neck and swells into a paddle of a prow that is
 * half the ship's length, drooping to the bow, with a hangar slot along its underside and a fin under its chin.
 * From each shoulder an arm curls forward and in beside the neck, toothed below. Plan, profile and both ends
 * are from the pictures; her drives are not clear in any of them and are reconstruction.
 */
export function buildCovenantOrs(): BuiltShip {
  const k = kit(), p = k.p;
  // The after body: core, shoulders, tail.
  const core: LoftStation[] = [
    { z: 0.07, w: 0.03, top: 0.02, bottom: 0.022, y: -0.02 }, { z: 0.0, w: 0.08, top: 0.03, bottom: 0.03, y: -0.02 }, { z: -0.09, w: 0.118, top: 0.034, bottom: 0.034, y: -0.02 },
    { z: -0.19, w: 0.126, top: 0.036, bottom: 0.034, y: -0.02 }, { z: -0.29, w: 0.11, top: 0.032, bottom: 0.03, y: -0.02 }, { z: -0.38, w: 0.072, top: 0.026, bottom: 0.024, y: -0.018 },
    { z: -0.45, w: 0.04, top: 0.018, bottom: 0.018, y: -0.016 }, { z: -0.492, w: 0.014, top: 0.008, bottom: 0.008, y: -0.014 },
  ];
  p.hull.push(loft(core, { sides: 24, power: 2.3 }));
  // The citadel in its dark trench, ringed with lights.
  p.hullDark.push(lobe(0.1, 0.012, 0.11, 0, 0.012, -0.17));
  p.accent.push(lobe(0.078, 0.034, 0.088, 0, 0.014, -0.17));
  for (let i = 0; i < 10; i++) { const a = (i + 0.5) / 10 * Math.PI * 2; p.windows.push(bead(0.005, 0.003, 0.005, Math.sin(a) * 0.09, 0.022, -0.17 + Math.cos(a) * 0.098, 6, 4)); }
  p.engine.push(bead(0.012, 0.005, 0.012, 0, 0.048, -0.17, 8, 5));
  // The boom and its paddle.
  const boom: LoftStation[] = [
    { z: -0.26, w: 0.02, top: 0.012, bottom: 0.012, y: 0.02 }, { z: -0.17, w: 0.034, top: 0.02, bottom: 0.02, y: 0.036 }, { z: -0.04, w: 0.036, top: 0.022, bottom: 0.022, y: 0.044 },
    { z: 0.1, w: 0.038, top: 0.022, bottom: 0.024, y: 0.046 }, { z: 0.2, w: 0.054, top: 0.024, bottom: 0.026, y: 0.044 }, { z: 0.31, w: 0.068, top: 0.026, bottom: 0.028, y: 0.036 },
    { z: 0.41, w: 0.064, top: 0.024, bottom: 0.026, y: 0.024 }, { z: 0.47, w: 0.044, top: 0.018, bottom: 0.02, y: 0.012 }, { z: 0.497, w: 0.016, top: 0.008, bottom: 0.01, y: 0.004 },
  ];
  p.hull.push(loft(boom, { sides: 22, power: 2.3 }));
  // A paler plate down the paddle's back, with the lit lines the pictures show, and the hangar slot under it.
  p.accent.push(loft([{ z: 0.12, w: 0, top: 0, y: 0.066 }, { z: 0.22, w: 0.026, top: 0.006, bottom: 0.004, y: 0.066 }, { z: 0.34, w: 0.034, top: 0.006, bottom: 0.004, y: 0.058 }, { z: 0.44, w: 0.026, top: 0.005, bottom: 0.004, y: 0.04 }, { z: 0.48, w: 0, top: 0, y: 0.026 }], { sides: 10 }));
  for (const x of [-0.012, 0, 0.012]) p.windows.push(at(new THREE.BoxGeometry(0.003, 0.003, 0.07), x, loftSurface(boom, x, 0.36, 2.3) + 0.004, 0.36));
  p.hullDark.push(loft([{ z: 0.16, w: 0.02, top: 0.006, bottom: 0.012, y: 0.016 }, { z: 0.26, w: 0.046, top: 0.008, bottom: 0.014, y: 0.012 }, { z: 0.38, w: 0.05, top: 0.008, bottom: 0.014, y: 0.0 }, { z: 0.44, w: 0.03, top: 0.006, bottom: 0.01, y: -0.008 }], { sides: 12, power: 3 }));
  // The fin under the chin.
  p.hullDark.push(at(fin([{ h: 0, fore: 0.03, aft: 0.03, w: 0.008, z: 0.42 }, { h: 0.03, fore: 0.02, aft: 0.028, w: 0.006, z: 0.41 }, { h: 0.058, fore: 0.006, aft: 0.012, w: 0.003, z: 0.395 }], -1, 8), 0, -0.016, 0));
  for (const side of SIDES) {
    // A shoulder lobe, with its lit bay on top.
    const shoulder: LoftStation[] = [
      { z: 0.02, w: 0.01, top: 0.008, x: side * 0.1, y: -0.02 }, { z: -0.03, w: 0.05, top: 0.022, bottom: 0.022, x: side * 0.122, y: -0.02 }, { z: -0.12, w: 0.064, top: 0.026, bottom: 0.026, x: side * 0.126, y: -0.02 },
      { z: -0.21, w: 0.06, top: 0.026, bottom: 0.024, x: side * 0.122, y: -0.02 }, { z: -0.28, w: 0.036, top: 0.018, bottom: 0.018, x: side * 0.108, y: -0.02 }, { z: -0.32, w: 0.008, top: 0.006, x: side * 0.096, y: -0.02 },
    ];
    p.hull.push(loft(shoulder, { sides: 18, power: 2.3 }));
    p.hullDark.push(lobe(0.03, 0.006, 0.04, side * 0.146, 0.004, -0.13));
    p.windows.push(lobe(0.016, 0.004, 0.026, side * 0.148, 0.007, -0.13));
    for (const z of [-0.04, -0.1, -0.16, -0.22]) { const o = stationAt(shoulder, z); p.windows.push(bead(0.003, 0.004, 0.008, o.x + side * (o.w - 0.001), o.y, z, 6, 4)); }
    // The arm that curls in beside the neck, and its teeth.
    const arm: [number, number, number][] = [[side * 0.118, -0.016, -0.01], [side * 0.116, -0.012, 0.06], [side * 0.092, -0.004, 0.12], [side * 0.062, 0.006, 0.15]];
    p.hull.push(sweep(curve(arm), (t) => 0.02 - 0.012 * t, (t) => 0.016 - 0.008 * t, 14, 10));
    for (const t of [0.25, 0.45, 0.65, 0.85]) { const q = curve(arm).getPointAt(t); p.accent.push(tooth([q.x, q.y - 0.008, q.z], [q.x, q.y - 0.028, q.z - 0.004], 0.004)); }
    // The slot's lights, the boom's flank lights.
    for (let i = 0; i < 9; i++) { const z = 0.2 + i * 0.026; p.windows.push(at(new THREE.BoxGeometry(0.003, 0.008, 0.012), side * (stationAt(boom, z).w * 0.74), stationAt(boom, z).y - stationAt(boom, z).bottom * 0.82, z)); }
    flankLights(k, boom, -0.12, 0.14, 5, 0.006, 0, [side]);
    // Torpedo banks in the shoulders, turrets along the back.
    { const z = -0.13, o = stationAt(shoulder, z); torpedoBank(k, o.x + side * (o.w - 0.004), o.y - 0.006, z, 0.011, 2, side); }
    for (const [x, z, yaw] of [[0.04, 0.3, 1.1], [0.026, 0.1, 1.25], [0.09, -0.06, 1.3], [0.07, -0.33, 1.6]] as const) {
      const on = z > 0.08 ? boom : core;
      plasmaTurret(k, side * x, loftSurface(on, side * x, z, 2.3) + 0.001, z, 0.01, side * yaw);
    }
  }
  projector(k, 'covenant_cruiser_lance', 0, stationAt(boom, 0.45).y - stationAt(boom, 0.45).bottom - 0.004, 0.45, 0.008, 2);
  pulseLasers(k, 0, loftSurface(boom, 0, 0.2, 2.3) + 0.001, 0.2, 0.01, 2);
  pulseLasers(k, 0, loftSurface(core, 0, -0.1, 2.3, true) - 0.001, -0.1, 0.014, 4, -1);
  pulseLasers(k, 0, loftSurface(core, 0, -0.4, 2.3) + 0.001, -0.4, 0.01, 2);
  const { nodes, scales } = drives(k, [[0, -0.014, -0.497, 0.016, 0.01], [0.05, -0.018, -0.44, 0.014, 0.01], [-0.05, -0.018, -0.44, 0.014, 0.01]]);
  return complete('covenant_ors', k, 30, nodes, new THREE.Vector3(0, -0.02, 0.47), scales);
}

/**
 * RCS-class armoured cruiser, Maugen-pattern (atlas HALO-045; pictures maugen_pattern_armored_cruiser_360779945779c0.png,
 * the ship from her port side, _71d5d25d63e93b.jpg, an unpainted model from below her port bow, and
 * _d0faa10ed34930.jpg, the same model from above her port bow).
 *
 * The battlecruiser's kin, longer and slimmer: a hooked head with two fins raked under its chin, a long thin
 * neck, a lens of a body with a raised shell in a trench on its back, a waist, and a stern block of two lobes
 * about a centre pod. Low in profile everywhere. The second and third pictures are an artist's unfinished model
 * and not a game's hull, so her detail is approximate; her underside aft and her drives are reconstruction.
 */
export function buildCovenantRcs(): BuiltShip {
  const k = kit(), p = k.p;
  const head: LoftStation[] = [
    { z: 0.5, w: 0.012, top: 0.008, bottom: 0.01, y: -0.012 }, { z: 0.485, w: 0.032, top: 0.022, bottom: 0.024, y: -0.008 }, { z: 0.44, w: 0.048, top: 0.032, bottom: 0.034, y: -0.004 },
    { z: 0.37, w: 0.05, top: 0.034, bottom: 0.034 }, { z: 0.3, w: 0.04, top: 0.028, bottom: 0.028, y: 0.002 }, { z: 0.25, w: 0.026, top: 0.02, bottom: 0.02, y: 0.004 },
    { z: 0.16, w: 0.022, top: 0.018, bottom: 0.018, y: 0.004 }, { z: 0.1, w: 0.03, top: 0.02, bottom: 0.02, y: 0.004 },
  ];
  p.hull.push(loft(head, { sides: 20, power: 2.2 }));
  p.accent.push(loft([{ z: 0.48, w: 0, top: 0, y: 0.012 }, { z: 0.44, w: 0.03, top: 0.01, bottom: 0.004, y: 0.022 }, { z: 0.36, w: 0.034, top: 0.01, bottom: 0.004, y: 0.028 }, { z: 0.29, w: 0.022, top: 0.008, bottom: 0.004, y: 0.024 }, { z: 0.26, w: 0, top: 0, y: 0.02 }], { sides: 10 }));
  // The lens of the body, and its depth.
  const lens: LoftStation[] = [
    { z: 0.13, w: 0.03, top: 0.012, bottom: 0.012, y: 0.002 }, { z: 0.09, w: 0.09, top: 0.018, bottom: 0.016, y: 0.002 }, { z: 0.03, w: 0.136, top: 0.022, bottom: 0.02, y: 0.002 },
    { z: -0.05, w: 0.15, top: 0.024, bottom: 0.02, y: 0.002 }, { z: -0.13, w: 0.126, top: 0.022, bottom: 0.018, y: 0.002 }, { z: -0.19, w: 0.08, top: 0.016, bottom: 0.014, y: 0.002 }, { z: -0.225, w: 0.04, top: 0.012, bottom: 0.012, y: 0.002 },
  ];
  p.hull.push(loft(lens, { sides: 26 }));
  p.hull.push(loft([{ z: 0.11, w: 0.034, top: 0.022, bottom: 0.022, y: 0.003 }, { z: 0.04, w: 0.07, top: 0.032, bottom: 0.03, y: 0.003 }, { z: -0.06, w: 0.086, top: 0.036, bottom: 0.034, y: 0.003 }, { z: -0.16, w: 0.07, top: 0.032, bottom: 0.03, y: 0.004 }, { z: -0.24, w: 0.042, top: 0.026, bottom: 0.024, y: 0.005 }, { z: -0.3, w: 0.05, top: 0.028, bottom: 0.024, y: 0.006 }], { sides: 20 }));
  // The shell on its back, pointed forward, in its trench, and the ring of ports round it.
  const shell = (grow: number, y: number, top: number): THREE.BufferGeometry => loft([
    { z: 0.085 + 0.015 * (grow - 1), w: 0, top: 0, y }, { z: 0.04, w: 0.03 * grow, top: top * 0.6, bottom: 0.004, y }, { z: -0.03, w: 0.058 * grow, top, bottom: 0.004, y },
    { z: -0.1, w: 0.062 * grow, top, bottom: 0.004, y }, { z: -0.16, w: 0.04 * grow, top: top * 0.6, bottom: 0.004, y }, { z: -0.19 - 0.015 * (grow - 1), w: 0, top: 0, y },
  ], { sides: 18 });
  p.hullDark.push(shell(1.28, 0.028, 0.012));
  p.accent.push(shell(1, 0.032, 0.024));
  p.windows.push(bead(0.008, 0.004, 0.016, 0, 0.056, -0.07));
  // The stern block: two lobes and the pod between them.
  const pod: LoftStation[] = [
    { z: -0.25, w: 0.04, top: 0.026, bottom: 0.022, y: 0.006 }, { z: -0.31, w: 0.062, top: 0.04, bottom: 0.028, y: 0.008 }, { z: -0.39, w: 0.066, top: 0.044, bottom: 0.03, y: 0.008 },
    { z: -0.46, w: 0.05, top: 0.036, bottom: 0.026, y: 0.008 }, { z: -0.495, w: 0.026, top: 0.018, bottom: 0.016, y: 0.008 },
  ];
  p.hull.push(loft(pod, { sides: 18, power: 2.6 }));
  p.accent.push(lobe(0.04, 0.016, 0.05, 0, 0.044, -0.38));
  for (const side of SIDES) {
    const lobeAft: LoftStation[] = [
      { z: -0.24, w: 0.008, top: 0.006, x: side * 0.06, y: 0.004 }, { z: -0.28, w: 0.04, top: 0.022, bottom: 0.018, x: side * 0.076, y: 0.004 }, { z: -0.36, w: 0.05, top: 0.028, bottom: 0.02, x: side * 0.082, y: 0.004 },
      { z: -0.44, w: 0.04, top: 0.022, bottom: 0.018, x: side * 0.078, y: 0.004 }, { z: -0.49, w: 0.012, top: 0.008, x: side * 0.07, y: 0.004 },
    ];
    p.hull.push(loft(lobeAft, { sides: 16, power: 2.4 }));
    p.accent.push(lobe(0.028, 0.008, 0.05, side * 0.086, 0.028, -0.36));
    // The fins under the chin, raked aft.
    p.hullDark.push(at(fin([{ h: 0, fore: 0.03, aft: 0.03, w: 0.007, z: 0.4, x: side * 0.018 }, { h: 0.035, fore: 0.022, aft: 0.03, w: 0.006, z: 0.385, x: side * 0.024 }, { h: 0.07, fore: 0.006, aft: 0.014, w: 0.003, z: 0.36, x: side * 0.03 }], -1, 8), 0, -0.03, 0));
    // Ports round the shell's trench, ribs out to the rim, lights along the rim and the neck.
    for (const [x, z] of [[0.05, 0.05], [0.08, -0.01], [0.086, -0.08], [0.07, -0.15]] as const) p.hullDark.push(lobe(0.012, 0.004, 0.02, side * x, loftSurface(lens, side * x, z) + 0.001, z, side * -0.4));
    for (const [x0, z0, x1, z1] of [[0.06, 0.06, 0.1, 0.075], [0.09, -0.02, 0.142, -0.01], [0.092, -0.1, 0.132, -0.115]] as const) p.hullDark.push(rib(lens, 2, [side * x0, z0], [side * x1, z1], 0.005, 0.002));
    for (const [x, z] of [[0.118, 0.045], [0.144, -0.03], [0.134, -0.105], [0.096, -0.17]] as const) p.windows.push(bead(0.004, 0.003, 0.007, side * x, loftSurface(lens, side * x, z) + 0.002, z, 6, 4));
    for (const z of [0.14, 0.18, 0.22]) p.windows.push(bead(0.003, 0.004, 0.007, side * 0.022, 0.004, z, 6, 4));
    for (const z of [-0.32, -0.38, -0.44]) { const o = stationAt(lobeAft, z); p.windows.push(bead(0.003, 0.004, 0.008, o.x + side * (o.w - 0.001), o.y, z, 6, 4)); }
    // Turrets: one on the lens, one on the stern lobe.
    plasmaTurret(k, side * 0.108, loftSurface(lens, side * 0.108, -0.055) + 0.001, -0.055, 0.011, side * 1.4);
    plasmaTurret(k, side * 0.084, loftSurface(lobeAft, side * 0.084, -0.43, 2.4) + 0.001, -0.43, 0.009, side * 1.7);
  }
  // The bay under the body, the projector under the neck, pulse lasers.
  p.hullDark.push(lobe(0.06, 0.01, 0.1, 0, -0.03, -0.06));
  for (const x of [-0.022, 0.022]) p.windows.push(bead(0.004, 0.003, 0.04, x, -0.04, -0.06, 6, 4));
  projector(k, 'covenant_plasma_lance', 0, -0.024, 0.115, 0.009);
  pulseLasers(k, 0, loftSurface(head, 0, 0.33, 2.2) + 0.001, 0.33, 0.009, 2);
  pulseLasers(k, 0, -0.034, -0.17, 0.011, 2, -1);
  pulseLasers(k, 0, loftSurface(pod, 0, -0.45, 2.6) + 0.001, -0.45, 0.009, 2);
  const { nodes, scales } = drives(k, [[0, 0.008, -0.498, 0.018, 0.012], [0.072, 0.004, -0.49, 0.012, 0.008], [-0.072, 0.004, -0.49, 0.012, 0.008]]);
  return complete('covenant_rcs', k, 20, nodes, new THREE.Vector3(0, -0.024, 0.13), scales);
}

/**
 * Ruma-pattern light carrier (atlas HALO-050). THE ATLAS HOLDS NO PICTURE OF THIS CLASS, and says so ("no image
 * found on retrieved page"). This hull is therefore an adaptation and not a likeness: it is drawn in the manner
 * of the carrier family the atlas does show (the family overview HALO-054, covenant_carrier_db54e7487517bf.png,
 * and the assault carriers' views), at the length the atlas gives, and nothing about its particular shape should
 * be taken as the published design. It is to be redrawn when the owner's research brings a picture.
 *
 * What it is here: the carriers' hooded prow over a lower jaw, but short; a short neck; and one broad, deep
 * after body, an arrowhead a third as broad as the ship is long, with a long lit hangar slot down each flank, a
 * spine of plates on its back, a keel pod under it and two prongs astern with the drives between them. It is told from the assault carrier by
 * having no spine over a hollow and no wings: it is one solid body behind its head.
 */
export function buildCovenantRuma(): BuiltShip {
  const k = kit(), p = k.p;
  const hood: LoftStation[] = [
    { z: 0.5, w: 0.006, top: 0.004, bottom: 0.004, y: -0.014 }, { z: 0.486, w: 0.046, top: 0.03, bottom: 0.008, y: -0.01 }, { z: 0.44, w: 0.08, top: 0.056, bottom: 0.008, y: -0.01 },
    { z: 0.36, w: 0.09, top: 0.07, bottom: 0.008, y: -0.01 }, { z: 0.28, w: 0.082, top: 0.066, bottom: 0.008, y: -0.008 }, { z: 0.2, w: 0.064, top: 0.05, bottom: 0.016, y: 0 },
    { z: 0.13, w: 0.058, top: 0.04, bottom: 0.026, y: 0.004 }, { z: 0.06, w: 0.07, top: 0.04, bottom: 0.03, y: 0.004 },
  ];
  p.hull.push(loft(hood, { sides: 22, power: 2.4 }));
  const jaw: LoftStation[] = [
    { z: 0.492, w: 0.006, top: 0.003, bottom: 0.004, y: -0.03 }, { z: 0.47, w: 0.05, top: 0.005, bottom: 0.022, y: -0.03 }, { z: 0.41, w: 0.076, top: 0.005, bottom: 0.04, y: -0.03 },
    { z: 0.33, w: 0.08, top: 0.005, bottom: 0.048, y: -0.03 }, { z: 0.25, w: 0.066, top: 0.005, bottom: 0.036, y: -0.03 }, { z: 0.19, w: 0.03, top: 0.004, bottom: 0.016, y: -0.03 }, { z: 0.165, w: 0.004, top: 0.002, bottom: 0.004, y: -0.03 },
  ];
  p.hull.push(loft(jaw, { sides: 18, power: 2.4 }));
  // The dark seam between hood and jaw, with its lights.
  p.hullDark.push(loft([{ z: 0.48, w: 0.03, top: 0.01, y: -0.022 }, { z: 0.42, w: 0.07, top: 0.01, y: -0.022 }, { z: 0.33, w: 0.078, top: 0.01, y: -0.022 }, { z: 0.24, w: 0.06, top: 0.01, y: -0.022 }, { z: 0.19, w: 0.03, top: 0.008, y: -0.02 }], { sides: 14, power: 2.4 }));
  // The body: a broad arrowhead, broadest well aft, cut away astern between two prongs.
  const body: LoftStation[] = [
    { z: 0.1, w: 0.05, top: 0.034, bottom: 0.03, y: 0.002 }, { z: 0.03, w: 0.084, top: 0.04, bottom: 0.036 }, { z: -0.08, w: 0.124, top: 0.042, bottom: 0.04 },
    { z: -0.2, w: 0.156, top: 0.04, bottom: 0.04 }, { z: -0.3, w: 0.172, top: 0.036, bottom: 0.036 }, { z: -0.37, w: 0.16, top: 0.03, bottom: 0.03 }, { z: -0.41, w: 0.1, top: 0.022, bottom: 0.022 },
  ];
  p.hull.push(loft(body, { sides: 26, power: 2.8 }));
  // The spine of plates on its back, and a dome.
  for (const [z0, z1, w] of [[0.06, -0.08, 0.036], [-0.1, -0.24, 0.05], [-0.26, -0.38, 0.044]] as const) {
    const zm = (z0 + z1) / 2, y = loftSurface(body, 0, zm, 2.8) - 0.004;
    p.accent.push(loft([{ z: z0, w: 0, top: 0, y }, { z: z0 - 0.03, w, top: 0.014, bottom: 0.004, y }, { z: z1 + 0.03, w, top: 0.014, bottom: 0.004, y }, { z: z1, w: 0, top: 0, y }], { sides: 10 }));
  }
  p.windows.push(bead(0.008, 0.004, 0.012, 0, loftSurface(body, 0, -0.17, 2.8) + 0.012, -0.17));
  // The keel pod under the body.
  p.hullDark.push(loft([{ z: 0.02, w: 0.01, top: 0.008, y: -0.04 }, { z: -0.08, w: 0.05, top: 0.02, bottom: 0.03, y: -0.036 }, { z: -0.24, w: 0.056, top: 0.02, bottom: 0.034, y: -0.036 }, { z: -0.36, w: 0.02, top: 0.01, bottom: 0.012, y: -0.03 }], { sides: 14 }));
  for (const side of SIDES) {
    // The hangar slot down the flank: a dark recess with a lit strip of mouths along it.
    const edge = (z: number): number => stationAt(body, z).w;
    p.hullDark.push(sweep(curve([[side * (edge(-0.06) - 0.004), -0.002, -0.06], [side * (edge(-0.18) - 0.004), -0.002, -0.18], [side * (edge(-0.3) - 0.004), -0.002, -0.3], [side * (edge(-0.36) - 0.006), -0.002, -0.36]]), () => 0.01, () => 0.017, 12, 8));
    for (let i = 0; i < 8; i++) { const z = -0.07 - i * 0.04; p.windows.push(at(rot(new THREE.BoxGeometry(0.004, 0.014, 0.026), 0, side * -0.3, 0), side * (edge(z) + 0.004), -0.002, z)); }
    // The stern prongs, long, with a light at each tip.
    p.hull.push(loft([{ z: -0.3, w: 0.03, top: 0.024, bottom: 0.024, x: side * 0.13 }, { z: -0.4, w: 0.034, top: 0.022, bottom: 0.022, x: side * 0.126 }, { z: -0.46, w: 0.022, top: 0.014, bottom: 0.014, x: side * 0.118 }, { z: -0.5, w: 0.005, top: 0.005, x: side * 0.11 }], { sides: 12 }));
    p.windows.push(bead(0.004, 0.004, 0.006, side * 0.11, 0, -0.497, 6, 4));
    // Seam lights round the head.
    for (let i = 0; i < 8; i++) { const z = 0.46 - i * 0.034; p.windows.push(bead(0.003, 0.003, 0.006, side * (stationAt(jaw, z).w * 0.99), -0.02, z, 6, 4)); }
    flankLights(k, body, 0.0, 0.08, 2, 0.006, 0.014, [side]);
    // Torpedo banks forward of the hangars; turrets on the back.
    { const z = 0.0; torpedoBank(k, side * (edge(z) - 0.003), -0.004, z, 0.011, 2, side); }
    plasmaTurret(k, side * 0.076, loftSurface(body, side * 0.076, -0.1, 2.8) + 0.001, -0.1, 0.011, side * 1.2);
    plasmaTurret(k, side * 0.1, loftSurface(body, side * 0.1, -0.31, 2.8) + 0.001, -0.31, 0.011, side * 1.7);
  }
  pulseLasers(k, 0, loftSurface(hood, 0, 0.34, 2.4) + 0.001, 0.34, 0.011, 4);
  pulseLasers(k, 0, -0.072, -0.16, 0.014, 4, -1);
  const { nodes, scales } = drives(k, [[0, 0, -0.414, 0.036, 0.016], [0.07, 0, -0.41, 0.016, 0.012], [-0.07, 0, -0.41, 0.016, 0.012]]);
  return complete('covenant_ruma', k, 30, nodes, new THREE.Vector3(0, -0.014, 0.5), scales);
}

/**
 * CSO-class supercarrier, Sh'wada-pattern (atlas HALO-055; pictures sh_wada_pattern_supercarrier_f9f71ce89033d6.png,
 * the ship from her port side over a planet, _fbe62b021a4088.png, a pale model in plan, and _52ed832a1d9e77.jpg,
 * a tabletop model).
 *
 * The assault carrier's shape at five times its length. From the side the bow is a vast head in two parts, a
 * hood above and a jaw below with a lit seam between them, the jaw ending aft in a point; the hood runs on aft
 * as a long thin spine, and under the spine, behind an open hollow, hangs a second, slimmer hull that carries
 * the hangars and ends in the drives, with a hump over them. In plan the head is a round bulb, the neck narrow,
 * and the after hull spreads into two broad wings about a citadel before it tapers to the stern. The profile is
 * from the first picture and the plan from the second; the two are of different models of the ship and were
 * fitted to each other by eye. Her underside is reconstruction.
 */
export function buildCovenantCso(): BuiltShip {
  const k = kit(), p = k.p;
  const upper: LoftStation[] = [
    { z: 0.5, w: 0.006, top: 0.004, bottom: 0.004, y: -0.02 }, { z: 0.488, w: 0.044, top: 0.032, bottom: 0.006, y: -0.016 }, { z: 0.45, w: 0.072, top: 0.058, bottom: 0.006, y: -0.016 },
    { z: 0.38, w: 0.082, top: 0.08, bottom: 0.006, y: -0.016 }, { z: 0.28, w: 0.08, top: 0.09, bottom: 0.006, y: -0.016 }, { z: 0.2, w: 0.068, top: 0.086, bottom: 0.008, y: -0.012 },
    { z: 0.13, w: 0.054, top: 0.052, bottom: 0.02, y: 0.02 }, { z: 0.05, w: 0.046, top: 0.03, bottom: 0.016, y: 0.034 }, { z: -0.08, w: 0.048, top: 0.024, bottom: 0.016, y: 0.03 },
    { z: -0.2, w: 0.048, top: 0.02, bottom: 0.016, y: 0.024 }, { z: -0.32, w: 0.044, top: 0.02, bottom: 0.016, y: 0.02 }, { z: -0.39, w: 0.042, top: 0.03, bottom: 0.016, y: 0.018 },
    { z: -0.45, w: 0.03, top: 0.022, bottom: 0.014, y: 0.01 }, { z: -0.498, w: 0.008, top: 0.005, bottom: 0.005, y: -0.006 },
  ];
  p.hull.push(loft(upper, { sides: 26, power: 2.4 }));
  const jaw: LoftStation[] = [
    { z: 0.494, w: 0.006, top: 0.003, bottom: 0.004, y: -0.038 }, { z: 0.478, w: 0.042, top: 0.004, bottom: 0.022, y: -0.038 }, { z: 0.43, w: 0.068, top: 0.004, bottom: 0.044, y: -0.038 },
    { z: 0.34, w: 0.078, top: 0.004, bottom: 0.06, y: -0.038 }, { z: 0.24, w: 0.074, top: 0.004, bottom: 0.058, y: -0.038 }, { z: 0.15, w: 0.056, top: 0.004, bottom: 0.04, y: -0.038 },
    { z: 0.09, w: 0.03, top: 0.004, bottom: 0.02, y: -0.04 }, { z: 0.05, w: 0.004, top: 0.002, bottom: 0.004, y: -0.044 },
  ];
  p.hull.push(loft(jaw, { sides: 22, power: 2.4 }));
  // The seam between hood and jaw: dark, with a line of lights round the head.
  p.hullDark.push(loft([{ z: 0.484, w: 0.03, top: 0.01, y: -0.028 }, { z: 0.43, w: 0.064, top: 0.01, y: -0.028 }, { z: 0.34, w: 0.074, top: 0.01, y: -0.028 }, { z: 0.24, w: 0.07, top: 0.01, y: -0.028 }, { z: 0.17, w: 0.05, top: 0.01, y: -0.026 }], { sides: 16, power: 2.4 }));
  // A paler brow on the hood, and the bright band the first picture shows along its flank.
  p.accent.push(loft([{ z: 0.47, w: 0, top: 0, y: 0.02 }, { z: 0.42, w: 0.04, top: 0.012, bottom: 0.004, y: 0.05 }, { z: 0.32, w: 0.05, top: 0.012, bottom: 0.004, y: 0.064 }, { z: 0.2, w: 0.04, top: 0.01, bottom: 0.004, y: 0.064 }, { z: 0.1, w: 0, top: 0, y: 0.056 }], { sides: 12 }));
  // The after hull under the spine.
  const after: LoftStation[] = [
    { z: 0.07, w: 0.004, top: 0.003, bottom: 0.004, y: -0.002 }, { z: 0.0, w: 0.04, top: 0.016, bottom: 0.022, y: -0.004 }, { z: -0.1, w: 0.074, top: 0.02, bottom: 0.04, y: -0.006 },
    { z: -0.22, w: 0.082, top: 0.02, bottom: 0.046, y: -0.006 }, { z: -0.33, w: 0.074, top: 0.02, bottom: 0.04, y: -0.006 }, { z: -0.42, w: 0.054, top: 0.018, bottom: 0.028, y: -0.006 }, { z: -0.485, w: 0.028, top: 0.012, bottom: 0.014, y: -0.008 },
  ];
  p.hull.push(loft(after, { sides: 22, power: 2.6 }));
  // The citadel on the spine, in its dark square, and three lit vents on the hump over the drives.
  const citadelY = loftSurface(upper, 0, -0.1, 2.4);
  p.hullDark.push(at(new THREE.BoxGeometry(0.1, 0.006, 0.1), 0, citadelY - 0.008, -0.1));
  p.accent.push(lobe(0.036, 0.016, 0.042, 0, citadelY, -0.1));
  p.windows.push(bead(0.007, 0.004, 0.007, 0, citadelY + 0.017, -0.1));
  for (const [x, z] of [[0, -0.37], [0.018, -0.41], [-0.018, -0.41]] as const) p.engine.push(bead(0.007, 0.003, 0.012, x, loftSurface(upper, x, z, 2.4) + 0.001, z, 8, 4));
  for (const side of SIDES) {
    // A wing: a point forward, broad abreast the citadel, drawn in to the stern.
    const wing: LoftStation[] = [
      { z: 0.075, w: 0.003, top: 0.003, x: side * 0.05, y: -0.004 }, { z: 0.03, w: 0.03, top: 0.008, x: side * 0.074, y: -0.004 }, { z: -0.02, w: 0.054, top: 0.012, x: side * 0.108, y: -0.004 },
      { z: -0.09, w: 0.064, top: 0.014, x: side * 0.126, y: -0.004 }, { z: -0.16, w: 0.062, top: 0.014, x: side * 0.123, y: -0.004 }, { z: -0.23, w: 0.048, top: 0.012, x: side * 0.106, y: -0.004 },
      { z: -0.3, w: 0.022, top: 0.008, x: side * 0.084, y: -0.004 }, { z: -0.335, w: 0.003, top: 0.003, x: side * 0.074, y: -0.004 },
    ];
    p.hull.push(loft(wing, { sides: 16 }));
    // The two bars across each wing that make the cross in plan, and the plate between them.
    for (const z of [-0.07, -0.125]) p.accent.push(rib(wing, 2, [side * 0.07, z], [side * 0.178, z], 0.007, 0.002));
    p.hullDark.push(lobe(0.04, 0.004, 0.02, side * 0.125, loftSurface(wing, side * 0.125, -0.097) + 0.001, -0.097));
    // Lights: round the seam of the head, along the wing's edge, along the hollow under the spine and the hangars.
    for (let i = 0; i < 14; i++) { const z = 0.47 - i * 0.022; p.windows.push(bead(0.0022, 0.0022, 0.005, side * (stationAt(jaw, z).w * 0.985), -0.03, z, 6, 4)); }
    for (const [x, z] of [[0.1, 0.02], [0.156, -0.03], [0.188, -0.09], [0.184, -0.16], [0.152, -0.23], [0.104, -0.3]] as const) p.windows.push(bead(0.003, 0.0025, 0.006, side * x, -0.004, z, 6, 4));
    for (let i = 0; i < 6; i++) { const z = 0.16 - i * 0.022; p.windows.push(at(new THREE.BoxGeometry(0.002, 0.004, 0.01), side * 0.03, stationAt(upper, z).y - stationAt(upper, z).bottom - 0.001, z)); }
    for (let i = 0; i < 8; i++) { const z = -0.06 - i * 0.045, o = stationAt(after, z); p.windows.push(at(new THREE.BoxGeometry(0.002, 0.006, 0.02), side * (o.w * 0.96), o.y - o.bottom * 0.5, z)); }
    // Torpedo banks in the head's flank and the wing's edge; pulse lasers on each wing.
    { const z = 0.33; torpedoBank(k, side * (stationAt(upper, z).w - 0.002), -0.008, z, 0.0055, 3, side); }
    { const z = -0.12; torpedoBank(k, side * 0.186, -0.004, z, 0.0055, 3, side); }
    pulseLasers(k, side * 0.118, loftSurface(wing, side * 0.118, -0.2) + 0.001, -0.2, 0.007, 6);
  }
  // The projectors under the jaw; pulse lasers on the hood and under the after hull.
  projector(k, 'covenant_super_lance', 0, stationAt(jaw, 0.4).y - stationAt(jaw, 0.4).bottom - 0.002, 0.4, 0.006, 2);
  pulseLasers(k, 0, loftSurface(upper, 0, 0.3, 2.4) + 0.001, 0.3, 0.008, 6);
  pulseLasers(k, 0, loftSurface(after, 0, -0.22, 2.6, true) - 0.001, -0.22, 0.009, 6, -1);
  const { nodes, scales } = drives(k, [[0, -0.004, -0.497, 0.016, 0.012], [0.03, -0.008, -0.48, 0.011, 0.009], [-0.03, -0.008, -0.48, 0.011, 0.009]]);
  return complete('covenant_cso', k, 289.6, nodes, new THREE.Vector3(0, -0.1, 0.41), scales);
}

export const COVENANT_EXPANSION_BUILDERS: Record<string, () => BuiltShip> = {
  covenant_seraph: buildCovenantSeraph,
  covenant_sdv: buildCovenantSdv,
  covenant_cpv: buildCovenantCpv,
  covenant_crs: buildCovenantCrs,
  covenant_rcs: buildCovenantRcs,
  covenant_ors: buildCovenantOrs,
  covenant_ruma: buildCovenantRuma,
  covenant_cso: buildCovenantCso,
};

type Point = [x: number, z: number];

/**
 * Narrow inlays follow a smooth path in plan, projected onto a superellipse's
 * skin. Edges are sampled separately so the metal banks with its host shell.
 * Lighting and tracery use the same five batches as the rest of the ship.
 */
export function inlay(stations: LoftStation[], power: number, side: number, under = false) {
  return (path: Point[], width: number, steps: number, clearance = 0.0011, endWidth = width * 0.25): THREE.BufferGeometry => {
    const spline = new THREE.CatmullRomCurve3(path.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const xyz: number[] = [], faces: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, pt = spline.getPoint(t), dir = spline.getTangent(t);
      const half = 0.5 * (width + t * (endWidth - width));
      for (const k of [-half, half]) {
        const x = side * (pt.x + dir.z * k), z = pt.z - dir.x * k;
        const y = loftSurface(stations, x, z, power, under);
        xyz.push(x, y + (under ? -clearance : clearance), z);
      }
      const a = 2 * i;
      if (i === steps) break;
      if ((side > 0) !== under) faces.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
      else faces.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    g.setIndex(faces);
    g.computeVertexNormals();
    return g;
  };
}
