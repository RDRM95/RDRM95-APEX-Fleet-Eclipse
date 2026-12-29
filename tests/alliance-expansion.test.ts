import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { add, dot, normalize, rotateY, scale, sub } from '@/core/vec3';
import { ALLIANCE_EXPANSION_SHIPS, ALLIANCE_EXPANSION_WEAPONS } from '@/data/allianceExpansion';
import { SHIP_CLASSES } from '@/data/ships';
import { WEAPONS } from '@/data/weapons';
import { getShipTemplate, hasModel } from '@/rendering/ships';
import { ALLIANCE_EXPANSION_BUILDERS } from '@/rendering/ships/allianceExpansion';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { baysOf } from '@/simulation/carrierBays';
import { ARMOUR_FLOOR, armourReduction, throughArmour } from '@/simulation/damage';
import type { BattleEvent, ShipState } from '@/simulation/types';
import { isShipAllowedInRules } from '@/timelines/lore';
import { MULTIVERSE_CROSSOVER, STRICT_LORE } from '@/timelines/presets';

/**
 * Owner's request, 18 Dec 2026: "flesh out Alliance and Cerberus Ships, weapons variety, capabiltiy, guns and
 * orbital placements". The Alliance half: six weapons and seven classes (data/allianceExpansion.ts) and their
 * models (rendering/ships/allianceExpansion.ts). The battles behind the figures are in
 * docs/apex/expansion-20261218/ALLIANCE.md.
 */
const CLASSES = ['alliance_interceptor', 'alliance_frigate_javelin', 'alliance_strike_cruiser', 'alliance_escort_carrier', 'alliance_defence_platform', 'alliance_torpedo_platform', 'alliance_orbital_station'] as const;
/** Added later, with its own tests (luna-defence.test.ts). */
const LUNAR = { ship: 'alliance_teraton_gun', weapon: 'alliance_teraton_driver' } as const;
const WEAPON_IDS = ['javelin_rack', 'alliance_dorsal_turret', 'alliance_interceptor_gun', 'alliance_platform_cannon', 'alliance_station_gardian', 'alliance_platform_torpedo'] as const;
const EMPLACEMENTS = ['alliance_defence_platform', 'alliance_torpedo_platform', 'alliance_orbital_station'] as const;
const CANON_KINDS = ['alliance_interceptor', 'alliance_frigate_javelin'] as const;
const INVENTED = ['alliance_strike_cruiser', 'alliance_escort_carrier', ...EMPLACEMENTS] as const;

type Roster = Record<string, number>;
interface Fleet { faction: string; counts: Roster; oculus?: number }
function battle(a: Fleet, b: Fleet, seed = 1, distanceKm = 90, extraA?: Fleet[], wave?: { at: number; counts: Roster }, rulesId = 'multiverse_crossover'): BattleSimulation {
  return new BattleSimulation(buildCustomBattle({ seed, rulesId, environment: 'deep_space', startingDistanceKm: distanceKm, maxDuration: 1200,
    sideA: { name: 'A', formation: 'line_abreast', ...a }, sideB: { name: 'B', formation: 'line_abreast', ...b },
    ...(extraA ? { extraA: extraA.map((f, i) => ({ name: `A${i + 2}`, formation: 'line_abreast', ...f })) } : {}),
    ...(wave ? { reinforcementTime: wave.at, reinforcementCounts: wave.counts } : {}) } as never));
}
const run = (sim: BattleSimulation, seconds: number): void => { while (!sim.finished && sim.time < seconds) sim.step(); };
const fired = (sim: BattleSimulation, weaponId: string, shipId?: string): Extract<BattleEvent, { type: 'weapon_fired' }>[] =>
  sim.events.filter((e): e is Extract<BattleEvent, { type: 'weapon_fired' }> => e.type === 'weapon_fired' && e.weaponId === weaponId && (!shipId || e.shipId === shipId));
const alive = (sim: BattleSimulation, classId: string): number => sim.ships.filter((s) => s.classId === classId && s.alive).length;
const winner = (sim: BattleSimulation): string => (sim.events.find((e) => e.type === 'battle_end') as Extract<BattleEvent, { type: 'battle_end' }> | undefined)?.winner ?? 'none';

/** A hull that neither moves nor turns, for holding a target on a known bearing. */
const pin = (s: ShipState): void => { s.maxSpeed = 0; s.acceleration = 0; s.turnRate = 0; s.vel = { x: 0, y: 0, z: 0 }; };
/** Put `target` on `bearing` degrees off `ship`'s bow (positive to starboard), `distance` simulation units away. */
const placeOn = (ship: ShipState, target: ShipState, bearing: number, distance: number): void => {
  target.pos = add(ship.pos, scale(normalize(rotateY(ship.heading, bearing * Math.PI / 180)), distance));
  target.prevPos = { ...target.pos };
};
/** A lone ship of a class facing one Reaper processor ship, which has point defence and nothing else. */
function duel(classId: string, bearing: number, share: number, weaponId: string, freeze = true): { sim: BattleSimulation; ship: ShipState; target: ShipState } {
  const sim = battle({ faction: 'alliance', counts: { [classId]: 1 } }, { faction: 'reaper', counts: { reaper_processor: 1 }, oculus: 0 }, 1, 120);
  const ship = sim.ships.find((s) => s.classId === classId)!, target = sim.ships.find((s) => s.classId === 'reaper_processor')!;
  if (freeze) pin(ship);
  pin(target);
  placeOn(ship, target, bearing, ship.weapons.find((w) => w.def.id === weaponId)!.def.range * share);
  return { sim, ship, target };
}

