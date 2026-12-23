import { SHIP_CLASSES } from '@/data/ships';
import type { ShipSpec } from '@/simulation/types';
import { isShipAllowedInRules } from '@/timelines/lore';
import type { RuleSet } from '@/timelines/rules';
import type { SystemConfig, SystemFleetSpec } from './systemBattle';

/**
 * "SOL — The Reapers Arrive": the Reapers come through the Charon Relay in three waves and make for Earth; the
 * Alliance is spread across the system as a navy at peace is. An invented staging of the invasion's first hours:
 * that the Reapers came through the relay and that Earth fell is canon, and nothing else here is.
 */
export const SOL_SYSTEM_ID = 'sol_system';

const ships = (list: string): ShipSpec[] => list.split(',').map((part) => { const [classId, n] = part.trim().split('='); return { classId, count: Number(n) }; });

const ALLIANCE: [id: string, name: string, site: string, list: string][] = [
  ['second', 'Second Fleet', 'earth', 'alliance_dreadnought=3,alliance_carrier=1,alliance_cruiser=10,alliance_frigate=16'],
  ['orbital', 'Earth orbital line', 'earth', 'alliance_orbital_station=1,alliance_defence_platform=3'],
  ['luna', 'Luna patrol', 'luna', 'alliance_cruiser=4,alliance_frigate=8'],
  ['mars', 'Mars squadron', 'mars', 'alliance_cruiser=3,alliance_frigate=6'],
  ['fifth', 'Fifth Fleet', 'jupiter', 'alliance_dreadnought=2,alliance_carrier=1,alliance_cruiser=8,alliance_frigate=12'],
  ['picket', 'Saturn picket', 'saturn', 'alliance_frigate=6'],
  ['watch', 'Relay watch', 'charon', 'alliance_cruiser=2,alliance_frigate=4'],
];
const REAPERS: [id: string, name: string, at: number, list: string][] = [
  ['vanguard', 'Reaper vanguard', 12, 'reaper_capital=1,reaper_destroyer=6'],
  ['main', 'Reaper main body', 110, 'reaper_capital=2,reaper_destroyer=8'],
  ['harvest', 'Harvest fleet', 230, 'reaper_capital=2,reaper_destroyer=8,collector_cruiser=2'],
];

export function buildSolSystem(rules: RuleSet, seed: number, oculus?: number): SystemConfig {
  // A rule set that excludes a class (Strict Lore and the invented emplacements) fields the fleet without it.
  const allowed = (list: ShipSpec[]): ShipSpec[] => list.filter((g) => SHIP_CLASSES[g.classId] && isShipAllowedInRules(SHIP_CLASSES[g.classId], rules));
  const fleets: SystemFleetSpec[] = [];
  for (const [id, name, site, list] of ALLIANCE) {
    const present = allowed(ships(list));
    if (present.length) fleets.push({ id, name, faction: 'alliance', side: 'A', formation: 'line_abreast', ships: present, site, playerControlled: true });
  }
  for (const [id, name, at, list] of REAPERS) {
    fleets.push({ id, name, faction: 'reaper', side: 'B', formation: 'strike_wedge', ships: allowed(ships(list)), site: 'charon', arrivalTime: at, ...(oculus !== undefined ? { oculus } : {}) });
  }
  return {
    id: SOL_SYSTEM_ID, name: 'SOL — The Reapers Arrive', seed, rules, year: 2186.7, fleets, objectiveSite: 'earth', perspectiveSide: 'A',
    description: 'The Reapers come through the Charon Relay in three waves and make for Earth. The Alliance is spread across the system: the Second Fleet and the orbital line at Earth, the Fifth Fleet at Jupiter, squadrons at Luna, Mars, Saturn and the relay. Fleets cross between places in seconds; where they meet, they fight. Hold Sol.',
  };
}

/**
 * "SOL — Priority: Earth": the war's last battle. Canon (Mass Effect 3): the Reapers hold Earth and have brought
 * the Citadel to it; the allied fleets come through the Charon Relay as Sword, to engage the Reapers, and Shield,
 * which escorts the Crucible; the Crucible docks with the Citadel. Which peoples send fleets depends on the
 * player's own war in canon; here all of them do. The numbers of ships on both sides, the Reapers at Luna and Mars,
 * the times and the time the docking takes are the simulator's.
 */
export const SOL_PRIORITY_EARTH_ID = 'sol_priority_earth';
/** Seconds the Crucible must be at Earth, alive, to dock and fire. */
export const CRUCIBLE_DOCKING_SECONDS = 100;

