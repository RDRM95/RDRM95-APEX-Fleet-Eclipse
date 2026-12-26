import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DAMAGE_ONSET, REAPER_SEAM_MESHES, damageLevel, reaperDamageGlow } from '@/rendering/damageGlow';
import { getShipTemplate } from '@/rendering/ships';

describe('Reaper damage glow', () => {
  it('an intact or lightly damaged hull keeps pale, steady seams', () => {
    for (const hull of [1, 0.8, DAMAGE_ONSET]) {
      const a = reaperDamageGlow(hull, 3, 1.2), b = reaperDamageGlow(hull, 47.5, 1.2);
      expect(a.seam.getHex()).toBe(0x7fb4ff);
      expect(a.seamIntensity).toBeCloseTo(b.seamIntensity, 9);
    }
    expect(damageLevel(1)).toBe(0);
    expect(damageLevel(0)).toBe(1);
  });

  it('a failing hull loses power, not colour: its seams dim and are never heated red', () => {
    let last = Infinity;
    for (let hull = DAMAGE_ONSET; hull >= 0; hull -= 0.05) {
      const g = reaperDamageGlow(hull, 0, 0);
      expect(g.seam.getHex()).toBe(0x7fb4ff);
      if (hull > DAMAGE_ONSET / 2) { expect(g.seamIntensity).toBeLessThanOrEqual(last); last = g.seamIntensity; }
    }
    expect(reaperDamageGlow(0, 0, 0).seamIntensity).toBeLessThan(0.5);
  });

  it('flicker starts only past half-way to destruction, differs between ships and repeats for the same inputs', () => {
    const steady = Array.from({ length: 40 }, (_, i) => reaperDamageGlow(0.35, i * 0.13, 2).seamIntensity);
    expect(Math.max(...steady) - Math.min(...steady)).toBeLessThan(1e-9);
    const failing = Array.from({ length: 80 }, (_, i) => reaperDamageGlow(0.08, i * 0.13, 2).seamIntensity);
    expect(Math.max(...failing) - Math.min(...failing)).toBeGreaterThan(0.08);
    expect(Math.min(...failing)).toBeGreaterThan(0.2); // dims, never goes dark
    const other = Array.from({ length: 80 }, (_, i) => reaperDamageGlow(0.08, i * 0.13, 4.4).seamIntensity);
    expect(other).not.toEqual(failing);
    expect(Array.from({ length: 80 }, (_, i) => reaperDamageGlow(0.08, i * 0.13, 2).seamIntensity)).toEqual(failing);
  });

  it('every Reaper template has seams under the names the glow looks for', () => {
    for (const classId of ['reaper_capital', 'harbinger', 'reaper_destroyer']) {
      const names = new Set<string>();
      getShipTemplate(classId).group.traverse((o) => { if ((o as THREE.Mesh).isMesh) names.add(o.name); });
      expect([...names].some(n => REAPER_SEAM_MESHES.has(n)), classId + ' seams').toBe(true);
    }
  });
});
