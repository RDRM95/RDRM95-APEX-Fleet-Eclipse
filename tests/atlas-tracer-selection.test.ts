import { describe, expect, it } from 'vitest';
import { TracerSelection } from '@/rendering/tracerSelection';

const shot = (id: number, damage = 880) => ({ id, weapon: { damage } });
const ids = (selection: TracerSelection, shots: ReturnType<typeof shot>[], pinned?: number) => {
  const n = selection.select(shots, pinned);
  return Array.from(selection.indices.subarray(0, n), index => shots[index].id);
};

describe('Mass round visibility across dense snapshots', () => {
  it('loses only the departing tracer when the worker compacts a full volley', () => {
    const selection = new TracerSelection(1024);
    const shots = Array.from({ length: 2049 }, (_, i) => shot(i + 4500));
    const old = new Set(ids(selection, shots));
    const next = ids(selection, shots.slice(1));
    expect(old.size).toBe(1024);
    expect(new Set(next).size).toBe(1024);
    expect(next.filter(id => old.has(id))).toHaveLength(old.has(4500) ? 1023 : 1024);
    expect(ids(selection, shots)).toEqual([...old]);
  });

  it('keeps a late main salvo and piercing shot in a crowd of lighter tracks', () => {
    const selection = new TracerSelection(4);
    const small = Array.from({ length: 500 }, (_, i) => shot(i, 60));
    const piercing = { id: 900, weapon: { damage: 1800, pierce: {} } };
    const shots = [...small, shot(600), shot(601), piercing];
    expect(ids(selection, shots)).toEqual(expect.arrayContaining([600, 601, 900]));
    expect(ids(selection, [...shots, shot(602), shot(603), shot(604), shot(605, 5200)]))
      .toEqual(expect.arrayContaining([900, 605]));
    expect(ids(selection, shots, 1)).toEqual([1, 600, 601, 900]);
    expect(ids(selection, shots, 600).filter(id => id === 600)).toHaveLength(1);
  });

  it('filters light belts before counting capacity and releases the pinned slot', () => {
    const selection = new TracerSelection(5);
    const light = Array.from({ length: 17 }, (_, i) => shot(1 + i, 6));
    expect(ids(selection, light, 3)).toEqual([3, 4, 8, 12, 16]);
    expect(ids(selection, light, 18)).toEqual([4, 8, 12, 16]);
    expect(ids(selection, [], 3)).toEqual([]);
    expect(ids(selection, light)).toEqual([4, 8, 12, 16]);
  });
});
