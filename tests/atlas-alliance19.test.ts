import { Mesh, Raycaster, Triangle, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { getShipTemplate } from '@/rendering/ships';
import { RefitKit } from '@/rendering/refit/kit';
import { navalFinish } from '@/rendering/refit/naval';

describe('Systems Alliance line ships', () => {
  it.each([
    ['alliance_frigate', 4],
    ['alliance_cruiser', 2],
    ['alliance_dreadnought', 4],
  ] as const)('%s exposes all drive apertures from astern', (id, count) => {
    const ship = getShipTemplate(id);
    expect(ship.engineNodes).toHaveLength(count);
    for (const node of ship.engineNodes) {
      const ray = new Raycaster(node.clone().add(new Vector3(0, 0, -1)), new Vector3(0, 0, 1));
      expect(ray.intersectObject(ship.group, true)[0]?.object.name).toBe('engine');
    }
  });

  it('keeps frigate trim within 25 cm of the actual plating', () => {
    const id = 'alliance_frigate';
    const ship = getShipTemplate(id);
    const kit = new RefitKit();
    navalFinish(id, ship, kit);
    const plates: Triangle[] = [];
    for (const mesh of ship.group.children) {
      if (!(mesh instanceof Mesh) || !['hull', 'hullDark'].includes(mesh.name)) continue;
      const p = mesh.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 3) {
        plates.push(new Triangle().setFromAttributeAndIndices(p, i, i + 1, i + 2));
      }
    }
    const point = new Vector3();
    const nearest = new Vector3();
    const trim = kit.build();
    expect(trim.children.length).toBeGreaterThan(0);
    for (const mesh of trim.children) {
      if (!(mesh instanceof Mesh)) continue;
      const p = mesh.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        point.fromBufferAttribute(p, i);
        if (!plates.some(t => t.closestPointToPoint(point, nearest).distanceToSquared(point) <= 0.0025 ** 2)) {
          throw new Error(`Detached ${mesh.name} trim at ${point.toArray()}`);
        }
      }
    }
  });
});
