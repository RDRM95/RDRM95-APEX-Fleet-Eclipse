import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildGethCruiser, buildGethDreadnought } from '@/rendering/ships/geth';
import { buildQuarianHeavy } from '@/rendering/ships/quarian';
import type { BuiltShip } from '@/rendering/ships/types';

/**
 * Geometry contracts cover the Geth carapaces and Quarian heavy cruiser,
 * including all simulation and effects attachment positions. The two Geth
 * capitals carry their widest plating at different longitudinal stations.
 */
const meshes = (ship: BuiltShip) => ship.group.children.filter((c): c is THREE.Mesh<THREE.BufferGeometry> => (c as THREE.Mesh).isMesh);
const points = (mesh: THREE.Mesh<THREE.BufferGeometry>) => (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry).getAttribute('position');
const part = (ship: BuiltShip, name: string) => points(ship.group.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry>);
const volume = (mesh: THREE.Mesh<THREE.BufferGeometry>): number => {
  const p = points(mesh), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let v = 0;
  for (let i = 0; i < p.count; i += 3) v += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2))) / 6;
  return v;
};
const round = (values: number[]) => values.map(v => +v.toFixed(4));

// Length, muzzle and engine nodes as measured on the box models; triangles before and after.
const EXPECTED = [
  { name: 'quarian heavy cruiser', build: buildQuarianHeavy, length: 8.2, muzzle: [0, 0.1, 4.264], engines: [[0.45, 0.25, -4.32], [-0.45, 0.25, -4.32], [0, -0.3, -4.32]], before: 720, after: 928 },
] as const;

