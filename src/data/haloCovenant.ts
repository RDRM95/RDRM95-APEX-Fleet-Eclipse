import type { Sourced } from '@/core/provenance';
import { CROSSOVER_CONVERSION_NOTE } from './crossover';
import type { HardpointDef, ShipClassDef, ShipRole, WeaponDef } from './types';

/**
 * Covenant (Halo crossover): the rest of the fleet. Crossover rules only. Merged into WEAPONS and SHIP_CLASSES.
 *
 * The Covenant had two classes, the CCS-class battlecruiser and the CAS-class assault carrier (crossover.ts).
 * These are the other ships a Covenant fleet is made of, by their own names: the Seraph fighter, the SDV-class
 * heavy corvette, the CPV-class heavy destroyer, the CRS-class light cruiser, the RCS-class armoured cruiser, the
 * ORS-class heavy cruiser, the Ruma-pattern light carrier and the CSO-class supercarrier.
 *
 * What rests on what:
 * - Class names, pattern names, lengths and armament families are the owner's reference atlas
 *   (HALO_SHIP_CATALOGUE; the id is given on each class). Its lengths are "secondary wiki transcriptions", and are
 *   labelled so here. The atlas indexes each class by its pattern name; the older letter codes used as headings
 *   here (CRS, SDV, CPV, RCS, ORS, CSO) are the owner's, given with the task.
 * - How many of each weapon a class carries, and anything else the atlas does not hold, is from recollection of
 *   the setting and was not checked against a source: each class's note says which.
 * - Every combat figure is the simulator's own. The atlas gives no conversion from Halo's weapons to this
 *   simulator's units and says to state any as a simulator's choice: these are sized against the two Covenant
 *   classes already here and against the UNSC's (crossover.ts, haloUnsc.ts), and the battles fought to check them
 *   are in docs/apex/expansion-20261218/COVENANT.md.
 * - The relationship the faction has is kept: energy shields (the simulator's barriers) greater than the hull
 *   under them and regenerating strongly, over armour thinner than a UNSC ship's of the same size.
 *
 * All of it is AU_MODIFIED: crossover rules only, never strict lore (timelines/lore.ts).
 */
const au = <T>(value: T, note = CROSSOVER_CONVERSION_NOTE): Sourced<T> => ({ value, provenance: 'AU_MODIFIED', note });
const RECALLED = 'from recollection; not checked against a source';

/** The same defaults as crossover.ts gives its weapons, so that a weapon declared here reads beside one declared there. */
function weapon(id: string, name: string, values: Partial<WeaponDef>, basis: string): WeaponDef {
  return {
    id, name, kind: 'mass_accelerator', damageType: 'kinetic', damage: 1000, cooldown: 8,
    range: 70, projectileSpeed: 35, accuracy: 0.74, penetration: 0.85, heat: 18,
    antiSmall: false, antiCapital: true, arc: 12,
    ...values,
    provenance: au(name, `${CROSSOVER_CONVERSION_NOTE} ${basis}`),
  };
}