describe('the Alliance expansion: what is in the catalogue', () => {
  it('six weapons and seven classes are merged into the catalogues, each with weapons that exist and something said of it', () => {
    expect(Object.keys(ALLIANCE_EXPANSION_WEAPONS).sort()).toEqual([...WEAPON_IDS, LUNAR.weapon].sort());
    expect(Object.keys(ALLIANCE_EXPANSION_SHIPS).sort()).toEqual([...CLASSES, LUNAR.ship].sort());
    for (const id of WEAPON_IDS) {
      expect(WEAPONS[id], id).toBe(ALLIANCE_EXPANSION_WEAPONS[id]);
      expect(WEAPONS[id].id, id).toBe(id);
      expect(WEAPONS[id].provenance.note?.length ?? 0, id).toBeGreaterThan(30);
    }
    for (const id of CLASSES) {
      const c = SHIP_CLASSES[id];
      expect(c, id).toBe(ALLIANCE_EXPANSION_SHIPS[id]);
      expect(c.id, id).toBe(id);
      expect(c.faction, id).toBe('alliance');
      expect(c.description.length, id).toBeGreaterThan(80);
      expect(c.hardpoints.length, id).toBeGreaterThan(0);
      for (const h of c.hardpoints) {
        expect(WEAPONS[h.weaponId], `${id} ${h.weaponId}`).toBeDefined();
        expect(h.count, `${id} ${h.weaponId}`).toBeGreaterThan(0);
        // No mount is outside the hull's length.
        expect(Math.abs(h.offset[2]), `${id} ${h.weaponId}`).toBeLessThanOrEqual(c.lengthM.value / 2);
      }
      for (const key of ['hull', 'armour', 'barriers', 'barrierRegen', 'turnRate', 'sensorRange', 'lengthM'] as const) expect(c[key].value, `${id} ${key}`).toBeGreaterThan(0);
      expect(c.pointValue, id).toBeGreaterThan(0);
    }
  });

  it('every figure says what it rests on: canon kinds are canon or inferred, inventions are AU and say so, recollection is owned up to', () => {
    // The Javelin is a canon weapon with the simulator's figures.
    expect(WEAPONS.javelin_rack.provenance.provenance).toBe('CANON_CONFIRMED');
    expect(WEAPONS.javelin_rack.provenance.note).toMatch(/SIMULATION_ESTIMATE/);
    expect(WEAPONS.javelin_rack.signature).toBe('javelin');
    // The turret and the orbital gun are inventions.
    for (const id of ['alliance_dorsal_turret', 'alliance_platform_cannon']) expect(WEAPONS[id].provenance.provenance, id).toBe('AU_MODIFIED');
    for (const id of CANON_KINDS) expect(SHIP_CLASSES[id].designProvenance.provenance, id).toBe('CANON_INFERRED');
    for (const id of INVENTED) {
      const c = SHIP_CLASSES[id];
      expect(c.designProvenance.provenance, id).toBe('AU_MODIFIED');
      expect(c.name, id).not.toMatch(/\bAU\b/);
      // An invented class has no canon figure in it anywhere.
      for (const key of ['lengthM', 'hull', 'armour', 'barriers', 'barrierRegen', 'maxSpeed', 'acceleration', 'turnRate', 'sensorRange'] as const) expect(c[key].provenance, `${id} ${key}`).toBe('AU_MODIFIED');
    }
    // Neither canon kind claims a canon shape, and what was written from memory says so.
    for (const id of CANON_KINDS) {
      const text = `${SHIP_CLASSES[id].designProvenance.value} ${SHIP_CLASSES[id].designProvenance.note}`;
      expect(text, id).toMatch(/simulator/);
      expect(text, id).toMatch(/from recollection|not checked against a source/);
      for (const key of ['lengthM', 'hull', 'armour', 'barriers', 'maxSpeed'] as const) expect(SHIP_CLASSES[id][key].provenance, `${id} ${key}`).toBe('SIMULATION_ESTIMATE');
    }
    expect(WEAPONS.alliance_interceptor_gun.provenance.note).toMatch(/from recollection/);
    expect(WEAPONS.alliance_dorsal_turret.provenance.note).toMatch(/from recollection/);
  });

  it('strict lore admits the interceptor and the torpedo frigate and keeps the five inventions out; every other rule set has all seven', () => {
    for (const id of CANON_KINDS) expect(isShipAllowedInRules(SHIP_CLASSES[id], STRICT_LORE), id).toBe(true);
    for (const id of INVENTED) expect(isShipAllowedInRules(SHIP_CLASSES[id], STRICT_LORE), id).toBe(false);
    for (const id of CLASSES) expect(isShipAllowedInRules(SHIP_CLASSES[id], MULTIVERSE_CROSSOVER), id).toBe(true);
    const strict = (counts: Roster): BattleSimulation => battle({ faction: 'alliance', counts }, { faction: 'reaper', counts: { reaper_destroyer: 1 } }, 1, 90, undefined, undefined, 'strict_lore');
    for (const id of INVENTED) expect(() => strict({ [id]: 1 }), id).toThrow(/Strict Lore excludes/);
    const sim = strict({ alliance_frigate_javelin: 2, alliance_interceptor: 4, alliance_cruiser: 1 });
    expect(sim.ships.filter((s) => s.classId === 'alliance_frigate_javelin')).toHaveLength(2);
    expect(sim.ships.filter((s) => s.classId === 'alliance_interceptor')).toHaveLength(4);
  });

  it('each class is sized against its neighbours', () => {
    const c = SHIP_CLASSES;
    // The interceptor: smaller, lighter, faster and handier than the Trident, and cheaper for having no torpedo.
    const interceptor = c.alliance_interceptor, trident = c.alliance_fighter;
    expect(interceptor.lengthM.value).toBeLessThan(trident.lengthM.value);
    expect(interceptor.hull.value).toBeLessThan(trident.hull.value);
    expect(interceptor.maxSpeed.value).toBeGreaterThan(trident.maxSpeed.value);
    expect(interceptor.turnRate.value).toBeGreaterThan(trident.turnRate.value);
    expect(interceptor.pointValue).toBeLessThan(trident.pointValue);
    expect(interceptor.hardpoints.every((h) => WEAPONS[h.weaponId].antiSmall)).toBe(true);
    // The torpedo frigate: a frigate, a little less protected, smaller to a gunner, more of a threat and costed so.
    const torpedo = c.alliance_frigate_javelin, frigate = c.alliance_frigate;
    expect(torpedo.role).toBe('frigate');
    expect(torpedo.hull.value + torpedo.barriers.value).toBeLessThan(frigate.hull.value + frigate.barriers.value);
    expect(torpedo.signature).toBeLessThan(frigate.signature);
    expect(torpedo.pointValue).toBeGreaterThan(frigate.pointValue);
    expect(torpedo.pointValue).toBeLessThan(frigate.pointValue * 1.5);
    const torpedoes = (cls: typeof torpedo): number => cls.hardpoints.reduce((n, h) => n + (WEAPONS[h.weaponId].kind === 'disruptor_torpedo' ? h.count * (WEAPONS[h.weaponId].magazine ?? 0) : 0), 0);
    expect(torpedoes(torpedo)).toBe(24);
    expect(torpedoes(frigate)).toBe(16);
    // The strike cruiser: a cruiser and a half in cost, with no broadside battery and three twin turrets.
    const strike = c.alliance_strike_cruiser, cruiser = c.alliance_cruiser;
    expect(strike.role).toBe('cruiser');
    expect(strike.pointValue / cruiser.pointValue).toBeCloseTo(1.5, 1);
    expect(strike.hull.value).toBeGreaterThan(cruiser.hull.value);
    expect(strike.hull.value).toBeLessThan(cruiser.hull.value * 1.5);
    expect(strike.hardpoints.some((h) => h.weaponId === 'alliance_broadside')).toBe(false);
    expect(strike.hardpoints.filter((h) => h.weaponId === 'alliance_dorsal_turret').map((h) => h.count)).toEqual([2, 2, 2]);
    // The escort carrier: a cruiser's size, under half the fleet carrier's wing, and it carries interceptors.
    const escort = c.alliance_escort_carrier, carrier = c.alliance_carrier;
    expect(escort.role).toBe('carrier');
    expect(escort.fighterComplement).toEqual({ classId: 'alliance_interceptor', count: 10 });
    expect(escort.fighterComplement!.count).toBeLessThan(carrier.fighterComplement!.count / 2);
    expect(escort.lengthM.value).toBeLessThan(carrier.lengthM.value * 0.7);
    expect(escort.pointValue).toBeLessThan(carrier.pointValue / 2);
    // The emplacements: none can move; each sees further than any Alliance ship of the canon navy and is better armoured than a ship its size.
    const dreadnought = c.alliance_dreadnought;
    for (const id of EMPLACEMENTS) {
      expect(c[id].maxSpeed.value, id).toBe(0);
      expect(c[id].acceleration.value, id).toBe(0);
      expect(c[id].sensorRange.value, id).toBeGreaterThan(carrier.sensorRange.value);
    }
    expect(c.alliance_defence_platform.armour.value).toBeGreaterThan(dreadnought.armour.value);
    expect(c.alliance_defence_platform.hull.value).toBeLessThan(dreadnought.hull.value);
    expect(c.alliance_defence_platform.pointValue).toBeLessThan(dreadnought.pointValue);
    expect(c.alliance_torpedo_platform.armour.value).toBeGreaterThan(cruiser.armour.value);
    expect(c.alliance_orbital_station.hull.value).toBeGreaterThan(dreadnought.hull.value * 2);
    expect(c.alliance_orbital_station.fighterComplement).toEqual({ classId: 'alliance_interceptor', count: 24 });
    // The station's turrets leave no bearing uncovered: every direction round it is inside some turret's arc.
    const turrets = c.alliance_orbital_station.hardpoints.filter((h) => h.weaponId === 'alliance_dorsal_turret');
    for (let bearing = 0; bearing < 360; bearing += 5) {
      const covering = turrets.filter((h) => Math.abs(((bearing - h.facing + 540) % 360) - 180) <= WEAPONS.alliance_dorsal_turret.arc / 2);
      expect(covering.length, `bearing ${bearing}`).toBeGreaterThanOrEqual(2);
    }
  });

  it('each weapon is what it is called', () => {
    const w = WEAPONS;
    // The Javelin: the fleet's torpedo, in ripples of six from a rack of twelve.
    expect(w.javelin_rack.kind).toBe('disruptor_torpedo');
    expect(w.javelin_rack.range).toBe(w.disruptor_torpedo.range);
    expect(w.javelin_rack.burst).toEqual({ shots: 6, recovery: 24 });
    expect(w.javelin_rack.magazine).toBe(12);
    expect(w.javelin_rack.cooldown).toBeLessThan(1);
    // The turret: between the broadside gun and the cruiser's spinal gun, and it trains.
    const turret = w.alliance_dorsal_turret;
    expect(turret.damage).toBeGreaterThan(w.alliance_broadside.damage);
    expect(turret.damage).toBeLessThan(w.alliance_cruiser_main.damage);
    expect(turret.range).toBeGreaterThan(w.alliance_broadside.range);
    expect(turret.range).toBeLessThan(w.alliance_cruiser_main.range);
    expect(turret.arc).toBeGreaterThan(w.alliance_broadside.arc * 2);
    // The orbital gun: the dreadnought's round and rate, a wider arc, still a spinal battery to the fleet's orders.
    const cannon = w.alliance_platform_cannon, main = w.alliance_dn_main;
    expect([cannon.damage, cannon.cooldown, cannon.range, cannon.projectileSpeed, cannon.penetration]).toEqual([main.damage, main.cooldown, main.range, main.projectileSpeed, main.penetration]);
    expect(cannon.arc).toBeGreaterThan(main.arc);
    expect(cannon.arc).toBeLessThanOrEqual(20);
    // The station's GARDIAN: a ship's, with more reach and a longer burst.
    const battery = w.alliance_station_gardian;
    expect(battery.kind).toBe('gardian');
    expect(battery.antiSmall).toBe(true);
    expect(battery.range).toBeGreaterThan(w.gardian.range);
    expect(battery.burst!.shots).toBeGreaterThan(w.gardian.burst!.shots);
    // The emplacement torpedo: the same warhead, twice the reach, and a casing that takes two GARDIAN hits and flies on.
    const tube = w.alliance_platform_torpedo;
    expect(tube.damage).toBe(w.disruptor_torpedo.damage);
    expect(tube.range).toBeGreaterThan(w.disruptor_torpedo.range * 2);
    expect(tube.missileHp!).toBeGreaterThan(w.gardian.damage * 2);
    expect(w.disruptor_torpedo.missileHp!).toBeLessThanOrEqual(w.gardian.damage);
    expect(tube.range).toBeLessThan(w.alliance_cruiser_main.range);
    // The interceptor's guns: better than a fighter's against small craft, and armour stops all it can of each round.
    const gun = w.alliance_interceptor_gun;
    expect(gun.antiSmall).toBe(true);
    expect(gun.damage / gun.cooldown).toBeGreaterThan(w.fighter_gun.damage / w.fighter_gun.cooldown);
    expect(gun.range).toBeGreaterThan(w.fighter_gun.range);
    const frigateArmour = SHIP_CLASSES.alliance_frigate.armour.value;
    expect(throughArmour(gun.damage, armourReduction(frigateArmour, { armourBypass: 0, penetration: gun.penetration }))).toBeCloseTo(gun.damage * ARMOUR_FLOOR, 6);
  });
});

