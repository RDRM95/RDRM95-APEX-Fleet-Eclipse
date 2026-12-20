import type { FactionId } from '@/data/types';
import type { FleetSpec, FormationType } from '@/simulation/types';
import type { ScenarioDef } from './index';

export const CONVERGENCE = 'convergence';
export const CONVERGENCE_RULES = 'multiverse_crossover';
export const LAST_RELIEF = 'convergence-home';
export const EARTH_REPLY_DELAY = 4.8;
export const EARTH_REPLY_DURATION = 6;
export const OPERATIONS = { vanguard: 1, armada: 4, galaxy: 14 } as const;
export type OperationSize = keyof typeof OPERATIONS;

// One invitation per navy. Keep the positions independent of roster order so
// the last reinforcements don't spend the rest of the battle crossing the map.
interface Passage {
  key: string;
  faction: FactionId;
  name: string;
  at: number;
  x: number;
  z: number;
  formation: FormationType;
  line: string;
  counts: Record<string, number>;
}
export const PASSAGES: readonly Passage[] = [
  { key: 'sol', faction: 'alliance', name: 'Sol Home Fleet', at: 0, x: 0, z: -48, formation: 'line_abreast',
    line: 'All stations, keep the relay open. Someone out there heard us.',
    counts: { alliance_titan: 1, alliance_dreadnought: 5, alliance_cruiser: 12, alliance_frigate: 19 } },
  { key: 'hierarchy', faction: 'turian', name: 'Palaven Guard', at: 0, x: -19, z: -41, formation: 'defensive_screen',
    line: 'We still owe you for Palaven.', counts: { turian_dreadnought: 2, turian_cruiser: 5, turian_frigate: 8 } },
  { key: 'harvest', faction: 'reaper', name: 'Harvest vanguard', at: 0, x: 0, z: 48, formation: 'capital_column',
    line: 'The first wave has crossed the lunar perimeter.', counts: { reaper_capital: 9, reaper_destroyer: 26 } },
  { key: 'stg', faction: 'salarian', name: 'STG Relay Watch', at: 6, x: 23, z: -39, formation: 'dispersed',
    line: 'One distress call. Multiple replies. All of them from Earth.',
    counts: { salarian_cruiser: 3, salarian_frigate: 7 } },
  { key: 'republics', faction: 'asari', name: 'Republics Guard', at: 13, x: -27, z: -33, formation: 'line_abreast',
    line: 'Thessia has ships to spare. We sent every one.',
    counts: { destiny_ascension: 1, asari_cruiser: 5, asari_frigate: 6 } },
  { key: 'rannoch', faction: 'quarian', name: 'Rannoch patrol', at: 20, x: 30, z: -29, formation: 'defensive_screen',
    line: 'Earth, we’re bringing the neighbours.', counts: { quarian_heavy: 3, quarian_cruiser: 5, quarian_frigate: 4 } },
  { key: 'consensus', faction: 'geth', name: 'Geth Consensus', at: 25, x: 35, z: -22, formation: 'strike_wedge',
    line: 'We confirm the quarian transmission. We are the neighbours.',
    counts: { geth_dreadnought: 2, geth_cruiser: 4, geth_frigate: 6 } },
  { key: 'black', faction: 'cerberus', name: 'Black Fleet', at: 32, x: -29, z: -18, formation: 'strike_wedge',
    line: 'Alliance, your left flank is covered. Argue about the paint later.',
    counts: { cerberus_omaha: 1, cerberus_cruiser: 5, cerberus_frigate: 7 } },
  { key: 'echo', faction: 'unsc', name: 'UNSC Home Guard', at: 40, x: -23, z: -28, formation: 'line_abreast',
    line: 'We have the same moon. Our clocks are four centuries apart.',
    counts: { unsc_marathon: 2, unsc_halberd: 3, unsc_paris: 6 } },
  { key: 'swords', faction: 'sangheili', name: 'Swords of Sanghelios', at: 48, x: 25, z: -19, formation: 'strike_wedge',
    line: 'Our allies crossed first. Our oath crosses with them.',
    counts: { sos_dawn: 1, sos_vigil: 3, sos_talon: 6 } },
  { key: 'rescue', faction: 'starfleet', name: 'Starfleet Rescue Group', at: 56, x: 14, z: -25, formation: 'defensive_screen',
    line: 'We read the lifeboat signals. Send every survivor our way.',
    counts: { sf_odyssia: 1, sf_wayfarer: 3, sf_kestrel: 6 } },
  { key: 'breach', faction: 'reaper', name: 'Second harvest wave', at: 64, x: -11, z: 37, formation: 'capital_column',
    line: 'New Reaper contacts above the pole. The whole horizon just went dark.',
    counts: { harbinger: 1, reaper_capital: 7, reaper_destroyer: 24 } },
  { key: 'terra', faction: 'imperium', name: 'Battlefleet Terra', at: 72, x: -20, z: -36, formation: 'capital_column',
    line: 'In our sky we call her Terra. She is ours to defend as well.',
    counts: { imperium_lunar: 2 } },
  { key: 'truce', faction: 'galactic_empire', name: 'Imperial Expedition', at: 80, x: 30, z: -13, formation: 'line_abreast',
    line: 'Our truce holds until the last machine falls. Clear us a lane.',
    counts: { empire_meridian: 1, empire_palisade: 4, empire_sabre: 8 } },
  { key: 'home', faction: 'super_earth', name: 'Helldiver Relief Fleet', at: 88, x: -16, z: -12, formation: 'strike_wedge',
    line: 'Super Earth to Earth. Every district voted. Every district sent ships.',
    counts: { se_bastion: 2, se_vanguard: 6, se_picket: 12 } },
];
const singletons = new Set(['alliance_titan', 'cerberus_omaha', 'destiny_ascension', 'harbinger']);

