import { describe, expect, it } from 'vitest';
import { Mesh } from 'three';
import { getShipTemplate } from '@/rendering/ships';
import { hullSection } from './helpers/hullSection';

describe('Cerberus conversion armour', () => {
  it.each([
    ['cerberus_frigate', 650, 2],
    ['cerberus_cruiser', 2900, 2],
    ['cerberus_dreadnought', 3700, 4],
    ['cerberus_omaha', 4500, 6],
  ] as const)('%s keeps five material batches and a bounded fleet mesh', (id, budget, exits) => {
    const ship = getShipTemplate(id);
    const meshes = ship.group.children.filter((o): o is Mesh => o instanceof Mesh);
    expect(meshes.map(m => m.name).sort()).toEqual(['accent', 'engine', 'hull', 'hullDark', 'windows']);
    expect(ship.engineNodes).toHaveLength(exits);
    const triangles = meshes.reduce((sum, m) =>
      sum + (m.geometry.index ?? m.geometry.getAttribute('position')).count / 3, 0);
    expect(triangles).toBeLessThanOrEqual(budget);
  });

  it('follows the Black Fleet shoulder through its knuckle, narrow waist and forked prow', () => {
    const ship = getShipTemplate('cerberus_omaha');
    const cut = (at: number) => hullSection(ship, at, 'hullDark');
    const peak = cut(-.16);
    expect(peak.port).toBeCloseTo(peak.starboard, 5);
    expect(peak.beam).toBeGreaterThan(cut(-.40).beam * 1.08);
    expect(cut(.375).beam).toBeLessThan(peak.beam * .4);
    expect(cut(.375).beam).toBeGreaterThan(.14);
  });
});
