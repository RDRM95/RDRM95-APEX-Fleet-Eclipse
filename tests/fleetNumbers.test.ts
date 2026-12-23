import { describe, expect, it } from 'vitest';
import { parseFleetCount, resizeFleet } from '@/ui/screens/fleetNumbers';
import { deploymentSummary, fourFleetPreset } from '@/ui/screens/fleetSize';

describe('custom fleet headcounts', () => {
  it('accepts pasted report totals, never rounds a fraction or accepts malformed grouping', () => {
    for (const text of ['12,351', ' 12351 ', '12 351', '12\u202f351']) expect(parseFleetCount(text)).toBe(12351);
    for (const text of ['1,00', '-2', '1.5', '1e4', 'Infinity', '', '1 2', '9,007,199,254,740,992'])
      expect(parseFleetCount(text)).toBeUndefined();
  });

  it('resizes just the selected fleet, including explicit fighters, and preserves wave timing', () => {
    const battle = fourFleetPreset();
    const fleet = battle.extraA![0];
    fleet.arrivalTime = 45;
    const original = { ...fleet.counts };
    const next = resizeFleet(fleet.counts, 7102)!;
    expect(fleet.counts).toEqual(original);
    expect(next).toEqual({ cerberus_fighter: 4000, cerberus_frigate: 2400, cerberus_cruiser: 600, cerberus_dreadnought: 102 });
    fleet.counts = next;
    expect(deploymentSummary(battle)).toMatchObject({ starting: 8800, later: 7102, total: 15902 });
  });

  it('scales named hulls in proportion and retains undeployed slots', () => {
    const counts = { sovereign: 1, reaper_capital: 1, reaper_destroyer: 101, reaper_troop_transport: 0 };
    expect(resizeFleet(counts, 3)).toEqual({ ...counts, reaper_destroyer: 1 });
    expect(resizeFleet(counts, 1)).toEqual({ ...counts, sovereign: 0, reaper_capital: 0, reaper_destroyer: 1 });
    expect(resizeFleet(counts, 206)).toEqual({ ...counts, sovereign: 2, reaper_capital: 2, reaper_destroyer: 202 });
    expect(resizeFleet({ sovereign: 1 }, 2048)).toEqual({ sovereign: 2048 });
    expect(resizeFleet({ normandy_sr2: 1, utah_sr4: 1 }, 1)).toEqual({ normandy_sr2: 1, utah_sr4: 0 });
    expect(resizeFleet({}, 200)).toBeUndefined();
  });

  it('allocates exact totals with stable ties across small, large and uneven mixes', () => {
    const tied = { alliance_cruiser: 3, alliance_carrier: 3, alliance_frigate: 3 };
    expect(resizeFleet(tied, 5)).toEqual({ alliance_cruiser: 2, alliance_carrier: 2, alliance_frigate: 1 });
    const { sideA } = fourFleetPreset();
    for (const n of [1,2,3,4,7,33,128,2048,12351,23007]) {
      const values = Object.values(resizeFleet(sideA.counts, n)!);
      expect(values.reduce((sum, v) => sum + v, 0)).toBe(n);
      expect(values.every(v => Number.isInteger(v) && v >= 0)).toBe(true);
      expect(values.filter(Boolean)).toHaveLength(Math.min(n, values.length));
    }
  });
});
