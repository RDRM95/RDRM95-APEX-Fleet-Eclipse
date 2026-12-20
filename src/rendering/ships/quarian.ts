import * as THREE from 'three';
import { at, taperedBox, zCylinder } from '../geometry';
import { assemble, engineBlock, newParts, type Parts } from './alliance';
import { buildFighter, finPanel, mirrorX, spindle, wingPanel, type FighterSpec } from './fighterKit';
import { loft, type LoftStation } from './loft';
import type { BuiltShip } from './types';

/**
 * Quarian Migrant Fleet hull family. Design language: bulky converted
 * civilian hulls with bolted-on modules, asymmetric repairs, cargo pods and
 * amber lighting; liveships carry agricultural domes. Original fan models.
 */

const GLOW = 0xffe0a0;

function modules(parts: Parts, n: number, x: number, y: number, z0: number, dz: number, size: number): void {
  for (let i = 0; i < n; i++) {
    const s = size * (0.8 + ((i * 0.37) % 1) * 0.4);
    const shift = ((i % 2) - 0.5) * size * 0.3;
    const centre = x + shift,
      z = z0 + i * dz;
    // Extend the inboard foot of each module into the body. The original
    // rigid boxes could hang clear of the skin as the cargo hull tapered.
    const outer = Math.abs(centre) + s * 0.5;
    const inner = Math.max(0, Math.abs(centre) - size * 1.14);
    const bay = taperedBox(outer - inner, s * 0.8, s * 1.66, 0.88, 1, { frontHeight: 1 });
    parts.hullDark.push(at(bay, Math.sign(x) * (inner + outer) * 0.5, y, z));
    parts.windows.push(at(new THREE.BoxGeometry(s * 0.6, s * 0.08, s * 0.15), centre, y + s * 0.4, z + s * 0.25));
  }
}
/**
 * ME-037. A civilian agricultural vessel with ribbed light wells, an
 * occupied wheel around each end of the farm and unequal cargo sidings.
 * Keep the four engine cradles and unarmed nose of the existing liveship.
 */
