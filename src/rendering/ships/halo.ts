import * as THREE from 'three';
import { at, rot, taperedBox, taperedTube, zCylinder } from '../geometry';
import { curve, finish, parts, sphere, type Parts } from './crossover';
import { armourBlock, loft, loftSurface, loftWidth, type LoftStation } from './loft';
import { flank, registry } from './haloUnsc';
import { inlay } from './haloCovenant';
import type { BuiltShip } from './types';

/**
 * Four original procedural hulls. The 2026 Atlas v2 side views inform Marathon's offset keel and
 * overlapping scutes (HALOIMG-147), Infinity's exposed carrier galleries (097), the concentric
 * shields of Ket (178) and Kerel's hollow jaw and dark river of lights (186/202).
 * All markings, plating and other details outside those views are our own reconstruction.
 *
 * Proportions are of the class's published length, breadth and height. Everything is in shares of the hull's
 * length, +z the bow; `finish` scales the whole to the catalogue length.
 */

type Layer = keyof Parts;

/** Drive nozzles of different sizes on a stern: a dark bell and a lit disc inside it. */
function nozzles(p: Parts, at_: readonly [number, number, number][], z: number): { nodes: THREE.Vector3[]; scales: number[] } {
  const nodes: THREE.Vector3[] = [], scales: number[] = [], largest = Math.max(...at_.map((n) => n[2]));
  for (const [x, y, r] of at_) {
    p.hullDark.push(at(zCylinder(r * 1.18, r, r * 1.5, 12, true), x, y, z + r * 0.6));
    p.engine.push(at(zCylinder(r * 0.86, r * 0.86, r * 0.12, 12), x, y, z + r * 0.2));
    nodes.push(new THREE.Vector3(x, y, z));
    scales.push(0.45 + 0.55 * r / largest);
  }
  return { nodes, scales };
}

/**
 * UNSC Marathon-class heavy cruiser. A tall, narrow keel carrying four armour blocks with their edges cut off,
 * each larger than the one ahead, parted by necks where the dark structure shows; slabs of armour standing off
 * the flanks; twin MAC bores in the bow block; a ventral fin and forward antennae; primaries over secondaries aft.
 */
