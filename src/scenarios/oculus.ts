import type { BattleConfig } from '@/simulation/types';

/**
 * How many Oculus the Reapers fly in a battle the player starts.
 *
 * - `rules`: as the rules say and no more. Oculus are launched only under Reaper Hardcore rules, four to a
 *   capital ship and no more than 24 to a fleet. This is what every battle did before 11 Dec 2026, and what a
 *   battle built in code (a test, a comparison, the benchmark) still does.
 * - `wings`: eight to each ship that carries them, under any rules.
 * - `swarm`: sixteen to each.
 *
 * The owner found the Oculus too few (11 Dec 2026), so a battle started from the game takes `wings` unless the
 * player chooses otherwise in Settings.
 */
export type OculusSetting = 'rules' | 'wings' | 'swarm';
export const OCULUS_DEFAULT: OculusSetting = 'wings';
export const OCULUS_PER_SHIP: Record<OculusSetting, number | undefined> = { rules: undefined, wings: 8, swarm: 16 };
export const OCULUS_LABELS: Record<OculusSetting, string> = {
  rules: 'By the rules: Reaper Hardcore only, 4 a capital ship',
  wings: 'Wings: 8 from each ship that carries them',
  swarm: 'Swarm: 16 from each ship that carries them',
};

/**
 * The battle with the setting applied: each Reaper fleet that was not given a number of its own takes the
 * setting's. The battle passed in is not changed; with nothing to apply it is returned as it is.
 */
export function withOculus(config: BattleConfig, setting: OculusSetting): BattleConfig {
  const each = OCULUS_PER_SHIP[setting];
  if (each === undefined || !config.fleets.some(f => f.faction === 'reaper' && f.oculus === undefined)) return config;
  return { ...config, fleets: config.fleets.map(f => (f.faction === 'reaper' && f.oculus === undefined ? { ...f, oculus: each } : f)) };
}
