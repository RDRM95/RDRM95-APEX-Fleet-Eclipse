import { expect, it } from 'vitest';
import { distance, v3, type Vec3 } from '@/core/vec3';
import { MissileField } from '@/simulation/missileField';
import type { Missile, Side } from '@/simulation/types';

const make = (pos: Vec3, side: Side = 'B') => ({ pos, side, alive: true } as Missile);
const scan = (list: Missile[], side: Side, centre: Vec3, range: number) =>
  list.flatMap((m, i) => m.alive && m.side !== side && distance(centre, m.pos) <= range ? [i] : []);

it('keeps launch order across both axes, cell wrap and interceptions between queries', () => {
  const field = new MissileField();
  const roster = [
    make(v3(0, 0, 1)), make(v3(-1, 0, 0)), make(v3(0, 0, -1)),
    make(v3(384, 0, 1)), make(v3(0, 0, 385)), make(v3(0, 0, -383)), make(v3(0, 1, 0)),
  ];
  expect(field.nearby(roster, 'A', v3(), 1)).toEqual([0, 1, 2, 6]);
  expect(field.nearby(roster, 'B', v3(), 1)).toEqual([]);
  roster[0].alive = false;
  roster.push(make(v3(-1, 0, 0)), make(v3(), 'A'));
  expect(field.nearby(roster, 'A', v3(), 1)).toEqual([1, 2, 6, 7]);
  expect(field.nearby(roster, 'B', v3(), 1)).toEqual([8]);
  for (const z of [-383, 0, 385]) for (const radius of [0, 6, 48, 390, Infinity]) {
    const p = v3(0, 0, z);
    expect(field.nearby(roster, 'A', p, radius)).toEqual(scan(roster, 'A', p, radius));
  }
});

it('matches exhaustive 3D queries as new volleys arrive, spread across the map and leave', () => {
  const field = new MissileField();
  const roster: Missile[] = [];
  let seed = 237;
  const draw = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const pos = (size: number) => v3((draw() - .5) * size, (draw() - .5) * 8, (draw() - .5) * size);
  for (const size of [18, 5000, 70, 7]) {
    field.reset();
    for (const m of roster) m.pos = pos(size);
    for (let i = 0; i < 120; i++) {
      roster.push(make(pos(size), draw() < .5 ? 'A' : 'B'));
      if (i % 4 === 0) roster[Math.floor(draw() * roster.length)].alive = false;
      const origin = pos(size);
      const range = distance(origin, roster[Math.floor(draw() * roster.length)].pos);
      for (const side of ['A', 'B'] as const) {
        expect(field.nearby(roster, side, origin, range)).toEqual(scan(roster, side, origin, range));
      }
    }
    roster.splice(0, 24);
  }
  field.reset();
  expect(field.nearby([], 'B', v3(), 10)).toEqual([]);
});
