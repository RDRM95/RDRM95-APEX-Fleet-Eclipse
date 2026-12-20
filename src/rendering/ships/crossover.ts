import * as THREE from 'three';
import { at, merge, rot, taperedBox, taperedTube, zCylinder } from '../geometry';
import { armourBlock, loft } from './loft';
import type { BuiltShip } from './types';

/** Original procedural crossover spacecraft. The silhouettes are
 * inspired by their settings; these contain no extracted meshes or textures.
 * Geometry is merged by material and cached by the ordinary ship registry. */
export type Family = 'unsc' | 'covenant' | 'imperium' | 'chaos';
type Layer = 'hull' | 'hullDark' | 'accent' | 'engine' | 'windows';
export type Parts = Record<Layer, THREE.BufferGeometry[]>;
type Palette = Record<Layer, THREE.MeshStandardMaterial>;

const metal = (color: number, roughness = 0.45) => new THREE.MeshStandardMaterial({ color, metalness: 0.65, roughness });
const light = (color: number, strength: number) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: strength, metalness: 0.15, roughness: 0.4 });
const PALETTES: Record<Family, Palette> = {
  // Halo (halo.ts): gunmetal armour over dark structure; nacreous indigo shell.
  unsc: { hull: metal(0x69747a, 0.51), hullDark: metal(0x262d30, 0.6), accent: metal(0xb1b8a9, 0.58), engine: light(0x9fd2ff, 3), windows: light(0xbfe2f2, 1.3) },
  covenant: { hull: metal(0x554780, 0.35), hullDark: metal(0x221c3e, 0.34), accent: metal(0x9085b7, 0.31), engine: light(0xb69cff, 3), windows: light(0x91f1ed, 1.6) },
  imperium: { hull: metal(0x4e6356), hullDark: metal(0x252d30), accent: metal(0xc1a675), engine: light(0xffb45c, 3), windows: light(0xffd59b, 1.8) },
  chaos: { hull: metal(0x683d38), hullDark: metal(0x261e28), accent: metal(0xb58261), engine: light(0xff4a35, 3), windows: light(0xf48757, 1.7) },
};
const GLOWS: Record<Family, number> = { unsc: 0x8fcbff, covenant: 0xc87aff, imperium: 0xffb45c, chaos: 0xff4a35 };
export const parts = (): Parts => ({ hull: [], hullDark: [], accent: [], engine: [], windows: [] });
export const sphere = (x: number, y: number, z: number) => new THREE.SphereGeometry(1, 16, 10).scale(x, y, z);
export const curve = (points: number[][]) => new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p as [number, number, number])));

/** The visible hull, exhaust markers and muzzle use one normalization. Curved
 * wings and ram prows therefore cannot silently exceed the catalogue length. */
export function finish(p: Parts, family: Family, length: number, engines: THREE.Vector3[], muzzle: THREE.Vector3, glowScales?: number[]): BuiltShip {
  const group = new THREE.Group();
  for (const name of Object.keys(p) as Layer[]) {
    if (!p[name].length) continue;
    const mesh = new THREE.Mesh(merge(p[name]), PALETTES[family][name]);
    mesh.name = name;
    group.add(mesh);
  }
  const box = new THREE.Box3().setFromObject(group);
  const centre = box.getCenter(new THREE.Vector3());
  const factor = length / box.getSize(new THREE.Vector3()).z;
  group.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh) { mesh.geometry.translate(-centre.x, -centre.y, -centre.z).scale(factor, factor, factor); mesh.geometry.computeBoundingBox(); mesh.geometry.computeBoundingSphere(); }
  });
  const transform = (point: THREE.Vector3) => point.sub(centre).multiplyScalar(factor);
  return { group, engineNodes: engines.map(transform), muzzle: transform(muzzle), lengthUnits: length, glowColor: GLOWS[family], glowScales };
}

function exhaust(p: Parts, positions: THREE.Vector3[], radius: number): void {
  for (const point of positions) {
    p.hullDark.push(at(zCylinder(radius * 1.2, radius, 0.055, 10, true), point.x, point.y, point.z + 0.02));
    p.engine.push(at(zCylinder(radius * 0.85, radius * 0.85, 0.008, 10), point.x, point.y, point.z));
  }
}

