import type { Sourced } from '@/core/provenance';
import { CROSSOVER_CONVERSION_NOTE } from './crossover';
import type { HardpointDef, ShipClassDef, ShipRole, WeaponDef } from './types';

/**
 * UNSC (Halo crossover): the rest of the human navy. Crossover rules only. Merged into WEAPONS and SHIP_CLASSES.
 *
 * The UNSC had two classes, a heavy cruiser and a supercarrier. These are the ships a UNSC battle group is made
 * of: its frigates and destroyer, its older cruiser, a carrier and its strike craft, an orbital gun, and (beyond
 * what was asked for as a minimum) a post-war cruiser, a battleship, an assault carrier and a stealth ship.
 *
 * What rests on what:
 * - Class names, lengths and armament families are the owner's reference atlas (HALO_SHIP_CATALOGUE, the id is
 *   given on each class). Its lengths are "secondary wiki transcriptions", and are labelled so here.
 * - How many of each weapon a class carries, and anything else the atlas does not hold, is from recollection of
 *   the setting and was not checked against a source: each class's note says which.
 * - Every combat figure is the simulator's own. The atlas gives no conversion from Halo's weapons to this
 *   simulator's units and says to state any as a simulator's choice: these are sized against the two UNSC classes
 *   and two Covenant classes already here (data/crossover.ts), and the battles fought to check them are in
 *   docs/apex/expansion-20261218/UNSC.md.
 * - Wartime UNSC ships have no energy shields and rely on armour, as the Marathon does here. The one exception is
 *   the post-war Autumn class, and its note says why.
 */
const au = <T>(value: T, note = CROSSOVER_CONVERSION_NOTE): Sourced<T> => ({ value, provenance: 'AU_MODIFIED', note });
const RECALLED = 'from recollection; not checked against a source';

function weapon(id: string, name: string, values: Partial<WeaponDef>, basis: string): WeaponDef {
  return {
    id, name, kind: 'mass_accelerator', damageType: 'kinetic', damage: 1000, cooldown: 8,
    range: 70, projectileSpeed: 35, accuracy: 0.74, penetration: 0.85, heat: 18,
    antiSmall: false, antiCapital: true, arc: 12,
    ...values,
    provenance: au(name, `${CROSSOVER_CONVERSION_NOTE} ${basis}`),
  };
}

/** Why a guided weapon is given the whole sphere: it is launched clear of its pod or tube and then steers. */
const LAUNCHED = 'The 360-degree envelope is a launch from a pod or tube followed by guidance, not a gun that trains.';

