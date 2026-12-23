import { describe, expect, it } from 'vitest';
import { v3 } from '@/core/vec3';
import { FleetGrid } from '@/simulation/projectileBroadphase';
import { TARGET_BLOCK, TargetBlocks } from '@/simulation/targetBlocks';
import type { ShipState } from '@/simulation/types';
import { WeaponTargetField } from '@/simulation/weaponTargetField';

const contact = (i: number, x: number, z: number, fighter = false) => ({
  id: String(i), side: 'B', role: fighter ? 'fighter' : 'frigate', alive: true, escaped: false,
  maxSpeed: 2, pos: v3(x, .25, z),
} as ShipState);

describe('packed acquisition grids', () => {
  it('packs the exact side roster and never skips a partial block containing one non-fighter', () => {
    const ships = Array.from({ length: TARGET_BLOCK * 2 + 1 }, (_, i) =>
      contact(i, Math.sin(i), i - 5.5, i !== TARGET_BLOCK + 6 && i !== TARGET_BLOCK * 2));
    const blocks = new TargetBlocks();
    const packed = new Float64Array(ships.length * 3 + 1).fill(-77);
    blocks.refresh(ships, packed);
    expect(Array.from(packed)).toEqual([...ships.flatMap(s => [s.pos.x, s.pos.y, s.pos.z]), -77]);
    expect(blocks.hasNonFighter(0)).toBe(false);
    expect(blocks.hasNonFighter(TARGET_BLOCK)).toBe(true);
    expect(blocks.hasNonFighter(2 * TARGET_BLOCK)).toBe(true);
    // Survivors compact into the previous block after losses.
    ships.splice(0, 10);
    ships.pop();
    blocks.refresh(ships, packed);
    expect(blocks.hasNonFighter(0)).toBe(true);
    expect(blocks.hasNonFighter(TARGET_BLOCK)).toBe(false);
    expect(Array.from(packed.slice(0, ships.length * 3))).toEqual(ships.flatMap(s => [s.pos.x, s.pos.y, s.pos.z]));
  });

  it('matches the unpacked cell chains across negative coordinates, ties and sparse re-entry', () => {
    const dense = new FleetGrid(), ordinary = new FleetGrid();
    const ships = Array.from({ length: 103 }, (_, i) => contact(i, i % 5 - 2, (i % 17) * .125 - 1));
    for (const displacement of [0, 4 * 2 ** 32, -5]) {
      ships[0].pos.x = displacement;
      dense.clear(ships.length); ordinary.clear(ships.length);
      const x = new Float64Array(ships.length), z = new Float64Array(ships.length);
      for (let i = 0; i < ships.length; i++) {
        const p = ships[i].pos;
        x[i] = p.x; z[i] = p.z;
        if (i % 4 === 1) continue;
        dense.add(i, p); ordinary.add(i, p);
      }
      dense.build(ships, 1, x, z);
      ordinary.build(ships, 1);
      expect(dense.next).toEqual(ordinary.next);
      for (const i of ordinary.members.subarray(0, ordinary.count)) {
        const ship = ships[i];
        const a = Math.floor(ship.pos.x), b = Math.floor(ship.pos.z);
        expect(dense.first(a, b)).toBe(ordinary.first(a, b));
      }
    }
  });

  it.each([-1, 1])('includes exact range boundaries on approach from Z direction %i', sign => {
    const ships = [contact(0, 0, sign * 10.125), contact(1, 0, sign * 10.125)];
    const shooter = { ...contact(2, 0, 0), side: 'A' } as ShipState;
    const field = new WeaponTargetField(ships, .0625);
    expect(field.hasCandidates('A', shooter.pos, 9.99)).toBe(false);
    expect(field.hasCandidates('A', shooter.pos, 10)).toBe(true);
    for (const s of ships) s.pos.z = sign * 10;
    expect(field.inContact(shooter, 10)).toBe(true);
    const indices: number[] = [];
    field.forRange('A', shooter.pos, 10, (_, index) => indices.push(index));
    expect(indices).toEqual([0, 1]);
  });
});
