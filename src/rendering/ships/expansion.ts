import * as THREE from 'three';
import type { BuiltShip } from './types';
import { buildReaperCapital, buildReaperDestroyer } from './reaper';
import { buildPastCycleCruiser, buildPastCycleDreadnought } from './auHumanity';
import { buildLineCruiser, buildLineDreadnought } from './humanLine';
import { at, merge, rot, taperedBox, zCylinder } from '../geometry';
import { armourBlock, loft, type LoftStation } from './loft';

interface Style {
  hull: number;
  trim: number;
  engine: number;
  lengthM: number;
  family: 'axiom' | 'exile' | 'compact';
  capital: boolean;
}
type Details = Record<'hull' | 'hullDark' | 'accent' | 'windows', THREE.BufferGeometry[]>;

/** Preserve material sharing across the articulated arm segments. A stock
 * MeshStandardMaterial has intensity 1 even when its emissive colour is black. */
function paint(group: THREE.Group, style: Style) {
  const cache = new Map<THREE.Material, THREE.Material>();
  group.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const tint = (base: THREE.Material) => {
      const prior = cache.get(base);
      if (prior) return prior;
      const m = base.clone();
      if (m instanceof THREE.MeshStandardMaterial) {
        if (m.emissive.getHex() && m.emissiveIntensity > 0) {
          m.color.setHex(style.engine);
          m.emissive.setHex(style.engine);
          m.emissiveIntensity = Math.min(2.5, m.emissiveIntensity);
        } else {
          const dark = o.name === 'hullDark' || o.name === 'aperture-shutter';
          const trim = o.name === 'accent' || o.name === 'carapace' || o.name === 'reaper-arm-plate';
          m.color.setHex(trim ? style.trim : style.hull);
          if (dark) m.color.multiplyScalar(0.22);
          m.metalness = trim ? 0.58 : 0.47;
          m.roughness = trim ? 0.38 : 0.54;
        }
      }
      cache.set(base, m);
      return m;
    };
    o.material = Array.isArray(o.material) ? o.material.map(tint) : tint(o.material);
  });
}

/** The articulated donors have a separate rig transform and very different
 * shoulder heights. Find each scute's seat on the real mantle once when the
 * template is built. Keep every underside inside the mantle, clear of limbs. */
function mantle(group: THREE.Group, length: number, ancient: boolean) {
  group.updateMatrixWorld(true);
  const shell = [group.getObjectByName('carapace')!, group.getObjectByName('hull')!];
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const plates: THREE.BufferGeometry[] = [];
  const count = ancient ? 8 : 4;
  for (let i = 0; i < count; i++) {
    const z = ancient ? -0.425 + 0.057 * i : -0.259 + 0.052 * i;
    ray.ray.origin.set(0, length, z * length);
    const hit = ray.intersectObjects(shell, false)[0];
    if (!hit) continue;
    const y = hit.point.y / length;
    const w = (ancient ? 0.04 : 0.074) * (0.62 + 0.38 * Math.sin(Math.PI * (i + 1) / count));
    const h = ancient ? (i < 2 ? 0.041 - i * 0.011 : 0.012 + i * 0.0022) : 0.031;
    const neck: LoftStation[] = [
      { z: z - 0.052, w: w * 0.09, y: y + h * 0.66, top: 0.002 },
      { z: z - 0.023, w: w * 0.75, y: y + h * 0.21, top: h * 0.86, bottom: h * 1.17 },
      { z, w, y: y - h * 0.22, top: h, bottom: h * 0.86 },
      { z: z + 0.021, w: w * 0.65, y: y - h * 0.45, top: h * 0.74, bottom: h * 0.67 },
      { z: z + 0.032, w: w * 0.12, y: y - h * 0.6, top: h * 0.19 },
    ];
    plates.push(loft(neck, { sides: 10, power: 1.5 }));
  }
  if (!plates.length) return;
  const crest = new THREE.Mesh(merge(plates).scale(length, length, length),
    new THREE.MeshStandardMaterial({ color: ancient ? 0x76989d : 0x658798, metalness: 0.63, roughness: 0.34 }));
  crest.name = 'axiom_central_carapace_scute';
  group.add(crest);
}

/** The ark's layered habitat vault and the raider's paired projecting fins
 * sit on a common radial frame. Cross members tie every outer vane to it. */