export const UNSC_EXPANSION_WEAPONS: Record<string, WeaponDef> = {
  // ------------------------------------------------------------------ magnetic accelerator cannons
  // A MAC is the ship's keel: fixed along the axis, aimed by pointing the hull, slow to charge, and the heaviest
  // thing the ship throws. Each size of ship carries its own; the cruiser's (unsc_mac, 2,600 a round every nine
  // seconds) is the measure the others are sized against.
  unsc_mac_frigate: weapon('unsc_mac_frigate', 'UNSC frigate MAC (crossover estimate)', {
    signature: 'mac', damage: 800, cooldown: 8, range: 62, projectileSpeed: 38, penetration: 0.95, heat: 18,
  }, 'A frigate\'s light coil: under a third of the cruiser gun\'s round, and ten kilometres shorter in reach. The simulator\'s choice.'),
  unsc_mac_destroyer: weapon('unsc_mac_destroyer', 'UNSC destroyer MAC (crossover estimate)', {
    signature: 'mac', damage: 1000, cooldown: 8, range: 64, projectileSpeed: 38, penetration: 1.0, heat: 16,
  }, 'A destroyer carries two guns a little heavier than a frigate\'s one. The simulator\'s choice.'),
  unsc_mac_light_cruiser: weapon('unsc_mac_light_cruiser', 'Halcyon light-cruiser MAC (crossover estimate)', {
    signature: 'mac', damage: 2100, cooldown: 10, range: 70, projectileSpeed: 38, penetration: 1.0, heat: 24,
  }, 'An older and weaker gun than the Marathon\'s, and slower to charge: the class was thought under-gunned. The simulator\'s choice.'),
  unsc_mac_heavy_coil: weapon('unsc_mac_heavy_coil', 'UNSC heavy-coil MAC (crossover estimate)', {
    signature: 'mac', damage: 3400, cooldown: 10, range: 76, projectileSpeed: 42, penetration: 1.15, heat: 26,
  }, `The heaviest gun a UNSC ship of the line carries short of the Infinity's: a third more than the Marathon's. That the Autumn and Vindication classes carry it is ${RECALLED}. The simulator's choice.`),
  unsc_orbital_mac: weapon('unsc_orbital_mac', 'Orbital platform super MAC (crossover estimate)', {
    signature: 'mac', damage: 12000, cooldown: 18, range: 100, projectileSpeed: 60, accuracy: 0.7, penetration: 1.6, heat: 40, arc: 10,
  }, 'A gun with a station built round it: a little more than the Infinity\'s round, the longest reach of any UNSC weapon (the platform cannot close the range, so it must out-reach what comes at it), and eighteen seconds between rounds. Its round is stopped by the hull it strikes, as every MAC round here is: a round that goes on through its target is the ARTEMIS rail\'s alone, with that gun\'s own look and sound. The simulator\'s choice.'),

  // ------------------------------------------------------------------ missiles
  unsc_archer_pod: weapon('unsc_archer_pod', 'UNSC Archer missile pod, light (crossover estimate)', {
    signature: 'archer', kind: 'missile', damageType: 'warhead', damage: 100, cooldown: 0.35, burst: { shots: 6, recovery: 13 },
    range: 60, projectileSpeed: 5.5, missileHp: 60, magazine: 30, penetration: 0.8, accuracy: 0.76, heat: 2, arc: 360,
  }, `A frigate's or destroyer's pod: it empties six missiles in two seconds, then takes thirteen to bring the next cell up, and carries five such salvoes. Each missile is a fifth of one from the cruisers' battery (unsc_archer), and a pod throws about two thirds of that battery's weight in a minute. ${LAUNCHED} The simulator's choice.`),
  unsc_shiva: weapon('unsc_shiva', 'Shiva nuclear missile (crossover estimate)', {
    signature: 'archer', kind: 'missile', damageType: 'warhead', warhead: 'nuclear', damage: 3200, cooldown: 35,
    range: 70, projectileSpeed: 4.2, missileHp: 160, magazine: 2, penetration: 1.2, accuracy: 0.8, heat: 10, arc: 360,
    // It goes off against a shield and overloads it, as the Alliance's nuclear battery does (weapons.ts).
    barrierOverload: 2,
  }, `A ship carries a handful: two to a launcher here, more than half a minute apart. While a shield is up it stops the whole warhead and loses twice what it stopped; against a bare hull it is one heavy blow. It is what the UNSC has for shields. ${LAUNCHED} The simulator's choice.`),
  unsc_hornet_mine: weapon('unsc_hornet_mine', 'HORNET nuclear mine (crossover estimate)', {
    signature: 'archer', kind: 'missile', damageType: 'warhead', warhead: 'nuclear', damage: 3000, cooldown: 24,
    range: 44, projectileSpeed: 2.6, missileHp: 320, magazine: 6, penetration: 1.1, accuracy: 0.86, heat: 6, arc: 360,
    barrierOverload: 2,
  }, `A prowler's weapon: laid in the enemy's path and left to close on him. Slow, hard to find and so hard to shoot down, short in reach. The name and that prowlers lay nuclear mines are ${RECALLED}. ${LAUNCHED} The simulator's choice.`),

  // ------------------------------------------------------------------ the Longsword's weapons
  unsc_longsword_cannon: weapon('unsc_longsword_cannon', 'Longsword rotary cannon (crossover estimate)', {
    damage: 8, cooldown: 0.25, range: 6, projectileSpeed: 14, accuracy: 0.5, penetration: 0.25, heat: 1,
    antiSmall: true, antiCapital: false, arc: 20,
  }, `A fixed forward cannon, a third heavier than a Mass Effect fighter's gun: the Longsword is three times such a fighter's length. Its calibre (110 mm or 120 mm) is ${RECALLED}. The simulator's choice.`),
  unsc_longsword_missile: weapon('unsc_longsword_missile', 'Longsword ASGM-10 missile (crossover estimate)', {
    signature: 'archer', kind: 'missile', damageType: 'warhead', damage: 150, cooldown: 12, range: 12,
    projectileSpeed: 2.6, missileHp: 10, magazine: 4, penetration: 0.8, accuracy: 0.85, heat: 3, arc: 60,
  }, `Four to a sortie, fired at ships; the craft returns to its carrier for more. The designation is ${RECALLED}. The simulator's choice.`),
};