export function buildUnscMarathon(): BuiltShip {
  const p = parts();
  const block = (layer: Layer, w: number, top: number, bottom: number, z0: number, z1: number, taper = 1, y = 0): void => { p[layer].push(armourBlock(w, top, bottom, z0, z1, taper, 0.3, y)); };
  // The keel: what shows in the necks between the blocks.
  block('hullDark', 0.052, 0.064, 0.072, -0.46, 0.45);
  // Bow gun block and its prow.
  block('hull', 0.066, 0.078, 0.084, 0.305, 0.455, 0.9);
  block('hull', 0.05, 0.05, 0.064, 0.455, 0.497, 0.82);
  for (const side of [-1, 1]) {
    p.hullDark.push(at(zCylinder(0.011, 0.011, 0.05, 10), side * 0.019, -0.012, 0.478));
    p.engine.push(at(zCylinder(0.006, 0.006, 0.004, 10), side * 0.019, -0.012, 0.5));
    // Antennae from under the bow.
    p.hullDark.push(at(rot(zCylinder(0.0022, 0.003, 0.13, 5), 0.12, side * 0.1, 0), side * 0.04, -0.085, 0.46));
  }
  // Offset the blocks vertically, cut away the belly ahead of the drives, extend a deep
  // armoured chin under the nose. The stepped undersides interrupt the silhouette in profile.
  block('hull', 0.09, 0.098, 0.102, 0.05, 0.268, 0.9);
  block('hull', 0.106, 0.112, 0.085, -0.235, 0.012, 0.95);
  block('hull', 0.098, 0.124, 0.118, -0.475, -0.272);
  block('hullDark', 0.086, 0.106, 0.1, -0.5, -0.47, 0.94);
  block('hull', 0.048, 0.024, 0.044, 0.088, 0.342, 0.64, -0.097);
  block('accent', 0.066, 0.078, 0.084, 0.343, 0.362, 0.985);
  for (const side of [-1, 1]) {
    // Overlapping armour and a louvred upper edge over exposed machinery.
    p.hullDark.push(at(taperedBox(0.04, 0.08, 0.65, 0.65), side * 0.09, -0.006, -0.09));
    p.hull.push(at(armourBlock(0.007, 0.07, 0.076, 0.042, 0.25, 0.9), side * 0.106, 0, 0));
    p.hull.push(at(armourBlock(0.008, 0.086, 0.09, -0.215, -0.01, 0.95), side * 0.123, 0, 0));
    p.hull.push(at(armourBlock(0.007, 0.07, 0.06, -0.46, -0.275), side * 0.112, 0.03, 0));
    p.hull.push(at(taperedBox(0.035, 0.05, 0.196, 0.58, 1, { shearY: -0.27 }), side * 0.095, -0.074, -0.046));
    for (const [x, z, y, span] of [[0.12, -0.37, 0.083, 0.16], [0.132, -0.11, 0.066, 0.18], [0.114, 0.14, 0.053, 0.17]]) {
      p.hullDark.push(flank(side, x, y, z, 0.012, span));
      for (let i = 0; i < 9; i++) {
        const dz = z + span * (i - 4) / 10;
        p.hull.push(flank(side, x + 0.0006, y, dz, 0.012, 0.004, 0.004));
        if (i % 3) p.windows.push(flank(side, x + 0.0006, y - 0.001, dz + 0.008, 0.003, 0.006));
      }
      p.accent.push(flank(side, x, y - 0.03, z - span * 0.38, 0.025, 0.012, -0.009));
    }
    registry(p, side, '36', 0.12, 0.022, -0.345, 0.048);
    p.hullDark.push(flank(side, 0.132, -0.03, -0.11, 0.046, 0.15));
    for (let i = 0; i < 4; i++) {
      const z = -0.164 + 0.036 * i;
      p.hull.push(flank(side, 0.1328, -0.03, z, 0.034, 0.026));
      p.windows.push(flank(side, 0.1335, -0.042, z, 0.005, 0.022));
    }
    // Paired rows break up the forward block, set flush against the outer plate.
    for (let i = 0; i < 6; i++) for (const y of [-0.032, -0.006]) {
      const z = 0.072 + i * 0.031;
      p.hullDark.push(flank(side, 0.114, y, z, 0.021, 0.024));
      p.hull.push(flank(side, 0.1148, y + 0.002, z, 0.014, 0.017));
    }
    p.hull.push(at(armourBlock(0.016, 0.019, 0.027, -0.454, -0.242, 0.45), side * 0.074, 0.116, 0));
    p.hullDark.push(at(taperedBox(0.023, 0.035, 0.177, 0.74), side * 0.032, 0.104, 0.148));
    for (let i = 0; i < 5; i++) p.hull.push(at(new THREE.BoxGeometry(0.024, 0.009, 0.021), side * 0.032, 0.119, 0.084 + 0.031 * i));
    p.hull.push(at(taperedBox(0.02, 0.047, 0.058, 0.6), side * 0.03, 0.148, -0.36));
    p.windows.push(flank(side, 0.041, 0.15, -0.36, 0.005, 0.042));
  }
  // Dorsal plates over each block, a bridge on the stern block, a mast.
  block('hull', 0.05, 0.008, 0.004, 0.08, 0.24, 0.9, 0.104);
  block('hull', 0.062, 0.009, 0.004, -0.21, -0.02, 0.95, 0.119);
  block('hull', 0.034, 0.03, 0, -0.42, -0.31, 0.85, 0.124);
  p.windows.push(at(new THREE.BoxGeometry(0.05, 0.005, 0.004), 0, 0.142, -0.312));
  p.hullDark.push(at(new THREE.BoxGeometry(0.004, 0.05, 0.012), 0, 0.175, -0.39));
  // Keel fin under the stern.
  p.hullDark.push(at(armourBlock(0.006, 0, 0.06, -0.44, -0.27, 0.6), 0, -0.115, 0));
  const { nodes, scales } = nozzles(p, [[0.044, 0.04, 0.036], [-0.044, 0.04, 0.036], [0.05, -0.052, 0.022], [-0.05, -0.052, 0.022]], -0.5);
  return finish(p, 'unsc', 11.92, nodes, new THREE.Vector3(0, -0.012, 0.5), scales);
}

/**
 * UNSC Infinity-class supercarrier. A long shallow blade: a chisel prow, a flat back carrying a stepped
 * superstructure from amidships aft, a keel that deepens toward the stern, bay doors down both flanks, and a
 * stern that is all drive: one great primary, two secondaries and six auxiliaries.
 */
