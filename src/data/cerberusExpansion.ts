import type { Sourced } from '@/core/provenance';
import type { ShipClassDef, WeaponDef } from './types';

/**
 * Cerberus: more of its weapons, its ships and what it puts in orbit. Merged into WEAPONS and SHIP_CLASSES.
 *
 * What the trilogy establishes is short: Cerberus fields cruisers, frigates and fighters, built the Normandy SR-2
 * (which was later fitted with a Thanix cannon), and holds Cronos Station, which the Alliance had to fight its way
 * in to. The owner's reference atlas has six Cerberus entries (ME-019 to ME-024: the cruiser, the cruiser Elbrus, a
 * dreadnought "role" with no established hull, the fighter, and two liveries) and no carrier, no emplacement and no
 * second cruiser. So every class and weapon in this file is the simulator's own, marked AU_MODIFIED, and strict lore
 * leaves all of it out. None of it is modelled from a picture: the hull shapes are original to this project.
 *
 * What the additions are for. Cerberus had fighters and no ship to carry them, nothing in orbit, and the
 * Alliance's guns under other names. It is given a way of fighting of its own: few ships, each dear, that take an
 * enemy apart in order. The Nemesis's overload torpedoes bring barriers down; the Atlas's Thanix cannon and the
 * squadron's guns then work on bare hulls; light, fast-training batteries deal with what gets close. The classes
 * are named for Cerberus's troops, as the Phantom raider already is.
 *
 * Every figure is an estimate in the simulator's own units (see the header of weapons.ts) and each note says what
 * it was set against. The measurements behind the point values are in docs/apex/expansion-20261218/CERBERUS.md.
 */

/** A thing this file invents: not in the trilogy, and excluded by strict lore. */
const au = <T>(value: T, note: string): Sourced<T> => ({ value, provenance: 'AU_MODIFIED', note });
/** A figure of an invented class: an estimate for an alternate-universe hull, and what it was set against. */
const fig = (value: number, note = 'AU simulation estimate; not a canonical specification.'): Sourced<number> => ({ value, provenance: 'AU_MODIFIED', note });

