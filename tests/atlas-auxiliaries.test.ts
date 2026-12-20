import { describe, expect, it } from 'vitest';
import { Box3, Color, Group, Mesh, Raycaster, Vector3 } from 'three';
import { createRefit } from '@/rendering/refit';
import { getShipTemplate, instantiateShip } from '@/rendering/ships';

const drawings = [
  ['reaper_oculus', 0.16, 1, 3500], ['collector_cruiser', 11, 1, 8500],
  ['reaper_transport', 6, 2, 6800], ['reaper_processor', 9, 3, 9400],
] as const;

// Inspect the actual foremost triangle. Fittings must not cover the lenses,
// the firing aperture or the light wells beneath the ventral doors.
function exposed(group: Group, origin: Vector3, direction: Vector3) {
  const hit = new Raycaster(origin, direction).intersectObject(group, true)[0];
  expect(['windows', 'refit-optics']).toContain(hit.object.name);
  const c = (hit.object as Mesh).geometry.getAttribute('color');
  return new Color().fromBufferAttribute(c, hit.face!.a);
}

describe('Atlas auxiliary hulls', () => {
  it.each(drawings)('%s fits its catalogue length, engine locations and five-batch budget', (id, length, nodes, budget) => {
    const ship = getShipTemplate(id);
    const bounds = new Box3().setFromObject(ship.group);
    expect(Math.abs(bounds.getSize(new Vector3()).z / length - 1)).toBeLessThanOrEqual(0.005);
    expect(ship.engineNodes).toHaveLength(nodes);
    const discs = new Box3().setFromObject(ship.group.getObjectByName('engine')!);
    for (const p of ship.engineNodes) expect(discs.distanceToPoint(p)).toBeLessThan(1e-5);
    expect(ship.group.children.map(obj => obj.name)).toEqual(['hull', 'hullDark', 'accent', 'engine', 'windows']);
    let triangles = 0;
    for (const part of ship.group.children) {
      const geometry = (part as Mesh).geometry;
      const { position, color } = geometry.attributes;
      if (part.name !== 'engine') expect(color.count).toBe(position.count);
      triangles += (geometry.index?.count ?? position.count) / 3;
    }
    expect(triangles).toBeLessThanOrEqual(budget);
    const refit = createRefit(id);
    const detail = refit.children.reduce((sum, mesh) => sum + (mesh as Mesh).geometry.attributes.position.count / 3, 0);
    expect(detail).toBeGreaterThan(0);
    expect(detail).toBeLessThan(20000);
  });

  it.each([false, true])('keeps the red central lens and all three sensors clear, refitted = %s', (refitted) => {
    const ship = instantiateShip('reaper_oculus');
    if (refitted) ship.group.add(createRefit('reaper_oculus'));
    ship.group.updateMatrixWorld(true);
    const r = ship.muzzle!.z * 44 / 81;
    for (let i = 0; i < 4; i++) {
      const t = Math.PI / 2 + i * Math.PI * 2 / 3;
      const p = i === 3 ? new Vector3(0, 0, 1) : new Vector3(r * Math.cos(t), r * Math.sin(t), 1);
      const colour = exposed(ship.group, p, new Vector3(0, 0, -1));
      expect(colour.r).toBeGreaterThan(colour.b);
    }
  });

  it('leaves a clear passage down the Collector axis past the six mineral slabs', () => {
    const ship = instantiateShip('collector_cruiser');
    ship.group.add(createRefit('collector_cruiser'));
    ship.group.updateMatrixWorld(true);
    const c = exposed(ship.group, new Vector3(0, 0, 20), new Vector3(0, 0, -1));
    expect(c.r).toBeGreaterThan(c.g);
    expect(c.g).toBeGreaterThan(c.b);
  });

  it.each([['reaper_transport', 5, -384, 105], ['reaper_processor', 12, -272, 35]] as const)(
    'keeps every %s ventral aperture uncovered', (id, count, start, pitch) => {
      const ship = instantiateShip(id);
      ship.group.add(createRefit(id));
      ship.group.updateMatrixWorld(true);
      const scale = ship.muzzle!.z / 500;
      for (let i = 0; i < count; i++) {
        const c = exposed(ship.group, new Vector3(0, -10, (start + pitch * i) * scale), new Vector3(0, 1, 0));
        expect(c.r).toBeGreaterThan(c.g);
      }
    });
});
