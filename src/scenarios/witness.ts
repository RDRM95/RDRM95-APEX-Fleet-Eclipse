import type { CustomBattleInput } from './index';

export const WITNESS_SEED = 2186;

/** The Centurion launches behind the prototype. Its fighters overtake the
 * charging ship on their normal approach to the destroyers. No ship orders,
 * camera instructions or combat overrides are embedded in this encounter. */
export function witnessFlight(seed: number): CustomBattleInput & { location: 'earth_orbit' } {
  return {
    seed, rulesId: 'prime_apex', rosterMode: 'mass_effect',
    environment: 'earth_orbit', location: 'earth_orbit', theatreLayout: 'three_dimensional',
    startingDistanceKm: 74, engagementRange: 'standard', maxDuration: 420,
    sideA: {
      name: 'Rift patrol', faction: 'cerberus', formation: 'capital_column', spacing: 'wide',
      counts: { cerberus_klendagon: 1, cerberus_carrier: 1, cerberus_cruiser: 2, cerberus_frigate: 2 },
    },
    sideB: {
      name: 'Sovereign’s vanguard', faction: 'reaper', formation: 'strike_wedge',
      counts: { sovereign: 1, reaper_destroyer: 5 }, oculus: 0,
    },
  };
}