export function buildUnscInfinity(): BuiltShip {
  const p = parts();
  const block = (layer: Layer, w: number, top: number, bottom: number, z0: number, z1: number, taper = 1, y = 0): void => { p[layer].push(armourBlock(w, top, bottom, z0, z1, taper, 0.3, y)); };
  p.hull.push(loft([
    { z: 0.5, w: 0.02, top: 0.006, bottom: 0.012, y: -0.004 }, { z: 0.44, w: 0.04, top: 0.016, bottom: 0.022 },
    { z: 0.3, w: 0.056, top: 0.024, bottom: 0.032 }, { z: 0.05, w: 0.066, top: 0.03, bottom: 0.042 },
    { z: -0.2, w: 0.071, top: 0.032, bottom: 0.048 }, { z: -0.45, w: 0.073, top: 0.034, bottom: 0.05 }, { z: -0.488, w: 0.066, top: 0.03, bottom: 0.046 },
  ], { section: 'chamfer', chamfer: 0.34 }));
  // Superstructure, in three steps, and the bridge.
  block('hull', 0.04, 0.016, 0, -0.44, 0.16, 0.7, 0.03);
  block('hull', 0.026, 0.014, 0, -0.42, -0.06, 0.8, 0.045);
  block('hull', 0.014, 0.018, 0, -0.39, -0.3, 0.85, 0.058);
  p.windows.push(at(new THREE.BoxGeometry(0.02, 0.003, 0.003), 0, 0.07, -0.3));
  p.hullDark.push(at(new THREE.BoxGeometry(0.003, 0.03, 0.008), 0, 0.09, -0.36));
  // The foredeck ends in a projecting chisel, with a separate lip below the flight line.
  block('hull', 0.042, 0.012, 0.014, 0.246, 0.444, 0.86, 0.018);
  block('accent', 0.041, 0.013, 0.015, 0.308, 0.321, 0.97, 0.018);
  block('hullDark', 0.047, 0.01, 0.009, 0.265, 0.448, 0.75, -0.001);
  block('hull', 0.046, 0.008, 0.019, 0.265, 0.43, 0.76, -0.016);
  // The keel, deepening aft, and two fins under the stern.
  block('hullDark', 0.042, 0, 0.03, -0.46, 0.02, 0.6, -0.04);
  block('hullDark', 0.026, 0, 0.026, -0.45, -0.2, 0.8, -0.068);
  for (const side of [-1, 1]) {
    p.hullDark.push(at(rot(armourBlock(0.004, 0, 0.05, -0.47, -0.36, 0.5), 0, 0, side * 0.5), side * 0.05, -0.045, 0));
    // A continuous shadow gallery between two long armoured lips. Recesses
    // broken into service bays with individual lintels, lights and rail supports.
    for (const [x, z0, z1, bays] of [[0.073, -0.44, -0.2, 3], [0.07, -0.198, 0.04, 3], [0.062, 0.042, 0.27, 3]]) {
      p.hullDark.push(at(armourBlock(0.007, 0.02, 0.025, z0, z1, 0.95), side * x, -0.003, 0));
      p.hull.push(at(armourBlock(0.01, 0.012, 0.014, z0, z1, 0.95), side * x, 0.022, 0));
      p.hull.push(at(armourBlock(0.009, 0.008, 0.01, z0, z1, 0.95), side * x, -0.028, 0));
      for (let i = 0; i < bays; i++) {
        const z = z0 + (z1 - z0) * (i + 0.5) / bays;
        p.hull.push(flank(side, x + 0.0076, -0.006, z, 0.018, 0.059));
        p.accent.push(flank(side, x + 0.008, -0.001, z, 0.004, 0.059));
        for (const dz of [-0.02, 0, 0.02]) p.windows.push(flank(side, x + 0.008, -0.012, z + dz, 0.004, 0.016));
        p.hull.push(at(rot(new THREE.BoxGeometry(0.008, 0.044, 0.009), -0.27, 0, 0), side * (x + 0.007), -0.004, z - 0.036));
        if (i === 0) p.accent.push(flank(side, x + 0.011, 0.022, z, 0.017, 0.012, 0.007));
      }
    }
    // Battered dorsal plates around the conning tower and tapered engine shrouds.
    p.hull.push(at(taperedBox(0.032, 0.038, 0.175, 0.62, 1, { shearY: -0.08 }), side * 0.049, 0.036, -0.374));
    p.hull.push(at(armourBlock(0.014, 0.009, 0.008, -0.282, -0.026, 0.72), side * 0.032, 0.047, 0));
    p.hullDark.push(at(armourBlock(0.01, 0.004, 0.006, -0.042, 0.213, 0.72), side * 0.023, 0.045, 0));
    p.accent.push(at(rot(new THREE.BoxGeometry(0.007, 0.004, 0.14), 0.12, 0, 0), side * 0.049, 0.0525, -0.38));
    p.hull.push(at(taperedBox(0.016, 0.022, 0.081, 0.61), side * 0.016, 0.066, -0.353));
    p.windows.push(flank(side, 0.025, 0.066, -0.353, 0.004, 0.048));
    // Heavy MAC bores under the prow.
    p.hullDark.push(at(zCylinder(0.006, 0.006, 0.05, 10), side * 0.012, -0.012, 0.462));
    p.engine.push(at(zCylinder(0.0035, 0.0035, 0.003, 10), side * 0.012, -0.012, 0.488));
    // Recessed tracks leading back to the hangar blocks.
    for (const [z0, z1] of [[-0.4, -0.22], [-0.16, 0.02], [0.08, 0.24]]) p.hullDark.push(at(armourBlock(0.008, 0.002, 0.001, z0, z1, 0.9), side * 0.052, 0.03, 0));
    p.accent.push(at(new THREE.BoxGeometry(0.007, 0.002, 0.079), side * 0.022, 0.0305, 0.385));
    // Deck lights along the superstructure.
    for (let i = 0; i < 7; i++) p.windows.push(at(new THREE.BoxGeometry(0.002, 0.003, 0.012), side * 0.0405, 0.038, -0.4 + i * 0.075));
  }
  const { nodes, scales } = nozzles(p, [
    [0, -0.006, 0.03], [0.047, -0.004, 0.02], [-0.047, -0.004, 0.02],
    [0.022, -0.04, 0.008], [-0.022, -0.04, 0.008], [0.05, -0.036, 0.008], [-0.05, -0.036, 0.008], [0.026, 0.022, 0.007], [-0.026, 0.022, 0.007],
  ], -0.49);
  return finish(p, 'unsc', 56.94, nodes, new THREE.Vector3(0, -0.012, 0.49), scales);
}

