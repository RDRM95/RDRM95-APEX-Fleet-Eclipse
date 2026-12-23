import { SHIP_CLASSES } from '@/data/ships';
import type { FactionId } from '@/data/types';
import { LOCATIONS, type LocationId } from '@/rendering/locations';
import { SOL_OBJECTIVE } from '@/simulation/apexObjectives';
import type { BattleConfig, FormationType } from '@/simulation/types';
import { buildCustomBattle, type CustomFleetInput } from './index';

/**
 * One continuous Prime/APEX route, independent of the existing scenario list.
 * Continuity anchors: auLibrary.ts and docs/apex/reference/APEX_Fleet_Reference.md.
 * Dates between the Titan Line and 2195, deployments and links between fronts
 * are authored for this campaign. No historical casualty figure sets a result.
 */
interface Group extends CustomFleetInput { id: string }
export interface ApexOperation {
  id: string;
  name: string;
  era: string;
  location: LocationId;
  sector: string;
  briefing: string;
  objective: string;
  /** Class IDs in the actual force, including later arrivals. */
  spotlight: readonly string[];
  distance: number;
  duration: number;
  allies: readonly Group[];
  enemies: readonly Group[];
}

function wing(id: string, faction: FactionId, name: string, formation: FormationType,
  counts: Record<string, number>, arrivalTime?: number): Group {
  return { id, faction, name, formation, counts, arrivalTime };
}

function reapers(id: string, name: string, formation: FormationType, capitals: number, destroyers: number,
  extra: Record<string, number> = {}, arrivalTime?: number, oculus?: number): Group {
  const counts = { ...extra, ...(capitals ? { reaper_capital: capitals } : {}), reaper_destroyer: destroyers };
  return { ...wing(id, 'reaper', name, formation, counts, arrivalTime), oculus };
}