// A graduated spire with a dark lantern behind narrow strips of amber glass.
// One tall nave aft on Lunar, a cruciform group of towers on Retribution.
function spire(p: Parts, x: number, z: number, base: number, height: number, radius: number): void {
  const tower = (r0: number, r1: number, from: number, to: number, layer: Layer) => {
    const g = new THREE.CylinderGeometry(radius * r1, radius * r0, height * (to - from), 6);
    p[layer].push(at(g, x, base + height * (from + to) / 2, z));
  };
  tower(1.2, 1, 0, 0.28, 'hull');
  tower(1.06, 1.06, 0.28, 0.35, 'accent');
  tower(0.86, 0.86, 0.35, 0.58, 'hullDark');
  tower(1.12, 0.015, 0.58, 1, 'accent');
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3;
    p.windows.push(at(rot(new THREE.BoxGeometry(radius * 0.25, height * 0.177, radius * 0.15), 0, angle, 0),
      x + Math.sin(angle) * radius * 0.84, base + height * 0.46, z + Math.cos(angle) * radius * 0.84));
  }
}

function imperial(length: number, battleship: boolean): BuiltShip {
  const p = parts(), width = battleship ? 0.25 : 0.21;
  p.hull.push(taperedBox(width * 0.76, 0.075, 0.83, 0.70, 0.85));
  p.hullDark.push(at(taperedBox(width * 0.58, 0.065, 0.78, 0.55, 1), 0, -0.04, -0.02));
  // Gilded ram on a dark backing. The cruiser carries one narrow beak.
  // The battleship's high prow is flanked by two heavy, free-standing teeth.
  const prow = battleship ? 0.092 : 0.1, taper = battleship ? 0.57 : 0.19;
  p.hullDark.push(armourBlock(prow, 0.09, 0.08, 0.225, 0.478, taper, 0.55, -0.003));
  p.hull.push(armourBlock(prow * 1.02, 0.092, 0.078, 0.238, 0.486, taper, 0.55, -0.003));
  p.accent.push(armourBlock(prow * 1.053, 0.096, 0.076, 0.244, 0.264, 0.93, 0.55, -0.003));
  p.accent.push(armourBlock(prow * 1.045, 0.012, 0.012, 0.231, 0.487, taper, 0.4, -0.009));
  p.accent.push(at(taperedBox(0.035, 0.142, 0.17, 0.22, 1), 0, -0.009, 0.43));
  p.hull.push(at(taperedBox(0.047, 0.08, 0.15, 0.32, 1), 0, -0.012, 0.424));
  const slope = (1 - taper) * 0.092 / 0.248;
  for (const side of [-1, 1]) {
    p.accent.push(at(rot(taperedBox(0.009, 0.008, 0.205, 0.24), slope, -side * 0.085, 0),
      side * 0.015, 0.093 - 0.122 * slope, 0.36));
    if (battleship) {
      p.hull.push(at(armourBlock(0.025, 0.062, 0.053, 0.196, 0.427, 0.42), side * 0.098, 0.004, 0));
      p.accent.push(at(armourBlock(0.028, 0.009, 0.01, 0.205, 0.433, 0.42), side * 0.098, 0.012, 0));
      p.hullDark.push(at(zCylinder(0.009, 0.012, 0.055, 8), side * 0.098, 0, 0.414));
      spire(p, side * 0.093, 0.241, 0.052, 0.08, 0.015);
    } else {
      p.hull.push(at(taperedBox(0.037, 0.049, 0.249, 0.46), side * 0.077, 0.015, -0.306));
      p.accent.push(at(taperedBox(0.032, 0.011, 0.228, 0.44), side * 0.08, 0.041, -0.318));
    }
  }
  const batteries = battleship ? 9 : 7;
  for (const side of [-1, 1]) {
    for (let i = 0; i < batteries; i++) {
      const z = -0.29 + i * 0.52 / (batteries - 1);
      p.hull.push(at(taperedBox(0.048, 0.037, 0.041, 0.85, 1), side * width * 0.44, 0.008, z));
      p.hullDark.push(at(rot(zCylinder(0.004, 0.006, 0.055, 6), 0, side * Math.PI / 2, 0), side * width * 0.58, 0.008, z));
      p.hullDark.push(at(new THREE.BoxGeometry(0.046, 0.013, 0.039), side * width * 0.44, 0.031, z));
      p.accent.push(at(new THREE.BoxGeometry(0.046, 0.004, 0.008), side * width * 0.44, 0.039, z));
      p.windows.push(at(new THREE.BoxGeometry(0.004, 0.006, 0.021), side * (width * 0.44 + 0.024), 0.031, z));
    }
    // Paired lancet windows, with solid sloping ribs crossing the nave.
    for (let i = 0; i < 7; i++) {
      const z = -0.323 + 0.0415 * i;
      p.hullDark.push(at(new THREE.BoxGeometry(0.018, 0.071, 0.033), side * 0.042, 0.093, z));
      for (const dz of [-0.006, 0.006]) {
        p.windows.push(at(new THREE.BoxGeometry(0.003, 0.044, 0.005), side * 0.052, 0.094, z + dz));
      }
      p.hull.push(at(rot(new THREE.BoxGeometry(0.014, 0.115, 0.013), 0, 0, side * 0.32), side * 0.064, 0.088, z - 0.02));
      p.accent.push(at(new THREE.BoxGeometry(0.027, 0.01, 0.018), side * 0.071, 0.068, z - 0.02));
    }
    if (battleship) {
      p.hull.push(at(armourBlock(0.035, 0.036, 0.047, -0.317, -0.106, 0.73), side * 0.085, 0.06, 0));
      for (const z of [-0.268, -0.163]) spire(p, side * 0.083, z, 0.083, 0.113, 0.023);
    }
  }
  // Four shallow pointed arches serve as a gilded frieze on the approach face.
  for (const side of [-1, 1]) {
    for (const dx of [0.01, 0.027]) {
      p.hullDark.push(at(new THREE.BoxGeometry(0.014, 0.045, 0.006), side * dx, 0.08, -0.053));
      p.windows.push(at(new THREE.BoxGeometry(0.005, 0.029, 0.004), side * dx, 0.077, -0.049));
      for (const j of [-1, 1]) p.accent.push(at(rot(new THREE.BoxGeometry(0.003, 0.027, 0.004), 0, 0, j * 0.31), side * dx + j * 0.004, 0.104, -0.05));
    }
  }
  p.hull.push(at(taperedBox(0.09, 0.09, 0.29, 0.8, 1), 0, 0.09, -0.20));
  p.accent.push(at(armourBlock(0.056, 0.005, 0.008, -0.35, -0.047, 0.96), 0, 0.138, 0));
  p.hullDark.push(at(armourBlock(0.049, 0.034, 0.007, -0.344, -0.048, 0.74, 0.82), 0, 0.143, 0));
  if (battleship) {
    spire(p, 0, -0.20, 0.14625, 0.15, 0.036);
    for (const z of [-0.299, -0.097]) spire(p, 0, z, 0.149, 0.086, 0.023);
  } else {
    spire(p, 0, -0.273, 0.1475, 0.1, 0.029);
    spire(p, 0, -0.13, 0.152, 0.064, 0.022);
  }
  // One unbroken centreline leading to the ram.
  p.hull.push(armourBlock(0.031, 0.009, 0.013, -0.059, 0.241, 0.85, 0.7, 0.039));
  for (const z of battleship ? [-0.02, 0.08, 0.18] : [0.02, 0.16]) {
    p.hullDark.push(at(new THREE.SphereGeometry(0.018, 6, 4), 0, 0.055, z));
    p.accent.push(at(zCylinder(0.003, 0.006, 0.055, 6), 0, 0.069, z + 0.02));
  }
  p.hullDark.push(at(taperedBox(width * 0.9, 0.13, 0.16, 0.8, 1), 0, 0.005, -0.39));
  p.hull.push(armourBlock(width * 0.456, 0.074, 0.066, -0.464, -0.342, 0.84, 0.6));
  for (const z of [-0.452, -0.418]) p.accent.push(armourBlock(width * 0.46, 0.075, 0.069, z, z + 0.008, 0.98, 0.6));
  const engines: THREE.Vector3[] = [];
  for (let i = 0; i < (battleship ? 5 : 3); i++) engines.push(new THREE.Vector3((i - (battleship ? 2 : 1)) * 0.043, 0.005, -0.495));
  exhaust(p, engines, 0.022);
  return finish(p, 'imperium', length, engines, new THREE.Vector3(0, -0.025, 0.493));
}

