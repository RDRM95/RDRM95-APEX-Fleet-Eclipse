import type { Sourced } from '@/core/provenance';
import type { FactionDef, FactionDoctrine } from './factions';
import type { ConvergenceFactionId, HardpointDef, ShipClassDef, WeaponDef } from './types';

// These twelve classes are original ships for the Convergence sandbox. Numbers
// are game tuning in APEX units, including dimensions, rather than source lore.
const note = 'Convergence AU simulation estimate. Original APEX design on a shared game scale, not a canonical cross-universe comparison.';
const au = <T>(value: T): Sourced<T> => ({ value, provenance: 'AU_MODIFIED', note });

interface FleetProfile {
  id: ConvergenceFactionId;
  name: string;
  shortName: string;
  universe: NonNullable<FactionDef['universe']>;
  colour: string;
  engineColourHex: number;
  description: string;
  doctrine: FactionDoctrine;
  opening: string;
  engage: string;
  withdraw: string;
  victory: string;
}
function fleet({ opening, engage, withdraw, victory, ...data }: FleetProfile): FactionDef {
  return {
    ...data, sandboxOnly: true, colourHex: Number.parseInt(data.colour.slice(1), 16),
    comms: {
      battle_start: [opening], engage: [engage], withdraw: [withdraw], victory: [victory],
      focus_fire: ['All sections confirm the same contact.'],
      ally_lost: ['We have lost contact with {ship}.'], capital_lost: ['{ship} is gone. Transfer command to the next ship in line.'],
      enemy_capital_lost: ['The hostile flagship has gone dark.'], enemy_destroyed: ['Contact cleared.'],
      defeat: ['Break formation and account for all survivors.'], heavy_losses: ['We are losing ships across the line.'],
      fighters_launch: ['The flight deck is clear.'],
    },
  };
}

export const CONVERGENCE_FACTIONS: Record<ConvergenceFactionId, FactionDef> = {
  galactic_empire: fleet({
    id: 'galactic_empire', name: 'Galactic Empire — Star Wars AU', shortName: 'Empire', universe: 'star_wars',
    colour: '#dbe9db', engineColourHex: 0x7ef6af,
    description: 'An Imperial task force accepts a temporary truce while the evacuation corridor is open. Slow, heavily plated ships hold a disciplined line and concentrate their fire at long range.',
    doctrine: { preferredRangeFactor: .91, withdrawThreshold: .12, focusFire: .93, protectCapitals: .80,
      threatPriority: .87, finishWounded: .48, cohesion: .96, decisionInterval: 1.9, aggression: .55 },
    opening: 'Fleet order confirmed. The truce holds until the last convoy is clear.',
    engage: 'All divisions report in sequence. Meridian has the lead.',
    withdraw: 'Damaged divisions fall behind the line.', victory: 'Corridor clear. Our agreement ends at the boundary.',
  }),
  super_earth: fleet({
    id: 'super_earth', name: 'Super Earth — Helldivers AU', shortName: 'Super Earth', universe: 'helldivers',
    colour: '#ffcc49', engineColourHex: 0xffbb58,
    description: 'The emergency levy supplied one charter fleet from a dozen orbital yards. Its unshielded ships favour short engagements, quick decisions and numbers over individual endurance.',
    doctrine: { preferredRangeFactor: .59, withdrawThreshold: .10, focusFire: .56, protectCapitals: .40,
      threatPriority: .47, finishWounded: .92, cohesion: .62, decisionInterval: 1.15, aggression: .96 },
    opening: 'Every district has a ship here. Make the roll call count.',
    engage: 'The first squadron has crossed the marker. All districts are live.',
    withdraw: 'Bring the crews home. The yards can build another ship.', victory: 'The vote is in. We keep this sky.',
  }),
  starfleet: fleet({
    id: 'starfleet', name: 'Starfleet — Star Trek AU', shortName: 'Starfleet', universe: 'star_trek',
    colour: '#81ceff', engineColourHex: 0xcceeff,
    description: 'A survey expedition has taken responsibility for the refugee lanes. Fast shield recovery and broad phaser coverage help its captains screen the formation and disengage damaged ships early.',
    doctrine: { preferredRangeFactor: .83, withdrawThreshold: .39, focusFire: .78, protectCapitals: .95,
      threatPriority: .91, finishWounded: .30, cohesion: .91, decisionInterval: 1.25, aggression: .38 },
    opening: 'Survey group, we have civilian signals on the far side. Keep the passage open.',
    engage: 'The contact picture is shared. All sections, acknowledge.',
    withdraw: 'Fall back to the survey line and let your shields recover.', victory: 'Passage secure. Resume the search for life signs.',
  }),
  sangheili: fleet({
    id: 'sangheili', name: 'Swords of Sanghelios — Halo AU', shortName: 'Swords', universe: 'halo',
    colour: '#56dfce', engineColourHex: 0xb590ff,
    description: 'Independent keep fleets have pledged ships to the Swords of Sanghelios. Shielded plasma ships favour a swift, loosely spaced approach and commit together against dangerous opponents.',
    doctrine: { preferredRangeFactor: .70, withdrawThreshold: .20, focusFire: .84, protectCapitals: .57,
      threatPriority: .89, finishWounded: .68, cohesion: .69, decisionInterval: 1.4, aggression: .84 },
    opening: 'The keeps have sent their finest. Let each ship speak its name.',
    engage: 'We see the same enemy. The keeps advance as one.',
    withdraw: 'Leave a place in the line for those who return.', victory: 'The passage is ours. Record the names of the fallen.',
  }),
};

