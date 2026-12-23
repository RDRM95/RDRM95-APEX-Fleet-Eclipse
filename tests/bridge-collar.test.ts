import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { bridgeSpec } from '@/rendering/interior/bridgeSpec';
import { cabinSunlight, InteriorView } from '@/rendering/interior/interiorView';
import { screenUv } from '@/rendering/interior/instruments';

describe('curved bridge canopy', () => {
  it('admits sunlight through all three panes and shades the room behind the plating', () => {
    for (const role of ['frigate', 'cruiser', 'dreadnought']) {
      const spec = bridgeSpec(role, 'alliance');
      const light = (x: number, y: number, z: number) => cabinSunlight(spec, new THREE.Vector3(x, y, z).normalize());
      expect(light(0, 0, -1)).toBe(1);
      for (const s of [-1, 1]) {
        expect(light(s * spec.noseHalfWidth, 0, -spec.nose)).toBe(1);
        expect(light(s * (spec.halfWidth + spec.noseHalfWidth) / 2, 0, -(spec.nose + spec.shoulder) / 2)).toBe(1);
        expect(light(s, 0, 0)).toBe(0);
      }
      expect(light(0, spec.brow, -spec.nose)).toBeCloseTo(0.5, 6);
      expect(light(0, spec.sill, -spec.nose)).toBeCloseTo(0.5, 6);
      for (const elevation of [-1, 1]) expect(light(0, elevation, -1)).toBe(0);
      expect(light(0, 0, 1)).toBe(0);
    }
  });

  it('keeps the suspended readouts clear of the curved collar, mount and backing', () => {
    const view = new InteriorView();
    try {
      const eye = new THREE.Vector3(), ray = new THREE.Raycaster();
      const readouts = [screenUv('power'), screenUv('comms')];
      for (const faction of ['alliance', 'turian', 'asari', 'salarian', 'quarian', 'geth', 'cerberus', 'imperium'] as const) {
        for (const role of ['frigate', 'cruiser', 'dreadnought'] as const) {
          view.show({ faction, role });
          const { group } = view.bridge!;
          group.updateMatrixWorld(true);
          const hull = group.getObjectByName('structure') as THREE.Mesh;
          (hull.material as THREE.Material).side = THREE.DoubleSide;
          const glass = (group.getObjectByName('holograms') as THREE.Mesh).geometry;
          const pos = glass.getAttribute('position'), uv = glass.getAttribute('uv');
          const corners = [];
          for (let i = 0; i < uv.count; i++) {
            // Exclude the lower copies at the watch stations.
            if (pos.getY(i) < 0.4) continue;
            const u = uv.getX(i), v = uv.getY(i);
            if (readouts.some(([x, y, r, t]) => u >= x && u <= r && v >= y && v <= t)) {
              corners.push(new THREE.Vector3().fromBufferAttribute(pos, i));
            }
          }
          expect(corners).toHaveLength(8);
          for (const start of [0, 4]) for (const u of [0.02, 0.5, 0.98]) for (const v of [0.02, 0.5, 0.98]) {
            const a = corners[start].clone().lerp(corners[start + 1], u);
            const b = corners[start + 2].clone().lerp(corners[start + 3], u);
            const p = a.lerp(b, v);
            ray.far = p.length() - 1e-5;
            ray.set(eye, p.normalize());
            expect(ray.intersectObject(hull, false), [role, faction, start, u, v].join(' ')).toHaveLength(0);
          }
        }
      }
    } finally {
      view.dispose();
    }
  });
});