export const APEX_CAMPAIGN: readonly ApexOperation[] = [
  {
    id: 'citadel', name: 'Spear and Shield', era: '2183 CE', location: 'citadel', sector: 'Widow · Serpent Nebula',
    briefing: 'Sovereign has reached the Citadel ahead of its escort. The Fifth Fleet can still get between the wards and the incoming geth. These are the first hulls to meet a Reaper in open battle.',
    objective: 'Break the heretic escort and destroy Sovereign with the Citadel fleets.',
    spotlight: ['sovereign', 'alliance_normandy_sr1', 'destiny_ascension'], distance: 85, duration: 450,
    allies: [
      wing('spear', 'alliance', 'Fifth Fleet · Spear', 'strike_wedge',
        { alliance_normandy_sr1: 1, alliance_dreadnought: 5, alliance_cruiser: 12, alliance_frigate: 20 }),
      wing('shield', 'asari', 'Citadel guard · Shield', 'defensive_screen',
        { destiny_ascension: 1, asari_cruiser: 7, asari_frigate: 12 }),
      wing('hammer', 'turian', 'Hierarchy reserve · Hammer', 'echelon',
        { turian_dreadnought: 3, turian_cruiser: 10, turian_frigate: 20 }, 35),
    ],
    enemies: [
      wing('sovereign', 'reaper', 'Sovereign', 'capital_column', { sovereign: 1 }),
      wing('heretics', 'geth', 'Heretic strike fleet', 'pincer',
        { geth_dreadnought: 2, geth_cruiser: 24, geth_frigate: 38 }, 10),
    ],
  },
  {
    id: 'omega-four', name: 'Through Omega 4', era: '2185 CE', location: 'collector_base', sector: 'Omega 4 Relay · Galactic Core',
    briefing: 'The wreckage at the Citadel ended the debate over rearmament. Shared yards are turning out new hulls. The SR-2 has found a navigable route through the debris field beyond Omega 4.',
    objective: 'Clear the Collector pickets and open a return passage for the joint squadron.',
    spotlight: ['normandy_sr2', 'collector_cruiser', 'cerberus_nemesis'], distance: 68, duration: 360,
    allies: [
      wing('pathfinders', 'alliance', 'Normandy flight', 'dispersed',
        { normandy_sr2: 1, alliance_frigate_thanix: 4, alliance_cruiser: 2 }),
      wing('shadow', 'cerberus', 'Cerberus electronic screen', 'echelon',
        { cerberus_nemesis: 2, cerberus_frigate: 5 }, 25),
    ],
    enemies: [{ ...wing('collectors', 'reaper', 'Collector pickets', 'pincer', { collector_cruiser: 6 }), oculus: 4 }],
  },
  {
    id: 'bahak', name: 'The Relay Ambush', era: '2185 CE', location: 'relay', sector: 'Alpha Relay · Bahak',
    briefing: 'Two days of warning got the last convoy off Aratoht. The incoming Reapers will drop out of FTL on a direct course for Alpha. An asteroid is already on its way to the relay.',
    objective: 'Time the impact for the fleet’s exit from FTL. The APEX record shows a quarter of the armada lost and six months gained.',
    spotlight: ['reaper_capital', 'reaper_destroyer'], distance: 0, duration: 0,
    allies: [], enemies: [],
  },
  {
    id: 'kharshan', name: 'The Khar’shan Line', era: '2186 CE', location: 'kharshan', sector: 'Harsa · Kite’s Nest',
    briefing: 'Alpha took a quarter of the invasion fleet with it. Six months later, the survivors have reached Harsa. Batarian patrols are still transmitting. Alliance ships have answered, and a Black Fleet detachment is coming in above them.',
    objective: 'Defeat the spearhead on the Khar’shan approach. The Black Fleet joins after 28 seconds.',
    spotlight: ['alliance_aegis_command', 'cerberus_omaha'], distance: 180, duration: 590,
    allies: [
      wing('harsa', 'alliance', 'Harsa relief force', 'line_abreast',
        { alliance_aegis_command: 7, alliance_omaha: 3, alliance_dreadnought: 28, alliance_cruiser: 68, alliance_frigate_thanix: 130 }),
      wing('hades', 'cerberus', 'Black Fleet · HADES', 'strike_wedge',
        { cerberus_omaha: 1, cerberus_dreadnought: 11, cerberus_cruiser: 28 }, 28),
    ],
    enemies: [reapers('survivors', 'Bahak survivors', 'capital_column', 24, 110)],
  },
  {
    id: 'arcturus', name: 'Fortress Arcturus', era: '2186 CE', location: 'deep_space', sector: 'Arcturus · Arcturus Stream',
    briefing: 'The Harsa contact was only one prong. A second force is bearing down on the relay junction that leads to Sol. Parliament has moved. The station approaches now belong to the fleet.',
    objective: 'Hold the junction with the orbital batteries and break the column before it can regroup.',
    spotlight: ['alliance_orbital_station', 'alliance_defence_platform', 'alliance_torpedo_platform'], distance: 144, duration: 550,
    allies: [
      wing('bastion', 'alliance', 'Arcturus bastion', 'defensive_screen',
        { alliance_orbital_station: 1, alliance_defence_platform: 8, alliance_torpedo_platform: 4,
          alliance_omaha: 3, alliance_aegis_command: 5, alliance_dreadnought: 12, alliance_cruiser: 65, alliance_frigate: 90 }),
      wing('pursuit', 'cerberus', 'Black Fleet reserve', 'strike_wedge',
        { cerberus_dreadnought: 9, cerberus_cruiser: 23 }, 72),
    ],
    enemies: [reapers('first', 'Relay breakthrough force', 'strike_wedge', 21, 88, {}, undefined, 2)],
  },
  {
    id: 'first-sol', name: 'First Defence of Earth', era: '2186 CE', location: 'earth_orbit', sector: 'Earth–Luna · Sol',
    briefing: 'Ninety-one Reapers have slipped past Arcturus. Earth has three hundred hulls in position. The APEX record lists 121 survivors. Your losses depend on the fight.',
    objective: 'Defeat the first attack on Sol. At full strength, compare survivors with the historical 121.',
    spotlight: ['alliance_valkyrie', 'alliance_omaha', 'alliance_carrier'], distance: 155, duration: 630,
    allies: [wing('sol', 'alliance', 'Sol Defence Fleet', 'line_abreast',
      { alliance_valkyrie: 1, alliance_omaha: 4, alliance_aegis_command: 6, alliance_dreadnought: 37,
        alliance_cruiser: 100, alliance_frigate_thanix: 150, alliance_carrier: 2 })],
    enemies: [reapers('breach', 'The ninety-one', 'capital_column', 22, 69)],
  },
  {
    id: 'palaven', name: 'Palaven Holds', era: '2186 CE', location: 'palaven_orbit', sector: 'Menae · Trebia',
    briefing: 'Sol can spare a reserve. The Hierarchy has kept its line in orbit and is turning damaged ships around at Menae. The Reapers have identified the transfer route.',
    objective: 'Keep the Hierarchy in action until the Alliance arrives at 90 seconds. Defeat the spearhead.',
    spotlight: ['turian_dreadnought', 'alliance_aegis_command'], distance: 145, duration: 520,
    allies: [
      wing('menae', 'turian', 'Menae line', 'line_abreast',
        { turian_dreadnought: 20, turian_cruiser: 65, turian_frigate: 90 }),
      wing('expedition', 'alliance', 'Sol expeditionary reserve', 'defensive_screen',
        { alliance_aegis_command: 7, alliance_cruiser: 22 }, 90),
    ],
    enemies: [reapers('pursuit', 'Palaven spearhead', 'strike_wedge', 23, 86)],
  },
  {
    id: 'rannoch', name: 'One Fleet at Rannoch', era: '2186 CE', location: 'rannoch_orbit', sector: 'Tikkun · Perseus Veil',
    briefing: 'The early accord preserved both fleets. Quarian heavy ships cover the liveships as the geth fold their formations through the gaps. A Reaper detachment is closing on the combined repair fleet.',
    objective: 'Break the occupation force with the joint fleet. Keep the liveships behind the heavy line.',
    spotlight: ['quarian_liveship', 'geth_dreadnought'], distance: 125, duration: 500,
    allies: [
      wing('migrant', 'quarian', 'Migrant Fleet · Heavy and Patrol', 'carrier_shell',
        { quarian_liveship: 2, quarian_heavy: 12, quarian_cruiser: 36, quarian_frigate: 14 }),
      wing('consensus', 'geth', 'Consensus naval group', 'line_abreast',
        { geth_dreadnought: 3, geth_cruiser: 34, geth_frigate: 52 }, 20),
    ],
    enemies: [reapers('occupation', 'Tikkun occupation fleet', 'capital_column', 8, 42, {}, undefined, 3)],
  },
  {
    id: 'horizon', name: 'Horizon Guard', era: '2187 CE', location: 'horizon', sector: 'Iera · Shadow Sea',
    briefing: 'The capital fleets are tied down. One command ship and a handful of patrols stand between a Reaper pursuit group and the evacuation route. Transport and processing hulls are moving under escort.',
    objective: 'Clear the corridor of the pursuit group. The evacuation itself remains outside the battle.',
    spotlight: ['reaper_transport', 'reaper_processor', 'alliance_frigate_javelin'], distance: 105, duration: 470,
    allies: [wing('guard', 'alliance', 'Horizon Guard', 'defensive_screen',
      { alliance_aegis_command: 1, alliance_cruiser: 6, alliance_frigate: 21, alliance_frigate_javelin: 6 })],
    enemies: [reapers('pursuit', 'Iera pursuit group', 'strike_wedge', 5, 25, { reaper_transport: 3, reaper_processor: 1 })],
  },
  {
    id: 'thessia', name: 'The Republics Stand', era: '2187 CE', location: 'thessia_orbit', sector: 'Parnitha · Athena Nebula',
    briefing: 'The Republics have committed Destiny Ascension to a second siege. Salarian ships are bringing fresh sensor tracks in from the outer system. The Alliance reserve is still two jumps away.',
    objective: 'Hold the orbital lanes and defeat the siege fleet. Alliance relief arrives at 110 seconds.',
    spotlight: ['destiny_ascension', 'salarian_dreadnought'], distance: 145, duration: 560,
    allies: [
      wing('republics', 'asari', 'Republics defence fleet', 'defensive_screen',
        { destiny_ascension: 1, asari_dreadnought: 22, asari_cruiser: 90, asari_frigate: 25 }),
      wing('stg', 'salarian', 'Union reconnaissance group', 'dispersed',
        { salarian_dreadnought: 2, salarian_cruiser: 4, salarian_frigate: 12 }, 32),
      wing('relief', 'alliance', 'Alliance capital reserve', 'line_abreast',
        { alliance_aegis_command: 4, alliance_dreadnought: 12 }, 110),
    ],
    enemies: [reapers('siege', 'Thessian siege fleet', 'pincer', 29, 90)],
  },
  {
    id: 'omega', name: 'The Omega Batteries', era: '2188 CE', location: 'deep_space', sector: 'Sahrabarik · Omega Nebula',
    briefing: 'The Hegemony’s surviving ships have joined independent squadrons in the Terminus Compact. The war effort now depends on traffic through Omega. The Black Fleet has agreed to defend the approaches.',
    objective: 'Repel the blockade with the Compact. Cerberus joins the fight after 55 seconds.',
    spotlight: ['compact_siege', 'cerberus_atlas', 'cerberus_phantom'], distance: 136, duration: 490,
    allies: [
      wing('compact', 'terminus_compact', 'Terminus Compact', 'strike_wedge', { compact_siege: 17, compact_gunship: 98 }),
      wing('omega', 'cerberus', 'Black Fleet · Omega group', 'echelon',
        { cerberus_dreadnought: 11, cerberus_atlas: 10, cerberus_phantom: 12, cerberus_cruiser: 13 }, 55),
    ],
    enemies: [reapers('blockade', 'Terminus blockade', 'defensive_screen', 11, 52)],
  },
  {
    id: 'titan-line', name: 'The Titan Line', era: '2188 CE', location: 'deep_space', sector: 'Outer patrol line · Arcturus Stream',
    briefing: 'The wartime yards have delivered two Titans and the Hierarchy’s first Imperator. Together they can meet a Reaper capital line on equal terms. Each carries only a handful of KRONOS rounds.',
    objective: 'Break the capital line with the joint Alliance and Hierarchy battle groups.',
    spotlight: ['alliance_titan', 'turian_imperator', 'alliance_agincourt', 'turian_praetor'], distance: 190, duration: 560,
    allies: [
      wing('titan', 'alliance', 'Titan battle group', 'line_abreast',
        { alliance_titan: 2, alliance_agincourt: 4, alliance_dreadnought: 10, alliance_cruiser: 40, alliance_frigate_thanix: 70 }),
      wing('imperator', 'turian', 'Hierarchy siege group', 'carrier_shell',
        { turian_imperator: 1, turian_praetor: 1, turian_dreadnought: 6, turian_cruiser: 20, turian_frigate: 30 }),
    ],
    enemies: [reapers('line', 'Reaper capital line', 'strike_wedge', 40, 120, {}, undefined, 2)],
  },
  {
    id: 'klendagon', name: 'Project Klendagon', era: '2190 CE', location: 'deep_space', sector: 'Century · Hawking Eta',
    briefing: 'Cerberus has spent years studying the ancient strike that scarred Klendagon and killed a Reaper. A single prototype has left the yard. A Reaper column has followed it into the outer system.',
    objective: 'Meet the column with the Black Fleet and its prototype. The sentry batteries cannot follow a pursuit.',
    spotlight: ['cerberus_klendagon', 'cerberus_sentry_battery', 'cerberus_defence_platform'], distance: 188, duration: 570,
    allies: [
      wing('prototype', 'cerberus', 'Project Klendagon', 'capital_column',
        { cerberus_klendagon: 1, cerberus_carrier: 1, cerberus_dreadnought: 4, cerberus_atlas: 10, cerberus_phantom: 12 }),
      wing('yard', 'cerberus', 'Outer yard guard', 'line_abreast',
        { cerberus_sentry_battery: 6, cerberus_defence_platform: 4, cerberus_nemesis: 8 }),
    ],
    enemies: [reapers('hunters', 'Reaper pursuit column', 'capital_column', 9, 37, {}, undefined, 4)],
  },
  {
    id: 'utah', name: 'The Silent Run', era: '2192 CE', location: 'eden_prime', sector: 'Utopia · Exodus Cluster',
    briefing: 'Reaper traffic is vanishing from occupied systems. Normandy flight has found the missing ships running silent towards the Local Cluster. The SR-4 can keep pace with the scouts while carrying a dreadnought’s battery.',
    objective: 'Intercept the withdrawing formation and defeat its escort with the Utah group.',
    spotlight: ['normandy_sr2', 'normandy_sr3', 'utah_sr4'], distance: 340, duration: 600,
    allies: [
      wing('utah', 'alliance', 'Normandy flight', 'echelon', { normandy_sr2: 1, normandy_sr3: 1, utah_sr4: 1 }),
      wing('pursuit', 'alliance', 'Fast pursuit group', 'pincer',
        { alliance_strike_cruiser: 9, alliance_frigate_javelin: 16, alliance_frigate_thanix: 20 }, 35),
    ],
    enemies: [reapers('withdrawal', 'Returning patrol', 'capital_column', 4, 16)],
  },
  {
    id: 'charon', name: 'The Empty Lanes', era: '2194 CE', location: 'relay', sector: 'Charon Relay · Sol',
    briefing: 'The distant fronts have gone quiet. No processing ships accompany the contacts at Charon. The Reapers are testing the time it takes the Alliance to bring its reserve from Earth.',
    objective: 'Drive the reconnaissance force out of the outer system. The reserve arrives after 60 seconds.',
    spotlight: ['alliance_escort_carrier', 'alliance_strike_cruiser', 'cerberus_carrier'], distance: 172, duration: 500,
    allies: [
      wing('charon', 'alliance', 'Charon guard', 'carrier_shell',
        { alliance_escort_carrier: 3, alliance_strike_cruiser: 18, alliance_frigate_javelin: 24, alliance_dreadnought: 7 }),
      wing('reserve', 'cerberus', 'Joint reserve', 'strike_wedge',
        { cerberus_carrier: 2, cerberus_omaha: 1, cerberus_dreadnought: 5, cerberus_cruiser: 20 }, 60),
    ],
    enemies: [reapers('probe', 'Outer Sol reconnaissance', 'dispersed', 10, 55, {}, undefined, 3)],
  },
  {
    id: 'second-earth', name: 'Second Defence of Earth', era: '2195 CE', location: 'earth_orbit', sector: 'Earth–Luna · Sol',
    briefing: 'After nine years, every viable Reaper projection requires Sol to fall. Harbinger accepts near-ruinous losses to disable the Alliance, then isolate the other fleets. Every remaining warship is committed. They bypass population centres and harvest only to replace troops. The Black Fleet arrives at 70 seconds. Harbinger follows at 115.',
    objective: SOL_OBJECTIVE, spotlight: ['harbinger', 'alliance_titan', 'alliance_valkyrie', 'cerberus_klendagon'],
    distance: 183, duration: 480,
    // The owner's four fleet totals are the assigned strength before
    // hangar launches. The simulator still launches each carried wing.
    allies: [
      wing('sol', 'alliance', 'Sol Defence Fleet', 'defensive_screen', {
        alliance_titan: 8, alliance_valkyrie: 1, alliance_omaha: 12, alliance_aegis_command: 36,
        alliance_agincourt: 9, alliance_dreadnought: 145, normandy_sr2: 1, normandy_sr3: 1, utah_sr4: 1,
        alliance_orbital_station: 8, alliance_defence_platform: 54, alliance_torpedo_platform: 30,
        alliance_carrier: 18, alliance_escort_carrier: 18, alliance_strike_cruiser: 302,
        alliance_cruiser: 1100, alliance_frigate_thanix: 1200, alliance_frigate_javelin: 700, alliance_frigate: 2050,
      }),
      wing('black-fleet', 'cerberus', 'Black Fleet · final reserve', 'strike_wedge', {
        cerberus_klendagon: 1, cerberus_omaha: 12, cerberus_dreadnought: 121, cerberus_carrier: 44,
        cerberus_atlas: 198, cerberus_nemesis: 210, cerberus_cruiser: 852, cerberus_phantom: 760, cerberus_frigate: 1353,
      }, 70),
    ],
    enemies: [
      reapers('vanguard', 'First wave · Sol breach', 'pincer', 386, 1215, {}, undefined, 2),
      reapers('harbinger', 'Harbinger · last commitment', 'capital_column', 514, 990, { harbinger: 1 }, 115, 2),
    ],
  },
];

