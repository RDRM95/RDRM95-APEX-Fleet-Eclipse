import { describe, expect, it } from 'vitest';
import { Box3, Mesh, Vector3 } from 'three';
import { SUPER_EARTH_BUILDERS } from '@/rendering/ships/superEarth';

describe('Super Earth expedition hulls', () => {
  it.each([
    ['se_bastion', 930, 4],
    ['se_vanguard', 380, 4],
    ['se_picket', 185, 3],
  ] as const)('%s keeps its dimensions, marker placement and fleet batching', (id, metres, drives) => {
    const ship = SUPER_EARTH_BUILDERS[id]();
    const box = new Box3().setFromObject(ship.group);
    const size = box.getSize(new Vector3());
    expect(ship.lengthUnits * 100).toBeCloseTo(metres, 5);
    expect(size.z).toBeCloseTo(ship.lengthUnits, 5);
    expect(box.getCenter(new Vector3()).length()).toBeLessThan(1e-5);
    expect(ship.muzzle!.z).toBeCloseTo(box.max.z, 5);
    expect(ship.group.children.map((o) => o.name).sort()).toEqual([
      'accent',
      'engine',
      'hull',
      'hullDark',
      'windows',
    ]);
    let triangles = 0;
    const normal = new Vector3();
    for (const mesh of ship.group.children as Mesh[]) {
      const { position, color, normal: normals } = mesh.geometry.attributes;
      if (color) expect(color.count).toBe(position.count);
      triangles += position.count / 3;
      let maxError = 0;
      for (let i = 0; i < normals.count; i++) {
        maxError = Math.max(maxError, Math.abs(normal.fromBufferAttribute(normals, i).length() - 1));
      }
      expect(maxError).toBeLessThan(0.001);
    }
    expect(triangles).toBeGreaterThan(2000);
    expect(triangles).toBeLessThan(6000);
    expect(ship.engineNodes).toHaveLength(drives);
    expect(ship.glowScales).toHaveLength(drives);
    const discs = (ship.group.getObjectByName('engine') as Mesh).geometry.attributes.position;
    const point = new Vector3();
    for (const engine of ship.engineNodes) {
      expect(engine.z).toBeLessThan(-0.4 * size.z);
      let nearest = Infinity;
      for (let i = 0; i < discs.count; i++)
        nearest = Math.min(nearest, point.fromBufferAttribute(discs, i).distanceTo(engine));
      expect(nearest).toBeLessThan(1e-5);
    }
  });
});