export const COVENANT_EXPANSION_WEAPONS: Record<string, WeaponDef> = {
  /**
   * Point defence, and a light sting against a hull that comes close. The Covenant's own laser, fired in short
   * pulses: fewer shots to a burst than the shared crossover defensive battery (6 against 8), each of the same
   * weight, with a shorter rest, so that it is seen and heard as pulses and comes to the same over a minute. A pulse
   * heats the ship half as much as the shared battery's shot. As a laser it is not stopped by a barrier, and
   * against anything armoured it does next to nothing (armour takes all but the floor of so small a hit): it kills
   * missiles and small craft. How many a class carries decides how many missiles reach it, and was set by fighting.
   */
  covenant_pulse_laser: weapon('covenant_pulse_laser', 'Pulse laser turret (crossover estimate)', {
    signature: 'pulse_laser', kind: 'gardian', damageType: 'laser', damage: 45, cooldown: 0.4, range: 10,
    projectileSpeed: Infinity, accuracy: 0.86, penetration: 0.2, heat: 1,
    burst: { shots: 6, recovery: 2.2 }, antiSmall: true, antiCapital: false, arc: 360,
  }, 'Sized against the shared crossover defensive battery: the same per mount over a minute to within a few parts in a hundred, in bursts of six where it fires eight. The simulator\'s choice.'),
  /**
   * A turret that throws unguided bolts of plasma: the fleet's secondary battery, medium range, a wide arc. A bolt
   * is not a slug: a barrier stops under half of it (the simulator's rule for a molten stream), so the turrets are
   * what wears a shielded hull down between the projector's shots. Slow in flight, so it misses what manoeuvres.
   * It puts little heat into the ship: the simulator allows every hull, whatever its size, the same heat a second,
   * and a turret that cost what a projector costs would silence the projector (measured: with a heat of 6 a shot a
   * heavy cruiser fired its eight turrets a quarter of the time and its projectors less than half).
   */
  covenant_plasma_cannon: weapon('covenant_plasma_cannon', 'Plasma cannon turret (crossover estimate)', {
    signature: 'plasma_cannon', kind: 'mass_accelerator', damageType: 'thanix_stream', damage: 400, cooldown: 3.2, range: 58,
    projectileSpeed: 16, accuracy: 0.66, penetration: 0.9, heat: 1, antiCapital: false, arc: 220,
  }, '125 a second from one turret: under two fifths of what a battlecruiser\'s projector averages, at four fifths of its range. The simulator\'s choice.'),
  /**
   * The projector in a size a destroyer can carry: a third of what the battlecruiser's averages, at four fifths
   * of its range.
   */
  covenant_light_lance: weapon('covenant_light_lance', 'Light energy projector (crossover estimate)', {
    signature: 'energy_projector', kind: 'thanix', damageType: 'thanix_stream', damage: 560, cooldown: 7.5, beamDuration: 1.6,
    range: 58, projectileSpeed: Infinity, penetration: 1, heat: 8, arc: 20,
  }, 'Sized down from the battlecruiser\'s projector (1,400 a second for 2 s every 8.5 s): 560 a second for 1.6 s every 7.5 s. The simulator\'s choice.'),
  /**
   * The projector in a size between the battlecruiser's and the assault carrier's, for the heavy cruiser: a little
   * over half as much again as the battlecruiser's in a second, for a little longer.
   */
  covenant_cruiser_lance: weapon('covenant_cruiser_lance', 'Heavy cruiser energy projector (crossover estimate)', {
    signature: 'energy_projector', kind: 'thanix', damageType: 'thanix_stream', damage: 2200, cooldown: 9, beamDuration: 2.2,
    range: 80, projectileSpeed: Infinity, penetration: 1.2, heat: 26, arc: 18,
  }, 'Sized between the battlecruiser\'s projector (1,400 a second for 2 s every 8.5 s) and the assault carrier\'s (3,600 a second for 2.6 s every 10 s): 2,200 a second for 2.2 s every 9 s. The simulator\'s choice.'),
  /**
   * The projector in the size only the supercarrier carries: two thirds as much again as the assault carrier's in
   * a second, for longer, at a little more range.
   */
  covenant_super_lance: weapon('covenant_super_lance', 'Supercarrier energy projector (crossover estimate)', {
    signature: 'energy_projector', kind: 'thanix', damageType: 'thanix_stream', damage: 6000, cooldown: 12, beamDuration: 3,
    range: 104, projectileSpeed: Infinity, penetration: 1.5, heat: 26, arc: 16,
  }, 'Sized up from the assault carrier\'s projector (3,600 a second for 2.6 s every 10 s): 6,000 a second for 3 s every 12 s. The simulator\'s choice.'),
  /**
   * The Seraph's guns: light plasma bolts, good against other small craft and of little account against a hull.
   * One and a half times an Alliance fighter's cannon a shot, a little slower firing.
   */
  covenant_fighter_plasma: weapon('covenant_fighter_plasma', 'Seraph plasma cannon (crossover estimate)', {
    signature: 'plasma_cannon', kind: 'mass_accelerator', damageType: 'thanix_stream', damage: 9, cooldown: 0.3, range: 5.5,
    projectileSpeed: 13, accuracy: 0.5, penetration: 0.3, heat: 1, antiSmall: true, antiCapital: false, arc: 24,
  }, 'The atlas gives the Seraph plasma guns (HALO-074). One and a half times an Alliance fighter\'s cannon a shot. The simulator\'s choice.'),
  /**
   * The Seraph's heavy weapon: a slow, guided charge of plasma, two to a sortie, which is what makes a wing a
   * threat to a warship. Twice an Alliance fighter's torpedo, against hulls twenty times the size.
   */
  covenant_fighter_charge: weapon('covenant_fighter_charge', 'Seraph plasma charge (crossover estimate)', {
    signature: 'plasma_torpedo', kind: 'missile', damageType: 'warhead', damage: 260, cooldown: 12, range: 12,
    projectileSpeed: 2.4, missileHp: 14, magazine: 2, penetration: 0.95, accuracy: 0.85, heat: 3, arc: 60,
  }, `Two to a sortie; the craft returns to its carrier for more. That a Seraph carries plasma charges for use against ships is ${RECALLED} (the atlas lists plasma guns only). The simulator's choice.`),
};

