import { describe, expect, it } from 'vitest';
import { Mesh, Raycaster, Vector3 } from 'three';
import { createRefit } from '@/rendering/refit';
import { getShipTemplate } from '@/rendering/ships';

describe('Geth carapaces', () => {
  it.each([
    ['geth_dreadnought', 7036, 14308],
    ['geth_cruiser', 3144, 13136],
    ['geth_frigate', 1000, 11268],
  ] as const)('%s keeps its inspection lights on the shell and within the fleet budget', (id, baseBudget, refitBudget) => {
    const { group, lengthUnits: L } = getShipTemplate(id);
    const detail = createRefit(id);
    const cost = (children: typeof group.children) => children.reduce((count, mesh) => {
      if (!(mesh instanceof Mesh)) throw Error('Unbatched hull component');
      const g = mesh.geometry;
      return count + (g.index?.count ?? g.getAttribute('position').count) / 3;
    }, 0);
    expect(group.children).toHaveLength(5);
    expect(detail.children).toHaveLength(2);
    expect(cost(group.children)).toBeLessThanOrEqual(baseBudget);
    expect(cost(detail.children)).toBeLessThanOrEqual(refitBudget);

    // Probe the actual shell independently of the fitted plate generator.
    // The optical runs touch the top, side and underside, well ahead of
    // the exhaust rings. A horizontal row floating over the waist fails.
    const lights = detail.getObjectByName('refit-optics') as Mesh;
    const positions = lights.geometry.getAttribute('position');
    const probe = new Raycaster();
    probe.far = L * .002;
    group.updateMatrixWorld(true);
    const directions = [new Vector3(0, -1, 0), new Vector3(0, 1, 0), new Vector3(1, 0, 0), new Vector3(-1, 0, 0)];
    const spot = new Vector3();
    let samples = 0;
    for (let i = 0; i < positions.count; i += 24) {
      spot.fromBufferAttribute(positions, i);
      if (Math.abs(spot.z) > .275 * L) continue;
      const seated = directions.some((axis) => {
        probe.set(spot, axis);
        return probe.intersectObject(group).length > 0;
      });
      expect(seated, id + ' ' + spot.toArray().join(',')).toBe(true);
      samples++;
    }
    expect(samples).toBeGreaterThan(15);
  });
});