/** Scale the flotilla as a whole. Keep one of every authored class, so
 * small presentations retain the command ships and every supporting role. */
function scaledGroup(group: Group, scale: number): CustomFleetInput {
  const rows = Object.entries(group.counts).map(([id, count]) => {
    if (SHIP_CLASSES[id]?.faction !== group.faction) throw Error('Invalid campaign ship ' + id);
    return { id, exact: count * scale, n: Math.max(1, Math.floor(count * scale)) };
  });
  const target = Math.max(rows.length, Math.round(rows.reduce((sum, row) => sum + row.exact, 0)));
  let difference = target - rows.reduce((sum, row) => sum + row.n, 0);
  while (difference) {
    const change = Math.sign(difference);
    let best = -Infinity, index = -1;
    for (const [i, row] of rows.entries()) {
      if (change < 0 && row.n === 1) continue;
      const priority = change * (row.exact - row.n);
      if (priority > best) { best = priority; index = i; }
    }
    rows[index].n += change;
    difference -= change;
  }
  return { ...group, counts: Object.fromEntries(rows.map(row => [row.id, row.n])) };
}

/** Build a fresh commandable 3D engagement without adding the campaign
 * chapters to the existing standalone scenario or random battle pools. */
export function buildApexOperation(id: string, seed: number, scale = 1): BattleConfig {
  const op = APEX_CAMPAIGN.find(item => item.id === id);
  if (!op) throw Error('Unknown APEX operation ' + id);
  if (id === 'bahak') throw Error('Bahak is a timed asteroid strike. Open the relay event instead of a fleet battle.');
  if (!Number.isFinite(scale) || scale <= 0 || scale > 1) throw RangeError('Campaign scale must be in (0, 1].');
  const [sideA, ...extraA] = op.allies.map(group => scaledGroup(group, scale));
  const [sideB, ...extraB] = op.enemies.map(group => scaledGroup(group, scale));
  const config = buildCustomBattle({
    sideA, sideB, extraA, extraB, seed, rulesId: 'prime_apex', theatreLayout: 'three_dimensional',
    environment: LOCATIONS[op.location].environment, startingDistanceKm: op.distance,
    maxDuration: op.duration, ftlTransit: true,
  });
  const groups = [op.allies[0], op.enemies[0], ...op.allies.slice(1), ...op.enemies.slice(1)];
  return {
    ...config, id: 'apex-' + id + '-' + seed + '-' + scale, scenarioId: 'apex-' + id, alternateHistory: true,
    name: op.name, objective: op.objective,
    worldState: { ...config.worldState, orbitalLocation: op.location, campaignScale: String(scale) },
    fleets: config.fleets.map((fleet, i) => ({ ...fleet, id: groups[i].id })),
  };
}
