import { Box3, Mesh, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { EMPIRE_BUILDERS } from '@/rendering/ships/empire';

describe('expeditionary ships', () => {
  it.each([
    ['empire_meridian', 18.5, 7],
    ['empire_palisade', 7.1, 5],
    ['empire_sabre', 3.2, 3],
  ] as const)('%s has five merged layers and visible, correctly scaled anchors', (id, length, drives) => {
    const ship = EMPIRE_BUILDERS[id]();
    const box = new Box3().setFromObject(ship.group);
    expect(box.max.z).toBeCloseTo(length / 2, 5);
    expect(box.min.z).toBeCloseTo(-length / 2, 5);
    expect(ship.lengthUnits).toEqual(length);
    expect(ship.group.children.map(m => m.name)).toEqual(['hull', 'hullDark', 'accent', 'engine', 'windows']);
    let triangles = 0;
    for (const part of ship.group.children as Mesh[]) {
      const g = part.geometry;
      triangles += (g.index?.count ?? g.attributes.position.count) / 3;
      for (const key of ['position', 'normal']) expect(g.attributes[key].array.every(Number.isFinite)).toBe(true);
    }
    expect(triangles).toBeLessThanOrEqual(6000);
    expect(ship.engineNodes).toHaveLength(drives);
    expect(ship.glowScales).toHaveLength(drives);

    // A marker can be inside the model's bounds and still be buried in a
    // fairing. Probe from outside the entire ship, looking along each axis.
    const face = (node: Vector3, direction: number, name: string) => {
      const axis = new Vector3(0, 0, direction);
      const ray = new Raycaster(node.clone().addScaledVector(axis, -length), axis);
      const hit = ray.intersectObject(ship.group)[0];
      expect(hit.object.name).toBe(name);
      expect(hit.point.distanceTo(node)).toBeLessThan(1e-5);
    };
    for (const node of ship.engineNodes) face(node, 1, 'engine');
    face(ship.muzzle!, -1, 'windows');
  });

  it('keeps the cruiser bow channel open and the frigate stern split', () => {
    const deckAt = (id: string, x: number, z: number) => {
      const ship = EMPIRE_BUILDERS[id]();
      const ray = new Raycaster(new Vector3(x, 1, z).multiplyScalar(ship.lengthUnits), new Vector3(0, -1, 0));
      return ray.intersectObject(ship.group).length > 0;
    };
    expect(deckAt('empire_palisade', 0, 0.39)).toBe(false);
    expect(deckAt('empire_palisade', 0.095, 0.39)).toBe(true);
    expect(deckAt('empire_sabre', 0, -0.44)).toBe(false);
    expect(deckAt('empire_sabre', -0.1, -0.44)).toBe(true);
    expect(deckAt('empire_meridian', -0.265, -0.32)).toBe(true);
  });
});
