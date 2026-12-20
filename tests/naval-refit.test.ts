import { Box3, Mesh, Vector3 } from 'three';
import { describe, it, expect } from 'vitest';
import { getShipTemplate } from '@/rendering/ships';
import { RefitKit } from '@/rendering/refit/kit';
import { navalFinish } from '@/rendering/refit/naval';

const classes = [
  'alliance_dreadnought',
  'alliance_cruiser',
  'alliance_carrier',
  'alliance_escort_carrier',
  'cerberus_carrier',
  'alliance_frigate',
  'cerberus_frigate',
  'alliance_frigate_thanix',
  'alliance_normandy_sr1',
  'alliance_fighter',
  'cerberus_fighter',
  'alliance_interceptor',
  'alliance_orbital_station',
  'alliance_defence_platform',
  'alliance_torpedo_platform',
  'cerberus_defence_platform',
  'cerberus_sentry_battery',
  'alliance_frigate_javelin',
  'alliance_agincourt',
  'alliance_strike_cruiser',
  'cerberus_nemesis',
  'cerberus_phantom',
  'cerberus_atlas',
];

describe('naval yard inlays', () => {
  it.each(classes)('%s fits solid and lit finishes without moving the source hull or blocking the cockpit', (id) => {
    const ship = getShipTemplate(id);
    const count = ship.group.children.length;
    const bounds = new Box3().setFromObject(ship.group, true).expandByScalar(1e-6);
    const k = new RefitKit();
    const masked = navalFinish(id, ship, k);
    const detail = k.build();
    expect(ship.group.children.length).toBe(count);
    expect(detail.children).toHaveLength(2);
    const envelope = new Box3().setFromObject(detail, true);
    expect(bounds.containsBox(envelope), id + JSON.stringify({ envelope, bounds })).toBe(true);
    if (id.endsWith('fighter') || id.endsWith('interceptor')) {
      expect(envelope.max.z).toBeLessThan(-0.2 * ship.lengthUnits);
    }
    let triangles = 0;
    for (const part of detail.children) {
      if (!(part instanceof Mesh)) throw Error(id);
      const n = part.geometry.attributes.normal;
      const tmp = new Vector3();
      for (let i = 0; i < n.count; i++) {
        if (!(Math.abs(tmp.fromBufferAttribute(n, i).lengthSq() - 1) < 0.001)) throw Error(id + ' invalid normal');
      }
      triangles += n.count / 3;
    }
    expect(triangles).toBeGreaterThan(60);
    expect(triangles).toBeLessThan(4600);
    if (masked !== ship) {
      expect(masked.group.children).toHaveLength(count + 1);
      expect(bounds.containsBox(new Box3().setFromObject(masked.group, true))).toBe(true);
    }
  });
});
