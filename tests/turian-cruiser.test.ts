import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildTurianCruiser, buildTurianDreadnought, buildTurianImperator } from '@/rendering/ships/turian';
import { PALETTES } from '@/rendering/materials';

/**
 * The turian cruiser was a tapered box with a pincer bow, a diamond wing and a dorsal fin. On 4 Dec 2026 it was
 * rebuilt from the one picture of it in the owner's reference atlas: a long beam whose forward half is two rails,
 * the lower the longer; great wings swept back and hanging low with a red flash; a lesser raised pair; canted fins;
 * drive tubes.
 */
const layer = (name: string) => {
  const ship = buildTurianCruiser(), L = ship.lengthUnits;
  const p = (ship.group.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry>).geometry.getAttribute('position');
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < p.count; i++) points.push(new THREE.Vector3().fromBufferAttribute(p, i).divideScalar(L));
  return points;
};

describe('the turian line, scaled up from the cruiser', () => {
  const size = (ship: ReturnType<typeof buildTurianCruiser>) => new THREE.Box3().setFromObject(ship.group).getSize(new THREE.Vector3()).divideScalar(ship.lengthUnits);
  const hullOf = (ship: ReturnType<typeof buildTurianCruiser>) => {
    const p = (ship.group.getObjectByName('hull') as THREE.Mesh<THREE.BufferGeometry>).geometry.getAttribute('position'), out: THREE.Vector3[] = [];
    for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).divideScalar(ship.lengthUnits));
    return out;
  };

  it.each([
    { name: 'dreadnought', build: buildTurianDreadnought, length: 9.5, drives: 3 },
    { name: 'Imperator', build: buildTurianImperator, length: 44, drives: 5 },
  ])('the $name is the cruiser\'s design at its own length, with more of everything', ({ build, length, drives }) => {
    const ship = build(), cruiser = buildTurianCruiser();
    expect(ship.lengthUnits).toBe(length);
    expect(ship.engineNodes).toHaveLength(drives);
    for (const node of ship.engineNodes) expect(node.z / length).toBeLessThan(-0.45);
    expect(ship.muzzle!.z / length).toBeGreaterThan(0.45);
    // The same plan: a long beam forward, the great wings aft, the lower bow rail the longer.
    const hull = hullOf(ship);
    const half = (from: number, to: number) => Math.max(...hull.filter(v => v.z >= from && v.z < to).map(v => Math.abs(v.x)));
    expect(half(0.2, 0.5)).toBeLessThan(0.04);
    expect(half(-0.4, -0.25)).toBeGreaterThan(0.2);
    expect(size(ship).x).toBeCloseTo(size(cruiser).x, 1);
    // A dorsal fin the cruiser does not have, a finer grain of ports, and more faces.
    expect(size(ship).y).toBeGreaterThan(size(cruiser).y * 1.15);
    const count = (s: typeof ship, name: string) => (s.group.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry>).geometry.getAttribute('position').count;
    expect(count(ship, 'windows')).toBeGreaterThan(count(cruiser, 'windows') * 2);
    for (const mesh of ship.group.children as THREE.Mesh<THREE.BufferGeometry>[]) expect(mesh.geometry.getAttribute('position').count).toBeLessThan(10000);
    expect(ship.group.children).toHaveLength(5);
  });

  it('the Imperator is the tallest for its length and carries siege rails and turrets', () => {
    const imperator = buildTurianImperator(), dreadnought = buildTurianDreadnought();
    expect(size(imperator).y).toBeGreaterThan(size(dreadnought).y * 1.4);
    // Lit collars on the rails: accent well forward on the centre line, which the dreadnought does not have.
    const forward = (ship: typeof imperator) => {
      const p = (ship.group.getObjectByName('accent') as THREE.Mesh<THREE.BufferGeometry>).geometry.getAttribute('position');
      let far = -Infinity;
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) / ship.lengthUnits < 0.03) far = Math.max(far, p.getZ(i) / ship.lengthUnits);
      return far;
    };
    expect(forward(imperator)).toBeGreaterThan(0.45);
    expect(forward(dreadnought)).toBeLessThan(0.2);
  });
});

