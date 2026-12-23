import type { CustomBattleInput } from './index';

/** An editable alternate-timeline encounter. The four hulls share normal
 * formation orders, with no scripted winner or extra support waves. */
export function normandyFlight(seed: number): CustomBattleInput & { location: 'relay' } {
  return {
    seed, rulesId: 'prime_apex', rosterMode: 'mass_effect',
    environment: 'relay', location: 'relay', theatreLayout: 'three_dimensional',
    startingDistanceKm: 54, engagementRange: 'standard', maxDuration: 420,
    sideA: {
      name: 'Normandy Flight', faction: 'alliance', formation: 'strike_wedge',
      counts: { alliance_normandy_sr1: 1, normandy_sr2: 1, normandy_sr3: 1, utah_sr4: 1 },
    },
    sideB: {
      name: 'Cerberus Intercept Group', faction: 'cerberus', formation: 'line_abreast',
      counts: { cerberus_omaha: 1, cerberus_dreadnought: 1, cerberus_cruiser: 2, cerberus_frigate: 3 },
    },
  };
}