const lastStandWaves: Record<string, Record<string, number>> = {
  harvest: { reaper_capital: 13, reaper_destroyer: 34 },
  breach: { harbinger: 1, reaper_capital: 13, reaper_destroyer: 35 },
};

export function operationFleets(size: OperationSize, lastStand = false): FleetSpec[] {
  const multiple = OPERATIONS[size];
  return PASSAGES.map(({ key, faction, name, at, x, z, formation, counts }) => {
    const allied = faction !== 'reaper';
    const reach = Math.hypot(x, z);
    return {
      id: 'convergence-' + key, name, faction, side: allied ? 'A' : 'B',
      position: { x, y: 0, z }, heading: { x: -x / reach, y: 0, z: -z / reach },
      formation, playerControlled: allied, arrivalTime: at,
      ships: Object.entries((lastStand && lastStandWaves[key]) || counts).map(([classId, base]) => ({
        classId, count: singletons.has(classId) ? 1 : base * multiple,
      })),
    };
  });
}

const name = 'Every Earth Answers';
const objective = 'Defend Earth. Destroy both Reaper waves or hold a greater share of your fleet strength when time runs out.';
const maxDuration = 480;
export const convergence: ScenarioDef = {
  id: CONVERGENCE, name, objective, maxDuration, auOnly: true, recommendedRules: [CONVERGENCE_RULES],
  subtitle: 'A distress call from Sol reaches Earths in other universes.',
  environment: 'earth_orbit',
  description: 'A damaged relay is repeating the Alliance distress call across parallel histories. Hold the orbital line as the replies turn into fleets. You command every allied formation as it arrives.',
  briefing: ['APEX crossover AU · Sol system', 'The quarians and geth stand together. Cerberus is unindoctrinated. The Galactic Empire has accepted a temporary truce.', 'Reinforcements may arrive early if their line collapses. The outcome follows normal fleet combat.'],
  worldState: [
    { id: 'operation_size', kind: 'au', label: 'Battle size', description: 'Formation strength', default: 'vanguard',
      choices: [
        { id: 'vanguard', label: 'Vanguard', description: 'Smaller task forces, with all allies present.' },
        { id: 'armada', label: 'Armada', description: 'Four times the line ships. Flagships remain unique.' },
        { id: 'galaxy', label: 'Galactic', description: 'Fourteen times the line ships. Heavy simulation load.' },
      ] },
    { id: 'operation_threat', kind: 'au', label: 'Reaper strength', description: 'Change the number of Reapers in both waves.', default: 'standard',
      choices: [
        { id: 'standard', label: 'Standard', description: 'Hold the line for the incoming coalition.' },
        { id: 'last_stand', label: 'Last stand', description: 'Face two full harvest fleets with the same coalition.' },
      ] },
    { id: 'operation_view', kind: 'au', label: 'Opening camera', description: 'Switch cameras during combat.', default: 'cinematic',
      choices: [
        { id: 'cinematic', label: 'Director', description: 'Follow each arrival, then return to the action.' },
        { id: 'tactical', label: 'Tactical', description: 'Keep command of the map throughout the arrivals.' },
      ] },
  ],
  build(rules, seed, worldState) {
    if (rules.strictLore || rules.category === 'canon') throw new Error('Convergence requires an alternate universe timeline.');
    const size = worldState.operation_size;
    const lastStand = worldState.operation_threat === 'last_stand';
    const fleets = operationFleets(size === 'galaxy' || size === 'armada' ? size : 'vanguard', lastStand);
    return { id: [CONVERGENCE, rules.id, seed, size, lastStand ? 'last' : 'standard'].join('-'), scenarioId: CONVERGENCE, name,
      alternateHistory: true, rules, seed, worldState, environment: 'earth_orbit', fleets,
      perspectiveSide: 'A', maxDuration, objective };
  },
};