// Distinct game effects use the existing simulation, sound and rendering paths.
function effect(id: string, name: string, tuning: Partial<WeaponDef>): WeaponDef {
  return {
    id, name, kind: 'mass_accelerator', damageType: 'kinetic', damage: 400, cooldown: 4, range: 56,
    projectileSpeed: 34, accuracy: .78, penetration: .88, heat: 10, antiSmall: false, antiCapital: false,
    arc: 160, ...tuning, provenance: au(name),
  };
}
export const CONVERGENCE_WEAPONS: Record<string, WeaponDef> = {
  empire_sunline: effect('empire_sunline', 'Sunline heavy turbolaser (AU)', {
    signature: 'plasma_cannon', damage: 1180, cooldown: 5, range: 79, projectileSpeed: 38,
    penetration: 1.08, heat: 13, arc: 150, antiCapital: true,
  }),
  empire_arc: effect('empire_arc', 'Imperial arc pulse (AU)', {
    signature: 'plasma_cannon', damage: 350, cooldown: 2.8, range: 62, arc: 220, heat: 6,
  }),
  se_charter: effect('se_charter', 'Charter orbital battery (AU)', {
    damage: 1120, cooldown: 5.2, range: 58, arc: 35, accuracy: .73, heat: 16, antiCapital: true,
  }),
  se_vote: effect('se_vote', 'Roll Call burst battery (AU)', {
    damage: 195, cooldown: .6, range: 44, arc: 210, heat: 4, burst: { shots: 3, recovery: 3.4 },
  }),
  sf_prism: effect('sf_prism', 'Prism phaser array (AU)', {
    kind: 'thanix', damageType: 'thanix_stream', damage: 490, cooldown: 5.6, range: 64, arc: 260,
    projectileSpeed: Infinity, beamDuration: 1.5, accuracy: .9, penetration: 1.05, heat: 13,
  }),
  sf_glint: effect('sf_glint', 'Glint photon torpedo (AU)', {
    kind: 'missile', damageType: 'warhead', damage: 850, cooldown: 9, range: 68, arc: 180, heat: 6,
    projectileSpeed: 6.5, magazine: 16, missileHp: 95, antiCapital: true,
  }),
  sos_mantle: effect('sos_mantle', 'Mantle plasma arc (AU)', {
    signature: 'energy_projector', kind: 'thanix', damageType: 'thanix_stream', damage: 1340, cooldown: 8.4,
    range: 69, projectileSpeed: Infinity, beamDuration: 2, penetration: 1.08, heat: 24, arc: 42, antiCapital: true,
  }),
  sos_tide: effect('sos_tide', 'Tide plasma bolt (AU)', {
    signature: 'plasma_cannon', damage: 525, cooldown: 3.7, range: 53, projectileSpeed: 26,
    arc: 185, penetration: .97, heat: 8,
  }),
};

type Design = Pick<ShipClassDef, 'id' | 'name' | 'shortName' | 'description' | 'hardpoints' | 'signature' | 'ecm' | 'crewQuality' | 'pointValue'> & {
  faction: ConvergenceFactionId;
  role: 'dreadnought' | 'cruiser' | 'frigate';
  lengthM: number; hull: number; armour: number; barriers: number; barrierRegen: number;
  maxSpeed: number; acceleration: number; turnRate: number; sensorRange: number;
};
function ship(s: Design): ShipClassDef {
  return {
    ...s, designProvenance: au(s.name + ' is an original Convergence AU class.'),
    lengthM: au(s.lengthM), hull: au(s.hull), armour: au(s.armour), barriers: au(s.barriers),
    barrierRegen: au(s.barrierRegen), maxSpeed: au(s.maxSpeed), acceleration: au(s.acceleration),
    turnRate: au(s.turnRate), sensorRange: au(s.sensorRange),
  };
}
const mount = (weaponId: string, z: number, count = 1, x = 0, y = 0): HardpointDef =>
  ({ weaponId, offset: [x, y, z], facing: 0, count });