const hp = (weaponId: string, offset: [number, number, number], facing = 0, count = 1): HardpointDef => ({ weaponId, offset, facing, count });
interface HullInput {
  id: string; name: string; shortName: string; role: ShipRole;
  /** The atlas's catalogue entry, and what of this class is not from it. */
  basis: string;
  /** Where the length comes from. */
  lengthNote: string;
  lengthM: number; hull: number; armour: number; barriers: number; barrierRegen: number;
  maxSpeed: number; acceleration: number; turnRate: number; sensorRange: number;
  signature: number; ecm: number; crewQuality: number; hardpoints: HardpointDef[];
  fighterComplement?: { classId: string; count: number }; pointValue: number; description: string;
}
const ATLAS_LENGTH = 'The length is the owner\'s reference atlas\'s (a secondary transcription of Halo sources, not checked against an edition).';
function hull(p: HullInput): ShipClassDef {
  const { basis, lengthNote, ...rest } = p;
  return {
    ...rest, faction: 'unsc',
    designProvenance: au(`${p.name}: crossover representation of a ship class from another setting.`, `${basis} ${CROSSOVER_CONVERSION_NOTE}`),
    lengthM: au(p.lengthM, lengthNote), hull: au(p.hull), armour: au(p.armour), barriers: au(p.barriers),
    barrierRegen: au(p.barrierRegen), maxSpeed: au(p.maxSpeed), acceleration: au(p.acceleration),
    turnRate: au(p.turnRate), sensorRange: au(p.sensorRange),
  };
}

/**
 * Offsets are in metres from the middle of the hull as it is drawn (x to starboard, y up, z to the bow), and each
 * is where the model (rendering/ships/haloUnsc.ts) has that weapon: tests/halo-unsc.test.ts holds the two together.
 */