export const CERBERUS_EXPANSION_WEAPONS: Record<string, WeaponDef> = {
  cerberus_thanix: {
    id: 'cerberus_thanix',
    name: 'Cerberus heavy Thanix cannon (AU)',
    kind: 'thanix',
    damageType: 'thanix_stream',
    // Per second of the burst: 936 for the whole of it, against 672 for the frigate's cannon and 340 for one round
    // of the Cerberus cruiser's spinal gun.
    damage: 520,
    cooldown: 7,
    // It reaches the gun line. A cruiser holds about 46 km from its target (three quarters of its spinal gun's
    // 60 km): with the frigate cannon's 26 km, or the 34 km first tried, the Atlas never fired it.
    range: 52,
    projectileSpeed: Infinity,
    accuracy: 0.8,
    penetration: 0.95,
    beamDuration: 1.8,
    // Cool for what it does (the frigate cannon makes 20 for two thirds of the burst): a ship's heat is one pool in
    // this simulator, a hot gun silences the others, and the Atlas is built to fire this and its spinal gun together.
    heat: 16,
    antiSmall: false,
    antiCapital: true,
    // Wider than the frigate cannon's 20 degrees: it is trained on a mounting under the bow, and is drawn firing from there.
    arc: 32,
    provenance: au(
      'A Thanix cannon built by Cerberus at cruiser size. The Thanix cannon is canon (codex; atlas SYS-003) and the Cerberus-built Normandy SR-2 carried one, fitted after she was launched; a larger one of Cerberus\'s own making is this simulator\'s.',
      'AU. Set at 1.4 times the frigate cannon\'s burst, slower to fire (the codex gives five seconds for the frigate\'s; a larger chamber is taken to need longer) and twice its reach. From recollection where the atlas is silent; not checked against a source.',
    ),
  },
  cerberus_overload_torpedo: {
    id: 'cerberus_overload_torpedo',
    name: 'Overload torpedo (AU)',
    kind: 'disruptor_torpedo',
    damageType: 'warhead',
    // Against a barrier that is up, the whole strike is stopped there and the barrier loses fifteen times what it
    // stopped: 900 points for one torpedo. Two bring down an Alliance cruiser's barriers (1,600); six, a
    // dreadnought's (5,200). Against a bare hull it is a poor weapon: 60 points, with a third of a disruptor
    // torpedo's penetration, of which a cruiser's armour leaves about 20.
    damage: 60,
    barrierOverload: 15,
    // A ship's tubes fire together and then reload for eighteen seconds. The simulator staggers the mounts of a ship
    // by up to six tenths of their cooldown, so the salvo is kept together (within 1.2 s) by a short cooldown and a
    // burst of one. Fired singly, as first tried, nearly all were shot down: 43 of 52 in one battle, and they took
    // no barriers at all. The cooldown is not shorter still because the fleet's fire control reckons a mount's
    // weight of fire as damage over cooldown, and would take a Nemesis for several cruisers.
    cooldown: 2,
    burst: { shots: 1, recovery: 18 },
    // A frigate gun's reach, so that the salvo is the first thing a Nemesis does, and fast for a torpedo (a
    // disruptor torpedo flies at 2.2) so that it arrives while the barriers are still up.
    range: 40,
    projectileSpeed: 4.6,
    accuracy: 0.9,
    penetration: 0.3,
    // Four GARDIAN hits stop one; a disruptor torpedo (12) takes one. About half of a salvo gets through a cruiser's lasers.
    missileHp: 44,
    heat: 4,
    // Four salvoes to a tube.
    magazine: 4,
    signature: 'overload',
    antiSmall: false,
    antiCapital: true,
    arc: 150,
    provenance: au(
      'A torpedo whose warhead overloads a kinetic barrier\'s emitters and does little to a hull. Cerberus\'s troops carry overload charges and its engineers work by sabotage; a ship\'s weapon that does the same is this simulator\'s.',
      'AU. Not a canon weapon. Guided and open to point defence like a disruptor torpedo; twice as fast as one and much harder to shoot down.',
    ),
  },
  cerberus_turret_battery: {
    id: 'cerberus_turret_battery',
    name: 'Sentry turret battery (AU)',
    kind: 'mass_accelerator',
    damageType: 'kinetic',
    damage: 16,
    cooldown: 0.4,
    range: 9,
    projectileSpeed: 18,
    accuracy: 0.6,
    penetration: 0.25,
    heat: 0.5,
    // Eight rounds to a clip, then two and a half seconds while the next is fed.
    burst: { shots: 8, recovery: 2.5 },
    antiSmall: true,
    antiCapital: false,
    arc: 360,
    provenance: au(
      'Light, fast-training twin turrets for use against fighters. They reach half as far again as a GARDIAN laser (9 km against 6), but they fire slugs: a fighter\'s barrier stops the first of them, where a laser ignores it.',
      'AU. In this simulator a gun marked for small craft fires at fighters and at nothing else: it does not engage torpedoes (GARDIAN lasers do) and does not fire on ships.',
    ),
  },
  cerberus_rapid_battery: {
    id: 'cerberus_rapid_battery',
    name: 'Rapid light battery (AU)',
    kind: 'mass_accelerator',
    damageType: 'kinetic',
    // Set against the broadside battery (140 every 1.6 s over 120 degrees): a third of its round at more than twice
    // its rate, all round, more accurate and faster in flight. A frigate's armour takes a quarter off each round;
    // a cruiser's takes three quarters; a dreadnought's leaves the floor.
    damage: 46,
    cooldown: 0.7,
    // A broadside battery's reach: far enough to answer a frigate that stands off and uses its gun.
    range: 32,
    projectileSpeed: 30,
    accuracy: 0.74,
    penetration: 0.4,
    heat: 1,
    antiSmall: false,
    antiCapital: false,
    arc: 300,
    provenance: au(
      'Turreted light accelerators that train quickly and fire fast: Cerberus\'s answer to frigates and to anything whose barriers are already down. Against heavy armour they do very little.',
      'AU. Not a canon weapon.',
    ),
  },
  cerberus_platform_gun: {
    id: 'cerberus_platform_gun',
    name: 'Guardian siege accelerator (AU)',
    kind: 'mass_accelerator',
    damageType: 'kinetic',
    // Four fifths of a dreadnought's round (1,000 every 4 s at 74 km) at a slower rate, reaching a little further:
    // an emplacement is a gun with no ship to carry, and can be built round a long barrel.
    damage: 820,
    cooldown: 6,
    range: 78,
    projectileSpeed: 32,
    accuracy: 0.74,
    penetration: 0.85,
    heat: 16,
    antiSmall: false,
    antiCapital: true,
    arc: 40,
    provenance: au(
      'The heavy gun of a Cerberus defence platform: a dreadnought-weight accelerator on a mounting that does not have to move.',
      'AU. Cronos Station and its defences are canon (Mass Effect 3: Priority: Cerberus Headquarters); what guns they were is not established, and this one is the simulator\'s. From recollection; not checked against a source.',
    ),
  },
  cerberus_station_torpedo: {
    id: 'cerberus_station_torpedo',
    name: 'Heavy station torpedo (AU)',
    kind: 'disruptor_torpedo',
    damageType: 'warhead',
    // Nearly two and a half disruptor torpedoes (260) in one casing, from more than twice as far (18 km), with few
    // to fire. One finishes a frigate that lets it arrive; three GARDIAN hits stop it on the way.
    damage: 620,
    cooldown: 16,
    range: 42,
    projectileSpeed: 3,
    accuracy: 0.9,
    penetration: 0.95,
    missileHp: 30,
    heat: 6,
    magazine: 3,
    antiSmall: false,
    antiCapital: true,
    arc: 240,
    provenance: au(
      'A disruptor torpedo too large for a ship\'s tubes, fired from cells on a fixed battery. Disruptor torpedoes are canon (codex; atlas SYS-007); one of this size is the simulator\'s.',
      'AU. Not a canon weapon.',
    ),
  },
};