function exile(p: Details, ark: boolean) {
  // Recess the bright aperture in concentric split rings at the end of the
  // hexagonal backbone. Braces flare outward into the ark's forward shield.
  const centre = ark ? -0.026 : -0.006;
  for (const [r, band] of [[0.089, 0.009], [0.042, 0.007]]) {
    p.accent.push(at(new THREE.TorusGeometry(r, band, 4, 12), 0, centre, 0.484));
  }
  for (const side of [-1, 1]) {
    const elbow = ark ? 0.144 : 0.095;
    p.hull.push(loft([
      { z: 0.06, x: side * 0.062, y: centre, w: 0.024, top: 0.023 },
      { z: 0.234, x: side * elbow, y: centre + 0.018, w: 0.046, top: ark ? 0.058 : 0.03 },
      { z: 0.365, x: side * 0.093, y: centre, w: 0.045, top: 0.05 },
      { z: 0.48, x: side * 0.083, y: centre, w: 0.012, top: 0.012 },
    ], { sides: 8, power: ark ? 2.6 : 1.55 }));
    p.accent.push(at(rot(taperedBox(0.022, 0.012, 0.149, 0.21), 0.39, -side * 0.18, 0), side * 0.098, centre + 0.036, 0.413));
    p.hullDark.push(at(rot(taperedBox(0.14, 0.029, 0.042, 0.95), 0, side * 0.14, 0), side * 0.105, centre, 0.258));
    for (let i = 0; i < (ark ? 4 : 3); i++) {
      const z = -0.285 + 0.164 * i;
      p.hullDark.push(at(rot(taperedBox(0.262, 0.033, 0.056, 0.92), 0, side * 0.34, side * 0.063), side * 0.149, -0.012, z));
      p.hull.push(at(rot(taperedBox(0.188, 0.027, 0.043, 0.91), 0, side * 0.45, 0), side * 0.211, 0.021, z - 0.029));
    }
    const sweep = ark ? 0.285 : 0.171;
    p.hull.push(loft([
      { z: -0.37, x: side * 0.057, y: 0.003, w: 0.026, top: 0.023 },
      { z: -0.206, x: side * 0.125, y: 0.017, w: 0.062, top: ark ? 0.076 : 0.04 },
      { z: 0.018, x: side * sweep, y: 0.034, w: 0.037, top: 0.04 },
      { z: ark ? 0.228 : 0.284, x: side * (ark ? 0.208 : 0.102), y: 0.025, w: 0.02, top: 0.02 },
      { z: ark ? 0.364 : 0.412, x: side * 0.062, y: 0.006, w: 0.005, top: 0.007 },
    ], { sides: 10, power: 2.8 }));
    for (let i = 0; i < 4; i++) {
      const z = -0.208 + 0.054 * i, x = 0.125 + i * 0.054 / 0.224 * (sweep - 0.125);
      p.accent.push(at(rot(taperedBox(0.093 - i * 0.008, 0.009, 0.014), 0, -side * 0.45, 0),
        side * x, ark ? 0.085 - i * 0.004 : 0.054 + i * 0.004, z));
    }
    if (ark) {
      for (let j = 0; j < 4; j++) {
        const z = -0.249 + j * 0.101;
        p.hull.push(at(armourBlock(0.042, 0.055, 0.039, z, z + 0.094, 0.89, 0.55), side * 0.059, 0.042, 0));
        for (const dy of [0.065, 0.077]) p.windows.push(at(taperedBox(0.009, 0.005, 0.058, 0.7), side * 0.097, dy, z + 0.043));
      }
    } else {
      p.hullDark.push(at(rot(taperedBox(0.032, 0.075, 0.195, 0.45), 0.45, side * 0.15, -side * 0.48), side * 0.097, 0.055, -0.227));
      p.accent.push(at(rot(taperedBox(0.013, 0.08, 0.158, 0.26), 0.5, side * 0.15, -side * 0.48), side * 0.094, 0.067, -0.226));
    }
  }
  if (ark) {
    p.accent.push(loft([
      { z: -0.33, w: 0.026, y: 0.047, top: 0.029 },
      { z: -0.213, w: 0.053, y: 0.085, top: 0.076 },
      { z: -0.079, w: 0.047, y: 0.071, top: 0.046 },
      { z: 0.241, w: 0.006, y: 0.041, top: 0.007 },
    ], { sides: 14, power: 1.5 }));
  }
}

/** A stripped-down breaching rack well forward on the escort, a deep
 * slung magazine behind each shoulder on the siege hull. */
