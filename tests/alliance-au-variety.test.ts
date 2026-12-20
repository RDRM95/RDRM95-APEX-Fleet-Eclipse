import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createRefit } from '@/rendering/refit';
import { getShipTemplate } from '@/rendering/ships';

/** Compare structural mid-distance outlines after normalizing each class to
 * the same length. Lights, markings and plating do not count toward this
 * silhouette difference. AU capitals must have distinct structures. */
function silhouette(id: string): number[] {
  const ship = getShipTemplate(id),
    group = ship.group;
  group.updateMatrixWorld(true);
  const box = new THREE.Box3(),
    faces: THREE.Vector3[][] = [];
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !['hull', 'hullDark'].includes(m.name)) return;
    const p = m.geometry.getAttribute('position'),
      idx = m.geometry.index;
    const vertex = (i: number) =>
      new THREE.Vector3().fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld);
    for (let i = 0; i < (idx?.count ?? p.count); i += 3) {
      const a = vertex(i),
        b = vertex(i + 1),
        c = vertex(i + 2);
      for (const point of [a, b, c]) box.expandByPoint(point);
      faces.push([a, b, c]);
    }
  });
  const length = box.max.z - box.min.z,
    centre = (box.min.z + box.max.z) / 2;
  const values: number[] = [];
  for (const share of [-0.4, -0.28, -0.12, 0.04, 0.2, 0.34, 0.44]) {
    const z = centre + share * length;
    let width = 0,
      lo = Infinity,
      hi = -Infinity;
    for (const [a, b, c] of faces)
      for (const [u, v] of [
        [a, b],
        [b, c],
        [c, a],
      ]) {
        if ((u.z - z) * (v.z - z) > 0 || u.z === v.z) continue;
        const t = (z - u.z) / (v.z - u.z);
        const x = THREE.MathUtils.lerp(u.x, v.x, t) / length,
          y = THREE.MathUtils.lerp(u.y, v.y, t) / length;
        width = Math.max(width, Math.abs(x));
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
    values.push(width, Number.isFinite(hi - lo) ? hi - lo : 0);
  }
  return values;
}
const difference = (a: number[], b: number[]) =>
  Math.sqrt(a.reduce((sum, p, i) => sum + (p - b[i]) ** 2, 0) / a.length);

describe('original faction silhouettes', () => {
  it.each([
    ['prothean_cruiser', 'prothean_dreadnought'],
    ['past_cycle_cruiser', 'past_cycle_dreadnought'],
    ['player_civ_cruiser', 'player_civ_dreadnought'],
    ['skynet_hunter', 'skynet_harvester'],
  ])('%s and %s differ visibly at equal scale', (a, b) => {
    expect(difference(silhouette(a), silhouette(b))).toBeGreaterThan(0.035);
  });
  it.each([
    ['cerberus_cruiser', 'cerberus_carrier', 0.032],
    ['cerberus_dreadnought', 'cerberus_atlas', 0.033],
  ] as const)('%s and %s retain distinct class proportions', (a, b, minimum) => {
    expect(difference(silhouette(a), silhouette(b))).toBeGreaterThan(minimum);
  });
});

describe('lit attachment points', () => {
  // New multi-keel plans have dedicated attachment stations. The other
  // capital upgrades keep their existing deck datum through normalization.
  it.each([
    ['alliance_omaha', -0.019, 0.497, -0.496],
    ['alliance_aegis_command', -0.025, 0.497, -0.496],
    ['alliance_valkyrie', -0.025, 0.48, -0.496],
    ['alliance_titan', -0.014, 0.497, -0.496],
    ['cerberus_omaha', -0.024, 0.497, -0.496],
    ['prothean_dreadnought', -0.067639, 0.495927, -0.483707],
    ['past_cycle_dreadnought', -0.019619, 0.495918, -0.483673],
    ['player_civ_dreadnought', -0.030056, 0.496434, -0.483698],
    ['skynet_harvester', -0.035642, 0.49389, -0.483707],
  ] as const)('%s keeps its launch and drive stations', (id, y, z, aft) => {
    const { engineNodes, muzzle, lengthUnits: L } = getShipTemplate(id);
    expect(muzzle!.y / L).toBeCloseTo(y, 5);
    expect(muzzle!.z / L).toBeCloseTo(z, 5);
    for (const node of engineNodes) expect(node.z / L).toBeCloseTo(aft, 5);
  });

  it.each([
    'alliance_omaha',
    'alliance_aegis_command',
    'alliance_valkyrie',
    'alliance_titan',
    'cerberus_omaha',
    'prothean_cruiser',
    'prothean_dreadnought',
    'past_cycle_cruiser',
    'past_cycle_dreadnought',
    'player_civ_cruiser',
    'player_civ_dreadnought',
    'skynet_hunter',
    'skynet_harvester',
  ])('%s has clear optical and exhaust paths in both fleet and close-up views', (id) => {
    const { group, engineNodes, muzzle, lengthUnits } = getShipTemplate(id);
    const detail = createRefit(id);
    const apex = id.startsWith('alliance_') || id === 'cerberus_omaha';
    group.updateMatrixWorld(true);
    detail.updateMatrixWorld(true);
    for (const objects of [group.children, [...group.children, ...detail.children]]) {
      function surface(node: THREE.Vector3, sign: number) {
        const eye = new THREE.Vector3(node.x, node.y, sign * lengthUnits);
        const hit = new THREE.Raycaster(eye, new THREE.Vector3(0, 0, -sign)).intersectObjects(objects)[0];
        expect(hit).toBeDefined();
        expect(Math.abs(hit.point.z - node.z)).toBeLessThan(0.007 * lengthUnits);
        return hit.object.name;
      }
      for (const e of engineNodes) expect(surface(e, -1)).toBe('engine');
      expect(surface(muzzle!, 1)).toBe(apex ? 'windows' : 'engine');
    }
  });
});
