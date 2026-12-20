import { describe, expect, it } from 'vitest';
import { Mesh, PerspectiveCamera, Vector3, type Group } from 'three';
import { makeCollectorBase } from '@/rendering/orbit/collectorBase';

function clear(base: Group) {
  for (const child of base.children) if (child instanceof Mesh) {
    child.geometry.dispose();
    child.material.dispose();
  }
}

describe('Collector Base scenery', () => {
  it.each([
    ['low', 25000], ['medium', 42000], ['high', 65000], ['ultra', 82000],
  ] as const)('keeps the %s landscape batched outside the combat volume', (quality, budget) => {
    const base = makeCollectorBase(quality);
    try {
      expect(base.children.map(c => c.name)).toEqual([
        'collector-basalt', 'collector-hive', 'collector-cells', 'collector-lamp-spill',
      ]);
      const direction = base.position.clone().normalize();
      const point = new Vector3();
      let nearestPlane = Infinity, triangles = 0;
      base.updateMatrixWorld();
      for (const mesh of base.children as Mesh[]) {
        const geom = mesh.geometry;
        const position = geom.getAttribute('position');
        expect(position.count).toBeGreaterThan(0);
        expect(position.count % 3).toBe(0);
        triangles += position.count / 3;
        for (const attribute of Object.values(geom.attributes)) {
          expect(attribute.count).toBe(position.count);
          expect(attribute.array.every(Number.isFinite)).toBe(true);
        }
        // One shared half-space test covers triangle interiors as well as vertices.
        for (let i=0; i<position.count; i++) {
          point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
          nearestPlane = Math.min(nearestPlane, point.dot(direction));
        }
      }
      expect(nearestPlane).toBeGreaterThan(660);
      expect(triangles).toBeLessThan(budget);
    } finally { clear(base); }
  });

  it('frames the hatchery left of the fleet in the tactical entry view', () => {
    const base = makeCollectorBase('low');
    try {
      const camera = new PerspectiveCamera(50, 16/9, 1, 600000);
      const target = new Vector3(0, 0, -240);
      camera.position.set(-.516, .408, -.754).multiplyScalar(440).add(target);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      const focalPoint = base.localToWorld(new Vector3(4, 21, 150)).project(camera);
      expect(focalPoint.x).toBeGreaterThan(-.5);
      expect(focalPoint.x).toBeLessThan(-.08);
      expect(Math.abs(focalPoint.y)).toBeLessThan(.5);
      expect(Math.abs(focalPoint.z)).toBeLessThan(1);
    } finally { clear(base); }
  });
});