/** Low blade-like hull, raked fins and hooked horns distinguish Chaos from the
 * Imperial cathedral silhouettes while retaining large broadside batteries. */
function chaos(length: number, battleship: boolean): BuiltShip {
  const p = parts(), width = battleship ? 0.24 : 0.20;
  p.hull.push(taperedBox(width * 0.7, 0.075, 0.9, 0.32, 0.9));
  p.hullDark.push(at(taperedBox(width * 0.8, 0.05, 0.67, 0.5, 1), 0, -0.035, -0.06));
  for (const side of [-1, 1]) {
    // The battleship carries uninterrupted swept shoulders at the roots of
    // its pinions. The cruiser shows daylight between its back-swept blades.
    if (battleship) {
      p.hullDark.push(loft([
        { z: -0.41, w: 0.015, top: 0.018, x: side * 0.17 },
        { z: -0.3, w: 0.116, top: 0.045, x: side * 0.111 },
        { z: 0.09, w: 0.092, top: 0.023, x: side * 0.089 },
        { z: 0.24, w: 0.014, top: 0.01, x: side * 0.054 },
      ], { section: 'chamfer', chamfer: 0.75 }));
      const tusk = curve([[side * 0.067, -0.019, 0.116], [side * 0.156, -0.02, 0.267], [side * 0.127, 0.009, 0.398]]);
      p.accent.push(taperedTube(tusk, t => 0.024 - t * 0.023, 9, 6));
    }
    const fins = battleship ? 6 : 4;
    for (let i = 0; i < fins; i++) {
      const z = -0.24 + i * (battleship ? 0.087 : 0.123);
      const reach = (battleship ? 0.178 : 0.127) - i * 0.01;
      const base = side * width * 0.3;
      const fin = (y: number, w: number, h: number) => loft([
        { z: z - 0.152, w: 0.002, top: 0.003, x: base + side * reach, y: y + (battleship ? 0.015 : -0.07) },
        { z: z - 0.05, w: w * 0.81, top: h * 0.74, x: base + side * reach * 0.62, y: y + (battleship ? 0.008 : -0.023) },
        { z: z + 0.045, w, top: h, x: base, y },
      ], { section: 'chamfer', chamfer: 0.74 });
      p.hull.push(fin(0.021, battleship ? 0.061 : 0.04, 0.027));
      p.accent.push(fin(0.032, 0.012, 0.018));
      const x = side * (width * 0.34 + reach * 0.6);
      p.hullDark.push(at(rot(zCylinder(0.006, 0.013, 0.085, 6), 0, side * Math.PI / 2, 0), x, -0.002, z - 0.041));
      p.windows.push(at(rot(zCylinder(0.004, 0.004, 0.005, 6), 0, side * Math.PI / 2, 0), x + side * 0.043, -0.002, z - 0.041));
      p.windows.push(at(rot(taperedBox(0.006, 0.006, 0.049, 0.24), 0, -side * 0.63, 0), side * width * 0.359, 0.048, z + 0.008));
    }
    const horn = curve([[side * 0.030, 0.015, 0.25], [side * 0.092, 0.045, 0.38], [side * 0.073, 0.040, 0.50]]);
    p.hull.push(taperedTube(horn, t => 0.024 * (1 - t) + 0.002, 12, 6));
    // Fluted roots and a burnt-gold tip on each curved prow.
    p.hullDark.push(taperedTube(horn, t => t < 0.31 ? 0.03 - 0.019 * t : 0.008 * (1 - t), 12, 6));
    p.accent.push(taperedTube(horn, t => (0.029 * (1 - t) + 0.0018) * (t > 0.62 ? 1 : 0.62), 12, 6));
    // Embed the lights in the curved horn itself.
    for (const t of [0.125, 0.18, 0.235]) {
      const { x, y, z } = horn.getPointAt(t);
      p.windows.push(at(new THREE.OctahedronGeometry(0.004), x, y + 0.028 - t * 0.019, z));
    }
    if (!battleship) {
      const crown = curve([[side * 0.014, 0.009, 0.148], [side * 0.019, 0.095, 0.223], [side * 0.006, 0.016, 0.386]]);
      p.hull.push(taperedTube(crown, t => 0.017 * (1 - t) + 0.006, 12, 6));
    }
    const rake = battleship ? 0.57 : 0.23;
    for (const z of battleship ? [-0.265, -0.174] : [-0.228]) {
      p.hull.push(at(rot(taperedBox(0.023, 0.127, 0.102, 0.18), 0.69, 0, -side * rake), side * 0.061, 0.1, z));
      p.accent.push(at(rot(taperedBox(0.028, 0.128, 0.021, 0.75), 0.69, 0, -side * rake), side * 0.054, 0.081, z - 0.029));
    }
    for (let i = 0; i < 6; i++) {
      const z = -0.293 + i * 0.028;
      p.windows.push(at(rot(new THREE.BoxGeometry(0.008, 0.027, 0.006), -0.42, 0, 0), side * (0.039 - i * 0.004), 0.07, z));
    }
  }
  p.hull.push(at(taperedBox(0.085, 0.075, 0.19, 0.3, 1), 0, 0.069, -0.22));
  p.hullDark.push(at(taperedBox(0.012, battleship ? 0.18 : 0.13, 0.17, 0.1, 1), 0, 0.13, -0.27));
  p.windows.push(at(new THREE.BoxGeometry(0.06, 0.014, 0.010), 0, 0.10, -0.12));
  for (let i = 0; i < (battleship ? 4 : 3); i++) {
    const z = -0.03 + i * 0.075;
    p.hullDark.push(at(new THREE.SphereGeometry(0.014, 8, 6), 0, 0.042, z));
    p.accent.push(at(zCylinder(0.003, 0.005, 0.045, 6), 0, 0.055, z + 0.02));
  }
  // Reinforced stern vanes, linked by an array of glowing channels.
  for (const side of [-1, 1]) {
    for (const z of [-0.426, -0.378, -0.328]) {
      p.windows.push(at(new THREE.BoxGeometry(0.004, 0.021, 0.006), side * (width * 0.544), 0.012, z - 0.011));
    }
  }
  p.hullDark.push(armourBlock(width / 2, 0.07, 0.07, -0.455, -0.285, 0.8, 0.53));
  for (const z of [-0.447, -0.396, -0.345]) {
    p.hull.push(armourBlock(width * 0.55, 0.083, 0.067, z, z + 0.038, 0.86, 0.76));
    p.accent.push(armourBlock(width * 0.554, 0.084, 0.068, z, z + 0.006, 0.98, 0.76));
  }
  const engines: THREE.Vector3[] = [];
  for (let i = 0; i < (battleship ? 5 : 3); i++) engines.push(new THREE.Vector3((i - (battleship ? 2 : 1)) * 0.041, 0, -0.49));
  exhaust(p, engines, 0.023);
  return finish(p, 'chaos', length, engines, new THREE.Vector3(0, 0, 0.425));
}

export const buildImperiumLunar = (): BuiltShip => imperial(50, false);
export const buildImperiumRetribution = (): BuiltShip => imperial(80, true);
export const buildChaosMurder = (): BuiltShip => chaos(50, false);
export const buildChaosDesolator = (): BuiltShip => chaos(75, true);