describe('turian cruiser', () => {
  it('keeps its length in five merged meshes, with the gun between its bow rails and two drives aft', () => {
    const ship = buildTurianCruiser(), L = ship.lengthUnits;
    expect(L).toBe(5.6);
    const meshes = ship.group.children.filter((c): c is THREE.Mesh<THREE.BufferGeometry> => (c as THREE.Mesh).isMesh);
    expect(meshes.map(m => m.name).sort()).toEqual(['accent', 'engine', 'hull', 'hullDark', 'windows']);
    let triangles = 0;
    for (const mesh of meshes) {
      const g = mesh.geometry;
      triangles += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
      expect(Array.from(g.getAttribute('position').array).every(Number.isFinite)).toBe(true);
    }
    expect(triangles).toBeLessThan(1400);
    const size = new THREE.Box3().setFromObject(ship.group).getSize(new THREE.Vector3());
    expect(size.z).toBeCloseTo(L, 1);
    expect(ship.muzzle!.z / L).toBeGreaterThan(0.45);
    expect(Math.abs(ship.muzzle!.x)).toBe(0);
    expect(ship.engineNodes).toHaveLength(2);
    for (const node of ship.engineNodes) expect(node.z / L).toBeLessThan(-0.45);
    expect(ship.engineNodes[0].x).toBeCloseTo(-ship.engineNodes[1].x, 6);
  });

  it('is a long beam forward and a cluster of blades aft', () => {
    const hull = layer('hull');
    const half = (from: number, to: number) => Math.max(...hull.filter(v => v.z >= from && v.z < to).map(v => Math.abs(v.x)));
    expect(half(0.2, 0.5)).toBeLessThan(0.03);
    expect(half(-0.4, -0.25)).toBeGreaterThan(0.2);
    // Two rails at the bow, one above the other, the lower the longer.
    const upper = Math.max(...hull.filter(v => v.y > 0.004 && Math.abs(v.x) < 0.03).map(v => v.z));
    const lower = Math.max(...hull.filter(v => v.y < -0.012 && Math.abs(v.x) < 0.03).map(v => v.z));
    expect(lower).toBeCloseTo(0.5, 2);
    expect(upper).toBeLessThan(lower - 0.06);
    expect(upper).toBeGreaterThan(0.38);
    // The great wings hang low at their tips; the lesser pair and the fins stand above the hull.
    const tip = hull.reduce((a, b) => (Math.abs(b.x) > Math.abs(a.x) ? b : a));
    expect(tip.y).toBeLessThan(-0.06);
    expect(tip.z).toBeLessThan(-0.25);
    expect(Math.max(...hull.filter(v => v.z < -0.2).map(v => v.y))).toBeGreaterThan(0.08);
  });

  it('carries a red flash on its wings and is otherwise in the fleet\'s own materials', () => {
    const flash = layer('accent');
    expect(Math.max(...flash.map(v => Math.abs(v.x)))).toBeGreaterThan(0.2);
    expect(Math.min(...flash.map(v => Math.abs(v.x)))).toBeGreaterThan(0.08);
    const { h, s } = PALETTES.turian_cruiser.accent.color.getHSL({ h: 0, s: 0, l: 0 });
    expect(h < 0.05 || h > 0.95).toBe(true);
    expect(s).toBeGreaterThan(0.5);
    // Same hull, structure, drive and port materials as the dreadnought: one batch for the fleet.
    const cruiser = buildTurianCruiser(), dreadnought = buildTurianDreadnought();
    for (const name of ['hull', 'hullDark', 'engine', 'windows']) {
      expect((cruiser.group.getObjectByName(name) as THREE.Mesh).material).toBe((dreadnought.group.getObjectByName(name) as THREE.Mesh).material);
    }
  });
});
