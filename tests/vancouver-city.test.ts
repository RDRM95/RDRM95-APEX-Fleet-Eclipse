import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { VancouverCity } from '@/rendering/vancouverCity';
import { CITY_SITES } from '@/simulation/vancouver';
import type { ShipState } from '@/simulation/types';

const camera = new T.PerspectiveCamera();
const walker = {
  id: 'testship', role: 'reaper_capital', alive: true, fleetId: 'van-ground', lengthKm: 2,
  pos: { x: -1.25, y: .88, z: 1.17 }, heading: { x: 0, y: 0, z: -1 }, vel: { x: 0, y: 0, z: -.018 },
} as ShipState;

describe('Vancouver waterfront', () => {
  it('leaves room for all four sites and crushes blocks only under living ground walkers', () => {
    const city = new VancouverCity('low');
    let clearance = Infinity;
    const matrix = new T.Matrix4();
    for (const batch of city.group.children) {
      if (!(batch instanceof T.InstancedMesh) || batch.name !== 'Downtown buildings') continue;
      for (let i = 0; i < batch.count; i++) {
        batch.getMatrixAt(i, matrix);
        const p = matrix.elements;
        const radius = Math.hypot(p[0], p[2], p[8], p[10]) / 2;
        for (const site of CITY_SITES) {
          clearance = Math.min(clearance, Math.hypot(p[12] - 10 * site.x, p[14] - 10 * site.z) - radius);
        }
      }
    }
    expect(Number.isFinite(clearance)).toBe(true);
    expect(clearance).toBeGreaterThanOrEqual(1.5);
    city.update(0, camera, [{ ...walker, alive: false }, { ...walker, fleetId: 'van-air' }]);
    expect(city.collapsedBuildings).toBe(0);
    city.update(1, camera, [walker]);
    const hit = city.collapsedBuildings;
    expect(hit).toBeGreaterThan(0);
    city.update(1, camera, [walker]);
    expect(city.collapsedBuildings).toBe(hit);
    city.update(6, camera, []);
    expect(city.collapsingBuildings).toBe(0);
    city.dispose();
    expect(city.group.children).toHaveLength(0);
  });

  it('brings the crown down with its podium and never charges twice for one parcel', () => {
    const city = new VancouverCity('low');
    const batch = city.group.getObjectByName('Downtown buildings') as T.InstancedMesh;
    const matrix = new T.Matrix4();
    let top = -1;
    for (let i = 0; i < batch.count; i++) {
      batch.getMatrixAt(i, matrix);
      const p = matrix.elements;
      if (p[12] === 21 && p[14] === 4 && p[13] > 5) top = i;
    }
    expect(top).toBeGreaterThanOrEqual(0);
    city.impact(new T.Vector3(21, 12, 4), 1);
    expect(city.collapsedBuildings).toBe(0);
    const strike = new T.Vector3(21, 0, 4);
    city.impact(strike, .01);
    city.impact(strike, .01);
    expect(city.collapsedBuildings).toBe(1);
    city.update(1.5, camera);
    batch.getMatrixAt(top, matrix);
    expect(matrix.elements[13]).toBeLessThan(5);
    expect(matrix.elements[13]).toBeGreaterThan(1);
    city.update(8, camera);
    batch.getMatrixAt(top, matrix);
    expect(matrix.elements[13]).toBeLessThan(.6);
    city.impact(strike, .01);
    expect(city.collapsingBuildings).toBe(0);
    for (let i = -21; i < 20; i += 5) city.impact(strike.set(-13, 0, i), 1);
    expect(city.collapsedBuildings).toBeGreaterThan(48);
    expect(city.collapsingBuildings).toBeLessThanOrEqual(48);
    const count = (name:string) => (city.group.getObjectByName(name) as T.Mesh<T.InstancedBufferGeometry>).geometry.instanceCount;
    expect(count('Building dust and fire')).toBe(72);
    expect(count('Falling cladding')).toBe(192);
    city.dispose();
  });
});
