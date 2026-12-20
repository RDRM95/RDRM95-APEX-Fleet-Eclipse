import { Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildAllianceCruiser, buildAllianceDreadnought } from '@/rendering/ships/humanLine';

describe('Atlas Alliance line hulls at fleet distance', () => {
  it('the York has an actual gap between the rear spine and each drive pod', () => {
    const { group, lengthUnits: L } = buildAllianceCruiser();
    const overhead = (x: number) => new Raycaster(
      new Vector3(x * L, L, -0.442 * L), new Vector3(0, -1, 0),
    ).intersectObject(group, true)[0]?.object.name;
    expect(overhead(0)).toBe('hull');
    for (const side of [-1, 1]) {
      expect(overhead(side * 0.042)).toBeUndefined();
      expect(overhead(side * 0.064)).toBe('hull');
      expect(overhead(side * 0.125)).toBe('hull');
    }
  });

  it('the Kilimanjaro visor leaves both lights visible beneath the armour', () => {
    const { group, lengthUnits: L } = buildAllianceDreadnought();
    const bow = (x: number, y: number) => new Raycaster(
      new Vector3(x * L, y * L, L), new Vector3(0, 0, -1),
    ).intersectObject(group, true)[0]?.object.name;
    for (const side of [-1, 1]) {
      expect(bow(side * 0.009, 0.041)).toBe('windows');
      expect(bow(side * 0.017, 0.041)).toBe('hullDark');
      expect(bow(side * 0.009, 0.051)).toBe('hull');
    }
  });
});
