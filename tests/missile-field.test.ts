import { expect, it } from 'vitest';
import { distance, v3 } from '@/core/vec3';
import { MissileField } from '@/simulation/missileField';
import type { Missile, Side } from '@/simulation/types';

it('returns live opposing missiles in launch order across columns, kills, launches and movement', () => {
  const field = new MissileField();
  const roster: Missile[] = [];
  const put = (x: number, side: Side = 'B', y = 0, z = 0) =>
    roster.push({ side, alive: true, pos: v3(x, y, z) } as Missile);
  const check = (side: Side = 'A') => {
    for (const x of [-6, 0, 6, 12]) for (const radius of [0, 3, 6, 12, Infinity]) {
      const p = v3(x, 0, 0);
      const expected = roster.flatMap((m, i) =>
        m.alive && m.side !== side && distance(p, m.pos) <= radius ? [i] : []);
      expect(field.nearby(roster, side, p, radius)).toEqual(expected);
    }
  };
  check();
  put(6); put(-6); put(0, 'A'); put(3, 'B', 4, 5); put(0); put(-6);
  check(); check('B');
  roster[0].alive = false;
  put(-3); put(12); put(0, 'A');
  check(); check('B');
  field.reset();
  roster.splice(0, 2);
  roster[0].pos = v3(-12, 0, 0);
  check(); check('B');
});