const hp = (weaponId: string, offset: [number, number, number], facing = 0, count = 1): HardpointDef => ({ weaponId, offset, facing, count });
interface HullInput {
  id: string; name: string; shortName: string; role: ShipRole;
  /** The atlas's catalogue entry, and what of this class is not from it. */
  basis: string;
  /** Where the length comes from. */
  lengthNote?: string;
  lengthM: number; hull: number; armour: number; barriers: number; barrierRegen: number;
  maxSpeed: number; acceleration: number; turnRate: number; sensorRange: number;
  signature: number; ecm: number; crewQuality: number; hardpoints: HardpointDef[];
  fighterComplement?: { classId: string; count: number }; pointValue: number; description: string;
}
const ATLAS_LENGTH = 'The length is the owner\'s reference atlas\'s (a secondary transcription of Halo sources, not checked against an edition).';
function hull(p: HullInput): ShipClassDef {
  const { basis, lengthNote, ...rest } = p;
  return {
    ...rest, faction: 'covenant',
    designProvenance: au(`${p.name}: crossover representation of a ship class from another setting.`, `${basis} ${CROSSOVER_CONVERSION_NOTE}`),
    lengthM: au(p.lengthM, lengthNote ?? ATLAS_LENGTH), hull: au(p.hull), armour: au(p.armour), barriers: au(p.barriers),
    barrierRegen: au(p.barrierRegen), maxSpeed: au(p.maxSpeed), acceleration: au(p.acceleration),
    turnRate: au(p.turnRate), sensorRange: au(p.sensorRange),
  };
}

/**
 * Offsets are in metres from the middle of the hull as it is drawn (x to starboard, y up, z to the bow), and each
 * is where the model (rendering/ships/haloCovenant.ts) has that weapon: the model records every weapon it draws,
 * and tests/halo-covenant.test.ts holds the two together to the metre.
 */