describe('the Alliance expansion: what the weapons do in a battle', () => {
  it('a Javelin rack ripples six torpedoes, rests, ripples six more and is empty', () => {
    const { sim, ship } = duel('alliance_frigate_javelin', 0, 0.6, 'javelin_rack');
    run(sim, 70);
    const racks = ship.weapons.filter((w) => w.def.id === 'javelin_rack');
    expect(racks).toHaveLength(2);
    for (const rack of racks) {
      const shots = fired(sim, 'javelin_rack', ship.id).filter((e) => e.weaponIndex === rack.index).map((e) => e.t);
      expect(shots, `rack ${rack.index}`).toHaveLength(12);
      // Six within three seconds of the first; nothing more for twenty; then the other six as quickly.
      expect(shots[5] - shots[0]).toBeLessThan(3);
      expect(shots[6] - shots[5]).toBeGreaterThan(20);
      expect(shots[11] - shots[6]).toBeLessThan(3);
      expect(rack.ammo).toBe(0);
    }
    // The ship reported its racks empty once. Each launch put a torpedo in flight: every one either struck or was
    // shot down by the processor ship's point defence (eight emitters against two racks: it stops most or all).
    expect(sim.events.filter((e) => e.type === 'ammunition_depleted' && e.shipId === ship.id && e.weaponId === 'javelin_rack')).toHaveLength(1);
    const struck = sim.events.filter((e) => e.type === 'projectile_impact' && e.weaponId === 'javelin_rack').length;
    const stopped = sim.events.filter((e) => e.type === 'missile_intercepted').length;
    expect(struck + stopped).toBeGreaterThan(12);
    expect(struck + stopped).toBeLessThanOrEqual(24);
    expect(sim.missiles.filter((m) => m.alive)).toHaveLength(0);
    // Beyond its reach it does not fire at all.
    const far = duel('alliance_frigate_javelin', 0, 1.3, 'javelin_rack');
    run(far.sim, 30);
    expect(fired(far.sim, 'javelin_rack')).toHaveLength(0);
  });

  it('the strike cruiser’s turrets fight on either beam and astern, where its spinal gun and its racks do not bear', () => {
    const turretsFiring = (bearing: number): { turrets: number[]; spinal: number; racks: number } => {
      const { sim, ship } = duel('alliance_strike_cruiser', bearing, 0.3, 'alliance_dorsal_turret');
      run(sim, 20);
      const mounts = new Set(fired(sim, 'alliance_dorsal_turret', ship.id).map((e) => ship.weapons[e.weaponIndex].hardpointIndex));
      return { turrets: [...mounts].sort(), spinal: fired(sim, 'alliance_cruiser_main', ship.id).length, racks: fired(sim, 'javelin_rack', ship.id).length };
    };
    const hp = SHIP_CLASSES.alliance_strike_cruiser.hardpoints;
    const [fore, after, keel] = [1, 2, 3];
    expect([hp[fore].facing, hp[after].facing, hp[keel].facing]).toEqual([0, 180, 0]);
    // Ahead: the fore and keel turrets, the spinal gun and (at this range) the racks; the after turret is masked.
    const ahead = turretsFiring(0);
    expect(ahead.turrets).toEqual([fore, keel]);
    expect(ahead.spinal).toBeGreaterThan(0);
    expect(ahead.racks).toBeGreaterThan(0);
    // On either beam: all three turrets and nothing else.
    for (const bearing of [90, -90]) {
      const abeam = turretsFiring(bearing);
      expect(abeam.turrets, `bearing ${bearing}`).toEqual([fore, after, keel]);
      expect(abeam.spinal, `bearing ${bearing}`).toBe(0);
      expect(abeam.racks, `bearing ${bearing}`).toBe(0);
    }
    // Astern: the after turret alone. The cruiser of the line has nothing that bears there.
    const astern = turretsFiring(180);
    expect(astern.turrets).toEqual([after]);
    expect(astern.spinal).toBe(0);
    const line = duel('alliance_cruiser', 180, 0.3, 'alliance_broadside');
    run(line.sim, 20);
    expect(line.sim.events.filter((e) => e.type === 'weapon_fired' && e.shipId === line.ship.id && WEAPONS[e.weaponId].kind === 'mass_accelerator')).toHaveLength(0);
  });

  it('an emplacement does not move: it turns where it stands to bring its gun to bear, and then fires', () => {
    const { sim, ship, target } = duel('alliance_defence_platform', 90, 0.5, 'alliance_platform_cannon', false);
    const stood = { ...ship.pos }, bearingAtStart = dot(ship.heading, normalize(sub(target.pos, ship.pos)));
    expect(bearingAtStart).toBeLessThan(0.1);
    run(sim, 45);
    expect(ship.pos).toEqual(stood);
    expect(ship.vel).toEqual({ x: 0, y: 0, z: 0 });
    expect(dot(ship.heading, normalize(sub(target.pos, ship.pos)))).toBeGreaterThan(0.98);
    const shots = fired(sim, 'alliance_platform_cannon', ship.id);
    expect(shots.length).toBeGreaterThan(2);
    // It had ninety degrees to turn at seven a second before its gun's twenty-degree arc took the target in.
    expect(shots[0].t).toBeGreaterThan(8);
    // And through a battle in which it is shot at, none of the three kinds shifts by a metre.
    const fight = battle({ faction: 'alliance', counts: { alliance_defence_platform: 2, alliance_torpedo_platform: 2, alliance_orbital_station: 1 } }, { faction: 'turian', counts: { turian_cruiser: 4, turian_frigate: 6 } }, 2, 100);
    const places = new Map(fight.ships.filter((s) => (EMPLACEMENTS as readonly string[]).includes(s.classId)).map((s) => [s.id, { ...s.pos }]));
    expect(places.size).toBe(5);
    run(fight, 150);
    expect(fight.events.some((e) => e.type === 'projectile_impact' && places.has(e.targetId))).toBe(true);
    for (const s of fight.ships) if (places.has(s.id)) expect(s.pos, s.id).toEqual(places.get(s.id));
  });

  it('a carrier launches its wing: ten interceptors from the escort carrier, twenty-four from the station', () => {
    const sim = battle({ faction: 'alliance', counts: { alliance_escort_carrier: 1, alliance_orbital_station: 1 } }, { faction: 'reaper', counts: { reaper_capital: 1 }, oculus: 8 }, 1, 120);
    expect(alive(sim, 'alliance_interceptor')).toBe(0);
    run(sim, 30);
    const escort = sim.ships.find((s) => s.classId === 'alliance_escort_carrier')!, station = sim.ships.find((s) => s.classId === 'alliance_orbital_station')!;
    const wing = (carrier: ShipState): ShipState[] => sim.ships.filter((s) => s.classId === 'alliance_interceptor' && s.carrierId === carrier.id);
    expect(wing(escort)).toHaveLength(10);
    expect(wing(station)).toHaveLength(24);
    expect(sim.events.filter((e) => e.type === 'fighters_launched').length).toBeGreaterThan(0);
  });

  it('interceptors kill fighters and take no warship as a target', () => {
    // Twelve against twelve strike fighters, a frigate behind each wing: the fighters are all shot down for a few interceptors.
    for (const seed of [1, 2, 3]) {
      const sim = battle({ faction: 'alliance', counts: { alliance_interceptor: 12, alliance_frigate: 1 } }, { faction: 'turian', counts: { turian_fighter: 12, turian_frigate: 1 } }, seed, 40);
      run(sim, 120);
      expect(alive(sim, 'turian_fighter'), `seed ${seed}`).toBe(0);
      expect(alive(sim, 'alliance_interceptor'), `seed ${seed}`).toBeGreaterThanOrEqual(6);
    }
    // Against Reapers with no Oculus there is nothing for them to fight: none ever takes a Reaper as its target,
    // none flies into the Reapers' point defence, and they outlive the battle.
    const sim = battle({ faction: 'alliance', counts: { alliance_escort_carrier: 1, alliance_dreadnought: 2, alliance_cruiser: 4 } }, { faction: 'reaper', counts: { reaper_destroyer: 2 }, oculus: 0 }, 1, 100);
    const warships = new Set(sim.ships.filter((s) => s.role !== 'fighter').map((s) => s.id));
    let chased = 0;
    while (!sim.finished && sim.time < 300) {
      sim.step();
      for (const s of sim.ships) if (s.classId === 'alliance_interceptor' && s.alive && s.targetId && warships.has(s.targetId)) chased++;
    }
    expect(sim.ships.filter((s) => s.classId === 'alliance_interceptor')).toHaveLength(10);
    expect(chased).toBe(0);
    expect(alive(sim, 'alliance_interceptor')).toBe(10);
    // The strike fighter still attacks ships: the rule is the interceptor's alone.
    const tridents = battle({ faction: 'alliance', counts: { alliance_carrier: 1, alliance_cruiser: 2 } }, { faction: 'reaper', counts: { reaper_destroyer: 1 }, oculus: 0 }, 1, 100);
    run(tridents, 60);
    expect(fired(tridents, 'fighter_torpedo').length).toBeGreaterThan(0);
  });

  it('an orbital line and its squadron fight a Reaper harvest group to a finish, the same every time, with every new weapon in use', () => {
    const line = { alliance_orbital_station: 1, alliance_defence_platform: 4, alliance_torpedo_platform: 3 };
    const squadron = { alliance_dreadnought: 2, alliance_strike_cruiser: 2, alliance_cruiser: 4, alliance_escort_carrier: 1, alliance_frigate_javelin: 6, alliance_frigate: 6 };
    const fight = (): BattleSimulation => {
      // Each Reaper capital ship is given six Oculus, so that the interceptors have something to fight.
      const sim = battle({ faction: 'alliance', counts: line }, { faction: 'reaper', counts: { reaper_capital: 2, reaper_destroyer: 5 }, oculus: 6 }, 2, 140, [{ faction: 'alliance', counts: squadron }]);
      run(sim, 1200);
      return sim;
    };
    const sim = fight();
    // Measured (ALLIANCE.md): over four seeds the line and the squadron together destroy the group in three and are
    // destroyed in one; either alone is destroyed in all four. This is the second seed.
    expect(winner(sim)).toBe('A');
    expect(alive(sim, 'reaper_capital') + alive(sim, 'reaper_destroyer')).toBe(0);
    expect(alive(sim, 'alliance_defence_platform')).toBeGreaterThanOrEqual(2);
    for (const s of sim.ships) for (const v of [s.pos.x, s.pos.y, s.pos.z, s.vel.x, s.vel.y, s.vel.z, s.heading.x, s.heading.z, s.hull, s.barriers, s.armour, s.heat]) expect(Number.isFinite(v), s.id).toBe(true);
    // Every new weapon is used but the station's GARDIAN batteries: the station stands behind the line and in this
    // battle nothing small comes within their reach (the next test gives them work).
    for (const id of WEAPON_IDS) if (id !== 'alliance_station_gardian') expect(fired(sim, id).length, id).toBeGreaterThan(0);
    const state = (b: BattleSimulation): string => b.ships.map((s) => `${s.id}:${s.alive ? s.hull.toFixed(2) : 'x'}`).join(' ');
    expect(state(fight())).toBe(state(sim));
  }, 120000);

  it('the station’s GARDIAN batteries shoot down torpedoes and the craft that bring them', () => {
    // Give the Hierarchy's 48 fighters room to form up and make repeat
    // runs before the carrier enters the line. Starting at the cruiser's
    // 60 km gun range, Build 32 killed the carrier at 82s with five fighter
    // kills. At 90 km it intercepted 84 torpedoes and killed eight fighters.
    const sim = battle({ faction: 'alliance', counts: { alliance_orbital_station: 1 } }, { faction: 'turian', counts: { turian_praetor: 1 } }, 1, 90);
    const station = sim.ships.find((s) => s.classId === 'alliance_orbital_station')!;
    sim.issueOrders(station.fleetId, { fightersDeployed: false });
    run(sim, 150);
    expect(alive(sim, 'alliance_interceptor')).toBe(0);
    expect(sim.ships.filter(s => s.classId === 'turian_fighter')).toHaveLength(48);
    expect(fired(sim, 'alliance_station_gardian', station.id).length).toBeGreaterThan(50);
    expect(sim.events.filter((e) => e.type === 'missile_intercepted' && e.interceptorId === station.id).length).toBeGreaterThan(5);
    expect(sim.events.filter((e) => e.type === 'ship_destroyed' && e.classId === 'turian_fighter' && e.killerId === station.id).length).toBeGreaterThan(5);
  });

  it('what was measured of their worth holds: no walkover and nothing useless', () => {
    const turian = (counts: Roster): Fleet => ({ faction: 'turian', counts });
    // A pair can trade a hull on the way to victory. In Build 32, three
    // of the four strike cruisers survived across these two trials against
    // only one line cruiser. Compare the classes on the same seed.
    let strikeSurvivors = 0, plainWins = 0, frigatesLeft = 0, lostPlatforms = 0;
    const seeds = [1, 2];
    for (const seed of seeds) {
      // Two strike cruisers beat an equal number and lose to three.
      const strike = battle({ faction: 'alliance', counts: { alliance_strike_cruiser: 2 } }, turian({ turian_cruiser: 2 }), seed, 80);
      run(strike, 600);
      expect(winner(strike), `seed ${seed}`).toBe('A');
      const survivors = alive(strike, 'alliance_strike_cruiser');
      strikeSurvivors += survivors;
      const plain = battle({ faction: 'alliance', counts: { alliance_cruiser: 2 } }, turian({ turian_cruiser: 2 }), seed, 80);
      run(plain, 600);
      expect(['A', 'B']).toContain(winner(plain));
      if (winner(plain) === 'A') plainWins++;
      expect(survivors, `seed ${seed}`).toBeGreaterThan(alive(plain, 'alliance_cruiser'));
      const outnumbered = battle({ faction: 'alliance', counts: { alliance_strike_cruiser: 2 } }, turian({ turian_cruiser: 3 }), seed, 80);
      run(outnumbered, 600);
      expect(winner(outnumbered), `seed ${seed}`).toBe('B');
      // A torpedo platform is helpless against a cruiser that stands off: it never fires and is destroyed.
      // Explicitly hold midway between the two ranges: a free attacker
      // can cross inside torpedo range while adjusting its firing line.
      const standoff = (WEAPONS.alliance_platform_torpedo.range + WEAPONS.turian_cruiser_main.range) / 2;
      const outranged = battle({ faction: 'alliance', counts: { alliance_torpedo_platform: 1 } }, turian({ turian_cruiser: 1 }), seed, standoff);
      outranged.issueOrders('custom-b', { order: 'hold_formation' });
      run(outranged, 600);
      expect(winner(outranged), `seed ${seed}`).toBe('B');
      expect(fired(outranged, 'javelin_rack').length + fired(outranged, 'alliance_platform_torpedo').length, `seed ${seed}`).toBe(0);
      // Against frigates that must close to use their own torpedoes it sells itself dearly or wins.
      const closed = battle({ faction: 'alliance', counts: { alliance_torpedo_platform: 1 } }, turian({ turian_frigate: 5 }), seed, 80);
      run(closed, 600);
      expect(fired(closed, 'alliance_platform_torpedo').length).toBeGreaterThan(0);
      expect(alive(closed, 'turian_frigate'), `seed ${seed}`).toBeLessThanOrEqual(3);
      frigatesLeft += alive(closed, 'turian_frigate');
      // Eleven torpedo frigates (264 points) destroy a Reaper destroyer (260) and most of them come home.
      const pack = battle({ faction: 'alliance', counts: { alliance_frigate_javelin: 11 } }, { faction: 'reaper', counts: { reaper_destroyer: 1 }, oculus: 0 }, seed, 60);
      run(pack, 600);
      expect(winner(pack), `seed ${seed}`).toBe('A');
      expect(alive(pack, 'alliance_frigate_javelin'), `seed ${seed}`).toBeGreaterThanOrEqual(7);
      // The station (800 points) destroys two dreadnoughts (660) that come at it head-on; three gun platforms (660) do
      // the same, sometimes without losing a platform.
      const station = battle({ faction: 'alliance', counts: { alliance_orbital_station: 1 } }, turian({ turian_dreadnought: 2 }), seed, 120);
      run(station, 900);
      expect(winner(station), `seed ${seed}`).toBe('A');
      const platforms = battle({ faction: 'alliance', counts: { alliance_defence_platform: 3 } }, turian({ turian_dreadnought: 2 }), seed, 120);
      run(platforms, 900);
      expect(winner(platforms), `seed ${seed}`).toBe('A');
      lostPlatforms += 3 - alive(platforms, 'alliance_defence_platform');
    }
    // Retain the mean of three frigates destroyed per close-in fight,
    // and require a loss among the six gun platforms. Build 32 destroyed
    // two and five frigates and lost one and zero gun platforms.
    expect(frigatesLeft / seeds.length).toBeLessThanOrEqual(2);
    expect(lostPlatforms).toBeGreaterThan(0);
    expect(strikeSurvivors).toBeGreaterThanOrEqual(3);
    expect(plainWins).toBeLessThan(seeds.length);
    // A Reaper capital ship is beyond the station alone.
    const reaper = battle({ faction: 'alliance', counts: { alliance_orbital_station: 1 } }, { faction: 'reaper', counts: { reaper_capital: 1 } }, 1, 120);
    run(reaper, 900);
    expect(winner(reaper)).toBe('B');
  }, 120000);
});

