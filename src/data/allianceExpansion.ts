import { canon, estimate, inferred, type Sourced } from '@/core/provenance';
import type { ShipClassDef, WeaponDef } from './types';

/**
 * Systems Alliance: more of its weapons, its ships and what it puts in orbit. Merged into WEAPONS and SHIP_CLASSES.
 *
 * The owner asked (18 Dec 2026) to "flesh out Alliance and Cerberus Ships, weapons variety, capabiltiy, guns and
 * orbital placements". Before this every Alliance warship was a spinal gun, broadside guns and GARDIAN lasers,
 * with disruptor torpedoes on frigates; nothing stood in orbit, no craft was built to kill fighters, no ship's
 * guns bore all round, and the only carrier was the size of a dreadnought.
 *
 * What canon gives, as the owner's reference atlas records it, and what is built on it here:
 *
 * - Javelin launchers (atlas system SYS-008): external racks of disruptor torpedo tubes, fired on co-ordinated
 *   courses for short engagements. Canon weapon; the figures are the simulator's.
 * - Interceptors (atlas entry ME-013, "canon role; separate design unresolved"): fighters built to kill fighters.
 *   Canon role; the hull drawn for it is the simulator's own and is a labelled adaptation.
 * - Everything else here is the simulator's own invention in the navy's manner and is marked AU_MODIFIED, which
 *   keeps it out of strict-lore battles: the turreted strike cruiser, the escort carrier, the two orbital
 *   platforms and the orbital station. Canon has orbital defences and stations (Arcturus Station is one) but, as
 *   far as is recalled, describes no Alliance gun platform; that is from recollection and not checked against a
 *   source, and the owner's research may move some of these to "inferred".
 *
 * Every number is a simulation estimate in the catalogue's compressed battlespace (see the header of weapons.ts)
 * and is sized against the existing Alliance classes; docs/apex/expansion-20261218/ALLIANCE.md records the
 * battles they were measured in.
 *
 * Hardpoint offsets are in metres (x across, y up, z forward) and are where the model draws the mount:
 * rendering/ships/allianceExpansion.ts reads them from here, so a turret, rack or tube cannot be in one place in
 * the simulation and another on the hull.
 */

/** A figure of a class or weapon that the simulator invented. */
const au = <T>(value: T, note = 'Simulator’s own design (AU); not a canonical specification.'): Sourced<T> => ({ value, provenance: 'AU_MODIFIED', note });