export const COVENANT_EXPANSION_SHIPS: Record<string, ShipClassDef> = {
  // ------------------------------------------------------------------ strike craft
  covenant_seraph: hull({
    id: 'covenant_seraph', name: 'Seraph fighter', shortName: 'Seraph', role: 'fighter',
    basis: `Atlas HALO-074, the Morsam-pattern Seraph, with the family entry HALO-077 (pictures HALOIMG-217, 218, 219, 226). Its plasma guns are the atlas's; that it is shielded and carries plasma charges is ${RECALLED}.`,
    lengthNote: `${ATLAS_LENGTH} Drawn at twice that, as every fighter here is.`,
    lengthM: 31, hull: 70, armour: 3, barriers: 150, barrierRegen: 12,
    maxSpeed: 3.7, acceleration: 1.5, turnRate: 88, sensorRange: 32, signature: 0.07, ecm: 0.12, crewQuality: 1,
    hardpoints: [hp('covenant_fighter_plasma', [0, -2, 12], 0, 2), hp('covenant_fighter_charge', [0, -2, 2])],
    pointValue: 12,
    description: 'Halo crossover. The Covenant\'s space fighter (Morsam-pattern): a flat teardrop of a craft, blunt at the nose and drawn out to a point astern, where its one drive is. It is shielded, which no Mass Effect fighter of its size is, and a little slower than one; it brings two plasma charges a sortie for use against ships. Carried by the Ruma-pattern light carrier and the CSO-class supercarrier. All figures are simulation estimates.',
  }),
  // ------------------------------------------------------------------ the screen
  covenant_sdv: hull({
    id: 'covenant_sdv', name: 'SDV-class heavy corvette', shortName: 'SDV', role: 'frigate',
    basis: `Atlas HALO-058, the Ceudar-pattern heavy corvette (pictures HALOIMG-196, 197, 198). Weapon families are the atlas's (pulse lasers and plasma guns, no projector); how many of each is ${RECALLED}.`,
    lengthM: 956, hull: 3800, armour: 70, barriers: 5600, barrierRegen: 45,
    maxSpeed: 1.05, acceleration: 0.26, turnRate: 12, sensorRange: 150, signature: 1.1, ecm: 0.3, crewQuality: 1,
    hardpoints: [hp('covenant_plasma_cannon', [165, -58, 6], 74), hp('covenant_plasma_cannon', [-165, -58, 6], -74), hp('covenant_pulse_laser', [0, 38, 231], 0, 2), hp('covenant_pulse_laser', [0, -70, -51], 0, 2)],
    pointValue: 540,
    description: 'Halo crossover. The fleet\'s scout and screen (Ceudar-pattern): a long whale-backed hull riding over a flat hoop of a lower hull twice its breadth, the two parted like an open jaw. A plasma turret on each arm of the hoop and pulse lasers above and below; it has no projector and no torpedoes, and should not be sent against a ship of the line alone. Fast for its size; its shield is more than its hull. All figures are simulation estimates.',
  }),
  covenant_crs: hull({
    id: 'covenant_crs', name: 'CRS-class light cruiser', shortName: 'CRS', role: 'frigate',
    basis: `Atlas HALO-053, the Zanar-pattern light cruiser (picture HALOIMG-184; the entry's other two pictures show a larger cruiser's bow and were not used). Its plasma torpedoes are the atlas's, which lists nothing else; that it carries pulse lasers for its own defence, and how many of anything, is ${RECALLED}.`,
    lengthM: 300, hull: 2100, armour: 60, barriers: 4200, barrierRegen: 34,
    maxSpeed: 1.12, acceleration: 0.27, turnRate: 14, sensorRange: 140, signature: 0.75, ecm: 0.25, crewQuality: 1,
    hardpoints: [hp('covenant_plasma_torpedo', [70, 1, -17], 90, 2), hp('covenant_plasma_torpedo', [-70, 1, -17], -90, 2), hp('covenant_pulse_laser', [0, 22, 90]), hp('covenant_pulse_laser', [0, -4, -29])],
    pointValue: 420,
    description: 'Halo crossover. The smallest warship of the fleet, whatever its name (Zanar-pattern): three hundred metres, a bulbous head on a short neck and a broad body of three lobes. Two plasma torpedo tubes in each flank and pulse lasers for its own defence: a torpedo boat, dangerous to a large ship with little point defence and of little use against one with plenty. It fights in the screen (the simulator gives a role by what a ship does, and this one escorts). Shielded, as every Covenant warship is. All figures are simulation estimates.',
  }),
  covenant_cpv: hull({
    id: 'covenant_cpv', name: 'CPV-class heavy destroyer', shortName: 'CPV', role: 'frigate',
    basis: `Atlas HALO-056, the Sinaris-pattern heavy destroyer (pictures HALOIMG-190, 191, 192). Weapon families are the atlas's (plasma torpedoes, pulse lasers, an energy projector and plasma guns); how many of each is ${RECALLED}.`,
    lengthM: 1664, hull: 10000, armour: 110, barriers: 15000, barrierRegen: 95,
    maxSpeed: 0.88, acceleration: 0.2, turnRate: 8, sensorRange: 165, signature: 1.9, ecm: 0.26, crewQuality: 1,
    hardpoints: [hp('covenant_plasma_torpedo', [256, -40, 487], 90), hp('covenant_plasma_cannon', [115, -54, 671], 63), hp('covenant_plasma_cannon', [82, 147, -40], 77), hp('covenant_plasma_torpedo', [-256, -40, 487], -90), hp('covenant_plasma_cannon', [-115, -54, 671], -63), hp('covenant_plasma_cannon', [-82, 147, -40], -77), hp('covenant_light_lance', [0, -312, 480]), hp('covenant_pulse_laser', [0, 120, 55]), hp('covenant_pulse_laser', [0, 230, -404]), hp('covenant_pulse_laser', [0, 85, -683])],
    pointValue: 1100,
    description: 'Halo crossover. An escort that hunts other escorts (Sinaris-pattern): a broad shield of a fore body with a dome in its deck, a thin neck, and a stern that carries two spires above and two long blades below. A light energy projector under the belly, a plasma torpedo bank in each edge of the deck, four plasma turrets and pulse lasers. It keeps station with the cruisers and turns faster than they do (the simulator has no destroyer role, and it fights in the screen). All figures are simulation estimates.',
  }),

  // ------------------------------------------------------------------ the line
  covenant_ors: hull({
    id: 'covenant_ors', name: 'ORS-class heavy cruiser', shortName: 'ORS', role: 'cruiser',
    basis: `Atlas HALO-044, the Varric-pattern heavy cruiser (pictures HALOIMG-164, 165). Weapon families are the atlas's (plasma torpedoes, pulse lasers, an energy projector and plasma guns); how many of each, and that it carries two projectors, is ${RECALLED}.`,
    lengthM: 3000, hull: 40000, armour: 145, barriers: 64000, barrierRegen: 280,
    maxSpeed: 0.6, acceleration: 0.11, turnRate: 3.6, sensorRange: 195, signature: 3.4, ecm: 0.26, crewQuality: 1.05,
    hardpoints: [hp('covenant_plasma_torpedo', [555, -80, -379], 90, 2), hp('covenant_plasma_cannon', [120, 177, 910], 63), hp('covenant_plasma_cannon', [78, 191, 310], 72), hp('covenant_plasma_cannon', [270, -1, -170], 74), hp('covenant_plasma_cannon', [210, 7, -979], 92), hp('covenant_plasma_torpedo', [-555, -80, -379], -90, 2), hp('covenant_plasma_cannon', [-120, 177, 910], -63), hp('covenant_plasma_cannon', [-78, 191, 310], -72), hp('covenant_plasma_cannon', [-270, -1, -170], -74), hp('covenant_plasma_cannon', [-210, 7, -979], -92), hp('covenant_cruiser_lance', [0, -32, 1359], 0, 2), hp('covenant_pulse_laser', [0, 204, 610], 0, 2), hp('covenant_pulse_laser', [0, -167, -289], 0, 4), hp('covenant_pulse_laser', [0, 19, -1189], 0, 2)],
    pointValue: 3800,
    description: 'Halo crossover. The heaviest ship of the line short of a carrier (Varric-pattern): a low, broad after body round a citadel, and a long paddle of a prow carried forward over it for half the ship\'s length. Two energy projectors half as heavy again as a battlecruiser\'s under the prow, plasma torpedo banks in the shoulders, eight plasma turrets along the back. Slow to turn. All figures are simulation estimates.',
  }),
  covenant_rcs: hull({
    id: 'covenant_rcs', name: 'RCS-class armoured cruiser', shortName: 'RCS', role: 'cruiser',
    basis: `Atlas HALO-045, the Maugen-pattern armoured cruiser (pictures HALOIMG-166, 167, 168). Weapon families are the atlas's (pulse lasers, an energy projector and plasma guns, no torpedoes); how many of each is ${RECALLED}.`,
    lengthM: 2000, hull: 24000, armour: 165, barriers: 34000, barrierRegen: 180,
    maxSpeed: 0.64, acceleration: 0.12, turnRate: 4, sensorRange: 185, signature: 2.8, ecm: 0.24, crewQuality: 1,
    hardpoints: [hp('covenant_plasma_cannon', [215, 78, -104], 80), hp('covenant_plasma_cannon', [167, 95, -849], 97), hp('covenant_plasma_cannon', [-215, 78, -104], -80), hp('covenant_plasma_cannon', [-167, 95, -849], -97), hp('covenant_plasma_lance', [0, -8, 234]), hp('covenant_pulse_laser', [0, 105, 662], 0, 2), hp('covenant_pulse_laser', [0, -28, -332], 0, 2), hp('covenant_pulse_laser', [0, 132, -889], 0, 2)],
    // Measured (COVENANT.md): it beats a battlecruiser every time with three quarters of its hull left, and beats two heavy destroyers narrowly.
    pointValue: 2300,
    description: 'Halo crossover. The battlecruiser\'s longer, slimmer and thicker-skinned kin (Maugen-pattern): a hooked head on a long neck, a lens of a body, a stern in three lobes. It carries the battlecruiser\'s energy projector and four plasma turrets where that ship has torpedoes, and the thickest armour of any Covenant cruiser, which is still under a UNSC cruiser\'s. All figures are simulation estimates.',
  }),

  // ------------------------------------------------------------------ carriers
  covenant_ruma: hull({
    id: 'covenant_ruma', name: 'Ruma-pattern light carrier', shortName: 'Ruma', role: 'carrier',
    basis: `Atlas HALO-050, the Ruma-pattern light carrier. The atlas holds no picture of the class and gives it no letter code: its hull here is an adaptation drawn in the manner of the carrier family the atlas shows (HALO-054), not a likeness. Weapon families are the atlas's (plasma torpedoes, pulse lasers and plasma guns, no projector); how many of each is ${RECALLED}. That its craft are Seraphs is ${RECALLED}; the size of its wing is the simulator's.`,
    lengthM: 3000, hull: 28000, armour: 125, barriers: 44000, barrierRegen: 210,
    maxSpeed: 0.55, acceleration: 0.1, turnRate: 3.6, sensorRange: 200, signature: 3.2, ecm: 0.26, crewQuality: 1.05,
    hardpoints: [hp('covenant_plasma_torpedo', [275, 8, 3], 90, 2), hp('covenant_plasma_cannon', [228, 137, -296], 69), hp('covenant_plasma_cannon', [299, 119, -925], 97), hp('covenant_plasma_torpedo', [-275, 8, 3], -90, 2), hp('covenant_plasma_cannon', [-228, 137, -296], -69), hp('covenant_plasma_cannon', [-299, 119, -925], -97), hp('covenant_pulse_laser', [0, 201, 1021], 0, 4), hp('covenant_pulse_laser', [0, -195, -476], 0, 4)],
    fighterComplement: { classId: 'covenant_seraph', count: 30 },
    pointValue: 2600,
    description: 'Halo crossover. A carrier small enough to go with the cruisers (Ruma-pattern): the carriers\' hooded head and jaw on a short neck, and one broad body behind it with a hangar slot down each flank. Thirty Seraphs, plasma torpedo banks, four plasma turrets and pulse lasers; it has no projector and stands off. The atlas has no picture of this class, and its hull here is an adaptation. All figures are simulation estimates.',
  }),
  covenant_cso: hull({
    id: 'covenant_cso', name: 'CSO-class supercarrier', shortName: 'CSO', role: 'carrier',
    basis: `Atlas HALO-055, the Sh'wada-pattern supercarrier (pictures HALOIMG-187, 188, 189). Weapon families are the atlas's (plasma torpedoes, pulse lasers and an energy projector); how many of each is ${RECALLED}. That its craft are Seraphs is ${RECALLED}; the size of its wing is the simulator's, and is a token of the thousands such a ship would carry.`,
    lengthM: 28960, hull: 290000, armour: 290, barriers: 460000, barrierRegen: 1050,
    maxSpeed: 0.3, acceleration: 0.03, turnRate: 1.1, sensorRange: 300, signature: 14, ecm: 0.3, crewQuality: 1.15,
    hardpoints: [hp('covenant_plasma_torpedo', [2279, 46, 9576], 90, 3), hp('covenant_plasma_torpedo', [5366, 162, -3406], 90, 3), hp('covenant_pulse_laser', [3404, 560, -5714], 0, 6), hp('covenant_plasma_torpedo', [-2279, 46, 9576], -90, 3), hp('covenant_plasma_torpedo', [-5366, 162, -3406], -90, 3), hp('covenant_pulse_laser', [-3404, 560, -5714], 0, 6), hp('covenant_super_lance', [0, -2300, 11595], 0, 2), hp('covenant_pulse_laser', [0, 2383, 8710], 0, 6), hp('covenant_pulse_laser', [0, -1252, -6291], 0, 6)],
    fighterComplement: { classId: 'covenant_seraph', count: 60 },
    pointValue: 23000,
    description: 'Halo crossover. A fleet\'s flagship and its base (Sh\'wada-pattern), twenty-nine kilometres long: the assault carrier\'s hooded head, spine and winged after hull at more than five times the length. Two energy projectors heavier than any other ship\'s under its jaw, twelve plasma torpedo tubes, pulse lasers by the dozen and sixty Seraphs. Nothing in either Halo crossover fleet is longer; it turns like a continent. All figures are simulation estimates.',
  }),
};