describe('the Alliance expansion: the models', () => {
  const template = (id: string): ReturnType<typeof getShipTemplate> => getShipTemplate(id);
  const meshOf = (id: string, name: string): THREE.Mesh => template(id).group.getObjectByName(name) as THREE.Mesh;
  const size = (o: THREE.Object3D): THREE.Vector3 => new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
  /** Whether a mesh has a vertex within `reach` render units of a point. */
  const near = (mesh: THREE.Mesh, at: THREE.Vector3, reach: number): boolean => {
    const p = mesh.geometry.getAttribute('position'), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) if (v.fromBufferAttribute(p, i).distanceTo(at) <= reach) return true;
    return false;
  };

  it('each class has a model of its own length: five meshes, engine nodes, no vertex that is not a number', () => {
    for (const id of CLASSES) {
      const c = SHIP_CLASSES[id], t = template(id);
      expect(hasModel(id), id).toBe(true);
      expect(ALLIANCE_EXPANSION_BUILDERS[id], id).toBeTypeOf('function');
      // A piloted fighter has no lit glass (its canopy is dark), so no mesh of lit windows: the Trident has none either.
      const names = (classId: string): string[] => (template(classId).group.children.filter((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh[]).map((m) => m.name).sort();
      if (c.role === 'fighter') expect(names(id), id).toEqual(names('alliance_fighter'));
      else expect(names(id), id).toEqual(['accent', 'engine', 'hull', 'hullDark', 'windows']);
      expect(t.engineNodes.length, id).toBeGreaterThan(0);
      // A hundred metres to the unit; a piloted fighter is drawn at twice its length, as all of them are.
      const factor = c.role === 'fighter' ? 2 : 1;
      expect(t.lengthUnits, id).toBeCloseTo(c.lengthM.value * factor / 100, 6);
      expect(Math.abs(size(t.group).z - t.lengthUnits) / t.lengthUnits, id).toBeLessThan(c.role === 'fighter' ? 0.04 : 0.005);
      t.group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        for (const name of ['position', 'normal']) {
          const a = m.geometry.getAttribute(name);
          for (let i = 0; i < a.count; i++) if (!(Number.isFinite(a.getX(i)) && Number.isFinite(a.getY(i)) && Number.isFinite(a.getZ(i)))) throw new Error(`${id} ${m.name} ${name} ${i} is not a number`);
        }
      });
      // Its exhausts are on the hull, at or abaft its middle.
      const box = new THREE.Box3().setFromObject(t.group).expandByScalar(t.lengthUnits * 0.02);
      for (const node of t.engineNodes) {
        expect(box.containsPoint(node), id).toBe(true);
        expect(node.z, id).toBeLessThan(0);
      }
    }
  });

  it('every turret, rack, tube, gun house and GARDIAN blister is drawn where its hardpoint is: move the hardpoint and the mount goes with it', () => {
    const drawn = new Set(['alliance_dorsal_turret', 'javelin_rack', 'gardian', 'alliance_station_gardian', 'alliance_platform_torpedo', 'alliance_broadside']);
    let moved = 0;
    for (const id of CLASSES) {
      const c = SHIP_CLASSES[id];
      if (c.role === 'fighter') continue;
      const build = ALLIANCE_EXPANSION_BUILDERS[id], top = new THREE.Box3().setFromObject(build().group).max.y, lift = c.lengthM.value * 3;
      for (const h of c.hardpoints) {
        if (!drawn.has(h.weaponId)) continue;
        const original = h.offset;
        try {
          h.offset = [original[0], original[1] + lift, original[2]];
          // Something now stands that far above the hull, about where the mount was: the mount, and nothing else moved.
          const lifted = new THREE.Box3().setFromObject(build().group);
          expect(lifted.max.y, `${id} ${h.weaponId}`).toBeGreaterThan((original[1] + lift) / 100 - c.lengthM.value * 0.0015);
          expect(lifted.max.y, `${id} ${h.weaponId}`).toBeLessThan((original[1] + lift) / 100 + c.lengthM.value * 0.002);
          expect(lifted.min.y, `${id} ${h.weaponId}`).toBeLessThan(top);
          moved++;
        } finally {
          h.offset = original;
        }
      }
      expect(new THREE.Box3().setFromObject(build().group).max.y, id).toBeCloseTo(top, 6);
    }
    // Every such hardpoint of the six hulls: 4 + 7 + 5 + 6 + 11 + 17.
    expect(moved).toBe(50);
  });

  it('each main gun’s muzzle is the model’s muzzle and has a barrel’s end at it', () => {
    const guns: [string, string][] = [['alliance_frigate_javelin', 'alliance_frigate_main'], ['alliance_strike_cruiser', 'alliance_cruiser_main'], ['alliance_defence_platform', 'alliance_platform_cannon'], ['alliance_orbital_station', 'alliance_platform_cannon']];
    for (const [id, weaponId] of guns) {
      const h = SHIP_CLASSES[id].hardpoints.find((p) => p.weaponId === weaponId)!, at = new THREE.Vector3(...h.offset).multiplyScalar(0.01), t = template(id);
      expect(t.muzzle!.distanceTo(at), id).toBeLessThan(1e-6);
      // The barrel is dark and its muzzle wears a collar of the navy's blue.
      expect(near(meshOf(id, 'hullDark'), at, 0.1), id).toBe(true);
      expect(near(meshOf(id, 'accent'), at, 0.1), id).toBe(true);
      // It is at the bow, and nothing of the hull is ahead of it by more than a barrel's length.
      expect(h.offset[2], id).toBeGreaterThan(SHIP_CLASSES[id].lengthM.value * 0.47);
    }
  });

  it('a rack is drawn with as many tubes as it carries torpedoes', () => {
    // Twelve tubes: each a pale six-sided tube in the rack's face. Count them on the frigate, which has two racks and no other six-sided pale part.
    const count = (racks: number): number => {
      const h = SHIP_CLASSES.alliance_frigate_javelin.hardpoints.filter((p) => p.weaponId === 'javelin_rack');
      const kept = h.map((p) => p.count);
      try {
        h.forEach((p, i) => { p.count = i < racks ? 1 : 0; });
        return (ALLIANCE_EXPANSION_BUILDERS.alliance_frigate_javelin().group.getObjectByName('hull') as THREE.Mesh).geometry.getAttribute('position').count;
      } finally {
        h.forEach((p, i) => { p.count = kept[i]; });
      }
    };
    const none = count(0), one = count(1), two = count(2);
    expect(two - one).toBe(one - none);
    // A closed six-sided cylinder is 24 triangles; a rack is its casing (a slab of two stations, 32 triangles) and its tubes.
    expect((one - none) / 3).toBe(32 + 24 * WEAPONS.javelin_rack.magazine!);
  });

  it('the two carriers’ hangar mouths are where the simulation launches their craft', () => {
    for (const id of ['alliance_escort_carrier', 'alliance_orbital_station']) {
      const t = template(id), bays = baysOf(id);
      expect(bays).toHaveLength(2);
      for (const bay of bays) {
        const at = new THREE.Vector3(bay.at.x, bay.at.y, bay.at.z).multiplyScalar(t.lengthUnits);
        // A dark opening with a lit sill at the bay.
        expect(near(meshOf(id, 'hullDark'), at, t.lengthUnits * 0.03), id).toBe(true);
        expect(near(meshOf(id, 'windows'), at, t.lengthUnits * 0.03), id).toBe(true);
      }
    }
  });

  it('the interceptor is a small craft within a fighter’s budget and is not the Trident', () => {
    const own = template('alliance_interceptor'), trident = template('alliance_fighter');
    let triangles = 0;
    own.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) triangles += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3; });
    expect(triangles).toBeLessThanOrEqual(520);
    // One drive to the Trident's two, and a broader wing for its length: a delta.
    expect(own.engineNodes).toHaveLength(1);
    expect(trident.engineNodes).toHaveLength(2);
    const a = size(own.group), b = size(trident.group);
    expect(a.x / a.z).toBeGreaterThan(b.x / b.z * 0.9);
    expect(a.z).toBeLessThan(b.z);
    // Its guns stand out ahead of its nose, as its two mounts.
    expect(new THREE.Box3().setFromObject(meshOf('alliance_interceptor', 'hullDark')).max.z).toBeGreaterThan(new THREE.Box3().setFromObject(meshOf('alliance_interceptor', 'hull')).max.z);
  });

  it('the emplacements are not ships with the engines sawn off', () => {
    const all = (id: string, each: (v: THREE.Vector3, mesh: string) => void): void => {
      const v = new THREE.Vector3();
      template(id).group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const p = m.geometry.getAttribute('position');
        for (let i = 0; i < p.count; i++) each(v.fromBufferAttribute(p, i), m.name);
      });
    };
    // The gun platform is a gun with a structure round it: ahead of its mantlet there is barrel and nothing else,
    // for a third of its length, and its structure stands out four ways about the gun's axis.
    const platform = template('alliance_defence_platform'), L = platform.lengthUnits;
    let ahead = 0, widest = 0;
    all('alliance_defence_platform', (v) => { if (v.z > L * 0.19) { ahead++; widest = Math.max(widest, Math.hypot(v.x, v.y)); } });
    expect(ahead).toBeGreaterThan(100);
    expect(widest).toBeLessThan(L * 0.04);
    const girth = size(platform.group);
    expect(girth.x).toBeGreaterThan(L * 0.4);
    expect(girth.y / girth.x).toBeGreaterThan(0.85);
    // The torpedo platform is a frame: about as broad as it is long, and shallow.
    const frame = size(template('alliance_torpedo_platform').group);
    expect(frame.x / frame.z).toBeGreaterThan(0.9);
    expect(frame.y / frame.z).toBeLessThan(0.5);
    // The station is a hub with a ring: broad, with a tower above and a keel below, and its ring stands clear of its core.
    const station = template('alliance_orbital_station'), S = size(station.group);
    expect(S.x / S.z).toBeGreaterThan(0.7);
    expect(S.y / S.z).toBeGreaterThan(0.4);
    let gap = 0;
    all('alliance_orbital_station', (v, mesh) => { if (mesh === 'hull' && Math.abs(v.y) < 0.2 && Math.hypot(v.x, v.z) > 2.4 && Math.hypot(v.x, v.z) < 3.0 && Math.abs(v.x) > 0.5 && Math.abs(v.z) > 0.5) gap++; });
    expect(gap).toBe(0);
    // Their thrusters are for keeping station: the glow drawn at each is a fraction of a drive's.
    for (const id of EMPLACEMENTS) {
      const t = template(id);
      expect(t.glowScales, id).toHaveLength(t.engineNodes.length);
      for (const k of t.glowScales!) expect(k, id).toBeLessThan(0.5);
    }
    for (const id of ['alliance_frigate_javelin', 'alliance_strike_cruiser', 'alliance_escort_carrier']) expect(template(id).glowScales, id).toBeUndefined();
  });

  it('the variants are not the ships they stand beside', () => {
    // The torpedo frigate carries its racks out on its wings: pale plating far out and well forward of the drives,
    // where the frigate has only its wing tips' drives.
    const rackAt = new THREE.Vector3(0.42, -0.06, 0.02);
    expect(near(meshOf('alliance_frigate_javelin', 'hull'), rackAt, 0.09)).toBe(true);
    expect(template('alliance_frigate_javelin').engineNodes).toHaveLength(2);
    expect(template('alliance_frigate').engineNodes).toHaveLength(4);
    // The strike cruiser is narrower for its length than the cruiser of the line, which is a broad dart, even with its
    // rack sponsons counted, and stands taller.
    const strike = size(template('alliance_strike_cruiser').group), cruiser = size(template('alliance_cruiser').group);
    expect(strike.x / strike.z).toBeLessThan(cruiser.x / cruiser.z);
    expect(strike.y / strike.z).toBeGreaterThan(cruiser.y / cruiser.z);
    expect(template('alliance_strike_cruiser').engineNodes).toHaveLength(3);
    // The escort carrier is three-pronged forward (a prow between two booms); the fleet carrier is two prongs and a channel.
    const widthAt = (id: string, share: number): number => {
      const t = template(id), p = meshOf(id, 'hull').geometry.getAttribute('position');
      let widest = 0;
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i) / t.lengthUnits - share) < 0.03) widest = Math.max(widest, Math.abs(p.getX(i)) / t.lengthUnits);
      return widest;
    };
    // Its prow runs on alone for the last quarter of its length.
    expect(widthAt('alliance_escort_carrier', 0.41)).toBeLessThan(0.03);
    expect(widthAt('alliance_carrier', 0.41)).toBeGreaterThan(0.08);
  });
});
