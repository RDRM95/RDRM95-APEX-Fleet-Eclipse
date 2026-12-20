import type { CustomBattleInput } from './index';

/** Opt-in Fleet builder duel. Keep the selected seed and avoid the global
 * operation list so neither vessel becomes a routine random encounter. */
export function klendagonDuel(seed: number): CustomBattleInput {
  return {
    seed, rulesId: 'prime_apex', rosterMode: 'mass_effect',
    environment: 'deep_space', theatreLayout: 'three_dimensional',
    startingDistanceKm: 94, engagementRange: 'standard', maxDuration: 420,
    sideA: {
      name: 'Project Klendagon', faction: 'cerberus', formation: 'capital_column',
      counts: { cerberus_klendagon: 1 },
    },
    sideB: {
      name: 'Sovereign', faction: 'reaper', formation: 'capital_column',
      counts: { sovereign: 1 }, oculus: 0,
    },
  };
}

export const KLENDAGON_BRIEFING = 'In this alternate timeline the Illusive Man chooses Destroy. Obsessed with the ancient shot that scarred Klendagon and killed a Reaper, he commits Cerberus to a single prototype. Its first opponent is Sovereign.';