const SWORD: [id: string, name: string, faction: SystemFleetSpec['faction'], at: number, list: string][] = [
  ['sword_alliance', 'Sword: Alliance fleets', 'alliance', 0, 'alliance_dreadnought=4,alliance_carrier=2,alliance_cruiser=12,alliance_frigate=16'],
  ['sword_turian', 'Sword: Turian fleets', 'turian', 0, 'turian_dreadnought=4,turian_cruiser=10,turian_frigate=12'],
  ['sword_asari', 'Sword: Asari fleets', 'asari', 25, 'asari_dreadnought=2,asari_cruiser=8,asari_frigate=8'],
  ['sword_salarian', 'Sword: Salarian fleet', 'salarian', 40, 'salarian_dreadnought=1,salarian_cruiser=6,salarian_frigate=8'],
  ['sword_quarian', 'Sword: Quarian heavy fleet', 'quarian', 55, 'quarian_heavy=4,quarian_cruiser=8,quarian_frigate=10'],
  ['sword_geth', 'Sword: Geth fleet', 'geth', 55, 'geth_dreadnought=1,geth_cruiser=8,geth_frigate=8'],
  ['shield', 'Shield Fleet and the Crucible', 'alliance', 80, 'crucible=1,alliance_dreadnought=1,alliance_cruiser=6,alliance_frigate=8'],
];
const HOLDERS: [id: string, name: string, site: string, at: number, garrison: boolean, list: string][] = [
  ['earth_garrison', 'Reapers over Earth', 'earth', 0, true, 'harbinger=1,reaper_capital=3,reaper_destroyer=10'],
  ['luna_group', 'Reapers at Luna', 'luna', 0, false, 'reaper_capital=1,reaper_destroyer=5'],
  ['mars_group', 'Reapers at Mars', 'mars', 0, false, 'reaper_capital=1,reaper_destroyer=5'],
  ['recalled_1', 'Reapers recalled to Earth', 'earth', 200, false, 'reaper_capital=2,reaper_destroyer=6'],
  ['recalled_2', 'Reapers recalled to Earth', 'earth', 340, false, 'reaper_capital=3,reaper_destroyer=8'],
];

export function buildPriorityEarth(rules: RuleSet, seed: number, oculus?: number): SystemConfig {
  const allowed = (list: ShipSpec[]): ShipSpec[] => list.filter((g) => SHIP_CLASSES[g.classId] && isShipAllowedInRules(SHIP_CLASSES[g.classId], rules));
  const fleets: SystemFleetSpec[] = [];
  for (const [id, name, faction, at, list] of SWORD) {
    const present = allowed(ships(list));
    if (present.length) fleets.push({ id, name, faction, side: 'A', formation: 'line_abreast', ships: present, site: 'charon', playerControlled: true, ...(at ? { arrivalTime: at } : {}) });
  }
  for (const [id, name, site, at, garrison, list] of HOLDERS) {
    fleets.push({ id, name: at ? `${name} (${id.endsWith('1') ? 'first' : 'second'})` : name, faction: 'reaper', side: 'B', formation: 'strike_wedge', ships: allowed(ships(list)), site,
      ...(at ? { arrivalTime: at } : {}), ...(garrison ? { garrison } : {}), ...(oculus !== undefined ? { oculus } : {}) });
  }
  return {
    id: SOL_PRIORITY_EARTH_ID, name: 'SOL — Priority: Earth', seed, rules, year: 2186.95, fleets, objectiveSite: 'earth', perspectiveSide: 'A',
    features: { earth: 'citadel' }, startSite: 'charon',
    goal: { side: 'A', classId: 'crucible', site: 'earth', seconds: CRUCIBLE_DOCKING_SECONDS,
      doing: 'The Crucible is docking with the Citadel', done: 'The Crucible has docked with the Citadel and fired.', lost: 'The Crucible is destroyed.' },
    outcome: { won: 'THE CRUCIBLE FIRES', lost: 'THE CRUCIBLE IS LOST' },
    description: 'The Reapers hold Earth, and the Citadel hangs over it. The allied fleets come through the Charon Relay: Sword, to fight, and then Shield, with the Crucible. Bring the Crucible to Earth and keep it alive for a hundred seconds while it docks with the Citadel. The Reapers at Luna and Mars will go wherever the fighting is, and more are coming back to Earth; if the Crucible is destroyed, the war is lost.',
  };
}

/** The battles for Sol the game offers, in the order it offers them. */
export const SOL_SCENARIOS: { id: string; name: string; blurb: string; build: (rules: RuleSet, seed: number, oculus?: number) => SystemConfig }[] = [
  { id: SOL_SYSTEM_ID, name: 'The Reapers Arrive', blurb: 'The invasion\'s first hours. The Reapers come through the relay in three waves; the Alliance is spread across the system. Hold Earth.', build: buildSolSystem },
  { id: SOL_PRIORITY_EARTH_ID, name: 'Priority: Earth', blurb: 'The war\'s last battle. The allied fleets come through the relay; the Reapers hold Earth. Bring the Crucible to the Citadel and keep it alive while it docks.', build: buildPriorityEarth },
];
