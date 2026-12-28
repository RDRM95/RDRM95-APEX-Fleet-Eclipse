import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { HomeGuard } from '@/rendering/homeGuard';
import { VancouverCity } from '@/rendering/vancouverCity';
import { GUARD_LABEL, GUARD_SITES, GUARD_SPECS, type GuardKind } from '@/simulation/homeGuard';
import type { ShipState } from '@/simulation/types';

const kinds = Object.keys(GUARD_SPECS) as GuardKind[];
function garrison(altitude: number) {
  return kinds.flatMap(kind => GUARD_SITES[kind].map(({x,z}, i) => {
    const {lengthKm, pivotKm} = GUARD_SPECS[kind];
    const pos = {x, y: altitude + pivotKm, z};
    const heading = {x: 0, y: .6, z: .8};
    return {
      fleetId: 'sol-' + kind, id: kind + i, pos, prevPos:{...pos}, lengthKm, heading, prevHeading:heading,
      vel:{x:0, y:0, z:.018}, alive:true, stats:{shotsFired:1},
    } as ShipState;
  }));
}

describe('Home Guard models', () => {
  it.each([false,true])('shares each shape across the garrison and seats it at the surface, lunar = %s', lunar => {
    const y = lunar ? -42 : 0;
    const guards = garrison(y);
    const camera = new T.PerspectiveCamera();
    camera.position.set(0, 10*y+1, 0);
    const view = new HomeGuard(lunar ? 'low' : 'high', lunar, lunar);
    view.update(0, camera, guards);
    expect(view.group.children).toHaveLength(6);
    const terrain = new T.Matrix4();
    for (const kind of kinds) {
      const mesh = view.group.getObjectByName(GUARD_LABEL[kind]) as T.InstancedMesh;
      const spec = GUARD_SPECS[kind];
      expect(mesh.count).toBe(spec.count);
      expect(mesh.geometry.getAttribute('position').array.every(Number.isFinite)).toBe(true);
      expect(mesh.geometry.getAttribute('normal').array.every(Number.isFinite)).toBe(true);
      mesh.getMatrixAt(0,terrain);
      expect(terrain.elements[13]).toBeCloseTo(10*y);
      expect(terrain.getMaxScaleOnAxis()).toBeCloseTo(spec.lengthKm / 10);
      const ship = guards.find(s => s.fleetId === 'sol-' + kind)!;
      const pulse = view.fire(ship,0)!;
      expect(pulse.y).toBeGreaterThan(10*ship.pos.y);
      view.update(.1, camera, guards);
      const pose = mesh.geometry.getAttribute('pose');
      expect(pose.getZ(0)).toBeGreaterThan(0);
      expect(pose.getZ(1)).toBe(0);
      ship.alive = false;
      ship.destroyedAt = .1;
      view.update(1, camera, guards);
      expect(pose.getW(0)).toBe(0);
      expect(pose.getW(1)).toBe(1);
    }
    camera.position.y = 5000;
    view.update(2, camera, guards);
    expect(view.group.children.every(m => !m.visible)).toBe(true);
    view.dispose();
    expect(view.group.children).toHaveLength(0);
  });

  it('clears all occupied lots and both rover patrol lanes in Vancouver', () => {
    const units = garrison(0);
    const city = new VancouverCity('low', false, units);
    const matrix = new T.Matrix4();
    let clearance = Infinity;
    for (const obj of city.group.children) {
      if (!(obj instanceof T.InstancedMesh) || obj.name !== 'Downtown buildings') continue;
      for (let i=0; i<obj.count; i++) {
        obj.getMatrixAt(i, matrix);
        const m=matrix.elements;
        if (Math.abs(m[12])>26 || Math.abs(m[14])>20) continue;
        // Project the box's half extents onto the quay axes. This includes
        // the overhang on rotated storeys without inflating long piers.
        const rx = .5*(Math.abs(m[0])+Math.abs(m[8]));
        const rz = .5*(Math.abs(m[2])+Math.abs(m[10]));
        for(const ship of units){
          const zTravel = ship.fleetId === 'sol-rover' ? .6 : 0;
          const dz = Math.max(0, Math.abs(m[14] - 10*ship.pos.z) - zTravel - rz);
          const edge = Math.hypot(Math.max(0,Math.abs(m[12] - 10*ship.pos.x) - rx), dz);
          clearance = Math.min(clearance, edge / (10*ship.lengthKm));
        }
      }
    }
    expect(Number.isFinite(clearance)).toBe(true);
    expect(clearance).toBeGreaterThan(1.94);
    city.dispose();
  });
});
