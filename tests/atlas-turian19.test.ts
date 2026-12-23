import * as THREE from 'three';
import { expect, it } from 'vitest';
import { buildTurianCruiser, buildTurianDreadnought, buildTurianImperator, buildTurianPraetor } from '@/rendering/ships/turian';

const line = [
  ['cruiser', buildTurianCruiser, 1344],
  ['dreadnought', buildTurianDreadnought, 2648],
  ['Imperator', buildTurianImperator, 4296],
  ['Praetor', buildTurianPraetor, 3640],
] as const;

for (const [name, build, limit] of line) {
  it(`keeps the Turian ${name}'s casings outward facing and its red flash inside the wing`, () => {
    const { group, engineNodes, lengthUnits: L } = build();
    expect(group.children).toHaveLength(5);
    const mesh = (layer: string) => group.getObjectByName(layer) as THREE.Mesh<THREE.BufferGeometry>;
    const count = group.children.reduce((n, c) => {
      const g = (c as THREE.Mesh<THREE.BufferGeometry>).geometry;
      return n + (g.index?.count ?? g.attributes.position.count) / 3;
    }, 0);
    expect(count).toBeLessThanOrEqual(limit);

    // Look straight down the Y axis just forward of each drive collar. An
    // inside-out tube only intersects the far wall from this perspective.
    for (const node of engineNodes) {
      const ray = new THREE.Raycaster(new THREE.Vector3(node.x, node.y + .04 * L, -.44 * L), new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObject(mesh('hullDark'))[0];
      expect(hit?.point.y).toBeGreaterThan(node.y);
    }

    // Cast from every end of the low red stripe. The old mark overshot
    // the receding trailing edge, leaving a thin red blade in empty space.
    const p = mesh('accent').geometry.attributes.position;
    let tips = 0;
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getX(i)) < L * .20 || p.getY(i) > -.06 * L) continue;
      const ray = new THREE.Raycaster(new THREE.Vector3(p.getX(i), 0, p.getZ(i)), new THREE.Vector3(0, -1, 0));
      const surface = ray.intersectObject(mesh('hull'))[0];
      expect(surface).toBeDefined();
      expect(Math.abs(surface.point.y - p.getY(i))).toBeLessThan(.01 * L);
      tips++;
    }
    expect(tips).toBeGreaterThan(0);
  });
}
