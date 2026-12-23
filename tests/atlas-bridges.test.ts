import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CROSSOVER_FACTION_IDS, MASS_EFFECT_FACTION_IDS, SANDBOX_FACTION_IDS } from '@/data/types';
import { cockpitStyle } from '@/rendering/cockpit';
import { bridgeSpec, windowBand } from '@/rendering/interior/bridgeSpec';
import { InteriorView } from '@/rendering/interior/interiorView';

const navies = [...MASS_EFFECT_FACTION_IDS, ...CROSSOVER_FACTION_IDS, ...SANDBOX_FACTION_IDS]
  .filter((id) => cockpitStyle('cruiser', id) === 'bridge');

describe('warship bridge sightlines and refits', () => {
  it('keeps the correct room when switching between ships, including shared equipment families', () => {
    const view = new InteriorView();
    try {
      view.show({ faction: 'alliance', role: 'cruiser' });
      const first = view.bridge!;
      view.show({ faction: 'unsc', role: 'cruiser' });
      expect(view.bridge).not.toBe(first);
      view.show({ faction: 'alliance', role: 'cruiser' });
      expect(view.bridge).toBe(first);
      let disposed = 0;
      for (const mesh of first.group.children) {
        (mesh as THREE.Mesh).geometry.addEventListener('dispose', () => { disposed++; });
      }
      const names = new Set<string>();
      for (const faction of navies) {
        view.show({ faction, role: 'cruiser' });
        const { spec, group } = view.bridge!;
        expect(spec.faction).toBe(faction);
        names.add(spec.navy);
        expect(group.children).toHaveLength(7);
        expect(group.parent).toBe(view.scene);
        if (faction !== 'alliance') expect(first.group.parent).toBeNull();
      }
      expect(names.size).toBe(navies.length);
      expect(disposed).toBe(7);
      view.show({ faction: 'alliance', role: 'cruiser' });
      expect(view.bridge).not.toBe(first);
      expect(view.bridge?.spec.navy).toBe(first.spec.navy);
    } finally {
      view.dispose();
    }
  });

  // Exercise one of every type of gantry and console, including the largest
  // version of the curved fitting. All three deck lengths move the rail.
  for (const faction of ['alliance', 'turian', 'covenant', 'salarian', 'quarian', 'geth', 'cerberus', 'imperium'] as const) {
    it(`keeps both ${faction} panels visible and clear of the rail`, () => {
      const view = new InteriorView();
      const ray = new THREE.Raycaster(), eye = new THREE.Vector3();
      const extent = Math.tan(THREE.MathUtils.degToRad(66 / 2));
      try {
        for (const role of ['frigate', 'cruiser', 'dreadnought'] as const) {
          view.show({ faction, role });
          const { group, spec } = view.bridge!;
          group.updateMatrixWorld(true);
          const structure = group.getObjectByName('structure') as THREE.Mesh;
          (structure.material as THREE.Material).side = THREE.DoubleSide;
          const screens = group.getObjectByName('screens') as THREE.Mesh;
          const vertices = screens.geometry.getAttribute('position');
          expect(vertices.count).toBe(8);
          let triangles = 0;
          for (const mesh of group.children) triangles += (mesh as THREE.Mesh).geometry.index!.count / 3;
          expect(triangles).toBeLessThan(10_000);
          const band = windowBand(spec, 66);
          expect(band.brow - band.sill).toBeGreaterThan(0.59);

          // A clear centre alone misses a rail through the bottom corner.
          // Sample corners, edges and the face, against the actual triangles.
          for (const base of [0, 4]) {
            const vertex = (i: number) => new THREE.Vector3().fromBufferAttribute(vertices, base + i);
            for (const u of [0, 0.25, 0.5, 0.75, 1]) for (const v of [0, 0.25, 0.5, 0.75, 1]) {
              const point = vertex(0).lerp(vertex(1), u).lerp(vertex(2).lerp(vertex(3), u), v);
              const tangent = -1 / point.z;
              expect(Math.abs(point.x) * tangent).toBeLessThan(extent * (4 / 3));
              expect(Math.abs(point.y) * tangent).toBeLessThan(extent);
              ray.far = point.length();
              ray.set(eye, point.normalize());
              expect(ray.intersectObject(structure, false), `${role}, screen ${base / 4} at ${u},${v}`).toHaveLength(0);
            }
          }
        }
      } finally {
        view.dispose();
      }
    });
  }

  it('keeps every founding navy structurally distinct with no dependence on colour', () => {
    const styles = MASS_EFFECT_FACTION_IDS.filter((id) => id !== 'reaper').map((id) => bridgeSpec('cruiser', id).frame.style);
    expect(new Set(styles).size).toBe(styles.length);
  });
});