/** A flattened, rounded lobe: half-sizes (x, y, z), centre, and a turn about the vertical. */
function lobe(rx: number, ry: number, rz: number, x: number, y: number, z: number, yaw = 0): THREE.BufferGeometry {
  return at(rot(sphere(rx, ry, rz), 0, yaw, 0), x, y, z);
}

/** A small light or drive glow: the same lobe in few faces, since it is lit from within and seen as a point. */
function bead(rx: number, ry: number, rz: number, x: number, y: number, z: number, around = 6, up = 4): THREE.BufferGeometry {
  return at(new THREE.SphereGeometry(1, around, up).scale(rx, ry, rz), x, y, z);
}

/** A strip laid on a hull's back from one plan point to another, following its surface. */
function rib(on: readonly LoftStation[], power: number, from: [number, number], to: [number, number], radius: number, lift = 0.001): THREE.BufferGeometry {
  const points: [number, number, number][] = [];
  for (let i = 0; i <= 5; i++) {
    const x = from[0] + (to[0] - from[0]) * i / 5, z = from[1] + (to[1] - from[1]) * i / 5;
    points.push([x, loftSurface(on, x, z, power) + lift, z]);
  }
  return taperedTube(curve(points), (t) => radius * (1 - 0.6 * t), 7, 5);
}

/**
 * Covenant CCS-class battlecruiser (Ket-pattern). In plan: a long capsule of a head, a short neck, a broad thin
 * shield of a body with a raised teardrop shell on its back ringed by a dark trench that sends ribs out to the
 * rim, and a squarer stern block set off from the shield by a notch. Two fins hang raked under the head. The hull
 * is smooth and takes no plating.
 */