describe('geth and quarian capital hulls', () => {
  it.each(EXPECTED)('the $name keeps its length, muzzle and engine nodes on a rounded hull with every surface outward', (expected) => {
    const ship = expected.build();
    expect(ship.lengthUnits).toBe(expected.length);
    expect(round(ship.muzzle!.toArray())).toEqual(expected.muzzle);
    expect(ship.engineNodes.map(p => round(p.toArray()))).toEqual(expected.engines);
    expect(meshes(ship).map(m => m.name).sort()).toEqual(['accent', 'engine', 'hull', 'hullDark', 'windows']);
    let triangles = 0;
    for (const mesh of meshes(ship)) {
      triangles += points(mesh).count / 3;
      expect(volume(mesh), mesh.name).toBeGreaterThan(0);
      expect(Array.from(points(mesh).array).every(Number.isFinite)).toBe(true);
    }
    expect(triangles).toBe(expected.after);
    expect(triangles).toBeLessThan(expected.before * 1.45);
    // A rounded body: the pale hull was 36 or 108 triangles of boxes and is now a body of revolution.
    expect(part(ship, 'hull').count / 3).toBeGreaterThan(200);
    // The main gun reaches the muzzle and stops there.
    const dark = part(ship, 'hullDark');
    let reach = -Infinity;
    for (let i = 0; i < dark.count; i++) if (Math.hypot(dark.getX(i), dark.getY(i) - expected.muzzle[1]) < 0.3) reach = Math.max(reach, dark.getZ(i));
    expect(reach).toBeCloseTo(expected.muzzle[2], 3);
  });

  it.each([
    { name: 'dreadnought', build: buildGethDreadnought, length: 11, ceiling: 9000 },
    { name: 'cruiser', build: buildGethCruiser, length: 5.2, ceiling: 3200 },
  ])('the geth $name is the humped carapace of the references: gun pod slung below the bow, wells in a flat tail', ({ build, length, ceiling }) => {
    const ship = build(), L = ship.lengthUnits;
    expect(L).toBe(length);
    expect(meshes(ship).map(m => m.name).sort()).toEqual(['accent', 'engine', 'hull', 'hullDark', 'windows']);
    let triangles = 0;
    for (const mesh of meshes(ship)) {
      triangles += points(mesh).count / 3;
      expect(volume(mesh), mesh.name).toBeGreaterThan(0);
      expect(Array.from(points(mesh).array).every(Number.isFinite)).toBe(true);
    }
    expect(triangles).toBeLessThan(ceiling);
    const box = new THREE.Box3().setFromObject(ship.group), size = box.getSize(new THREE.Vector3());
    expect(size.z).toBeCloseTo(L, 1);
    expect(size.x / L).toBeGreaterThan(0.24);
    expect(size.x / L).toBeLessThan(0.32);
    expect(size.y / L).toBeGreaterThan(0.15);
    expect(size.y / L).toBeLessThan(0.26);
    // Humped forward of amidships: the carapace is highest between a twentieth and a quarter of the length ahead
    // of the middle, and by the stern the back is far lower.
    const hull = part(ship, 'hull');
    let crest = -Infinity, crestZ = 0, sternTop = -Infinity, widest = 0;
    for (let i = 0; i < hull.count; i++) {
      const y = hull.getY(i), z = hull.getZ(i);
      if (Math.abs(hull.getX(i)) < L * 0.02 && y > crest) { crest = y; crestZ = z; }
      if (z < -L * 0.3) sternTop = Math.max(sternTop, y);
      widest = Math.max(widest, Math.abs(hull.getX(i)));
    }
    expect(crestZ / L).toBeGreaterThan(0.05);
    expect(crestZ / L).toBeLessThan(0.25);
    expect(crest - sternTop).toBeGreaterThan(L * 0.08);
    // No ring: nothing stands off the hull.
    const accent = new THREE.Box3().setFromBufferAttribute(part(ship, 'accent') as THREE.BufferAttribute);
    expect(accent.max.x).toBeLessThan(widest);
    expect(accent.max.y).toBeLessThan(crest + L * 0.03);
    // The gun: at the bow, below the centre line, its bore ending at the muzzle.
    const muzzle = ship.muzzle!;
    expect(muzzle.z / L).toBeGreaterThan(0.45);
    expect(muzzle.y / L).toBeLessThan(-0.05);
    const dark = part(ship, 'hullDark');
    let reach = -Infinity;
    for (let i = 0; i < dark.count; i++) if (Math.hypot(dark.getX(i), dark.getY(i) - muzzle.y) < L * 0.011) reach = Math.max(reach, dark.getZ(i));
    expect(reach).toBeCloseTo(muzzle.z, 3);
    // Three wells in the tail's back, each with a light at its centre, and three drives under the tail.
    const lit = part(ship, 'windows'), wells = new Set<string>();
    for (let i = 0; i < lit.count; i++) if (lit.getZ(i) < -L * 0.2) wells.add(`${Math.sign(Math.round(lit.getX(i) / (L * 0.02)))}:${Math.round(lit.getZ(i) / (L * 0.06))}`);
    expect(wells.size).toBe(3);
    expect(ship.engineNodes).toHaveLength(3);
    for (const node of ship.engineNodes) {
      expect(node.z / L).toBeLessThan(-0.3);
      expect(box.containsPoint(node)).toBe(true);
    }
  });

  it('the geth capitals share a beam but carry their widest plates at opposite ends', () => {
    const cruiser = buildGethCruiser(), dreadnought = buildGethDreadnought();
    const size = (ship: BuiltShip) => new THREE.Box3().setFromObject(ship.group).getSize(new THREE.Vector3()).divideScalar(ship.lengthUnits);
    expect(size(cruiser).x).toBeCloseTo(size(dreadnought).x, 2);
    expect(size(cruiser).y).toBeCloseTo(size(dreadnought).y, 1);
    // Compare the fitted pale shell forward and aft, without relying on
    // material colour, polygon count or how the camera happens to turn.
    const shoulder = (ship: BuiltShip, forward: boolean) => {
      const p = part(ship, 'hull');
      let half = 0;
      for (let i = 0; i < p.count; i++) {
        const z = ((forward ? 1 : -1) * p.getZ(i)) / ship.lengthUnits;
        if (z > 0.1 && z < 0.28) half = Math.max(half, Math.abs(p.getX(i)) / ship.lengthUnits);
      }
      return half;
    };
    expect(shoulder(cruiser, false)).toBeGreaterThan(shoulder(cruiser, true) + 0.018);
    expect(shoulder(dreadnought, true)).toBeGreaterThan(shoulder(dreadnought, false) + 0.018);
    const count = (ship: BuiltShip) => meshes(ship).reduce((n, m) => n + points(m).count / 3, 0);
    expect(count(cruiser)).toBeLessThan(count(dreadnought) * 0.65);
    const colour = (ship: BuiltShip) => ((ship.group.getObjectByName('hull') as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHSL({ h: 0, s: 0, l: 0 }).l;
    expect(colour(cruiser)).toBeGreaterThan(colour(dreadnought) + 0.2);
  });

  it('the quarian heavy cruiser keeps its bolted-on modules and carries stub wings', () => {
    const ship = buildQuarianHeavy();
    // Ten modules, each a dark box with a lit strip (twelve triangles apiece), plus the bridge's one lit band.
    expect(part(ship, 'windows').count / 36).toBe(11);
    const hull = new THREE.Box3().setFromBufferAttribute(part(ship, 'hull') as THREE.BufferAttribute);
    expect(hull.max.x).toBeCloseTo(1.6, 2);
    expect(hull.max.x - hull.min.x).toBeGreaterThan(3);
  });
});