export const CERBERUS_EXPANSION_SHIPS: Record<string, ShipClassDef> = {
  cerberus_nemesis: {
    id: 'cerberus_nemesis',
    name: 'Nemesis-class electronic-warfare frigate (AU)',
    shortName: 'Nemesis frigate',
    faction: 'cerberus',
    role: 'frigate',
    designProvenance: au(
      'AU Cerberus electronic-warfare frigate, 230 m: a jammer and four overload tubes in a frigate\'s hull. It brings barriers down for the ships behind it.',
      'Fictional design of this simulator, not a canonical vessel; the hull is an original shape, not modelled from any picture. Named for Cerberus\'s Nemesis troopers.',
    ),
    lengthM: fig(230, 'AU. Between the Cerberus frigate (180 m) and the Phantom raider (310 m).'),
    hull: fig(620, 'AU. The Cerberus frigate\'s (600), a little more for the longer hull.'),
    armour: fig(14, 'AU. A frigate\'s.'),
    barriers: fig(700, 'AU. Above the Cerberus frigate\'s 520, well below the Phantom\'s 1,150.'),
    barrierRegen: fig(22, 'AU. Between the frigate\'s 16 and the Phantom\'s 30.'),
    maxSpeed: fig(1.45, 'AU. A shade under the Cerberus frigate\'s 1.5.'),
    acceleration: fig(0.34),
    turnRate: fig(23),
    sensorRange: fig(120, 'AU. The longest of any Cerberus ship: it is the squadron\'s eyes.'),
    // Harder to hit than a frigate (0.33, 0.35) and easier than the Phantom (0.14, 0.62).
    signature: 0.2,
    ecm: 0.55,
    crewQuality: 1.2,
    hardpoints: [
      // The frigate gun, between the prongs of the bow.
      { weaponId: 'cerberus_frigate_main', offset: [0, -4, 79], facing: 0, count: 1 },
      // Two overload tubes on the outer flank of each prong.
      { weaponId: 'cerberus_overload_torpedo', offset: [31, -2, 68], facing: 0, count: 2 },
      { weaponId: 'cerberus_overload_torpedo', offset: [-31, -2, 68], facing: 0, count: 2 },
      { weaponId: 'gardian', offset: [0, 10, -48], facing: 0, count: 2 },
    ],
    pointValue: 58,
    description:
      'Electronic-warfare frigate. Its four tubes fire overload torpedoes, which bring a ship\'s barriers down and barely mark its hull; its own gun is a frigate\'s. Hard to hit and far-sighted. Alone it is a nuisance: with cruisers behind it, the ships it has stripped do not last.',
  },
  cerberus_atlas: {
    id: 'cerberus_atlas',
    name: 'Atlas-class heavy cruiser (AU)',
    shortName: 'Atlas heavy cruiser',
    faction: 'cerberus',
    role: 'cruiser',
    designProvenance: au(
      'AU Cerberus heavy cruiser, 680 m: a cruiser\'s spinal gun over a Thanix cannon of Cerberus\'s own building, behind armoured shoulders that carry its turrets.',
      'Fictional design of this simulator, not a canonical vessel; the hull is an original shape, not modelled from any picture. Named for Cerberus\'s Atlas mechs. The atlas\'s Cerberus cruiser (ME-019) is the canon hull and is a different class (cerberus_cruiser).',
    ),
    lengthM: fig(680, 'AU. A fifth longer than the Cerberus cruiser (560 m), well short of a dreadnought (900 m).'),
    hull: fig(4800, 'AU. Nearly twice the Cerberus cruiser\'s 2,500; a little over half a dreadnought\'s 8,800.'),
    armour: fig(80, 'AU. Between the cruiser\'s 48 and the dreadnought\'s 125.'),
    barriers: fig(3400, 'AU. Four fifths as much again as the cruiser\'s 1,900.'),
    barrierRegen: fig(38),
    maxSpeed: fig(0.74, 'AU. Slower than the cruiser (0.92): the price of the armour.'),
    acceleration: fig(0.12),
    turnRate: fig(7),
    sensorRange: fig(85),
    signature: 1.25,
    ecm: 0.3,
    crewQuality: 1.1,
    hardpoints: [
      // The spinal accelerator: twin rails on the bow's back.
      { weaponId: 'cerberus_cruiser_main', offset: [0, 12, 338], facing: 0, count: 1 },
      // The Thanix cannon, slung under the bow.
      { weaponId: 'cerberus_thanix', offset: [0, -40, 322], facing: 0, count: 1 },
      // Two rapid light turrets on the back of each shoulder. It carries no broadside casemates: every gun on a ship
      // heats one pool in this simulator, and with casemates fitted the Atlas spent nearly half of a close action
      // too hot to fire anything, its point defence included (measured; see CERBERUS.md).
      { weaponId: 'cerberus_rapid_battery', offset: [84, 41, 70], facing: 0, count: 1 },
      { weaponId: 'cerberus_rapid_battery', offset: [-84, 41, 70], facing: 0, count: 1 },
      { weaponId: 'cerberus_rapid_battery', offset: [84, 40, -40], facing: 0, count: 1 },
      { weaponId: 'cerberus_rapid_battery', offset: [-84, 40, -40], facing: 0, count: 1 },
      { weaponId: 'gardian', offset: [0, 74, -172], facing: 0, count: 5 },
    ],
    pointValue: 200,
    description:
      'Heavy cruiser built round two main weapons: a cruiser\'s spinal accelerator, and under it a Thanix cannon that a barrier only half stops. Two rapid turrets on each shoulder, which train all round, where a cruiser has casemates. Slow for a cruiser, and worth more than two of them.',
  },
  cerberus_carrier: {
    id: 'cerberus_carrier',
    name: 'Centurion-class strike carrier (AU)',
    shortName: 'Centurion carrier',
    faction: 'cerberus',
    role: 'carrier',
    designProvenance: au(
      'AU Cerberus strike carrier, 640 m: sixteen fighters in two hangar pods slung under a cruiser-sized hull, with turrets enough to keep other people\'s fighters off it.',
      'Fictional design of this simulator, not a canonical vessel; the hull is an original shape, not modelled from any picture. Cerberus\'s fighters are canon (atlas ME-022) and nothing establishes what carried them. Named for Cerberus\'s Centurions.',
    ),
    lengthM: fig(640, 'AU. Cruiser-sized: the Alliance carrier is 900 m and carries half as many fighters again.'),
    hull: fig(4400, 'AU. Under two thirds of the Alliance carrier\'s 7,000.'),
    armour: fig(70),
    barriers: fig(3000, 'AU. The Alliance carrier has 3,800.'),
    barrierRegen: fig(42),
    maxSpeed: fig(0.72, 'AU. Quicker than the Alliance carrier (0.6): a smaller hull.'),
    acceleration: fig(0.11),
    turnRate: fig(5.5),
    sensorRange: fig(110),
    signature: 1.5,
    ecm: 0.4,
    crewQuality: 1.1,
    hardpoints: [
      // Three sentry turrets along each edge of the deck.
      { weaponId: 'cerberus_turret_battery', offset: [62, 31, 30], facing: 0, count: 3 },
      { weaponId: 'cerberus_turret_battery', offset: [-62, 31, 30], facing: 0, count: 3 },
      // A rapid light turret on each quarter.
      { weaponId: 'cerberus_rapid_battery', offset: [58, 31, -250], facing: 0, count: 1 },
      { weaponId: 'cerberus_rapid_battery', offset: [-58, 31, -250], facing: 0, count: 1 },
      { weaponId: 'gardian', offset: [0, 27, -150], facing: 0, count: 6 },
    ],
    fighterComplement: { classId: 'cerberus_fighter', count: 16 },
    pointValue: 190,
    description:
      'Strike carrier: the ship Cerberus\'s fighters fly from. Sixteen of them leave by the mouths of two hangar pods under its flanks. It has no gun that would trouble a cruiser; its turrets are for fighters and frigates, and it should be kept behind the line.',
  },
  cerberus_defence_platform: {
    id: 'cerberus_defence_platform',
    name: 'Guardian-class defence platform (AU)',
    shortName: 'Guardian platform',
    faction: 'cerberus',
    // An emplacement has no role of its own in the simulator. It is ranked with the cruisers, in the middle of a formation.
    role: 'cruiser',
    designProvenance: au(
      'AU Cerberus orbital gun emplacement, 320 m: a siege accelerator in an armoured cradle, with barrier vanes, a reactor and thrusters enough to turn it. It does not move from where it is placed.',
      'Fictional design of this simulator; an original shape, not modelled from any picture. Cronos Station had defences the Alliance fleet had to break (Mass Effect 3), and what they were is not established: from recollection; not checked against a source. Named for Cerberus\'s Guardians, who hold ground behind a shield.',
    ),
    lengthM: fig(320, 'AU. The length of its gun.'),
    hull: fig(2600, 'AU. A cruiser\'s (2,500): it is mostly gun, cradle and reactor.'),
    armour: fig(95, 'AU. Twice a cruiser\'s: mass costs nothing when it need not be moved.'),
    barriers: fig(2200),
    barrierRegen: fig(40, 'AU. A station\'s reactor feeds it.'),
    maxSpeed: fig(0, 'An emplacement: it holds its place.'),
    acceleration: fig(0, 'An emplacement: it holds its place.'),
    turnRate: fig(5, 'AU. It turns on its thrusters to bring the gun to bear, about as fast as a dreadnought.'),
    sensorRange: fig(120),
    signature: 0.9,
    ecm: 0.2,
    crewQuality: 1.0,
    hardpoints: [
      { weaponId: 'cerberus_platform_gun', offset: [0, 0, 158], facing: 0, count: 1 },
      // A sentry turret above the cradle and one below it.
      { weaponId: 'cerberus_turret_battery', offset: [0, 40, -30], facing: 0, count: 1 },
      { weaponId: 'cerberus_turret_battery', offset: [0, -40, -30], facing: 0, count: 1 },
      // Four GARDIAN domes round the reactor.
      { weaponId: 'gardian', offset: [0, 0, -112], facing: 0, count: 4 },
    ],
    pointValue: 135,
    description:
      'Orbital gun emplacement. One siege accelerator that outranges a dreadnought\'s main gun and hits four fifths as hard, in a cradle that turns to follow its target and never leaves its station. Heavily armoured, and helpless against whatever gets behind its arc faster than it can turn.',
  },
  cerberus_sentry_battery: {
    id: 'cerberus_sentry_battery',
    name: 'Engineer-class sentry battery (AU)',
    shortName: 'Engineer battery',
    faction: 'cerberus',
    // Ranked with the frigates, which a formation puts ahead of its cruisers: the battery stands in front of the guns.
    role: 'frigate',
    designProvenance: au(
      'AU Cerberus orbital battery, 210 m: torpedo cells and turrets on an open frame, in the manner of the defences round Cronos Station. It does not move from where it is placed.',
      'Fictional design of this simulator; an original shape, not modelled from any picture. Cronos Station\'s defences are canon and their form is not established: from recollection; not checked against a source. Named for Cerberus\'s Combat Engineers, who set up turrets.',
    ),
    lengthM: fig(210, 'AU. The length of its frame.'),
    hull: fig(1300, 'AU. Twice a frigate\'s: a frame has little in it to break.'),
    armour: fig(40),
    barriers: fig(1100),
    barrierRegen: fig(24),
    maxSpeed: fig(0, 'An emplacement: it holds its place.'),
    acceleration: fig(0, 'An emplacement: it holds its place.'),
    turnRate: fig(8, 'AU. It turns on its thrusters.'),
    sensorRange: fig(100),
    signature: 0.45,
    ecm: 0.3,
    crewQuality: 1.0,
    hardpoints: [
      // Four heavy cells, two each side of the frame's head.
      { weaponId: 'cerberus_station_torpedo', offset: [36, 0, 104], facing: 0, count: 2 },
      { weaponId: 'cerberus_station_torpedo', offset: [-36, 0, 104], facing: 0, count: 2 },
      // Overload tubes above and below the spine.
      { weaponId: 'cerberus_overload_torpedo', offset: [0, 30, 68], facing: 0, count: 1 },
      { weaponId: 'cerberus_overload_torpedo', offset: [0, -30, 68], facing: 0, count: 1 },
      // Four outriggers amidships: a sentry turret on each of the upper pair, a rapid light turret on each of the lower.
      { weaponId: 'cerberus_turret_battery', offset: [0, 33, -20], facing: 0, count: 2 },
      { weaponId: 'cerberus_rapid_battery', offset: [0, -33, -20], facing: 0, count: 2 },
      { weaponId: 'gardian', offset: [0, 0, -70], facing: 0, count: 2 },
    ],
    pointValue: 75,
    description:
      'Orbital torpedo battery. Four cells of heavy station torpedoes, each good for three; two overload tubes; two sentry turrets against fighters and two rapid light turrets. It cannot move and has no heavy gun: a squadron that shoots its torpedoes down, or stays beyond their 42 km, has little to fear from it.',
  },
  // The Destroy branch of the Illusive Man's story. Only one assembly
  // survived the retrieval. The simulation admits one across both sides.
  cerberus_klendagon: {
    id: 'cerberus_klendagon',
    name: 'Project Klendagon',
    shortName: 'Klendagon',
    faction: 'cerberus',
    role: 'dreadnought',
    designProvenance: au(
      'Cerberus black project. In this alternate history the Illusive Man chooses Destroy. He orders his fleet to retrace the shot that carved the Great Rift on Klendagon.',
      'The Great Rift and the derelict Reaper inspired this story. The recovered field core, its Cerberus carrier and this choice by the Illusive Man are original AU inventions.',
    ),
    lengthM: fig(4800, 'Twin Cerberus hulls cradle an artefact almost as long as the Alliance Titan.'),
    hull: fig(36500, 'Two narrow hulls and an exposed central cavity leave less structure than a Titan.'),
    armour: fig(240),
    barriers: fig(26500),
    barrierRegen: fig(105),
    maxSpeed: fig(0.28),
    acceleration: fig(0.025),
    turnRate: fig(1.1, 'The entire carrier must turn to align the Rift.'),
    sensorRange: fig(166),
    signature: 5.2,
    ecm: 0.21,
    crewQuality: 1.36,
    hardpoints: [
      { weaponId: 'klendagon_rift', offset: [0, 0, 2300], facing: 0, count: 1 },
      { weaponId: 'cerberus_turret_battery', offset: [564, 145, -1100], facing: 90, count: 1 },
      { weaponId: 'cerberus_turret_battery', offset: [564, 145, -670], facing: 90, count: 1 },
      { weaponId: 'cerberus_turret_battery', offset: [564, 145, -150], facing: 90, count: 1 },
      { weaponId: 'cerberus_turret_battery', offset: [-564, 145, -1100], facing: -90, count: 1 },
      { weaponId: 'cerberus_turret_battery', offset: [-564, 145, -670], facing: -90, count: 1 },
      { weaponId: 'cerberus_turret_battery', offset: [-564, 145, -150], facing: -90, count: 1 },
      { weaponId: 'gardian', offset: [420, 170, 420], facing: 90, count: 4 },
      { weaponId: 'gardian', offset: [-420, 170, 420], facing: -90, count: 4 },
    ],
    pointValue: 9600,
    description:
      'In this AU the Illusive Man becomes obsessed with destroying the Reapers. His search beyond Klendagon recovers one ancient field core. Cerberus suspends it between two ships. A direct hit can kill a shielded Sovereign. Three charges remain, and the crew needs escorts through each long recharge.',
  },
};