export const ALLIANCE_EXPANSION_WEAPONS: Record<string, WeaponDef> = {
  /** Two thirds of a KRONOS strike, from a gun that never runs out: the rounds come up from a mine, not a magazine. */
  alliance_teraton_driver: {
    id: 'alliance_teraton_driver',
    name: 'Teraton driver — lunar surface accelerator (AU)',
    kind: 'mass_accelerator',
    damageType: 'kinetic',
    damage: 480000,
    cooldown: 45,
    range: 300,
    projectileSpeed: 170,
    accuracy: 0.86,
    penetration: 3,
    heat: 60,
    antiSmall: false,
    antiCapital: true,
    arc: 6,
    blast: { radius: 16, damage: 48000, armourShred: 0.45 },
    provenance: au(
      'A teraton-class mass accelerator emplaced on the lunar surface.',
      'Not a canon Mass Effect weapon. The yield is a fictional design target; gameplay points are not a conversion from teratons of TNT.',
    ),
  },
  /**
   * One rack is twelve disposable tubes. It ripples six, rests, and ripples the other six; then it is empty until
   * the ship is back in dock. The torpedo is the fleet's disruptor torpedo and reaches as far; its strike is a
   * little heavier because a ripple arrives together from several sides (the atlas: "coordinated trajectories and
   * detonation timing amplify the effect").
   */
  javelin_rack: {
    id: 'javelin_rack',
    name: 'Javelin torpedo rack',
    kind: 'disruptor_torpedo',
    damageType: 'warhead',
    damage: 300,
    // Seconds between tubes within a ripple.
    cooldown: 0.4,
    range: 18,
    projectileSpeed: 2.4,
    accuracy: 0.9,
    penetration: 0.9,
    missileHp: 12,
    heat: 2,
    magazine: 12,
    burst: { shots: 6, recovery: 24 },
    signature: 'javelin',
    antiSmall: false,
    antiCapital: true,
    arc: 150,
    provenance: canon(
      'The Javelin is an Alliance close-assault weapon: racks of disposable disruptor torpedo tubes slung on a hull and fired on converging courses.',
      'Owner’s atlas, SYS-008 (codex: Weapons, Javelin). Tubes to a rack, ripple size, damage, range and timing are SIMULATION_ESTIMATE; the range and the warhead are the catalogue’s disruptor torpedo’s.',
    ),
  },
  /**
   * A gun that trains. Heavier a round than a broadside gun (140) and lighter than a cruiser's spinal gun (320),
   * slower to fire than the broadside, and it bears through 300 degrees, where a broadside gun bears through 120
   * and a spinal gun through 15.
   */
  alliance_dorsal_turret: {
    id: 'alliance_dorsal_turret',
    name: 'Twin mass accelerator turret (AU)',
    kind: 'mass_accelerator',
    damageType: 'kinetic',
    damage: 190,
    cooldown: 2.8,
    range: 46,
    projectileSpeed: 25,
    accuracy: 0.64,
    penetration: 0.6,
    heat: 7,
    antiSmall: false,
    antiCapital: false,
    arc: 300,
    provenance: au(
      'A pair of medium mass accelerators in a trainable armoured house on a ship’s back or keel. Each barrel is one mount.',
      'Simulator’s own (AU). Canon describes spinal guns and broadside batteries; a trainable turret of this size is not established (from recollection; not checked against a source). Figures are simulation estimates between the broadside gun and the cruiser’s spinal gun.',
    ),
  },
  /** Guns for killing small craft and nothing else: armour stops all but a sixth of each round (see ARMOUR_FLOOR). */
  alliance_interceptor_gun: {
    id: 'alliance_interceptor_gun',
    name: 'Interceptor rotary mass accelerator',
    kind: 'mass_accelerator',
    damageType: 'kinetic',
    damage: 8,
    cooldown: 0.2,
    range: 6.5,
    projectileSpeed: 16,
    accuracy: 0.62,
    penetration: 0.1,
    heat: 1,
    antiSmall: true,
    antiCapital: false,
    arc: 30,
    provenance: inferred(
      'Interceptors are fighters built to destroy other fighters; they carry nothing that harms a starship.',
      'Codex: Starships, Fighters (from recollection; not checked against a source). The gun and every figure are SIMULATION_ESTIMATE: faster-firing, truer and longer-reaching than the fighter cannon, with almost no penetration.',
    ),
  },
  /**
   * The dreadnought's round from a gun that has no ship to carry: the same slug, the same rate, the same reach. A
   * platform is a steadier base than a hull under way, so it is a little more accurate, and the whole platform
   * turns to lay it, so it bears through a wider arc than a ship's spinal gun (20 degrees to the dreadnought's
   * 12). At 20 degrees it is still a spinal battery to the player's salvo orders and the opening volley.
   */
  alliance_platform_cannon: {
    id: 'alliance_platform_cannon',
    name: 'Orbital defence mass accelerator (AU)',
    kind: 'mass_accelerator',
    damageType: 'kinetic',
    damage: 1000,
    cooldown: 4.0,
    range: 74,
    projectileSpeed: 30,
    accuracy: 0.76,
    penetration: 0.85,
    heat: 16,
    antiSmall: false,
    antiCapital: true,
    arc: 20,
    provenance: au(
      'A dreadnought-class spinal mass accelerator built as an orbital emplacement: the gun, its capacitors and its armour, and no ship.',
      'Simulator’s own emplacement (AU). The round and the rate of fire are the catalogue’s Alliance dreadnought gun’s (codex: Dreadnought); accuracy and arc are simulation estimates.',
    ),
  },
  /**
   * A station has the power and the radiators a ship has not: its lasers are larger, reach further and fire longer
   * before they must cool. The same weapon in kind as a ship's GARDIAN, and as useless against a barrier-less hull
   * at any distance.
   */
  alliance_station_gardian: {
    id: 'alliance_station_gardian',
    name: 'Station GARDIAN battery',
    kind: 'gardian',
    damageType: 'laser',
    damage: 16,
    cooldown: 0.3,
    range: 8.5,
    projectileSpeed: Infinity,
    accuracy: 0.58,
    penetration: 0.2,
    heat: 2,
    burst: { shots: 14, recovery: 3.5 },
    antiSmall: true,
    antiCapital: false,
    arc: 360,
    provenance: inferred(
      'GARDIAN lasers are limited by diffraction and by waste heat; an installation with more aperture and more radiator than a ship does better on both.',
      'Owner’s atlas, SYS-005 (codex: Weapons, GARDIAN). That a station’s battery out-reaches a ship’s is the simulator’s reading; range, burst and recovery are SIMULATION_ESTIMATE.',
    ),
  },
  /**
   * The fleet's disruptor warhead on a torpedo that does not have to fit in a frigate: a long launch rail and a
   * large first stage carry it twice as far as a ship's torpedo and a little faster, its casing stands more
   * point-defence fire, and the magazine behind the tube is twice a frigate's. Measured with a ship torpedo's
   * casing, a platform's four tubes landed none of 36 torpedoes on five frigates. It is still a slow weapon that
   * can be shot down, and a cruiser's spinal gun out-ranges it.
   */
  alliance_platform_torpedo: {
    id: 'alliance_platform_torpedo',
    name: 'Emplacement torpedo tube',
    kind: 'disruptor_torpedo',
    damageType: 'warhead',
    damage: 260,
    cooldown: 7.0,
    range: 38,
    projectileSpeed: 2.6,
    accuracy: 0.9,
    penetration: 0.9,
    // A frigate's torpedo is stopped by one GARDIAN hit; this one's casing takes three.
    missileHp: 30,
    heat: 3,
    magazine: 16,
    antiSmall: false,
    antiCapital: true,
    arc: 180,
    provenance: inferred(
      'Disruptor torpedoes fired from the fixed tubes of an orbital emplacement.',
      'The warhead is canon and its damage is the catalogue’s disruptor torpedo’s. The emplacement tube, the torpedo’s longer reach and tougher casing and the deeper magazine are the simulator’s own (SIMULATION_ESTIMATE).',
    ),
  },
};

