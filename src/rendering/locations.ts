import type { BattleConfig, Environment } from '@/simulation/types';

function site(name: string, system: string, cluster: string, note: string, environment: Environment = 'deep_space') {
  return { name, system, cluster, note, environment };
}

/** Places in the existing campaign and additional settings for custom encounters.
 * A scenery choice never changes forces, rules, time, or the simulation seed. */
export const LOCATIONS = {
  earth_orbit: site('Earth', 'Sol', 'Local Cluster', 'Alliance fleets converge over the human homeworld. Luna guards the inner approach to Earth.', 'earth_orbit'),
  luna_orbit: site('Luna', 'Sol', 'Local Cluster', 'Low orbit over the Moon, close enough to see the craters turn below. Teraton guns stand in the regolith and fire up past the fleets. Earth hangs above the horizon.'),
  relay: site('Charon Relay', 'Sol', 'Local Cluster', 'Beyond Pluto, the relay once encased in ice links Sol to Arcturus. A narrow corridor leads back to Earth.', 'relay'),
  citadel: site('The Citadel', 'Widow', 'Serpent Nebula', 'Five immense wards rise from the Presidium ring. The station sits inside a dense nebula at the heart of Council space.', 'citadel'),
  palaven_orbit: site('Palaven', 'Trebia', 'Apien Crest', 'Fires scar the turian homeworld. On Menae, ground forces hold the approach beneath a second moon, Nanus.', 'palaven_orbit'),
  thessia_orbit: site('Thessia', 'Parnitha', 'Athena Nebula', 'Element zero runs through the biosphere of the asari homeworld. The republics built their cities around its coasts.', 'thessia_orbit'),
  surkesh_orbit: site('Sur’Kesh', 'Pranas', 'Annos Basin', 'Beneath the cloud decks, dense jungles and shallow seas shelter the salarian homeworld and its research stations.', 'surkesh_orbit'),
  rannoch_orbit: site('Rannoch', 'Tikkun', 'Perseus Veil', 'The quarians once named this world a walled garden. After centuries in exile, the Migrant Fleet returns to its dry, bright shores.', 'rannoch_orbit'),
  tuchanka: site('Tuchanka', 'Aralakh', 'Krogan DMZ', 'A nuclear winter left the krogan homeworld in ruins. The Shroud disperses atmospheric compounds over the remaining settlements.'),
  eden_prime: site('Eden Prime', 'Utopia', 'Exodus Cluster', 'A Prothean beacon lay buried beneath Alliance farmland here. The colony sits on a contested route into the Attican Traverse.'),
  horizon: site('Horizon', 'Iera', 'Shadow Sea', 'A human colony at the edge of the Terminus Systems, Horizon became a target for the Collectors. The Sanctuary complex lies below.'),
  illium: site('Illium', 'Tasale', 'Crescent Nebula', 'Extreme surface heat drives commerce high above the ground. Ships approaching Nos Astra pass through a dense network of trade lanes.'),
  kharshan: site('Khar’shan', 'Harsa', 'Kite’s Nest', 'The batarian homeworld stood in the path of the first Reaper push through the Hegemony. Its relay approaches went silent early in the war.'),
  noveria: site('Noveria', 'Pax', 'Horse Head Nebula', 'Snowfields cover the corporate research enclaves. Traffic bound for the glaciers funnels through the port at Hanshan.'),
  collector_base: site('Collector Base', 'Omega 4 Relay', 'Galactic Core', 'Beyond the relay lies a graveyard of ships. The Collectors built their station among the wrecks, deep inside the galactic core.'),
  dark_space: site('Dark Space', 'Beyond the rim', 'Intergalactic space', 'From the cold between galaxies, the Milky Way fits in a single field of view. The Reapers waited here between harvests.'),
  deep_space: site('Deep Space', 'Open transit', 'Milky Way', 'The crowded plane of the galaxy cuts across the sky. No nearby world or station marks the battle line.'),
  mars_orbit: site('Mars', 'Sol', 'Local Cluster', 'The polar archives sit below a veil of red dust. Phobos crosses above the shipping lane between the archives and the Alliance yards.'),
  menae_orbit: site('Menae', 'Trebia', 'Apien Crest', 'Fires burn across Palaven. The last Hierarchy transports are climbing out of the crater fields of Menae into the evacuation corridor.'),
  arcturus: site('Arcturus Station', 'Arcturus', 'Arcturus Stream', 'The Alliance controls the approaches to Sol from here. Docking cradles and habitation rings crowd the junction of three relay routes.'),
} as const;

export type LocationId = keyof typeof LOCATIONS;
export const locationIds = Object.keys(LOCATIONS) as LocationId[];

export function isLocation(id: unknown): id is LocationId {
  return typeof id === 'string' && Object.hasOwn(LOCATIONS, id);
}

const campaignLocations = new Map<string, LocationId>([
  ['krogan_dmz', 'tuchanka'], ['exodus', 'eden_prime'], ['horizon', 'horizon'],
  ['tasale', 'illium'], ['kite_nest', 'kharshan'], ['pax', 'noveria'],
]);

export function battleLocation(config: Pick<BattleConfig, 'scenarioId' | 'environment' | 'worldState'>): LocationId {
  const state = config.worldState;
  if (config.scenarioId === 'campaign') {
    const place = campaignLocations.get(state?.campaignSystem ?? '');
    if (place) return place;
  }
  if (config.scenarioId === 'apex_horizon_guard') return 'horizon';
  const place = state?.orbitalLocation;
  if ((config.scenarioId === 'custom' || config.scenarioId.startsWith('apex-')) && isLocation(place) && LOCATIONS[place].environment === config.environment)
    return place;
  return config.environment;
}

export function missionLocation(scenario: { id: string; environment: Environment }): LocationId {
  return battleLocation({scenarioId: scenario.id, environment: scenario.environment});
}
