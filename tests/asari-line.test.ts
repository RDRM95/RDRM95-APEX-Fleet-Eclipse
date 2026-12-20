import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildAsariCruiser, buildAsariDreadnought, buildDestinyAscension } from '@/rendering/ships/asari';
import { fitToLength } from '@/rendering/ships';
import type { BuiltShip } from '@/rendering/ships/types';

/**
 * The asari cruiser and dreadnought were lathe-turned spindles with fins. The owner's comparison sheet (a fan's,
 * the only picture) draws them as lens hulls with tall swept blades, the Destiny Ascension's family. On 5 Dec 2026
 * they were rebuilt as a lens hull carrying the Destiny Ascension's own swept surface at smaller scale.
 */
const extent = (ship: BuiltShip) => {
  const box = new THREE.Box3().setFromObject(ship.group), L = ship.lengthUnits;
  return { width: (box.max.x - box.min.x) / L, up: box.max.y / L, down: -box.min.y / L, length: (box.max.z - box.min.z) / L };
};

describe('the asari line', () => {
  it.each([
    { name: 'cruiser', build: buildAsariCruiser, length: 5 },
    { name: 'dreadnought', build: buildAsariDreadnought, length: 9 },
  ])('the $name is a lens hull with swept surfaces, in five merged meshes, one drive and a gun under the bow', ({ build, length }) => {
    const ship = fitToLength(build());
    expect(ship.lengthUnits).toBe(length);
    expect(extent(ship).length).toBeCloseTo(1, 2);
    const meshes = ship.group.children.filter((c): c is THREE.Mesh<THREE.BufferGeometry> => (c as THREE.Mesh).isMesh);
    expect(meshes.map(m => m.name).sort()).toEqual(['accent', 'engine', 'hull', 'hullDark', 'windows']);
    let triangles = 0;
    for (const mesh of meshes) {
      const g = mesh.geometry;
      triangles += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
      expect(Array.from(g.getAttribute('position').array).every(Number.isFinite)).toBe(true);
    }
    expect(triangles).toBeLessThan(3600);
    expect(ship.engineNodes).toHaveLength(1);
    expect(ship.engineNodes[0].z / length).toBeLessThan(-0.45);
    expect(ship.muzzle!.z / length).toBeGreaterThan(0.45);
    expect(ship.muzzle!.y).toBeLessThan(0);
    // A lens: the pale hull on the centre line is several times broader than it is deep amidships.
    const hull = (ship.group.getObjectByName('hull') as THREE.Mesh<THREE.BufferGeometry>).geometry.getAttribute('position');
    let half = 0, top = 0;
    for (let i = 0; i < hull.count; i++) {
      const z = hull.getZ(i) / length;
      if (Math.abs(z + 0.16) > 0.02) continue;
      if (Math.abs(hull.getY(i)) / length < 0.02) half = Math.max(half, Math.abs(hull.getX(i)) / length);
      // Beside the centre line, clear of the blade that stands on it.
      const x = Math.abs(hull.getX(i)) / length;
      if (x > 0.02 && x < 0.045) top = Math.max(top, hull.getY(i) / length);
    }
    expect(half).toBeGreaterThan(0.1);
    expect(top).toBeLessThan(0.07);
  });

  it('the cruiser hangs its great blade below; the dreadnought is a cross, as the Destiny Ascension is', () => {
    const cruiser = extent(fitToLength(buildAsariCruiser())), dreadnought = extent(fitToLength(buildAsariDreadnought())), ascension = extent(fitToLength(buildDestinyAscension()));
    expect(cruiser.down).toBeGreaterThan(0.2);
    expect(cruiser.up).toBeLessThan(cruiser.down * 0.55);
    expect(dreadnought.up).toBeGreaterThan(0.22);
    expect(dreadnought.down).toBeGreaterThan(0.17);
    expect(dreadnought.width).toBeGreaterThan(cruiser.width * 1.2);
    // The family's order: the Destiny Ascension's surfaces are the greatest for its length.
    expect(ascension.width).toBeGreaterThan(dreadnought.width);
    expect(dreadnought.up + dreadnought.down).toBeGreaterThan(cruiser.up + cruiser.down);
  });
});