export function buildQuarianLiveship(): BuiltShip {
  const L = 22;
  const parts = newParts();
  parts.hull.push(
    loft(
      [
        { z: -9.85, w: 1.67, top: 1.26 },
        { z: -8.25, w: 2.04, top: 1.51 },
        { z: -6.1, w: 1.9, top: 1.57 },
        { z: 6.62, w: 1.88, top: 1.55 },
        { z: 8.08, w: 1.83, top: 1.44 },
        { z: 9.26, w: 1.42, top: 1.21 },
        { z: 10.56, w: 0.66, top: 0.53, y: -0.25 },
      ],
      { sides: 16, power: 3 },
    ),
  );
  for (let i = 0; i < 6; i++) {
    const z = -7.7 + i * 3;
    // Opaque interlocking shells surround narrow sun-facing strips, so
    // the agricultural decks don't read as six oversized engine lights.
    parts.hullDark.push(at(new THREE.BoxGeometry(2.62, 0.37, 2.49), 0, 1.52, z));
    parts.hull.push(at(new THREE.SphereGeometry(1.23, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.8, 1), 0, 1.68, z));
    for (const shift of [-0.52, 0.52]) {
      const r = Math.sqrt(1.23 * 1.23 - shift * shift);
      parts.accent.push(new THREE.TorusGeometry(r, 0.124, 4, 12, Math.PI).scale(1, 0.8, 1).translate(0, 1.68, z + shift));
      parts.windows.push(
        new THREE.TorusGeometry(r + 0.095, 0.042, 3, 10, Math.PI).scale(1, 0.8, 1).translate(0, 1.68, z + shift),
      );
    }
    for (const side of [-1, 1]) {
      const x = side * 1.91;
      parts.accent.push(at(new THREE.BoxGeometry(0.18, 0.38, 2.52), x, 0.26, z));
      parts.windows.push(at(new THREE.BoxGeometry(0.12, 0.065, 2.26), x * 1.034, 0.275, z));
    }
  }
  // Two transverse habitats. Radial trunks attach to the sheltered faces
  // of the rim, leaving the space between the wheel and farms open.
  for (const z of [-6.2, 5.8]) {
    const r = z < 0 ? 3.23 : 3.86;
    parts.hullDark.push(at(new THREE.TorusGeometry(r - 0.17, 0.24, 6, 32).scale(1, 1, 2.2), 0, 0, z));
    parts.hull.push(at(new THREE.TorusGeometry(r, 0.36, 8, 32).scale(1, 1, 1.65), 0, 0, z));
    parts.accent.push(at(new THREE.TorusGeometry(r, 0.084, 4, 32), 0, 0, z + 0.56));
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const mount = (g: THREE.BufferGeometry, distance: number, offset = 0) =>
        g.translate(0, distance, z + offset).rotateZ(a);
      if (i % 2 === 0) parts.hull.push(mount(new THREE.BoxGeometry(0.29, r - 1.1, 0.51), (r + 1.1) * 0.5));
      parts.hullDark.push(mount(new THREE.BoxGeometry(0.32, 0.16, 0.92), r + 0.295));
      parts.windows.push(mount(new THREE.BoxGeometry(0.51, 0.07, 0.05), r, 0.64));
    }
  }
  for (const side of [-1, 1]) {
    parts.hull.push(at(zCylinder(0.175, 0.175, 15.7, 8), side * 0.95, -1.26, -0.2));
    parts.hullDark.push(at(zCylinder(0.12, 0.125, 14.65, 8), side * 1.5, -1.07, 0.12));
  }
  parts.hullDark.push(at(new THREE.BoxGeometry(1.4, 0.36, 0.88), 0, 1.22, 8.82));
  parts.windows.push(at(new THREE.BoxGeometry(1.18, 0.102, 0.14), 0, 1.24, 9.24));
  modules(parts, 8, 2.1, -0.4, -L * 0.36, 2.2, 0.9);
  modules(parts, 8, -2.1, -0.4, -L * 0.33, 2.2, 0.9);
  parts.hullDark.push(at(taperedBox(0.4, 1.6, 4.0, 0.6, 1), 0, -2.4, -2));
  const eng = newParts();
  engineBlock(3.4, 2.6, 2.4, [
    { x: 1.0, y: 0.6, r: 0.5 },
    { x: -1.0, y: 0.6, r: 0.5 },
    { x: 1.0, y: -0.6, r: 0.5 },
    { x: -1.0, y: -0.6, r: 0.5 },
  ], eng);
  for (const k of Object.keys(eng) as (keyof Parts)[]) parts[k].push(...eng[k].map((g) => g.translate(0, 0, -L * 0.5 + 1.4)));
  const z0 = -L * 0.5 + 1.4 - 2.4 * 0.7;
  return assemble(parts, 'quarian', [new THREE.Vector3(1, 0.6, z0), new THREE.Vector3(-1, 0.6, z0), new THREE.Vector3(1, -0.6, z0), new THREE.Vector3(-1, -0.6, z0)], L, undefined, GLOW);
}

/**
 * Heavy Fleet warship: a freighter rebuilt around a spinal gun. A fat, rounded cargo hull with the gun run through
 * it and out of the bow to the muzzle, clamped by a collar where it leaves, its breech in a fairing on the back; the fleet's bolted-on modules down both flanks; stub wings
 * carrying sensor pods; a bridge blister off the centre line; three drives. Original procedural geometry. It
 * replaces a tapered box with boxes on it. Length, muzzle and engine nodes are those of the model it replaces.
 */
