import { describe, expect, it } from 'vitest';
import { v3 } from '@/core/vec3';
import { WeaponTargetField } from '@/simulation/weaponTargetField';
import { ProjectileBroadphase } from '@/simulation/projectileBroadphase';
import type { ShipState } from '@/simulation/types';

const member = (id: string, x: number, y = 0, z = 0) => ({
  id, side: 'B', role: 'frigate', alive: true, escaped: false, radiusKm: 0.1, maxSpeed: 2, pos: v3(x, y, z),
} as ShipState);

describe('Reused spatial snapshots', () => {
  it('discards links and cached neighbourhoods when rosters shrink, grow, reorder or become empty', () => {
    const targets = new WeaponTargetField([], 0);
    const sweep = new ProjectileBroadphase([]);
    const point = v3(7, 0, 7);
    const check = (ships: ShipState[], expected: number[]) => {
      const found: number[] = [];
      const visit = (ship: ShipState, index: number) => {
        expect(ships[index]).toBe(ship);
        found.push(index);
      };
      targets.refresh(ships, 0);
      sweep.refresh(ships);
      expect(targets.hasCandidates('A', point, .2)).toBe(expected.length > 0);
      targets.forRange('A', point, .2, visit);
      expect(found).toEqual(expected);
      found.length = 0;
      sweep.forSegment('A', point, point, visit);
      expect(found).toEqual(expected);
      expect(sweep.candidateChecks).toBe(expected.length);
      expect(targets.candidateChecks).toBe(expected.length);
    };
    const a = member('old', 7, 0, 7);
    check([a], [0]);
    check([], []);
    a.alive = false;
    // Force the sparse path with formerly colliding 32-bit coordinates.
    const far = member('distant', 7 + 4 * 2 ** 32, 0, 7);
    check([far, a], []);
    const b = member('new', 7, 0, 7), c = member('third', 7, 0, 7);
    check([far, c, a, b], [1, 3]);
    c.escaped = true;
    check([b, c, a], [0]);
    b.side = 'A';
    check([b, a, c], []);
  });

  it('keeps snapshot positions and still sees a launch between identical queries', () => {
    const ships = [member('out', 15)];
    const field = new WeaponTargetField(ships, .05, 2);
    const origin = v3(0, 0, 0);
    expect(field.hasCandidates('A', origin, 2)).toBe(false);
    ships.push(member('new', .4));
    expect(field.hasCandidates('A', origin, 2)).toBe(true);
    ships[1].escaped = true;
    expect(field.hasCandidates('A', origin, 2)).toBe(false);
    ships[0].pos.x = 2.19;
    field.refresh(ships, .05, 2);
    ships[0].pos.x = 1.99;
    const ids: string[] = [];
    field.forRange('A', origin, 2, ship => ids.push(ship.id));
    expect(ids).toEqual(['out']);
  });

  it('keeps an outer result intact when a visitor fills every cache slot', () => {
    const field = new WeaponTargetField([member('one', 0), member('two', 1), member('far', 22)], 0);
    const ids: string[] = [];
    field.forRange('A', v3(0, 0, 0), 2, ship => {
      ids.push(ship.id);
      for (let r = 1; r <= 10; r++) field.hasCandidates('A', v3(22, 0, 0), r);
    });
    expect(ids).toEqual(['one', 'two']);
  });

  it('bounds iteration when unit increments cannot advance cell coordinates', () => {
    const ships = [member('remote', -(2 ** 70), 1, 2 ** 65), member('local', 0)];
    const origin = ships[0].pos;
    const ids: number[] = [];
    new WeaponTargetField(ships, .05).forRange('A', origin, 2, (_, i) => ids.push(i));
    expect(ids).toEqual([0]);
    ids.length = 0;
    new ProjectileBroadphase(ships).forSegment('A', origin, origin, (_, i) => ids.push(i));
    expect(ids).toContain(0);
  });
});