export function buildCovenantCcs(): BuiltShip {
  const p = parts();
  // Head and neck.
  const head: LoftStation[] = [
    { z: 0.5, w: 0, top: 0, y: -0.006 }, { z: 0.488, w: 0.036, top: 0.026, bottom: 0.03, y: -0.006 }, { z: 0.45, w: 0.066, top: 0.044, bottom: 0.05, y: -0.005 },
    { z: 0.38, w: 0.08, top: 0.05, bottom: 0.056, y: -0.004 }, { z: 0.29, w: 0.078, top: 0.048, bottom: 0.052, y: -0.002 }, { z: 0.22, w: 0.064, top: 0.04, bottom: 0.04 },
    { z: 0.165, w: 0.046, top: 0.032, bottom: 0.03, y: 0.002 }, { z: 0.11, w: 0.05, top: 0.034, bottom: 0.03, y: 0.004 }, { z: 0.06, w: 0.06, top: 0.034, bottom: 0.03, y: 0.004 },
  ];
  p.hull.push(loft(head, { sides: 24, power: 2.2 }));
  // A darker brow plate on the head and a band behind it: the head's panelling at the scale it can be seen.
  p.accent.push(loft([
    { z: 0.475, w: 0, top: 0, y: 0.03 }, { z: 0.44, w: 0.04, top: 0.014, bottom: 0.004, y: 0.03 }, { z: 0.36, w: 0.05, top: 0.016, bottom: 0.004, y: 0.036 },
    { z: 0.28, w: 0.044, top: 0.014, bottom: 0.004, y: 0.036 }, { z: 0.23, w: 0, top: 0, y: 0.032 },
  ], { sides: 14 }));
  // The shield: wide and thin, lens-edged.
  const shield: LoftStation[] = [
    { z: 0.15, w: 0.04, top: 0.012, bottom: 0.012, y: 0.002 }, { z: 0.125, w: 0.12, top: 0.02, bottom: 0.018, y: 0.002 }, { z: 0.08, w: 0.2, top: 0.026, bottom: 0.022, y: 0.002 },
    { z: 0.02, w: 0.236, top: 0.03, bottom: 0.024, y: 0.002 }, { z: -0.05, w: 0.242, top: 0.03, bottom: 0.024, y: 0.002 }, { z: -0.14, w: 0.216, top: 0.028, bottom: 0.022, y: 0.002 },
    { z: -0.23, w: 0.164, top: 0.024, bottom: 0.02, y: 0.002 }, { z: -0.3, w: 0.108, top: 0.018, bottom: 0.016, y: 0.002 }, { z: -0.34, w: 0.05, top: 0.01, bottom: 0.01, y: 0.002 },
  ];
  p.hull.push(loft(shield, { sides: 28 }));
  // The body's depth, under the shell.
  const core: LoftStation[] = [
    { z: 0.13, w: 0.05, top: 0.03, bottom: 0.03, y: 0.003 }, { z: 0.05, w: 0.1, top: 0.042, bottom: 0.04, y: 0.003 }, { z: -0.08, w: 0.136, top: 0.048, bottom: 0.046, y: 0.003 },
    { z: -0.2, w: 0.13, top: 0.046, bottom: 0.044, y: 0.004 }, { z: -0.3, w: 0.1, top: 0.04, bottom: 0.036, y: 0.005 },
  ];
  p.hull.push(loft(core, { sides: 24 }));
  // The shell on its back, pointed toward the neck, and the dark trench round it.
  const shell = (grow: number, y: number, top: number): LoftStation[] => [
    { z: 0.1 + 0.02 * (grow - 1), w: 0, top: 0, y }, { z: 0.05, w: 0.036 * grow, top: top * 0.6, bottom: 0.004, y }, { z: -0.04, w: 0.076 * grow, top: top * 0.92, bottom: 0.004, y },
    { z: -0.13, w: 0.098 * grow, top, bottom: 0.004, y }, { z: -0.21, w: 0.086 * grow, top: top * 0.86, bottom: 0.004, y }, { z: -0.255, w: 0.05 * grow, top: top * 0.5, bottom: 0.004, y },
    { z: -0.27 - 0.02 * (grow - 1), w: 0, top: 0, y },
  ];
  const crown = shell(1, 0.044, 0.03);
  p.hullDark.push(loft(shell(1.25, 0.038, 0.016), { sides: 24 }));
  p.accent.push(loft(crown, { sides: 24 }));
  p.windows.push(bead(0.012, 0.004, 0.03, 0, 0.074, -0.15));
  // The stern block, squarer, with its dome and two prongs aft.
  const stern: LoftStation[] = [
    { z: -0.27, w: 0.07, top: 0.03, bottom: 0.026, y: 0.006 }, { z: -0.315, w: 0.136, top: 0.044, bottom: 0.034, y: 0.007 }, { z: -0.38, w: 0.156, top: 0.05, bottom: 0.036, y: 0.008 },
    { z: -0.44, w: 0.146, top: 0.046, bottom: 0.034, y: 0.008 }, { z: -0.482, w: 0.11, top: 0.034, bottom: 0.026, y: 0.008 }, { z: -0.492, w: 0.06, top: 0.02, bottom: 0.016, y: 0.008 },
  ];
  p.hull.push(loft(stern, { sides: 24, power: 3 }));
  p.accent.push(lobe(0.09, 0.016, 0.04, 0, 0.052, -0.385));
  p.hullDark.push(at(new THREE.BoxGeometry(0.2, 0.004, 0.006), 0, 0.05, -0.33));
  for (const side of [-1, 1] as const) {
    // Concentric markings turn around the crystal, then fork along the spine.
    const cap = inlay(crown, 2, side);
    p.hull.push(cap([[0.002, -0.231], [0.048, -0.214], [0.068, -0.145], [0.045, -0.046], [0, 0.084]], 0.021, 26));
    p.hullDark.push(cap([[0, -0.202], [0.035, -0.187], [0.041, -0.142], [0.028, -0.11], [0.019, -0.065], [0.012, -0.026], [0.014, 0.028]], 0.005, 25));
    p.engine.push(cap([[0.001, -0.184], [0.021, -0.17], [0.021, -0.139], [0, -0.084]], 0.0034, 14, 0.0018));
    const collar = inlay(head, 2.2, side);
    p.hullDark.push(collar([[0, 0.474], [0.042, 0.426], [0.054, 0.332], [0.043, 0.27], [0.017, 0.22], [0, 0.21]], 0.006, 23));
    p.accent.push(collar([[0.054, 0.433], [0.068, 0.39], [0.067, 0.276], [0.037, 0.19], [0.016, 0.115]], 0.009, 24));
    const jaw = inlay(head, 2.2, side, true);
    p.hullDark.push(jaw([[0, 0.48], [0.035, 0.401], [0.045, 0.315], [0.018, 0.191]], 0.01, 18));
    p.windows.push(jaw([[0, 0.463], [0.02, 0.42], [0.022, 0.38]], 0.0035, 8));
    // Nested lines on the aft cradle.
    const cradle = inlay(stern, 3, side);
    p.hullDark.push(cradle([[0.004, -0.442], [0.079, -0.432], [0.112, -0.389], [0.095, -0.338], [0.036, -0.303]], 0.012, 24));
    for (let i = 0; i < 5; i++) {
      const z = -0.438 + 0.024 * i, x = loftWidth(stern, z);
      p.accent.push(cradle([[x * 0.79, z], [x * 0.875, z - 0.009], [x * 0.965, z - 0.014]], 0.007, 5));
    }
    // A luminous broken arc on the lips of the inner trench, well below the crown.
    for (let i = 0; i < 19; i++) {
      const z = 0.034 - i * 0.015, x = 1.113 * loftWidth(crown, z);
      p.windows.push(bead(0.0028, 0.0022, i % 4 === 0 ? 0.005 : 0.0027, side * x, 0.048, z, 4, 2));
    }
    const rimTop = inlay(shield, 2, side), rimLower = inlay(shield, 2, side, true);
    for (const line of [rimTop, rimLower]) {
      p.accent.push(line([[0.07, 0.117], [0.172, 0.073], [0.218, -0.014], [0.195, -0.136], [0.138, -0.233], [0.082, -0.297]], 0.011, 30));
      p.hullDark.push(line([[0.047, 0.099], [0.14, 0.063], [0.19, -0.019], [0.163, -0.146], [0.088, -0.265]], 0.004, 32));
    }
    // Ribs from the trench out to the rim, and lights between them along the rim.
    const spokes: [number, number, number, number][] = [[0.066, 0.05, 0.16, 0.1], [0.098, -0.01, 0.222, 0.03], [0.116, -0.08, 0.232, -0.06], [0.112, -0.16, 0.2, -0.165], [0.086, -0.235, 0.146, -0.255]];
    for (const [x0, z0, x1, z1] of spokes) p.hullDark.push(rib(shield, 2, [side * x0, z0], [side * x1, z1], 0.005, 0.0014));
    const rim: [number, number][] = [[0.186, 0.07], [0.228, -0.015], [0.222, -0.11], [0.18, -0.2], [0.126, -0.275]];
    for (const [x, z] of rim) p.windows.push(bead(0.005, 0.003, 0.008, side * x, loftSurface(shield, side * x, z) + 0.003, z));
    // Fins under the head, raked aft.
    p.hullDark.push(at(rot(loft([{ z: -0.06, w: 0.004, top: 0.004, bottom: 0.014 }, { z: 0.02, w: 0.007, top: 0.004, bottom: 0.056 }, { z: 0.066, w: 0.003, top: 0.004, bottom: 0.016 }], { sides: 8 }), 0.42, 0, side * 0.26), side * 0.032, -0.036, 0.27));
    // The stern block's prongs and its side lights.
    const prong = curve([[side * 0.12, 0.012, -0.44], [side * 0.132, 0.01, -0.475], [side * 0.126, 0.008, -0.5]]);
    p.hull.push(taperedTube(prong, (t) => 0.018 * (1 - 0.75 * t), 8, 8));
    for (const z of [-0.34, -0.38, -0.42]) p.windows.push(bead(0.003, 0.004, 0.01, side * 0.156, 0.01, z));
  }
  // Underside: the bay, and the projector under the neck.
  p.hullDark.push(lobe(0.085, 0.014, 0.13, 0, -0.04, -0.1));
  for (const x of [-0.03, 0.03]) p.windows.push(bead(0.006, 0.004, 0.05, x, -0.053, -0.1));
  p.hullDark.push(lobe(0.02, 0.012, 0.03, 0, -0.03, 0.14));
  p.engine.push(bead(0.009, 0.006, 0.012, 0, -0.04, 0.152));
  const engines = [new THREE.Vector3(0, 0.01, -0.497), new THREE.Vector3(0.07, 0.008, -0.49), new THREE.Vector3(-0.07, 0.008, -0.49)];
  for (const e of engines) p.engine.push(bead(0.026, 0.014, 0.01, e.x, e.y, e.z + 0.006, 12, 6));
  return finish(p, 'covenant', 17.82, engines, new THREE.Vector3(0, -0.046, 0.16), [1, 0.8, 0.8]);
}

