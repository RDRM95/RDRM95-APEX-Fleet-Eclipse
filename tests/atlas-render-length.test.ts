import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { SHIP_CLASSES } from '@/data/ships';
import { WEAPONS } from '@/data/weapons';
import { InstancedFleet } from '@/rendering/instancedFleet';
import { instantiateShip, MODELLED_CLASS_IDS } from '@/rendering/ships';
import { weaponBeamOrigin } from '@/rendering/weaponFlash';
import type { ShipState, WeaponState } from '@/simulation/types';

// Box3 includes orphaned vertices after triangle collapse. Follow the indices
// that actually reach the GPU, in the ship's fore/aft direction.
function span(parts: Iterable<T.Mesh>) {
  let aft = Infinity, fore = -Infinity;
  const v = new T.Vector3();
  for (const mesh of parts) {
    const g = mesh.geometry, p = g.getAttribute('position');
    for (let i = 0; i < (g.index?.count ?? p.count); ++i) {
      v.fromBufferAttribute(p, g.index?.getX(i) ?? i).applyMatrix4(mesh.matrixWorld);
      aft = Math.min(aft, v.z);
      fore = Math.max(fore, v.z);
    }
  }
  return { aft, fore, length: fore - aft };
}

describe('Rendered catalogue lengths', () => {
  it.each(MODELLED_CLASS_IDS)('%s keeps both ends through batching and fleet simplification', classId => {
    const cls = SHIP_CLASSES[classId], built = instantiateShip(classId);
    const enlarged = cls.role === 'fighter' && classId !== 'reaper_oculus';
    expect(built.lengthUnits * 100).toBeCloseTo(cls.lengthM.value * (enlarged ? 2 : 1), 4);
    built.group.updateMatrixWorld(true);
    const meshes: T.Mesh[] = [];
    built.group.traverseVisible(node => { if (node instanceof T.Mesh) meshes.push(node); });
    const near = span(meshes);
    expect(Math.abs(near.length / built.lengthUnits - 1)).toBeLessThanOrEqual(enlarged ? .04 : .005001);

    const pos = { x: 0, y: 0, z: 0 }, heading = { x: 0, y: 0, z: 1 };
    const ship = { id: classId, classId, faction: cls.faction, role: cls.role, alive: true, escaped: false,
      pos, prevPos: pos, heading, prevHeading: heading } as ShipState;
    const fleet = new InstancedFleet();
    try {
      fleet.begin([ship, ship]);
      fleet.add(ship, 1, 'full');
      fleet.add(ship, 1, 'reduced', true);
      fleet.end();
      const drawn = fleet.group.children.filter((o): o is T.InstancedMesh => o instanceof T.InstancedMesh && o.visible);
      const compact = drawn.filter(o => o.name.startsWith('fleet-range-'));
      expect(compact).toHaveLength(1);
      for (const parts of [drawn.filter(o => o.name.startsWith('instanced-')), compact]) {
        const bounds = span(parts);
        expect(bounds.aft / built.lengthUnits).toBeCloseTo(near.aft / built.lengthUnits, 6);
        expect(bounds.fore / built.lengthUnits).toBeCloseTo(near.fore / built.lengthUnits, 6);
        // Geometry carries the baked shape. Instance matrices only position it.
        const matrix = new T.Matrix4();
        parts[0].getMatrixAt(0, matrix);
        expect(new T.Vector3().setFromMatrixScale(matrix).distanceTo(new T.Vector3(1,1,1))).toBeLessThan(1e-6);
      }
    } finally { fleet.dispose(); }
  });

  it('locates Ascendant lights and discharge on its articulated 30 km rig after rotation', () => {
    const { group, lengthUnits, engineNodes, muzzle } = instantiateShip('reaper_ascendant');
    group.rotation.set(.21, -.32, .42);
    group.position.set(450, -23, 80);
    group.updateMatrixWorld(true);
    const [eye, iris] = group.getObjectsByProperty('name', 'eye').map(node => node.getWorldPosition(new T.Vector3()));
    expect(lengthUnits).toBe(300);
    expect(group.localToWorld(engineNodes[1].clone()).distanceTo(iris)).toBeLessThan(1e-6);
    expect(group.localToWorld(engineNodes[0].clone()).distanceTo(group.position) / lengthUnits).toBeCloseTo(.49, 2);
    const beam = { def: WEAPONS.ascendant_main_beam, facing: 0 } as WeaponState;
    const origin = weaponBeamOrigin(group, muzzle, beam, true);
    // The iris lies at 0.10 emitter radii and the bright lip at 0.15.
    expect(origin.distanceTo(eye.clone().lerp(iris, 1.5))).toBeLessThan(1e-6);
  });
});
