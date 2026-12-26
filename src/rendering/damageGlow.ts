import * as THREE from 'three';

/**
 * Damage response of a Reaper's own lights. Heat belongs to the places it was
 * hit (hullDamage.ts), so nothing here warms the hull: the armour keeps its
 * graphite, and the seams keep their colour. What a failing Reaper loses is
 * power. Its seams dim, then start to drop out. Render state only.
 */
/** Hull fraction below which damage shows (the same onset the generic hull tint uses). */
export const DAMAGE_ONSET = 0.6;
const COOL = new THREE.Color(0x7fb4ff);

export interface ReaperDamageGlow {
  /** Seam colour (also its emissive colour). */
  seam: THREE.Color;
  seamIntensity: number;
}

/** 0 at the onset, 1 with the hull gone. */
export function damageLevel(hullFraction: number): number {
  return THREE.MathUtils.clamp((DAMAGE_ONSET - hullFraction) / DAMAGE_ONSET, 0, 1);
}

/**
 * The glow for a hull at `hullFraction`. `time` is simulation time and `phase` a per-ship constant, so two Reapers
 * never flicker in step; the same inputs always give the same glow.
 */
export function reaperDamageGlow(hullFraction: number, time: number, phase: number, out: ReaperDamageGlow = { seam: new THREE.Color(), seamIntensity: 0 }): ReaperDamageGlow {
  const d = damageLevel(hullFraction);
  const s = d * d * (3 - 2 * d);
  out.seam.copy(COOL);
  // Steady until half-way to destruction, then an irregular flicker that deepens toward the end.
  const unstable = Math.max(0, d - 0.5) * 2;
  const flicker = 1 - unstable * 0.45 * (0.5 + 0.5 * Math.sin(time * 9.1 + phase) * Math.sin(time * 2.3 + phase * 1.7));
  out.seamIntensity = (0.9 - 0.5 * s) * flicker;
  return out;
}

/** Mesh names that carry a Reaper's seams. */
export const REAPER_SEAM_MESHES: ReadonlySet<string> = new Set(['seams', 'reaper-arm-seam', 'reaper-static-seams']);
