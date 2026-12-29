import { describe, expect, it } from 'vitest';
import { vancouverReplay } from '../scripts/engineReplay';

describe('Vancouver offline engine replay', () => {
  const clip = vancouverReplay();
  const { units, frames, bounds } = clip;

  it('is byte-repeatable for the default seed and includes both endpoints', () => {
    expect(clip).toMatchObject({
      format: 'apex.vancouver.replay', version: 1, scenario: 'vancouver', seed: 42,
      fps: 10, duration: 20, ticksPerSecond: 20,
      axes: { handedness: 'right', up: '+Y', forward: '+Z', right: '+X', units: 'metres' },
    });
    expect(frames).toHaveLength(201);
    expect(units).toHaveLength(76);
    expect(new Set(units.map(u => u.id)).size).toBe(units.length);
    expect(JSON.stringify(clip) === JSON.stringify(vancouverReplay(42))).toBe(true);
    expect(() => vancouverReplay(-1)).toThrow();
  });

  it('preserves visible contacts at the recorded instant, with origins and arrival points in metres',()=>{
    expect(clip.impacts.length).toBeGreaterThan(0);
    for(const row of clip.impacts){
      expect(row).toHaveLength(8);
      expect(row.every(Number.isFinite)).toBe(true);
      expect(row[0]).toBeGreaterThanOrEqual(0);
      expect(row[0]).toBeLessThanOrEqual(clip.duration);
      expect([0,1]).toContain(row[7]);
    }
  });

  it('keeps the initial unit order, including deaths and changes in ground contact', () => {
    expect(clip.columns).toEqual(['x','y','z','hx','hy','hz','alive','hull','grounded']);
    expect(frames.every(f => f.length === units.length && f.every((row, i) => {
      const [, , , hx, hy, hz, alive, hull, grounded] = row;
      return row.length === clip.columns.length && row.every(Number.isFinite) &&
        Math.abs(Math.hypot(hx, hy, hz) - 1) < 1e-6 && hull >= 0 && hull <= 1 &&
        (alive === 0 || alive === 1) && (grounded === 0 || (grounded === 1 && units[i].faction === 'reaper'));
    }))).toBe(true);
    expect(frames[0].every(row => row[6] === 1 && row[7] === 1)).toBe(true);
    expect(frames.at(-1)!.some(row => row[6] === 0)).toBe(true);
    expect(units.some((u, i) => u.fleetId === 'van-ground' && frames[0][i][8] === 1 &&
      frames.some(f => f[i][8] === 0) && frames.at(-1)![i][8] === 1)).toBe(true);
  });

  it('uses real city dimensions and physical lengths without clipping distant arrivals', () => {
    expect(bounds).toEqual({ minX: -2700, maxX: 2700, minZ: -1950, maxZ: 1950, shoreX: 770 });
    expect(units.filter(u => u.groundKind)).toHaveLength(37);
    expect(units.filter(u => u.groundVariant)).toHaveLength(11);
    for (const [i, u] of units.entries()) {
      if (!u.groundKind) continue;
      const [x, , z, hx, , hz] = frames[0][i];
      expect(x >= bounds.minX && x <= bounds.maxX && Math.abs(x) >= bounds.shoreX).toBe(true);
      expect(z >= bounds.minZ && z <= bounds.maxZ).toBe(true);
      expect(u.groundYaw).toBeCloseTo(Math.atan2(hx, hz), 5);
    }
    expect(frames[0].some(row => row[2] < bounds.minZ)).toBe(true);
    const walker = units.findIndex(u => u.fleetId === 'van-ground' && u.classId === 'reaper_capital');
    expect(units[walker]).toMatchObject({ team: 'B', lengthM: 2000 });
    expect(frames[0][walker]).toEqual([-1250, 880, 1170, 0, 0, -1, 1, 1, 1]);
    expect(units.find(u => u.groundVariant === 'unsc' && u.groundKind === 'rover'))
      .toMatchObject({ team: 'A', lengthM: 6, groundYaw: .36 });
    expect(units.find(u => u.classId === 'unsc_longsword')?.lengthM).toBe(64);
  });
});
