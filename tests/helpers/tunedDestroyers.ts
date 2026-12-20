import type { BattleConfig } from '@/simulation/types';

/**
 * The battle with the Reaper destroyer the standard battles were tuned with, whatever its timeline chooses.
 *
 * Since 18 Dec 2026 the humanity-side alternate timelines (Prime/Apex among them) take the Codex's destroyer,
 * which dies and kills several times faster (timelines/rules.ts, CODEX_DESTROYER). Some tests use a Prime/Apex
 * battle not for its outcome but as a long, busy fixture on which to measure how fleets hold their shape, how
 * much of a battle hulls spend firing, or what the camera director picks; their thresholds were measured on that
 * battle as it was. They keep it as it was, through this.
 */
export const withTunedDestroyers = (config: BattleConfig): BattleConfig =>
  ({ ...config, rules: { ...config.rules, special: { ...config.rules.special, codexDestroyers: false } } });