/**
 * Covenant CAS-class assault carrier (Kerel-pattern). From the side the bow is the deepest part of the ship: an
 * upper hull and a lower jaw joined at the nose and open aft, the jaw ending in a point under a hollow. The upper
 * hull runs on aft as a long thinning spine; under it a slim after hull carries the bays, a raised stern block and
 * a drooping tail. In plan the fore body is a narrow rounded bar, and two swept wings stand out abaft amidships.
 * A dark trench of lights runs down the back to a pale dome. Smooth, without plating.
 */
export function buildCovenantCas(): BuiltShip {
  const p = parts();
  // Upper hull: nose, hood and spine.
  const upper: LoftStation[] = [
    { z: 0.5, w: 0, top: 0, y: -0.01 }, { z: 0.49, w: 0.034, top: 0.02, bottom: 0.02, y: -0.008 }, { z: 0.455, w: 0.06, top: 0.04, bottom: 0.03, y: -0.002 },
    { z: 0.4, w: 0.069, top: 0.05, bottom: 0.03, y: 0.006 }, { z: 0.32, w: 0.069, top: 0.046, bottom: 0.024, y: 0.016 }, { z: 0.22, w: 0.07, top: 0.036, bottom: 0.016, y: 0.022 },
    { z: 0.1, w: 0.086, top: 0.028, bottom: 0.014, y: 0.024 }, { z: 0, w: 0.1, top: 0.024, bottom: 0.014, y: 0.022 }, { z: -0.1, w: 0.096, top: 0.02, bottom: 0.014, y: 0.02 },
    { z: -0.19, w: 0.074, top: 0.016, bottom: 0.012, y: 0.016 }, { z: -0.235, w: 0.04, top: 0.01, bottom: 0.008, y: 0.014 }, { z: -0.25, w: 0, top: 0, y: 0.013 },
  ];
  p.hull.push(loft(upper, { sides: 24, power: 2.4 }));
  // The lower jaw: from the nose aft to a point, deepest a sixth of the way back.
  const jaw: LoftStation[] = [
    { z: 0.492, w: 0, top: 0, y: -0.02 }, { z: 0.47, w: 0.046, top: 0.02, bottom: 0.022, y: -0.026 }, { z: 0.41, w: 0.064, top: 0.024, bottom: 0.034, y: -0.03 },
    { z: 0.34, w: 0.066, top: 0.022, bottom: 0.04, y: -0.028 }, { z: 0.25, w: 0.06, top: 0.016, bottom: 0.036, y: -0.026 }, { z: 0.17, w: 0.044, top: 0.01, bottom: 0.024, y: -0.024 },
    { z: 0.11, w: 0.016, top: 0.004, bottom: 0.008, y: -0.024 }, { z: 0.095, w: 0, top: 0, y: -0.024 },
  ];
  p.hull.push(loft(jaw, { sides: 24, power: 2.4 }));
  // The hollow between them.
  p.hullDark.push(loft([
    { z: 0.36, w: 0, top: 0, y: -0.006 }, { z: 0.31, w: 0.05, top: 0.01, bottom: 0.01, y: -0.006 }, { z: 0.2, w: 0.058, top: 0.014, bottom: 0.012, y: -0.004 },
    { z: 0.1, w: 0.05, top: 0.014, bottom: 0.012, y: 0 }, { z: 0.04, w: 0, top: 0, y: 0.004 },
  ], { sides: 14 }));
  // The after hull, its raised stern block and the tail.
  const tail: LoftStation[] = [
    { z: 0.12, w: 0, top: 0, y: -0.004 }, { z: 0.09, w: 0.03, top: 0.012, bottom: 0.014, y: -0.004 }, { z: 0, w: 0.056, top: 0.018, bottom: 0.022, y: -0.004 },
    { z: -0.14, w: 0.062, top: 0.02, bottom: 0.022, y: -0.004 }, { z: -0.24, w: 0.058, top: 0.024, bottom: 0.02, y: -0.002 }, { z: -0.29, w: 0.056, top: 0.04, bottom: 0.02, y: 0 },
    { z: -0.37, w: 0.05, top: 0.036, bottom: 0.018, y: 0 }, { z: -0.41, w: 0.036, top: 0.018, bottom: 0.014, y: -0.002 }, { z: -0.46, w: 0.022, top: 0.01, bottom: 0.01, y: -0.008 },
    { z: -0.5, w: 0, top: 0, y: -0.014 },
  ];
  p.hull.push(loft(tail, { sides: 20, power: 2.6 }));
  p.accent.push(lobe(0.03, 0.012, 0.045, 0, 0.036, -0.325));
  p.windows.push(at(new THREE.BoxGeometry(0.05, 0.003, 0.003), 0, 0.03, -0.268));
  // The trench down the back and the dome at its after end.
  const trench: LoftStation[] = [];
  for (const [z, w] of [[0.27, 0], [0.24, 0.008], [0.12, 0.016], [0, 0.03], [-0.07, 0.044], [-0.13, 0.05], [-0.19, 0.03], [-0.225, 0]] as const) {
    trench.push({ z, w, top: Math.max(0, loftSurface(upper, 0, z, 2.4) + 0.0026 - loftSurface(upper, 1, z, 2.4)), bottom: 0.002, y: loftSurface(upper, 1, z, 2.4) });
  }
  p.hullDark.push(loft(trench, { sides: 14, power: 6 }));
  p.accent.push(lobe(0.022, 0.012, 0.05, 0, loftSurface(upper, 0, -0.1, 2.4) + 0.002, -0.1));
  p.engine.push(bead(0.012, 0.004, 0.014, 0, loftSurface(upper, 0, -0.155, 2.4) + 0.004, -0.155, 10, 6));
  // A broad, branching river of small running lights, swept around the pear-shaped island.
  for (const side of [-1, 1]) {
    const channel = inlay(trench, 6, side);
    for (let i = 0; i < 31; i++) {
      const z = 0.229 - 0.014 * i;
      for (const lane of [0.56, 0.81]) {
        const x = lane * loftWidth(trench, z);
        if (x < 0.022 && z < -0.058 && z > -0.154) continue;
        p.windows.push(channel([[x, z], [x, z - (i % 4 ? 0.004 : 0.008)]], 0.0022, 1, 0.0014, 0.0022));
      }
    }
    const hood = inlay(upper, 2.4, side);
    const back = inlay(tail, 2.6, side);
    const lower = inlay(jaw, 2.4, side, true);
    p.hullDark.push(hood([[0, 0.473], [0.032, 0.442], [0.039, 0.358], [0.022, 0.265], [0.022, 0.151], [0.046, -0.014], [0.065, -0.093], [0.028, -0.2]], 0.007, 42));
    p.accent.push(hood([[0.014, 0.464], [0.05, 0.39], [0.041, 0.27], [0.044, 0.192], [0.071, 0.051], [0.084, -0.042], [0.057, -0.171]], 0.014, 40));
    p.hullDark.push(lower([[0.001, 0.469], [0.035, 0.428], [0.054, 0.34], [0.046, 0.254], [0.025, 0.17], [0, 0.124]], 0.011, 30));
    p.accent.push(lower([[0.015, 0.435], [0.031, 0.393], [0.033, 0.317], [0.017, 0.237], [0, 0.164]], 0.008, 24));
    p.hullDark.push(back([[0.003, -0.405], [0.033, -0.357], [0.038, -0.292], [0.018, -0.252]], 0.008, 20));
    p.engine.push(back([[0.012, -0.418], [0.011, -0.436], [0.005, -0.47]], 0.0026, 8));
    // A raised, articulated brow over the paired recesses in the front hood.
    for (let i = 0; i < 4; i++) {
      const z = 0.355 + i * 0.022;
      p.hullDark.push(hood([[0.011, z], [0.018, z + 0.008], [0.027, z + 0.017]], 0.006, 7));
      p.windows.push(hood([[0.013, z + 0.002], [0.016, z + 0.005]], 0.0022, 2, 0.002, 0.0022));
    }
    for (let i = 0; i < 6; i++) {
      const z = 0.146 - i * 0.052;
      p.hullDark.push(hood([[0.058, z], [0.068, z - 0.017], [0.075, z - 0.029]], 0.005, 9));
    }
  }
  // Hangar bays under the after hull.
  p.hullDark.push(at(new THREE.BoxGeometry(0.07, 0.016, 0.17), 0, -0.03, -0.08));
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < 4; i++) p.windows.push(at(new THREE.BoxGeometry(0.002, 0.008, 0.026), side * 0.0358, -0.031, -0.02 - i * 0.04));
    // The wings: a hard leading edge with a horn, a long swept trailing edge.
    const wing: LoftStation[] = [
      { z: 0.02, w: 0, top: 0, x: side * 0.15, y: 0.006 }, { z: -0.004, w: 0.012, top: 0.004, x: side * 0.146, y: 0.006 }, { z: -0.022, w: 0.05, top: 0.011, x: side * 0.112, y: 0.006 },
      { z: -0.07, w: 0.056, top: 0.014, x: side * 0.114, y: 0.006 }, { z: -0.13, w: 0.05, top: 0.013, x: side * 0.108, y: 0.006 }, { z: -0.2, w: 0.034, top: 0.011, x: side * 0.086, y: 0.006 },
      { z: -0.27, w: 0.014, top: 0.008, x: side * 0.062, y: 0.004 }, { z: -0.3, w: 0, top: 0, x: side * 0.054, y: 0.004 },
    ];
    p.hull.push(loft(wing, { sides: 16 }));
    for (const under of [false, true]) {
      const vane = inlay(wing, 2, side, under);
      p.accent.push(vane([[0.145, -0.005], [0.155, -0.061], [0.138, -0.124], [0.09, -0.20], [0.064, -0.257]], 0.008, 24));
      p.hullDark.push(vane([[0.124, -0.032], [0.141, -0.082], [0.116, -0.145], [0.072, -0.212]], 0.006, 24));
    }
    // The pod on each wing, and its lights.
    p.accent.push(lobe(0.022, 0.008, 0.04, side * 0.118, 0.018, -0.085, side * 0.2));
    p.hullDark.push(lobe(0.03, 0.005, 0.052, side * 0.118, 0.0175, -0.085, side * 0.2));
    p.windows.push(bead(0.004, 0.003, 0.005, side * 0.118, 0.027, -0.075));
    for (const [x, z] of [[0.158, -0.05], [0.162, -0.1], [0.146, -0.16], [0.118, -0.215]]) p.windows.push(bead(0.004, 0.003, 0.006, side * x, 0.008, z));
    // Rim lights along the fore body and a seam where hood meets spine.
    for (let i = 0; i < 6; i++) { const z = 0.42 - i * 0.07; p.windows.push(bead(0.003, 0.004, 0.007, side * (loftWidth(upper, z) - 0.001), loftSurface(upper, 1, z), z)); }
  }
  // The projectors under the jaw.
  p.hullDark.push(lobe(0.024, 0.01, 0.036, 0, -0.064, 0.3));
  for (const x of [-0.012, 0.012]) p.engine.push(bead(0.006, 0.004, 0.009, x, -0.072, 0.31));
  const engines = [new THREE.Vector3(0, 0.004, -0.455), new THREE.Vector3(0.034, -0.004, -0.42), new THREE.Vector3(-0.034, -0.004, -0.42)];
  for (const e of engines) p.engine.push(bead(0.013, 0.008, 0.012, e.x, e.y, e.z, 12, 6));
  return finish(p, 'covenant', 53.47, engines, new THREE.Vector3(0, -0.074, 0.31), [1, 0.8, 0.8]);
}