export function buildQuarianHeavy(): BuiltShip {
  const L = 8.2;
  const parts = newParts();
  // Cargo hull: eight-sided, fullest amidships, blunt at both ends.
  parts.hull.push(spindle([{ z: -3.5, r: 0 }, { z: -3.5, r: 0.5 }, { z: -2.6, r: 0.74 }, { z: -0.4, r: 0.8 }, { z: 1.6, r: 0.7 }, { z: 2.7, r: 0.46 }, { z: 3.1, r: 0 }], 8, 0.82));
  // Spinal gun: it runs through the hull and out of the bow to the muzzle, clamped where it leaves, with its breech
  // housed in a fairing on the back.
  const muzzleZ = L * 0.52, emerges = 1.4;
  parts.hullDark.push(at(zCylinder(0.2, 0.26, muzzleZ - emerges, 12), 0, 0.1, (muzzleZ + emerges) / 2));
  parts.accent.push(at(zCylinder(0.36, 0.36, 0.7, 12), 0, 0.1, 3.0));
  parts.hull.push(at(spindle([{ z: -1.1, r: 0 }, { z: -0.8, r: 0.34 }, { z: 0.5, r: 0.38 }, { z: 1.0, r: 0 }], 8, 0.8), 0, 0.5, -1.0));
  // Bolted-on modules down both flanks, as on every hull of the fleet.
  modules(parts, 5, 0.86, 0.12, -L * 0.3, 1.05, 0.44);
  modules(parts, 5, -0.86, 0.02, -L * 0.28, 1.05, 0.44);
  // Stub wings with sensor pods.
  const wing = at(wingPanel(0.9, 1.89, 0.8, 0.44, 0.16, -0.04), 0.7, -0.2, 0.9);
  parts.hull.push(wing, mirrorX(wing));
  for (const side of [-1, 1]) parts.hullDark.push(at(zCylinder(0.09, 0.13, 1.1, 8), side * 1.6, -0.24, 0.2));
  // Bridge blister to port of the centre line, with one lit band.
  parts.hull.push(at(spindle([{ z: -0.7, r: 0 }, { z: -0.45, r: 0.24 }, { z: 0.3, r: 0.26 }, { z: 0.6, r: 0 }], 8, 0.85), -0.34, 0.62, -2.0));
  parts.windows.push(at(new THREE.BoxGeometry(0.3, 0.035, 0.03), -0.34, 0.68, -1.45));
  // Keel fin and three drives.
  parts.hullDark.push(at(finPanel(0.5, 1.8, 0.6, 1.0, 0.1, 0, true), 0, -0.6, -1.0));
  const z0 = -L * 0.5 + 0.9 - 1.6 * 0.7;
  const nodes = [new THREE.Vector3(0.45, 0.25, z0), new THREE.Vector3(-0.45, 0.25, z0), new THREE.Vector3(0, -0.3, z0)];
  for (const [i, node] of nodes.entries()) {
    const r = i === 2 ? 0.28 : 0.22;
    parts.hullDark.push(at(zCylinder(r, r * 1.2, 1.3, 12), node.x, node.y, node.z + 0.68));
    parts.engine.push(at(zCylinder(r * 0.8, r * 0.62, 0.06, 12), node.x, node.y, node.z + 0.03));
  }
  return assemble(parts, 'quarian', nodes, L, new THREE.Vector3(0, 0.1, L * 0.52), GLOW);
}

/**
 * Quarian cruiser, about 480 m. The Migrant Fleet's cruiser is known by its great ring. The owner's reference (one
 * fan render, seen from the port quarter) shows more than the ring: a long hull running aft from it to the drives,
 * banded with lit galleries; a blocky forward hull ahead of the ring with a wedge bow and antennae; long booms
 * carried above and below the hull through the ring; arms from the hull's flanks out to the ring's sides. It had
 * been a tapered box with the ring on it. Built in shares of the length; the underside and the bow's face are
 * reconstruction.
 */