export const UNSC_EXPANSION_SHIPS: Record<string, ShipClassDef> = {
  // ------------------------------------------------------------------ strike craft
  unsc_longsword: hull({
    id: 'unsc_longsword', name: 'GA-TL1 Longsword interceptor', shortName: 'Longsword', role: 'fighter',
    basis: `Atlas HALO-078 (pictures HALOIMG-227, 228). The atlas gives the craft no length or armament: its 64 m, its cannon and its missiles are ${RECALLED}.`,
    lengthNote: `64 m is ${RECALLED} (the atlas gives no length). Drawn at twice that, as every fighter here is.`,
    lengthM: 64, hull: 90, armour: 2, barriers: 0, barrierRegen: 0,
    maxSpeed: 3.2, acceleration: 1.3, turnRate: 80, sensorRange: 34, signature: 0.1, ecm: 0.1, crewQuality: 1,
    hardpoints: [hp('unsc_longsword_cannon', [0, -2, 23], 0, 2), hp('unsc_longsword_missile', [0, -2, -4])],
    pointValue: 9,
    description: 'Halo crossover. The UNSC\'s space fighter: a flat manta of a craft, three times the length of a Mass Effect fighter and built to carry weight. Unshielded; slower and less nimble than the small fighters it will meet, tougher, and it brings four anti-ship missiles a sortie. All figures are simulation estimates.',
  }),

  // ------------------------------------------------------------------ frigates and the destroyer
  unsc_stalwart: hull({
    id: 'unsc_stalwart', name: 'Stalwart-class light frigate', shortName: 'Stalwart', role: 'frigate',
    basis: `Atlas HALO-031 (pictures HALOIMG-134, 135). Weapon families are the atlas's; how many of each is ${RECALLED}.`,
    lengthNote: ATLAS_LENGTH,
    lengthM: 478, hull: 1900, armour: 65, barriers: 0, barrierRegen: 0,
    maxSpeed: 1.1, acceleration: 0.25, turnRate: 14, sensorRange: 110, signature: 0.82, ecm: 0.15, crewQuality: 1,
    hardpoints: [hp('unsc_mac_frigate', [0, -8, 215]), hp('unsc_archer_pod', [35, 33, -32], 90), hp('unsc_archer_pod', [-35, 33, -32], -90), hp('crossover_point_defence', [0, 48, -175], 0, 4)],
    pointValue: 230,
    description: 'Halo crossover. The lightest UNSC frigate here and the quickest: an escort, with one MAC, a missile pod on each beam and more point defence than its sisters. Unshielded and thinly armoured. All figures are simulation estimates.',
  }),
  unsc_charon: hull({
    id: 'unsc_charon', name: 'Charon-class light frigate', shortName: 'Charon', role: 'frigate',
    basis: `Atlas HALO-009 (pictures HALOIMG-101, 102). Weapon families are the atlas's; how many of each is ${RECALLED}.`,
    lengthNote: ATLAS_LENGTH,
    lengthM: 490, hull: 2000, armour: 70, barriers: 0, barrierRegen: 0,
    maxSpeed: 1.05, acceleration: 0.24, turnRate: 13, sensorRange: 110, signature: 0.85, ecm: 0.15, crewQuality: 1,
    hardpoints: [hp('unsc_mac_frigate', [0, 0, 228]), hp('unsc_archer_pod', [36, 37, -39], 90), hp('unsc_archer_pod', [-36, 37, -39], -90), hp('crossover_point_defence', [0, 73, -93], 0, 2)],
    pointValue: 210,
    description: 'Halo crossover. The UNSC\'s workhorse light frigate: a MAC between the two prongs of its bow, a missile pod on each beam, and a hangar slung under its middle that takes up as much of the ship as its armour does. Unshielded. All figures are simulation estimates.',
  }),
  unsc_paris: hull({
    id: 'unsc_paris', name: 'Paris-class heavy frigate', shortName: 'Paris', role: 'frigate',
    basis: `Atlas HALO-028 (pictures HALOIMG-126, 127, 128). Weapon families are the atlas's, nuclear ordnance among them; how many of each is ${RECALLED}.`,
    lengthNote: ATLAS_LENGTH,
    lengthM: 535, hull: 2700, armour: 95, barriers: 0, barrierRegen: 0,
    maxSpeed: 1.0, acceleration: 0.22, turnRate: 12, sensorRange: 110, signature: 0.9, ecm: 0.15, crewQuality: 1,
    hardpoints: [hp('unsc_mac_frigate', [0, -4, 241]), hp('unsc_archer_pod', [29, 24, -38], 90, 2), hp('unsc_archer_pod', [-29, 24, -38], -90, 2), hp('unsc_shiva', [0, 49, -158]), hp('crossover_point_defence', [0, 43, -211], 0, 3)],
    pointValue: 310,
    description: 'Halo crossover. The frigate built to fight: the Charon\'s gun, twice its missiles, a Shiva launcher, and slabs of armour standing off its stern where the Charon has a hangar. Unshielded. All figures are simulation estimates.',
  }),
  unsc_halberd: hull({
    id: 'unsc_halberd', name: 'Halberd-class light destroyer', shortName: 'Halberd', role: 'frigate',
    basis: `Atlas HALO-035 (pictures HALOIMG-143, 144, 145). Weapon families are the atlas's, nuclear ordnance among them; that the class carries two MACs, and how many of the rest, is ${RECALLED}.`,
    lengthNote: ATLAS_LENGTH,
    lengthM: 485, hull: 3100, armour: 125, barriers: 0, barrierRegen: 0,
    maxSpeed: 0.98, acceleration: 0.21, turnRate: 11, sensorRange: 115, signature: 0.85, ecm: 0.15, crewQuality: 1.05,
    hardpoints: [hp('unsc_mac_destroyer', [0, -6, 240], 0, 2), hp('unsc_archer_pod', [32, 13, -108], 90, 2), hp('unsc_archer_pod', [-32, 13, -108], -90, 2), hp('unsc_shiva', [0, 29, -99]), hp('crossover_point_defence', [0, -60, -94], 0, 2)],
    pointValue: 400,
    description: 'Halo crossover. A frigate\'s length with nearly twice its armour and two MACs: a ship built to kill ships, with little room for anything else. It fights in the screen (the simulator has no destroyer role). Unshielded. All figures are simulation estimates.',
  }),
  unsc_sahara: hull({
    id: 'unsc_sahara', name: 'Sahara-class heavy prowler', shortName: 'Sahara', role: 'frigate',
    basis: `Atlas HALO-019 (pictures HALOIMG-115, 116); it lists nuclear ordnance and nothing else. That prowlers lay nuclear mines and carry light lasers is ${RECALLED}.`,
    lengthNote: ATLAS_LENGTH,
    lengthM: 281, hull: 1000, armour: 30, barriers: 0, barrierRegen: 0,
    maxSpeed: 1.45, acceleration: 0.34, turnRate: 20, sensorRange: 150, signature: 0.13, ecm: 0.6, crewQuality: 1.2,
    hardpoints: [hp('unsc_hornet_mine', [0, -5, -57], 0, 2), hp('crossover_point_defence', [0, 36, 56], 0, 1)],
    pointValue: 230,
    description: 'Halo crossover. A stealth ship of naval intelligence: very hard to see or to hit, with no gun and almost no armour. It lays nuclear mines in the enemy\'s path, a dozen in all, and has nothing else to fight with. All figures are simulation estimates.',
  }),

  // ------------------------------------------------------------------ cruisers and the battleship
  unsc_halcyon: hull({
    id: 'unsc_halcyon', name: 'Halcyon-class light cruiser', shortName: 'Halcyon', role: 'cruiser',
    basis: `Atlas HALO-004 (pictures HALOIMG-088, 089). Weapon families are the atlas's, nuclear ordnance among them; how many of each, and the class's name for taking punishment, is ${RECALLED}.`,
    lengthNote: ATLAS_LENGTH,
    lengthM: 1170.63, hull: 13500, armour: 105, barriers: 0, barrierRegen: 0,
    maxSpeed: 0.6, acceleration: 0.11, turnRate: 4.2, sensorRange: 150, signature: 1.9, ecm: 0.15, crewQuality: 1,
    hardpoints: [hp('unsc_mac_light_cruiser', [0, 23, 577]), hp('unsc_archer', [179, 72, 39], 90, 2), hp('unsc_archer', [-179, 72, 39], -90, 2), hp('unsc_shiva', [0, 205, -391]), hp('crossover_point_defence', [0, 149, 236], 0, 4)],
    pointValue: 720,
    description: 'Halo crossover. The Pillar of Autumn\'s class: an old cruiser, slow, under-gunned for its size, and very hard to kill, because its frame is braced through like a honeycomb. One MAC, missile batteries, two Shiva warheads. Unshielded. All figures are simulation estimates.',
  }),
  unsc_autumn: hull({
    id: 'unsc_autumn', name: 'Autumn-class heavy cruiser', shortName: 'Autumn', role: 'cruiser',
    basis: `Atlas HALO-005 (pictures HALOIMG-090, 091, 092). Weapon families are the atlas's; how many of each is ${RECALLED}. It is a post-war class, and that it carries energy shields is ${RECALLED}: the atlas says not to give every UNSC ship one shield rule and does not say which have them.`,
    lengthNote: ATLAS_LENGTH,
    lengthM: 1425, hull: 16500, armour: 170, barriers: 9000, barrierRegen: 60,
    maxSpeed: 0.7, acceleration: 0.14, turnRate: 4.8, sensorRange: 170, signature: 2.1, ecm: 0.2, crewQuality: 1.05,
    hardpoints: [hp('unsc_mac_heavy_coil', [0, -91, 699]), hp('unsc_archer', [174, 43, 55], 90, 3), hp('unsc_archer', [-174, 43, 55], -90, 3), hp('crossover_point_defence', [0, 147, -590], 0, 6)],
    pointValue: 1150,
    description: 'Halo crossover. The Halcyon\'s shape built again after the war with everything the war taught: one heavy-coil MAC, more missiles, and a modest energy shield over thick armour (under a third of a Covenant cruiser\'s). All figures are simulation estimates.',
  }),
  unsc_vindication: hull({
    id: 'unsc_vindication', name: 'Vindication-class light battleship', shortName: 'Vindication', role: 'dreadnought',
    basis: `Atlas HALO-008 (pictures HALOIMG-099, 100); it lists Archer missiles and point defence. That the class carries MACs, and how many of anything, is ${RECALLED}.`,
    lengthNote: ATLAS_LENGTH,
    lengthM: 1580, hull: 24000, armour: 230, barriers: 0, barrierRegen: 0,
    maxSpeed: 0.55, acceleration: 0.08, turnRate: 3.4, sensorRange: 175, signature: 2.4, ecm: 0.18, crewQuality: 1.05,
    hardpoints: [hp('unsc_mac_heavy_coil', [0, 28, 780], 0, 2), hp('unsc_archer', [125, 35, -168], 90, 5), hp('unsc_archer', [-125, 35, -168], -90, 5), hp('unsc_shiva', [0, 103, -512], 0, 2), hp('crossover_point_defence', [0, 119, -309], 0, 8)],
    pointValue: 1500,
    description: 'Halo crossover. A ship of the line and nothing else: two heavy-coil MACs, the largest missile battery of any UNSC ship below a carrier, and the thickest armour of the wartime fleet. Slow to turn. Unshielded. All figures are simulation estimates.',
  }),

  // ------------------------------------------------------------------ carriers
  unsc_orion: hull({
    id: 'unsc_orion', name: 'Orion-class assault carrier', shortName: 'Orion', role: 'carrier',
    basis: `Atlas HALO-003 (pictures HALOIMG-085, 086, 087); it lists Archer missiles and point defence and no MAC, and the class is given none here. The size of its wing is the simulator's.`,
    lengthNote: ATLAS_LENGTH,
    lengthM: 2220, hull: 27000, armour: 170, barriers: 0, barrierRegen: 0,
    maxSpeed: 0.5, acceleration: 0.07, turnRate: 2.8, sensorRange: 180, signature: 3.1, ecm: 0.18, crewQuality: 1,
    hardpoints: [hp('unsc_archer', [208, -60, 602], 90, 5), hp('unsc_archer', [-208, -60, 602], -90, 5), hp('crossover_point_defence', [0, 147, -922], 0, 12)],
    fighterComplement: { classId: 'unsc_longsword', count: 20 },
    pointValue: 1200,
    description: 'Halo crossover. An old assault carrier under a flat armoured roof: no MAC at all. It fights with twenty Longswords, ten missile batteries and the heaviest point defence in the fleet, and should not be left to face a ship of the line alone. Unshielded. All figures are simulation estimates.',
  }),
  unsc_epoch: hull({
    id: 'unsc_epoch', name: 'Epoch-class heavy carrier', shortName: 'Epoch', role: 'carrier',
    basis: `Atlas HALO-037 (pictures HALOIMG-149, 150, 151). Weapon families are the atlas's; that it carries two MACs of a cruiser's weight, how many of the rest, and that its craft are Longswords is ${RECALLED}. The size of its wing is the simulator's.`,
    lengthNote: ATLAS_LENGTH,
    lengthM: 2563, hull: 34000, armour: 190, barriers: 0, barrierRegen: 0,
    maxSpeed: 0.5, acceleration: 0.07, turnRate: 2.6, sensorRange: 190, signature: 3.4, ecm: 0.2, crewQuality: 1.05,
    hardpoints: [hp('unsc_mac', [0, -72, 1263], 0, 2), hp('unsc_archer', [144, 90, -1004], 90, 4), hp('unsc_archer', [-144, 90, -1004], -90, 4), hp('crossover_point_defence', [0, 225, -1004], 0, 10)],
    fighterComplement: { classId: 'unsc_longsword', count: 24 },
    pointValue: 2000,
    description: 'Halo crossover. A carrier that can stand in the line: two cruiser MACs under a hooded bow, eight missile batteries, and twenty-four Longswords launched from bays under the overhang of its flight deck. Unshielded. All figures are simulation estimates.',
  }),

  // ------------------------------------------------------------------ the orbital gun
  unsc_moncton: hull({
    id: 'unsc_moncton', name: 'Moncton-class orbital weapon platform', shortName: 'Moncton', role: 'dreadnought',
    basis: `Atlas HALO-041 (picture HALOIMG-160). It is a station: it has no drive and does not move here, only turns to bear. That it is one "super" MAC and its defences is the atlas's; everything else is the simulator's.`,
    lengthNote: ATLAS_LENGTH,
    lengthM: 536, hull: 15000, armour: 240, barriers: 0, barrierRegen: 0,
    maxSpeed: 0, acceleration: 0, turnRate: 4, sensorRange: 240, signature: 1.6, ecm: 0.1, crewQuality: 1.1,
    hardpoints: [hp('unsc_orbital_mac', [0, 0, 262]), hp('crossover_point_defence', [0, 38, -120], 0, 8)],
    pointValue: 1500,
    description: 'Halo crossover. An orbital gun: one super MAC with a station built round it. It cannot move. It stays where the fleet\'s formation puts it, turns to bear, and out-reaches and out-hits any ship the UNSC has. It has only its armour and point defence to keep it alive. It stands in the line as a capital ship (the simulator has no role for a station). All figures are simulation estimates.',
  }),
};