export const ALLIANCE_EXPANSION_SHIPS: Record<string, ShipClassDef> = {
  /**
   * A gun with a moon for a mounting. Everything a ship has to carry, this one buries: the reactors, the capacitors
   * and the crew are under the regolith, and Luna takes the recoil. So it is far longer than any hull, reaches
   * from the ground to well past the fleets above, and cannot leave its crater. It has one barrel, a slow lay and
   * a reload of three quarters of a minute, and its close defence stops at ten kilometres: what gets down to it
   * kills it. Deployed only over Luna (simulation/surface.ts). Its origin is the trunnion, not the middle.
   */
  alliance_teraton_gun: {
    id: 'alliance_teraton_gun',
    name: 'Teraton surface gun (AU)',
    shortName: 'Teraton gun',
    faction: 'alliance',
    role: 'dreadnought',
    designProvenance: au(
      'A lunar surface battery: an 8.4 km mass accelerator on a turning carriage in an armoured crater, its reactors and capacitors underground. The simulator’s own design, not a canon installation.',
      'Simulator’s own (AU). Excluded from strict-lore battles.',
    ),
    lengthM: au(8400),
    hull: au(64000),
    armour: au(380),
    barriers: au(42000),
    barrierRegen: au(260),
    maxSpeed: au(0, 'Built into the ground.'),
    acceleration: au(0, 'Built into the ground.'),
    turnRate: au(6),
    sensorRange: au(340),
    signature: 4.5,
    ecm: 0.1,
    crewQuality: 1.1,
    hardpoints: [
      { weaponId: 'alliance_teraton_driver', offset: [0, 0, 5990], facing: 0, count: 1 },
      { weaponId: 'alliance_station_gardian', offset: [610, 700, -900], facing: 0, count: 3 },
      { weaponId: 'alliance_station_gardian', offset: [-610, 700, -900], facing: 0, count: 3 },
    ],
    pointValue: 9000,
    description:
      'An 8.4-kilometre accelerator in a lunar crater, with the Moon to take the recoil. One round breaks a capital Reaper and scours the hulls beside it. It reaches every part of the sky over the battle, takes most of a minute to reload, and has little to say to anything that comes down to it. Keep the fleet between it and them.',
  },
  /**
   * Against the F-61 Trident: a sixth shorter, a fifth lighter in hull, a seventh faster and a quarter quicker in
   * the turn, with better guns and no torpedo. A wing of them wins the fight between fighters and can then do
   * nothing to the enemy's ships: that is the whole of the type.
   */
  alliance_interceptor: {
    id: 'alliance_interceptor',
    name: 'Alliance interceptor',
    shortName: 'Interceptor',
    faction: 'alliance',
    role: 'fighter',
    designProvenance: inferred(
      'Interceptors are a canon type of Alliance small craft (atlas ME-013: canon role, no separate design established). This hull is the simulator’s adaptation, not a canon shape.',
      'Codex: Starships, Fighters (from recollection; not checked against a source).',
    ),
    lengthM: estimate(15, 'Not stated; a little smaller than the Trident.'),
    hull: estimate(24),
    armour: estimate(1),
    barriers: estimate(28),
    barrierRegen: estimate(5),
    maxSpeed: estimate(4.5),
    acceleration: estimate(2.0),
    turnRate: estimate(120),
    sensorRange: estimate(34),
    signature: 0.05,
    ecm: 0.14,
    crewQuality: 1.05,
    hardpoints: [
      { weaponId: 'alliance_interceptor_gun', offset: [0, 0, 7], facing: 0, count: 2 },
    ],
    pointValue: 3,
    description:
      'A fighter built to kill fighters. Faster and handier than the Trident, with rotary guns that out-reach a fighter’s cannon, and no torpedo: nothing it carries harms a warship. It keeps Oculus and torpedo craft off the fleet.',
  },
  /**
   * The Alliance frigate's size and protection, a little less of each, with two twelve-tube Javelin racks where
   * the torpedo tubes were: twenty-four torpedoes in four ripples of six against the frigate's sixteen one at a
   * time. It must close to torpedo range to use them, and when they are gone it is a light frigate with one gun.
   */
  alliance_frigate_javelin: {
    id: 'alliance_frigate_javelin',
    name: 'Alliance torpedo frigate (Javelin racks)',
    shortName: 'Torpedo frigate',
    faction: 'alliance',
    role: 'frigate',
    designProvenance: inferred(
      'Javelin racks are a canon Alliance weapon fitted to warships for close assault, and frigate packs are the navy’s torpedo arm. A frigate built round the racks is the simulator’s reading; the hull is its own.',
      'Owner’s atlas, SYS-008. Which ships carried Javelins is from recollection of the codex ("a handful of Alliance warships") and not checked against a source.',
    ),
    lengthM: estimate(175, 'Frigates are 150 to 200 m; not a canon dimension.'),
    hull: estimate(500),
    armour: estimate(12),
    barriers: estimate(430),
    barrierRegen: estimate(14),
    maxSpeed: estimate(1.45),
    acceleration: estimate(0.33),
    turnRate: estimate(22),
    sensorRange: estimate(55),
    // Built to get close: a lean hull that runs cold on the way in.
    signature: 0.3,
    ecm: 0.3,
    crewQuality: 1.0,
    hardpoints: [
      { weaponId: 'alliance_frigate_main', offset: [0, -5, 84], facing: 0, count: 1 },
      { weaponId: 'javelin_rack', offset: [42, -6, 2], facing: 0, count: 1 },
      { weaponId: 'javelin_rack', offset: [-42, -6, 2], facing: 0, count: 1 },
      { weaponId: 'gardian', offset: [0, 13, -34], facing: 0, count: 1 },
      { weaponId: 'gardian', offset: [0, -12, 30], facing: 0, count: 1 },
    ],
    pointValue: 24,
    description:
      'A wolf-pack frigate with a Javelin rack under each wing: twenty-four disruptor torpedoes, fired six at a time on converging courses to get through point defence by numbers. It has to close to do it, and when the racks are empty it has one light gun.',
  },
  /**
   * A cruiser that gives up its broadside batteries for three twin turrets and four Javelin racks. By weight of
   * rounds a second it throws 378 ahead (the line cruiser 107), 407 on either beam (175) and 136 astern (none), but
   * a turret's round is lighter than a spinal gun's and less of it gets through heavy armour. Measured, two of them
   * do about what three cruisers of the line do, and it is costed at a cruiser and a half. Its racks reach 18 km
   * and it stands off at its spinal gun's range as any cruiser does, so they fire only at what closes with it.
   */
  alliance_strike_cruiser: {
    id: 'alliance_strike_cruiser',
    name: 'Alliance strike cruiser (AU)',
    shortName: 'Strike cruiser',
    faction: 'alliance',
    role: 'cruiser',
    designProvenance: au(
      'A cruiser with trainable twin turrets on its back and keel in place of broadside batteries, and Javelin racks on its flanks. The simulator’s own design in the Alliance’s manner; not a canon class.',
      'Simulator’s own (AU). Excluded from strict-lore battles.',
    ),
    lengthM: au(560),
    hull: au(2900),
    armour: au(50),
    barriers: au(1800),
    barrierRegen: au(28),
    maxSpeed: au(0.88),
    acceleration: au(0.15),
    turnRate: au(9),
    sensorRange: au(75),
    signature: 1.05,
    ecm: 0.15,
    crewQuality: 1.0,
    hardpoints: [
      { weaponId: 'alliance_cruiser_main', offset: [0, -4, 272], facing: 0, count: 1 },
      // Fore turret on the fore deck, after turret on the quarterdeck trained aft, keel turret under the bow.
      { weaponId: 'alliance_dorsal_turret', offset: [0, 34, 118], facing: 0, count: 2 },
      { weaponId: 'alliance_dorsal_turret', offset: [0, 34, -168], facing: 180, count: 2 },
      { weaponId: 'alliance_dorsal_turret', offset: [0, -32, 60], facing: 0, count: 2 },
      // Two racks on each flank, one above the other.
      { weaponId: 'javelin_rack', offset: [58, -2, -20], facing: 0, count: 2 },
      { weaponId: 'javelin_rack', offset: [-58, -2, -20], facing: 0, count: 2 },
      { weaponId: 'gardian', offset: [0, 62, -52], facing: 0, count: 2 },
      { weaponId: 'gardian', offset: [0, -34, -110], facing: 0, count: 2 },
    ],
    pointValue: 120,
    description:
      'A cruiser whose guns train. Three twin turrets, two on its back and one under its keel, bear on either beam and one of them astern, so it goes on fighting when it is flanked or turning away; four Javelin racks on its flanks meet whatever closes with it. It keeps the cruiser’s spinal gun and has no broadside batteries.',
  },
  /**
   * A cruiser's hull, a little less protected, given over to ten interceptors: under half the fleet carrier's
   * wing on three fifths of its length. Its own guns are a broadside gun a side and point defence.
   */
  alliance_escort_carrier: {
    id: 'alliance_escort_carrier',
    name: 'Alliance escort carrier (AU)',
    shortName: 'Escort carrier',
    faction: 'alliance',
    role: 'carrier',
    designProvenance: au(
      'A light carrier on a cruiser-sized hull, carrying interceptors to screen a fleet. Humanity’s carriers are canon; this small one is the simulator’s own design, not a canon class.',
      'Simulator’s own (AU). Excluded from strict-lore battles.',
    ),
    lengthM: au(540),
    hull: au(2500),
    armour: au(40),
    barriers: au(1700),
    barrierRegen: au(28),
    maxSpeed: au(0.85),
    acceleration: au(0.14),
    turnRate: au(8),
    sensorRange: au(95),
    signature: 1.1,
    ecm: 0.2,
    crewQuality: 1.0,
    hardpoints: [
      { weaponId: 'alliance_broadside', offset: [62, -22, -40], facing: 90, count: 1 },
      { weaponId: 'alliance_broadside', offset: [-62, -22, -40], facing: -90, count: 1 },
      { weaponId: 'gardian', offset: [0, 44, -60], facing: 0, count: 2 },
      { weaponId: 'gardian', offset: [40, -4, 20], facing: 0, count: 2 },
      { weaponId: 'gardian', offset: [-40, -4, 20], facing: 0, count: 2 },
    ],
    fighterComplement: { classId: 'alliance_interceptor', count: 10 },
    pointValue: 95,
    description:
      'A small carrier that goes where the fleet carrier cannot be spared. Ten interceptors leave by two hangar mouths low in its bows and keep enemy small craft off the ships round it. Lightly armed: it is a screen, not a ship of the line.',
  },
  /**
   * One dreadnought's gun without the dreadnought. Three fifths of a dreadnought's hull and barriers behind
   * heavier armour than any Alliance ship of the canon navy carries, long sensors, and no drive: it cannot close,
   * open the range, or get out of the way. It turns faster than a dreadnought, having nothing to turn but itself.
   * Its role is 'dreadnought' because the simulator has no role for an emplacement and this one is a capital gun:
   * the player's salvo orders and the fleet's opening volley treat it as one.
   */
  alliance_defence_platform: {
    id: 'alliance_defence_platform',
    name: 'Orbital defence platform (AU)',
    shortName: 'Defence platform',
    faction: 'alliance',
    role: 'dreadnought',
    designProvenance: au(
      'An orbital gun emplacement: a dreadnought-class mass accelerator with armour, capacitors and station-keeping thrusters, and no drive. The simulator’s own design; canon speaks of orbital defences without describing an Alliance gun platform (from recollection; not checked against a source).',
      'Simulator’s own (AU). Excluded from strict-lore battles.',
    ),
    lengthM: au(420),
    hull: au(5200),
    armour: au(150),
    barriers: au(3200),
    barrierRegen: au(60),
    maxSpeed: au(0, 'An emplacement: it keeps its station and does not manoeuvre.'),
    acceleration: au(0, 'An emplacement: it keeps its station and does not manoeuvre.'),
    turnRate: au(7),
    sensorRange: au(140),
    signature: 1.4,
    ecm: 0.1,
    crewQuality: 1.0,
    hardpoints: [
      { weaponId: 'alliance_platform_cannon', offset: [0, 0, 206], facing: 0, count: 1 },
      { weaponId: 'gardian', offset: [84, 84, -40], facing: 0, count: 1 },
      { weaponId: 'gardian', offset: [-84, 84, -40], facing: 0, count: 1 },
      { weaponId: 'gardian', offset: [84, -84, -40], facing: 0, count: 1 },
      { weaponId: 'gardian', offset: [-84, -84, -40], facing: 0, count: 1 },
      { weaponId: 'gardian', offset: [0, 50, 62], facing: 0, count: 1 },
      { weaponId: 'gardian', offset: [0, -50, 62], facing: 0, count: 1 },
    ],
    pointValue: 220,
    description:
      'A dreadnought’s gun in orbit. The platform is the accelerator, the armour in front of it and the capacitors behind; thrusters hold its station and turn it to bear, and that is all the moving it does. It out-ranges everything but a dreadnought and cannot run from what gets past its fire.',
  },
  /**
   * A frame of tubes: eight Javelin racks (ninety-six torpedoes) and four emplacement tubes with sixteen rounds
   * each. Nothing on it reaches past 38 km, so a line of spinal guns can break it at leisure; a fleet that must
   * pass it cannot. A cruiser's protection, heavier armour, no drive.
   */
  alliance_torpedo_platform: {
    id: 'alliance_torpedo_platform',
    name: 'Orbital torpedo platform (AU)',
    shortName: 'Torpedo platform',
    faction: 'alliance',
    role: 'cruiser',
    designProvenance: au(
      'An orbital torpedo emplacement: an open frame carrying Javelin racks and long torpedo tubes, with a control module and station-keeping thrusters. The simulator’s own design, not a canon installation.',
      'Simulator’s own (AU). Excluded from strict-lore battles.',
    ),
    lengthM: au(300),
    hull: au(2600),
    armour: au(90),
    barriers: au(1500),
    barrierRegen: au(30),
    maxSpeed: au(0, 'An emplacement: it keeps its station and does not manoeuvre.'),
    acceleration: au(0, 'An emplacement: it keeps its station and does not manoeuvre.'),
    turnRate: au(10),
    sensorRange: au(120),
    signature: 0.9,
    ecm: 0.15,
    crewQuality: 1.0,
    hardpoints: [
      { weaponId: 'alliance_platform_torpedo', offset: [0, 0, 150], facing: 0, count: 4 },
      // Four racks along each arm of the frame, each further aft and further out than the last.
      { weaponId: 'javelin_rack', offset: [34, 0, 78], facing: 0, count: 1 },
      { weaponId: 'javelin_rack', offset: [-34, 0, 78], facing: 0, count: 1 },
      { weaponId: 'javelin_rack', offset: [66, 0, 28], facing: 0, count: 1 },
      { weaponId: 'javelin_rack', offset: [-66, 0, 28], facing: 0, count: 1 },
      { weaponId: 'javelin_rack', offset: [98, 0, -22], facing: 0, count: 1 },
      { weaponId: 'javelin_rack', offset: [-98, 0, -22], facing: 0, count: 1 },
      { weaponId: 'javelin_rack', offset: [130, 0, -72], facing: 0, count: 1 },
      { weaponId: 'javelin_rack', offset: [-130, 0, -72], facing: 0, count: 1 },
      { weaponId: 'gardian', offset: [0, 30, -96], facing: 0, count: 2 },
      { weaponId: 'gardian', offset: [0, -30, -96], facing: 0, count: 2 },
    ],
    pointValue: 100,
    description:
      'A frame of torpedo tubes in orbit. Ninety-six Javelins in eight racks and four long tubes with deep magazines make the space within its reach a place no fleet wants to cross. Its racks reach 18 km and its tubes 38, and it cannot move: a line of spinal guns out-ranges it.',
  },
  /**
   * The anchor of an orbital line. Rather more than two dreadnoughts in hull and barriers, six twin turrets that
   * between them leave no bearing uncovered, two orbital defence guns in its fore arm, four emplacement tubes,
   * sixteen station GARDIAN batteries and a wing of twenty-four interceptors. It keeps its station. The guns were
   * added after measurement: with turrets alone (46 km) two dreadnoughts stood off at 62 km and destroyed it
   * without its firing a round. Role 'carrier': it is a fighter base, and the simulator has no role for a station.
   */
  alliance_orbital_station: {
    id: 'alliance_orbital_station',
    name: 'Orbital defence station (AU)',
    shortName: 'Defence station',
    faction: 'alliance',
    role: 'carrier',
    designProvenance: au(
      'An orbital defence station and fighter base: an armoured core with a command tower and reactor keel, four arms carrying a defence ring, gun bastions fore and aft, and hangars in the core. The simulator’s own design; Alliance stations are canon (Arcturus) but none is described as this is.',
      'Simulator’s own (AU). Excluded from strict-lore battles.',
    ),
    lengthM: au(1100),
    hull: au(22000),
    armour: au(140),
    barriers: au(11000),
    barrierRegen: au(90),
    maxSpeed: au(0, 'A station: it keeps its orbit and does not manoeuvre.'),
    acceleration: au(0, 'A station: it keeps its orbit and does not manoeuvre.'),
    turnRate: au(3),
    sensorRange: au(180),
    signature: 3.0,
    ecm: 0.2,
    crewQuality: 1.05,
    hardpoints: [
      // Fore and after bastions, a turret above and below each; a turret on the ring at the end of each side arm.
      { weaponId: 'alliance_dorsal_turret', offset: [0, 40, 420], facing: 0, count: 2 },
      { weaponId: 'alliance_dorsal_turret', offset: [0, -40, 420], facing: 0, count: 2 },
      { weaponId: 'alliance_dorsal_turret', offset: [0, 40, -420], facing: 180, count: 2 },
      { weaponId: 'alliance_dorsal_turret', offset: [0, -40, -420], facing: 180, count: 2 },
      { weaponId: 'alliance_dorsal_turret', offset: [340, 32, 0], facing: 90, count: 2 },
      { weaponId: 'alliance_dorsal_turret', offset: [-340, 32, 0], facing: -90, count: 2 },
      // The fore arm is the housing of two orbital defence guns side by side; their muzzles are in the face of the fore bastion's snout, under the tubes.
      { weaponId: 'alliance_platform_cannon', offset: [0, -16, 548], facing: 0, count: 2 },
      { weaponId: 'alliance_platform_torpedo', offset: [0, 6, 546], facing: 0, count: 4 },
      // GARDIAN round the ring at the four diagonals, above and below, and on the tower and the keel.
      { weaponId: 'alliance_station_gardian', offset: [240, 30, 240], facing: 0, count: 2 },
      { weaponId: 'alliance_station_gardian', offset: [-240, 30, 240], facing: 0, count: 2 },
      { weaponId: 'alliance_station_gardian', offset: [240, 30, -240], facing: 0, count: 2 },
      { weaponId: 'alliance_station_gardian', offset: [-240, 30, -240], facing: 0, count: 2 },
      { weaponId: 'alliance_station_gardian', offset: [240, -30, 240], facing: 0, count: 1 },
      { weaponId: 'alliance_station_gardian', offset: [-240, -30, 240], facing: 0, count: 1 },
      { weaponId: 'alliance_station_gardian', offset: [240, -30, -240], facing: 0, count: 1 },
      { weaponId: 'alliance_station_gardian', offset: [-240, -30, -240], facing: 0, count: 1 },
      { weaponId: 'alliance_station_gardian', offset: [0, 236, 0], facing: 0, count: 2 },
      { weaponId: 'alliance_station_gardian', offset: [0, -250, 0], facing: 0, count: 2 },
    ],
    fighterComplement: { classId: 'alliance_interceptor', count: 24 },
    pointValue: 800,
    description:
      'A fortress in orbit and the base its fighters fly from. Turrets on its bastions and ring cover every bearing, two dreadnought-class guns lie along its fore arm, its tubes and GARDIAN batteries out-reach a ship’s, and twenty-four interceptors keep the sky round it clear. It does not move: the line forms on it.',
  },
};