export function buildQuarianCruiser(): BuiltShip {
  const L = 4.8;
  const parts = newParts();
  const add = (layer: keyof Parts, ...gs: THREE.BufferGeometry[]): void => { for (const g of gs) parts[layer].push(g.scale(L, L, L)); };
  const slab = (stations: LoftStation[], chamfer = 0.3): THREE.BufferGeometry => loft(stations, { section: 'chamfer', chamfer });
  const ringZ = 0.08, R = 0.22;
  // The ring: square in section, taller than wide, with a dark inner face and twelve armour segments.
  add('hull', new THREE.TorusGeometry(R, 0.042, 4, 28).rotateZ(Math.PI / 28).scale(1, 1.12, 1.5).translate(0, 0, ringZ));
  add('hullDark', new THREE.TorusGeometry(R - 0.034, 0.014, 4, 28).scale(1, 1.12, 3.6).translate(0, 0, ringZ));
  for (let i = 0; i < 12; i++) {
    const a = (i + 0.5) / 12 * Math.PI * 2;
    add('accent', new THREE.BoxGeometry(0.02, 0.05, 0.07).rotateZ(a - Math.PI / 2).translate(Math.cos(a) * (R + 0.034), Math.sin(a) * (R + 0.034) * 1.12, ringZ));
    add('windows', new THREE.BoxGeometry(0.004, 0.012, 0.004).rotateZ(a - Math.PI / 2).translate(Math.cos(a + 0.26) * R, Math.sin(a + 0.26) * R * 1.12, ringZ + 0.064));
  }
  // Interlocking outer leaves over the wheel and a continuous annular
  // gallery on each face, broken up by the heavier docking collars.
  for (const face of [-1, 1]) {
    add('hullDark', new THREE.TorusGeometry(R, 0.011, 4, 32).scale(1, 1.12, 0.64).translate(0, 0, ringZ + face * 0.061));
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const sector = (r: number, thickness: number, angle: number, d: number) =>
        new THREE.TorusGeometry(r, thickness, 3, 3, angle)
          .rotateZ(a - angle / 2)
          .scale(1, 1.12, 1.55)
          .translate(0, 0, ringZ + face * d);
      add('hull', sector(R + 0.022, 0.015, 0.395, 0.036));
      add('windows', sector(R, 0.003, 0.294, 0.069));
    }
  }
  // The after hull, from the drives to the ring, and the narrower spine that passes through the ring.
  add('hull', slab([
    { z: -0.46, w: 0.07, top: 0.055, bottom: 0.055 }, { z: -0.4, w: 0.085, top: 0.066, bottom: 0.066 }, { z: -0.08, w: 0.085, top: 0.066, bottom: 0.066 }, { z: -0.02, w: 0.06, top: 0.05, bottom: 0.05 },
  ]));
  add('hullDark', slab([{ z: -0.04, w: 0.05, top: 0.042, bottom: 0.042 }, { z: 0.2, w: 0.05, top: 0.042, bottom: 0.042 }], 0.25));
  for (const z of [-0.36, -0.24, -0.12]) add('hullDark', slab([{ z: z - 0.012, w: 0.088, top: 0.069, bottom: 0.069 }, { z: z + 0.012, w: 0.088, top: 0.069, bottom: 0.069 }], 0.3));
  // The forward hull: a block ahead of the ring, drawn down to a wedge bow.
  add('hull', slab([
    { z: 0.15, w: 0.07, top: 0.05, bottom: 0.05 }, { z: 0.2, w: 0.1, top: 0.07, bottom: 0.06 }, { z: 0.38, w: 0.095, top: 0.062, bottom: 0.056 }, { z: 0.45, w: 0.06, top: 0.03, bottom: 0.04, y: -0.006 },
    { z: 0.478, w: 0.03, top: 0.01, bottom: 0.02, y: -0.012 },
  ]));
  add('hullDark', slab([{ z: 0.24, w: 0.05, top: 0.012, bottom: 0.004, y: 0.068 }, { z: 0.34, w: 0.045, top: 0.01, bottom: 0.004, y: 0.064 }], 0.3));
  add('windows', at(new THREE.BoxGeometry(0.06, 0.004, 0.003).rotateX(-0.25), 0, 0.074, 0.342));
  const muzzle = new THREE.Vector3(0, -0.02 * L, 0.49 * L);
  add('hullDark', at(zCylinder(0.01, 0.014, 0.14, 10), 0, -0.02, 0.42));
  for (const side of [-1, 1]) {
    // Lit galleries along both hulls, as the reference shows them: long bands, not single ports.
    add('windows', at(new THREE.BoxGeometry(0.002, 0.008, 0.2), side * 0.0862, 0.03, -0.24));
    add('windows', at(new THREE.BoxGeometry(0.002, 0.006, 0.07), side * 0.0862, -0.02, -0.3));
    add('accent', at(new THREE.BoxGeometry(0.002, 0.014, 0.09), side * 0.0862, -0.022, -0.17));
    add('windows', at(new THREE.BoxGeometry(0.002, 0.008, 0.14).rotateY(side * 0.03), side * 0.099, 0.034, 0.3));
    // Arms from the after hull's flanks out to the ring's sides, and on to the forward hull.
    add('hull', slab([{ z: -0.14, w: 0.012, top: 0.012, bottom: 0.012, x: side * 0.09 }, { z: 0.04, w: 0.014, top: 0.014, bottom: 0.014, x: side * (R - 0.04) }, { z: 0.12, w: 0.014, top: 0.014, bottom: 0.014, x: side * (R - 0.04) }, { z: 0.24, w: 0.012, top: 0.012, bottom: 0.012, x: side * 0.1 }], 0.25));
    add('hullDark', at(new THREE.BoxGeometry(0.012, 0.006, 0.1), side * (R - 0.04), 0.017, 0.08));
    // Antennae from the bow, tipped with a light.
    add('hullDark', at(zCylinder(0.0012, 0.002, 0.07, 5), side * 0.05, -0.02 + side * 0.006, 0.465));
    add('engine', at(new THREE.SphereGeometry(0.003, 6, 4), side * 0.05, -0.02 + side * 0.006, 0.498));
    // Bolted-on modules: no two quarian hulls are fitted alike, and neither are this one's sides.
    for (let i = 0; i < 3; i++) {
      const size = 0.026 * (0.8 + ((i * 0.37 + (side > 0 ? 0.2 : 0.6)) % 1) * 0.5), z = -0.42 + i * 0.105 + (side > 0 ? 0.03 : 0);
      add('hullDark', at(new THREE.BoxGeometry(size, size * 0.8, size * 1.5), side * (0.085 + size * 0.4), -0.05, z));
      add('windows', at(new THREE.BoxGeometry(size * 0.2, size * 0.1, size * 0.9), side * (0.085 + size * 0.92), -0.05, z));
    }
  }
  // The booms carried above and below the hull through the ring, on pylons.
  for (const up of [1, -1]) {
    add('hull', slab([{ z: -0.4, w: 0.018, top: 0.012, bottom: 0.012, y: up * 0.105 }, { z: 0.26, w: 0.016, top: 0.011, bottom: 0.011, y: up * 0.105 }, { z: 0.32, w: 0.008, top: 0.005, bottom: 0.005, y: up * 0.103 }], 0.25));
    for (const z of [-0.34, -0.16, 0.22]) add('hullDark', at(new THREE.BoxGeometry(0.008, 0.036, 0.02), 0, up * 0.08, z));
    add('hullDark', at(new THREE.BoxGeometry(0.0016, 0.0016, 0.5), 0, up * 0.1178, -0.1));
  }
  add('hull', at(new THREE.BoxGeometry(0.03, 0.022, 0.06), 0.02, 0.128, -0.2));
  add('windows', at(new THREE.BoxGeometry(0.032, 0.004, 0.03), 0.02, 0.134, -0.19));
  add('hullDark', at(new THREE.BoxGeometry(0.0016, 0.05, 0.0016), 0.03, 0.16, -0.22));
  // Two drives.
  const nodes: THREE.Vector3[] = [];
  add('hullDark', slab([{ z: -0.5, w: 0.082, top: 0.05, bottom: 0.05 }, { z: -0.45, w: 0.09, top: 0.058, bottom: 0.058 }], 0.25));
  for (const side of [1, -1]) {
    add('hullDark', at(zCylinder(0.04, 0.034, 0.04, 12, true), side * 0.045, 0, -0.495));
    add('engine', at(zCylinder(0.03, 0.026, 0.008, 12), side * 0.045, 0, -0.5));
    nodes.push(new THREE.Vector3(side * 0.045 * L, 0, -0.505 * L));
  }
  return assemble(parts, 'quarian', nodes, L, muzzle, GLOW);
}

