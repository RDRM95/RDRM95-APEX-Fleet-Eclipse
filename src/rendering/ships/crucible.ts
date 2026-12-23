import * as THREE from 'three';
import { at, zCylinder } from '../geometry';
import { assemble, newParts, type Parts } from './alliance';
import { loft, type LoftStation } from './loft';
import type { BuiltShip } from './types';

/**
 * The Crucible (the simulator's adaptation of a canon vessel).
 *
 * Canon (Mass Effect 3): the device built from the Prothean plans found on Mars, brought to Earth under escort
 * and docked with the Citadel. The owner's atlas lists it (ME-078) with no picture and "no hard scale adopted",
 * and says to take its structure from the final approach. There is no picture to hand, so this hull is built
 * from recollection of that approach and is an adaptation, not a likeness to be relied on:
 *
 * - a great sphere at the head, of plates with seams between them and light inside, open at the front where
 *   it meets the Citadel, held in three hoops;
 * - a collar behind it, ribbed, where the sphere joins the body;
 * - a long open stem of frames and longerons, narrowing aft;
 * - four long vanes swept back along the stem, and four drives.
 *
 * It flies sphere first. Original procedural geometry.
 */
type Add = (layer: keyof Parts, ...gs: THREE.BufferGeometry[]) => void;
const slab = (stations: LoftStation[], chamfer = 0.35): THREE.BufferGeometry => loft(stations, { section: 'chamfer', chamfer });

export function buildCrucible(): BuiltShip {
  const L = 50, parts = newParts();
  const add: Add = (layer, ...gs) => { for (const g of gs) parts[layer].push(g.scale(L, L, L)); };
  const R = 0.13, cz = 0.36;

  // The sphere: a dark inner shell, the light of the core showing at the open front and in three seams round it.
  add('hullDark', at(new THREE.SphereGeometry(R * 0.86, 28, 18), 0, 0, cz));
  add('windows', at(new THREE.SphereGeometry(R * 0.46, 20, 14), 0, 0, cz + R * 0.52));
  for (const k of [-0.45, 0, 0.45]) {
    const r = Math.sqrt(1 - k * k) * R * 0.875;
    add('windows', at(new THREE.TorusGeometry(r, R * 0.022, 6, 40), 0, 0, cz + k * R * 0.875));
  }
  // Its plates: six gores of an outer shell, a gap between each, cut away at the front and where the collar takes it.
  for (let i = 0; i < 6; i++) {
    const gore = new THREE.SphereGeometry(R, 10, 16, (i / 6) * Math.PI * 2, (Math.PI * 2 / 6) * 0.8, 0.62, 2.0);
    gore.rotateX(Math.PI / 2); // the sphere's axis along the hull, its open end forward
    add('hull', at(gore, 0, 0, cz));
  }
  // Three hoops that hold it, through bow and stern of the sphere.
  for (let i = 0; i < 3; i++) {
    const hoop = new THREE.TorusGeometry(R * 1.07, R * 0.045, 6, 48);
    hoop.rotateY(Math.PI / 2).rotateZ((i / 3) * Math.PI + Math.PI / 6);
    add('hullDark', at(hoop, 0, 0, cz));
  }
  // The rim of the open front, which is what meets the Citadel.
  add('accent', at(new THREE.TorusGeometry(R * 0.6, R * 0.06, 8, 36), 0, 0, cz + R * 0.83));

  // The collar: a heavy ring, a drum inside it, and eight ribs from the ring forward round the sphere's stern.
  const collar = cz - R * 0.95;
  add('hullDark', at(new THREE.TorusGeometry(R * 0.72, R * 0.16, 10, 40), 0, 0, collar));
  add('hull', at(zCylinder(R * 0.66, R * 0.5, 0.07, 20), 0, 0, collar - 0.035));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const rib = slab([{ z: collar - 0.05, w: 0.006, top: 0.012, y: R * 0.55 }, { z: collar + 0.02, w: 0.007, top: 0.014, y: R * 0.82 }, { z: collar + 0.09, w: 0.005, top: 0.008, y: R * 1.0 }], 0.3);
    add('hull', rib.rotateZ(a));
  }

  // The stem: a core that narrows aft, frames round it, and four longerons outside the frames.
  const stemTop = collar - 0.07, stemEnd = -0.44, stemLength = stemTop - stemEnd;
  add('hullDark', at(zCylinder(0.046, 0.022, stemLength, 14), 0, 0, (stemTop + stemEnd) / 2));
  const frames = 9;
  for (let i = 0; i < frames; i++) {
    const t = i / (frames - 1), z = stemTop - 0.02 - t * (stemLength - 0.05), r = 0.068 - t * 0.03;
    add('hull', at(new THREE.TorusGeometry(r, 0.0075, 6, 24), 0, 0, z));
    if (i % 2 === 0) for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) add('windows', at(new THREE.BoxGeometry(0.004, 0.004, 0.012), 0, r + 0.007, z).rotateZ(a + Math.PI / 4));
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    add('hull', slab([{ z: stemEnd + 0.03, w: 0.004, top: 0.004, y: 0.04 }, { z: stemTop - 0.02, w: 0.005, top: 0.005, y: 0.07 }], 0.3).rotateZ(a));
  }
  // Four vanes, between the longerons, swept back from the middle of the stem to beyond its end.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const vane = slab([
      { z: 0.02, w: 0.004, top: 0.006, y: 0.056 }, { z: -0.14, w: 0.006, top: 0.018, y: 0.08 },
      { z: -0.36, w: 0.006, top: 0.022, y: 0.122 }, { z: -0.5, w: 0.003, top: 0.008, y: 0.16 },
    ], 0.3);
    add('hull', vane.rotateZ(a));
    add('hullDark', slab([{ z: -0.16, w: 0.0068, top: 0.005, y: 0.08 }, { z: -0.46, w: 0.0064, top: 0.005, y: 0.138 }], 0.3).rotateZ(a));
    add('accent', slab([{ z: -0.3, w: 0.0066, top: 0.003, y: 0.128 }, { z: -0.47, w: 0.0062, top: 0.003, y: 0.158 }], 0.3).rotateZ(a));
  }
  // The drives, about the end of the stem.
  add('hullDark', at(zCylinder(0.03, 0.04, 0.05, 14), 0, 0, stemEnd - 0.02));
  const nodes: THREE.Vector3[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2, x = Math.cos(a) * 0.022, y = Math.sin(a) * 0.022;
    add('engine', at(zCylinder(0.012, 0.014, 0.008, 10), x, y, stemEnd - 0.048));
    nodes.push(new THREE.Vector3(x * L, y * L, (stemEnd - 0.052) * L));
  }
  const built = assemble(parts, 'alliance', nodes, L, new THREE.Vector3(0, 0, (cz + R) * L), 0x9fd8ff);
  built.group.name = 'The Crucible (adaptation)';
  return built;
}
