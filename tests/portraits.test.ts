import { it, expect } from 'vitest';
import { SHIP_CLASS_LIST } from '@/data/ships';
import atlas from '@/art/hulls.json';
it('maps a Shipyard portrait to every selectable vessel class', () => {
  expect(atlas.ids).toEqual(SHIP_CLASS_LIST.map((ship) => ship.id));
  expect(atlas.cols * atlas.rows).toBeGreaterThanOrEqual(atlas.ids.length);
  expect(new Set(atlas.ids).size).toBe(atlas.ids.length);
});