const screen = (count: number, y: number) => mount('crossover_point_defence', 0, count, 0, y);

export const CONVERGENCE_SHIPS: Record<string, ShipClassDef> = {
  empire_meridian: ship({
    id: 'empire_meridian', faction: 'galactic_empire', role: 'dreadnought', name: 'Meridian-class command dreadnought', shortName: 'Meridian',
    lengthM: 1850, hull: 23500, armour: 235, barriers: 17400, barrierRegen: 108,
    maxSpeed: .54, acceleration: .085, turnRate: 3.1, sensorRange: 192, signature: 2.7, ecm: .2, crewQuality: 1.08,
    hardpoints: [mount('empire_sunline', 320, 2, -88, 34), mount('empire_sunline', 320, 2, 88, 34), mount('empire_arc', 550, 3), screen(8, 60)],
    pointValue: 1680,
    description: 'The Meridian once kept customs time for an entire sector. Its clocks now count the hours of a precarious truce. Heavy plating and long reach make this slow command ship the centre of the Imperial line.',
  }),
  empire_palisade: ship({
    id: 'empire_palisade', faction: 'galactic_empire', role: 'cruiser', name: 'Palisade-class line cruiser', shortName: 'Palisade',
    lengthM: 710, hull: 6650, armour: 112, barriers: 4300, barrierRegen: 42,
    maxSpeed: .92, acceleration: .17, turnRate: 7.3, sensorRange: 148, signature: 1.35, ecm: .18, crewQuality: 1,
    hardpoints: [mount('empire_sunline', 195), mount('empire_arc', 75, 2), screen(4, 26)], pointValue: 490,
    description: 'Palisades used to relieve one another at the edge of a silent frontier. Their captains know exactly how far a watch can stretch. The cruiser shares the Meridian’s reach while turning more than twice as quickly.',
  }),
  empire_sabre: ship({
    id: 'empire_sabre', faction: 'galactic_empire', role: 'frigate', name: 'Sabre-class customs frigate', shortName: 'Sabre',
    lengthM: 320, hull: 1830, armour: 46, barriers: 1350, barrierRegen: 21,
    maxSpeed: 1.56, acceleration: .36, turnRate: 17, sensorRange: 131, signature: .62, ecm: .29, crewQuality: 1,
    hardpoints: [mount('empire_arc', 99), screen(3, 10)], pointValue: 142,
    description: 'Former customs cutters carry the temporary convoy codes between rival commands. Sabres can overtake their own line and cover its smaller ships, but their light shields cannot sustain a long exchange.',
  }),
  se_bastion: ship({
    id: 'se_bastion', faction: 'super_earth', role: 'dreadnought', name: 'Bastion-class district dreadnought', shortName: 'Bastion',
    lengthM: 930, hull: 14200, armour: 218, barriers: 0, barrierRegen: 0,
    maxSpeed: .74, acceleration: .13, turnRate: 5.6, sensorRange: 135, signature: 1.68, ecm: .14, crewQuality: 1.04,
    hardpoints: [mount('se_charter', 355, 2), mount('se_vote', 130, 3), screen(6, 29)], pointValue: 720,
    description: 'Districts competed for the honour of donating the first Bastion. Its public galleries became casualty wards on the second crossing. A thick armoured hull carries the fleet into close action without shields.',
  }),
  se_vanguard: ship({
    id: 'se_vanguard', faction: 'super_earth', role: 'cruiser', name: 'Vanguard-class expedition cruiser', shortName: 'Vanguard',
    lengthM: 380, hull: 4260, armour: 88, barriers: 0, barrierRegen: 0,
    maxSpeed: 1.21, acceleration: .28, turnRate: 12, sensorRange: 108, signature: .85, ecm: .18, crewQuality: 1,
    hardpoints: [mount('se_charter', 149), mount('se_vote', 40), screen(3, 12)], pointValue: 242,
    description: 'The first Vanguards carried relief supplies through a broken relay. Crews kept the route painted on their mess decks. This fast cruiser trades staying power for a strong opening attack.',
  }),
  se_picket: ship({
    id: 'se_picket', faction: 'super_earth', role: 'frigate', name: 'Picket-class volunteer frigate', shortName: 'Picket',
    lengthM: 185, hull: 1190, armour: 40, barriers: 0, barrierRegen: 0,
    maxSpeed: 1.89, acceleration: .52, turnRate: 24, sensorRange: 92, signature: .37, ecm: .26, crewQuality: .98,
    hardpoints: [mount('se_vote', 58), screen(2, 6)], pointValue: 74,
    description: 'Each volunteer district records its first crew on a brass plaque. Pickets are the fastest ships in the levy, quick enough to rejoin a scattered formation but vulnerable even to a single heavy hit.',
  }),
  sf_odyssia: ship({
    id: 'sf_odyssia', faction: 'starfleet', role: 'dreadnought', name: 'Odyssia-class expedition flagship', shortName: 'Odyssia',
    lengthM: 760, hull: 9800, armour: 112, barriers: 22400, barrierRegen: 255,
    maxSpeed: .88, acceleration: .16, turnRate: 6.6, sensorRange: 238, signature: 1.42, ecm: .32, crewQuality: 1.16,
    hardpoints: [mount('sf_prism', 191, 4, 0, 14), mount('sf_glint', 268, 3), screen(6, 26)], pointValue: 1360,
    description: 'The Odyssia archives the sky as it was before the breach. Refugee navigators come aboard to find their missing stars. Powerful, rapidly recovering shields protect an unusually light flagship hull.',
  }),
  sf_wayfarer: ship({
    id: 'sf_wayfarer', faction: 'starfleet', role: 'cruiser', name: 'Wayfarer-class survey cruiser', shortName: 'Wayfarer',
    lengthM: 435, hull: 4100, armour: 69, barriers: 7100, barrierRegen: 106,
    maxSpeed: 1.18, acceleration: .24, turnRate: 11, sensorRange: 204, signature: .88, ecm: .36, crewQuality: 1.1,
    hardpoints: [mount('sf_prism', 108, 2, 0, 9), mount('sf_glint', 135), screen(3, 17)], pointValue: 462,
    description: 'Wayfarer crews discovered the crossing when their star charts started disagreeing. The survey cruiser combines long sensor reach with broad phaser coverage and a finite reserve of photon torpedoes.',
  }),
  sf_kestrel: ship({
    id: 'sf_kestrel', faction: 'starfleet', role: 'frigate', name: 'Kestrel-class rescue frigate', shortName: 'Kestrel',
    lengthM: 192, hull: 910, armour: 26, barriers: 2400, barrierRegen: 48,
    maxSpeed: 1.74, acceleration: .48, turnRate: 22, sensorRange: 178, signature: .41, ecm: .42, crewQuality: 1.12,
    hardpoints: [mount('sf_prism', 53), screen(3, 7)], pointValue: 144,
    description: 'The Kestrel’s first chart was a list of distress calls. Its crew kept adding names until the last signal went quiet. Strong electronic countermeasures and fast shield recovery help the frigate survive escort duty.',
  }),
  sos_dawn: ship({
    id: 'sos_dawn', faction: 'sangheili', role: 'dreadnought', name: 'Dawn-class keep dreadnought', shortName: 'Dawn',
    lengthM: 1830, hull: 17500, armour: 146, barriers: 26100, barrierRegen: 145,
    maxSpeed: .80, acceleration: .155, turnRate: 5.2, sensorRange: 175, signature: 2.31, ecm: .27, crewQuality: 1.12,
    hardpoints: [mount('sos_mantle', 655, 2, 0, -31), mount('sos_tide', 250, 3), screen(7, 54)], pointValue: 1700,
    description: 'Each keep contributed a section of the first Dawn and sent a crew to speak for it. The result is a swift, shield-heavy command ship whose forward plasma arcs reward a committed approach.',
  }),
  sos_vigil: ship({
    id: 'sos_vigil', faction: 'sangheili', role: 'cruiser', name: 'Vigil-class oath cruiser', shortName: 'Vigil',
    lengthM: 720, hull: 5480, armour: 90, barriers: 7200, barrierRegen: 61,
    maxSpeed: 1.10, acceleration: .23, turnRate: 9.4, sensorRange: 142, signature: 1.14, ecm: .28, crewQuality: 1.05,
    hardpoints: [mount('sos_mantle', 250, 1, 0, -14), mount('sos_tide', 91), screen(4, 18)], pointValue: 520,
    description: 'The watch at the crossing passes from keep to keep at sunrise on Sanghelios. Vigil cruisers share the flagship’s plasma arc on a smaller hull, giving the fleet a mobile second line.',
  }),
  sos_talon: ship({
    id: 'sos_talon', faction: 'sangheili', role: 'frigate', name: 'Talon-class pathfinder frigate', shortName: 'Talon',
    lengthM: 280, hull: 1380, armour: 38, barriers: 1780, barrierRegen: 25,
    maxSpeed: 1.71, acceleration: .44, turnRate: 20, sensorRange: 126, signature: .53, ecm: .34, crewQuality: 1.05,
    hardpoints: [mount('sos_tide', 84), screen(2, 9)], pointValue: 138,
    description: 'Talons trace a new route through the breach at the start of each watch. A small profile and quick turns suit independent patrols. The frigate carries the fleet’s lighter plasma bolts.',
  }),
};
