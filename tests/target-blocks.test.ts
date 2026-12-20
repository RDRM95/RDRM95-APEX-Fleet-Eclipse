import { describe, expect, it } from 'vitest';
import { v3, distance } from '@/core/vec3';
import { TargetBlocks, TARGET_BLOCK } from '@/simulation/targetBlocks';
import { BattleSimulation } from '@/simulation/battle';
import type { ShipState } from '@/simulation/types';
import { buildCustomBattle } from '@/scenarios';
import { fleetPreset, fourFleetPreset } from '@/ui/screens/fleetSize';

describe('Target blocks', () => {
  it('bounds every ship before and after movement, including a partial block and a late launch', () => {
    const index = new TargetBlocks();
    const ships = Array.from({length: 2 * TARGET_BLOCK + 3}, (_, i) => ({
      role: i === TARGET_BLOCK ? 'fighter' : 'cruiser', pos: v3(i - 48, 0.33 * i, -1.01 * i),
    } as ShipState));
    index.refresh(ships);
    const probe = v3(-1, 22, 50);
    expect(index.distance(0, probe, true)).toBe(Infinity);
    expect(index.distance(TARGET_BLOCK, probe, true)).toBeLessThanOrEqual(distance(probe, ships[TARGET_BLOCK].pos));
    for (let i = 0; i < ships.length; ++i) {
      const first = Math.floor(i / TARGET_BLOCK) * TARGET_BLOCK;
      expect(index.distance(first, probe, false)).toBeLessThanOrEqual(distance(probe, ships[i].pos));
      ships[i].pos = v3(150 + i, -86 - i, 90 + i);
      index.include(i, ships[i].pos);
      expect(index.distance(first, ships[i].pos, false)).toBe(0);
    }
    ships.splice(2);
    ships.push({ role: 'fighter', pos: v3(1, 2, 3) } as ShipState);
    index.refresh(ships);
    expect(index.distance(0, v3(1, 2, 3), true)).toBe(0);
    expect(index.distance(0, v3(-48, 0, 0), false)).toBeGreaterThan(0);
  });

  it('preserves target selection and first-contact ties against an unpruned enemy pass', () => {
    const create = () => new BattleSimulation(buildCustomBattle(fleetPreset(fourFleetPreset(), 512)));
    const blocked = create(), direct = create();
    let queries = 0;
    const read = blocked.enemyBlocks.bind(blocked);
    blocked.enemyBlocks = side => {
      const field = read(side);
      if (field) queries++;
      return field;
    };
    direct.enemyBlocks = () => undefined;
    for (let tick = 0; tick < 12; ++tick) {
      direct.step();
      blocked.step();
      expect(blocked.ships.map(s => s.targetId)).toEqual(direct.ships.map(s => s.targetId));
    }
    expect(queries).toBeGreaterThan(0);
    expect(blocked.events).toEqual(direct.events);
    expect(blocked.enemyBlocks('A')).toBeUndefined();
  }, 60_000);
});