/**
 * Quarian patrol frigate, about 190 m: a light freighter armed and re-engined. A blunt banded hull with a wedge
 * bow, a half ring over its back (the fleet's rings are what its ships are known by: this one is what a small
 * hull could carry), a cargo spine slung under it, a gun boom under the bow, modules bolted on that differ side
 * to side, and one drive larger than the hull was built for.
 */
export function buildQuarianFrigate(): BuiltShip {
  const L = 1.9;
  const parts = newParts();
  const add = (layer: keyof Parts, ...gs: THREE.BufferGeometry[]): void => { for (const g of gs) parts[layer].push(g.scale(L, L, L)); };
  const slab = (stations: LoftStation[], chamfer = 0.3): THREE.BufferGeometry => loft(stations, { section: 'chamfer', chamfer });
  add('hull', slab([
    { z: -0.4, w: 0.08, top: 0.06, bottom: 0.06 }, { z: -0.32, w: 0.11, top: 0.08, bottom: 0.075 }, { z: 0.18, w: 0.105, top: 0.075, bottom: 0.07 },
    { z: 0.36, w: 0.07, top: 0.045, bottom: 0.05, y: -0.006 }, { z: 0.46, w: 0.022, top: 0.014, bottom: 0.022, y: -0.014 },
  ]));
  // Dark bands round the hull, and a lit gallery down each flank.
  for (const z of [-0.24, -0.08, 0.08]) add('hullDark', slab([{ z: z - 0.014, w: 0.114, top: 0.083, bottom: 0.078 }, { z: z + 0.014, w: 0.114, top: 0.083, bottom: 0.078 }], 0.3));
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) add('windows', at(new THREE.BoxGeometry(0.003, 0.008, 0.022), side * 0.108, 0.012, -0.2 + i * 0.062));
  // The half ring over the back, on two pylons, with armour segments and a dark inner face.
  const R = 0.2, ringZ = -0.06;
  add('hull', new THREE.TorusGeometry(R, 0.03, 4, 14, Math.PI).scale(1, 1, 1.5).translate(0, 0.02, ringZ));
  add('hullDark', new THREE.TorusGeometry(R - 0.026, 0.01, 4, 14, Math.PI).scale(1, 1, 3.2).translate(0, 0.02, ringZ));
  for (let i = 0; i < 5; i++) {
    const a = (i + 0.5) / 5 * Math.PI;
    add('accent', new THREE.BoxGeometry(0.018, 0.04, 0.06).rotateZ(a - Math.PI / 2).translate(Math.cos(a) * (R + 0.026), 0.02 + Math.sin(a) * (R + 0.026), ringZ));
  }
  for (const side of [-1, 1]) add('hullDark', at(new THREE.BoxGeometry(0.03, 0.05, 0.06), side * R, 0.0, ringZ));
  // Side docking frames tie the half ring into the central hull.
  for (const side of [-1, 1]) {
    add(
      'hull',
      slab([
        { z: -0.22, x: side * 0.108, y: 0.013, w: 0.026, top: 0.016 },
        { z: -0.088, x: side * 0.15, y: 0.003, w: 0.06, top: 0.029 },
        { z: -0.027, x: side * 0.15, y: 0.003, w: 0.06, top: 0.029 },
        { z: 0.08, x: side * 0.101, y: 0.02, w: 0.023, top: 0.011 },
      ]),
    );
    add('windows', at(new THREE.BoxGeometry(0.012, 0.009, 0.037), side * 0.211, 0.005, ringZ));
  }
  // The bridge: a block on the back forward of the ring, its glass lit; an antenna on one side only.
  add('hull', at(new THREE.BoxGeometry(0.07, 0.04, 0.1), 0, 0.095, 0.16));
  add('windows', at(new THREE.BoxGeometry(0.072, 0.008, 0.02), 0, 0.104, 0.205));
  add('hullDark', at(new THREE.BoxGeometry(0.003, 0.09, 0.003), 0.03, 0.16, 0.13));
  // The cargo spine under the hull, the gun boom under the bow, and what has been bolted on since.
  add('hullDark', slab([{ z: -0.3, w: 0.05, top: 0.02, bottom: 0.04, y: -0.09 }, { z: 0.14, w: 0.05, top: 0.02, bottom: 0.04, y: -0.09 }], 0.25));
  add('hullDark', at(zCylinder(0.012, 0.016, 0.3, 8), 0, -0.05, 0.36));
  add('accent', at(new THREE.BoxGeometry(0.06, 0.05, 0.11), 0.118, -0.03, 0.02), at(new THREE.BoxGeometry(0.045, 0.04, 0.08), -0.116, 0.03, -0.18), at(new THREE.BoxGeometry(0.05, 0.035, 0.07), -0.114, -0.035, 0.12));
  // One drive, too large for the hull, in a dark housing.
  add('hullDark', slab([{ z: -0.5, w: 0.075, top: 0.07, bottom: 0.07 }, { z: -0.4, w: 0.09, top: 0.08, bottom: 0.08 }], 0.25));
  add('hullDark', at(zCylinder(0.07, 0.06, 0.05, 12, true), 0, 0, -0.5));
  add('engine', at(zCylinder(0.056, 0.048, 0.008, 12), 0, 0, -0.505));
  return assemble(parts, 'quarian', [new THREE.Vector3(0, 0, -0.51 * L)], L, new THREE.Vector3(0, -0.05 * L, 0.5 * L), GLOW);
}

/** Quarian patrol craft: a stubby converted hull with straight wings, tip pods and one oversized drive. */
export const QUARIAN_FIGHTER: FighterSpec = {
  faction: 'quarian', length: 0.36, glowColor: GLOW,
  body: { width: 0.2, height: 0.16, sides: 8 },
  wing: { span: 0.26, root: 0.2, tip: 0.14, sweep: 0.04, z: -0.02 },
  tipPods: { radius: 0.03, length: 0.22 },
  engines: { count: 1, x: 0, radius: 0.075, length: 0.2 },
  fins: { count: 1, height: 0.1, root: 0.14, tip: 0.08, sweep: 0.05, x: 0, z: -0.26 },
  belly: true, nozzles: true,
};
export function buildQuarianFighter(): BuiltShip {
  return buildFighter(QUARIAN_FIGHTER);
}