function compact(p: Details, siege: boolean) {
  const x = siege ? 0.178 : 0.143, z = siege ? -0.127 : 0.111;
  for (const side of [-1, 1]) {
    for (const offset of [-0.057, 0.042]) {
      p.hullDark.push(at(rot(taperedBox(x, 0.045, 0.048, 0.89), 0, side * 0.12, -side * 0.12), side * x * 0.59, -0.012, z + offset));
    }
    const bottom = siege ? -0.047 : -0.018;
    const half = siege ? 0.052 : 0.035;
    p.hull.push(at(armourBlock(half, half, half, z - 0.114, z + 0.091, 0.91, 0.51), side * x, bottom, 0));
    p.hullDark.push(at(armourBlock(half * 0.84, half * 0.81, half * 0.81, z + 0.088, z + 0.112, 0.92, 0.42), side * x, bottom, 0));
    for (const dx of [-1, 1]) for (const dy of siege ? [-1, 1] : [0]) {
      const cx = side * (x + dx * half * 0.33), cy = bottom + dy * half * 0.33;
      p.accent.push(at(zCylinder(0.011, 0.015, 0.032, 8, true), cx, cy, z + 0.114));
      p.windows.push(at(zCylinder(0.007, 0.008, 0.004, 6), cx, cy, z + 0.127));
    }
    for (const offset of [-0.093, -0.065, 0.048]) {
      p.accent.push(at(armourBlock(half * 1.06, half * 1.06, half * 1.06, z + offset, z + offset + 0.012, 0.995, 0.52), side * x, bottom, 0));
    }
    p.hullDark.push(at(taperedBox(half * 1.23, 0.02, 0.13, 0.73), side * x, bottom + half - 0.002, z - 0.014));
    for (let i = 0; i < 5; i++) p.hull.push(at(new THREE.BoxGeometry(half * 0.91, 0.014, 0.011), side * x, bottom + half + 0.006, z - 0.046 + 0.018 * i));
    if (siege) {
      p.hull.push(at(armourBlock(0.037, 0.037, 0.043, -0.28, 0.063, 0.65, 0.46), side * 0.077, 0.055, 0));
      p.accent.push(at(armourBlock(0.019, 0.011, 0.009, -0.265, -0.078, 0.72), side * 0.077, 0.091, 0));
      for (let i = 0; i < 5; i++) p.windows.push(at(new THREE.BoxGeometry(0.006, 0.005, 0.017), side * (0.114 - i * 0.0016), 0.063, -0.251 + 0.041 * i));
    }
  }
}

function styleBuilt(built: BuiltShip, style: Style): BuiltShip {
  const { group, lengthUnits: L } = built;
  paint(group, style);
  if (style.family === 'axiom') {
    // Preserve the finish when the template is cloned for inspection or battle.
    group.userData.atlasFamily = style.family;
    mantle(group, L, style.capital);
  } else {
    const p: Details = { hull: [], hullDark: [], accent: [], windows: [] };
    if (style.family === 'exile') exile(p, style.capital);
    else compact(p, style.capital);
    for (const name of Object.keys(p) as (keyof Details)[]) {
      if (!p[name].length) continue;
      const mesh = group.getObjectByName(name) as THREE.Mesh;
      mesh.geometry = merge([mesh.geometry, ...p[name].map(g => g.scale(L, L, L))]);
    }
  }
  // Scale the internals, leaving the public root at identity. The shipyard
  // adds glow sprites at already-scaled anchors underneath that same root.
  const lengthUnits = style.lengthM / 100;
  const scale = lengthUnits / new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3()).z;
  for (const child of group.children) {
    child.position.multiplyScalar(scale);
    if (child instanceof THREE.Mesh) child.geometry.scale(scale, scale, scale);
    else child.scale.multiplyScalar(scale);
  }
  group.updateMatrixWorld(true);
  return { ...built, lengthUnits, glowColor: style.engine,
    engineNodes: built.engineNodes.map(v => v.clone().multiplyScalar(scale)),
    muzzle: built.muzzle?.clone().multiplyScalar(scale) };
}

export const buildAxiomAncient = (): BuiltShip => styleBuilt(buildReaperCapital(),
  { hull: 0x8d9fa8, trim: 0xc5d0d5, engine: 0x66e0ee, lengthM: 4200, capital: true, family: 'axiom' });
export const buildAxiomWarden = (): BuiltShip => styleBuilt(buildReaperDestroyer(),
  { hull: 0x70828f, trim: 0xa9d1d5, engine: 0x70e9e0, lengthM: 280, capital: false, family: 'axiom' });
export const buildExileArk = (): BuiltShip => styleBuilt(buildPastCycleDreadnought(),
  { hull: 0x46546a, trim: 0xa095bb, engine: 0xb1a2ff, lengthM: 2600, capital: true, family: 'exile' });
export const buildExileRaider = (): BuiltShip => styleBuilt(buildPastCycleCruiser(),
  { hull: 0x526c78, trim: 0xb7aecf, engine: 0xaaa8ff, lengthM: 730, capital: false, family: 'exile' });
export const buildCompactSiege = (): BuiltShip => styleBuilt(buildLineDreadnought(8.88),
  { hull: 0x715643, trim: 0xbf8751, engine: 0xffa25e, lengthM: 1120, capital: true, family: 'compact' });
export const buildCompactGunship = (): BuiltShip => styleBuilt(buildLineCruiser(5.2),
  { hull: 0x645348, trim: 0xc29259, engine: 0xffb06c, lengthM: 260, capital: false, family: 'compact' });
