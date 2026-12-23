import { describe, expect, it } from 'vitest';
import { Rng } from '@/core/rng';
import { SHIP_CLASSES } from '@/data/ships';
import { WEAPONS } from '@/data/weapons';
import { planDetonation } from '@/rendering/nuclear';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { applyDamage } from '@/simulation/damage';
import { getPreset } from '@/timelines/presets';
import { applyRulesToWeapon } from '@/timelines/rules';

/**
 * Owner, 3 Dec 2026, of the external nuclear weapon the brief of 26 Nov named and this build did not have: "au
 * weapons fit au hades and special ships, or fitted to modified canon ships in apex, you decide best way".
 *
 * Decided: a new AU weapon, the nuclear battery, on the six AU super-dreadnoughts, in place of two of their
 * broadside mounts a side. Canon hulls are untouched in every timeline, so the standard battles are what they were.
 * It is an external warhead in the simulation as well as on screen: a barrier that is up stops it and is stripped
 * by it, which is what leaves the hull open to the guns' penetrators.
 */
const CARRIERS: Record<string, { cells: number; side: string; mounts: number }> = {
  alliance_omaha: { cells: 4, side: 'alliance_broadside', mounts: 4 },
  cerberus_omaha: { cells: 4, side: 'cerberus_omega_battery', mounts: 6 },
  alliance_aegis_command: { cells: 4, side: 'alliance_broadside', mounts: 4 },
  alliance_valkyrie: { cells: 6, side: 'alliance_broadside', mounts: 6 },
  turian_imperator: { cells: 6, side: 'alliance_broadside', mounts: 8 },
  alliance_titan: { cells: 8, side: 'alliance_broadside', mounts: 10 },
};

describe('the nuclear battery', () => {
  const battery = WEAPONS.nuclear_battery;

  it('is a guided missile with an external nuclear warhead: inside the guns’ reach, outside the beam’s, few rounds, and it can be shot down', () => {
    expect(battery).toMatchObject({ kind: 'missile', damageType: 'warhead', warhead: 'nuclear', arc: 360, antiCapital: true, antiSmall: false });
    expect(battery.provenance.provenance).toBe('AU_MODIFIED');
    expect(battery.range).toBeLessThan(WEAPONS.alliance_dn_main.range);
    expect(battery.range).toBeGreaterThan(WEAPONS.reaper_capital_beam.range);
    expect(battery.magazine).toBe(4);
    expect(battery.missileHp).toBeGreaterThan(0);
    // Slower than any slug by far: the guns' volley lands first.
    expect(battery.projectileSpeed).toBeLessThan(WEAPONS.alliance_frigate_main.projectileSpeed / 2);
    expect(battery.barrierOverload).toBe(2);
    // Drawn as what it is: an external detonation heavier than an escort's round and lighter than a void torpedo.
    const plan = planDetonation('external', battery.damage, 20, 0);
    expect(plan.kind).toBe('external');
    expect(plan.cloud!.radius).toBeLessThan(planDetonation('external', WEAPONS.wh_torpedo.damage, 20, 0).cloud!.radius);
  });

  it('is carried by the six AU super-dreadnoughts in place of two broadside mounts a side, and by no canon hull', () => {
    const carriers = Object.values(SHIP_CLASSES).filter((c) => c.hardpoints.some((h) => h.weaponId === 'nuclear_battery')).map((c) => c.id).sort();
    expect(carriers).toEqual(Object.keys(CARRIERS).sort());
    for (const [id, fit] of Object.entries(CARRIERS)) {
      const cls = SHIP_CLASSES[id], cells = cls.hardpoints.filter((h) => h.weaponId === 'nuclear_battery'), sides = cls.hardpoints.filter((h) => h.weaponId === fit.side);
      expect(cells.reduce((n, h) => n + h.count, 0), id).toBe(fit.cells);
      expect(sides.map((h) => h.count), id).toEqual([fit.mounts, fit.mounts]);
      // Each still has its spinal gun and its point defence.
      expect(cls.hardpoints.some((h) => WEAPONS[h.weaponId].arc <= 20 && WEAPONS[h.weaponId].antiCapital), id).toBe(true);
      expect(cls.hardpoints.some((h) => h.weaponId === 'gardian'), id).toBe(true);
    }
    for (const id of ['alliance_dreadnought', 'alliance_cruiser', 'alliance_frigate', 'turian_dreadnought', 'cerberus_dreadnought', 'asari_dreadnought'])
      expect(SHIP_CLASSES[id].hardpoints.some((h) => WEAPONS[h.weaponId].warhead === 'nuclear'), id).toBe(false);
    // No timeline's refit puts one on a canon hull either.
    for (const rules of ['canon_me3', 'prime_apex', 'reaper_hardcore']) for (const h of SHIP_CLASSES.alliance_dreadnought.hardpoints)
      expect(applyRulesToWeapon(WEAPONS[h.weaponId], 'alliance', SHIP_CLASSES.alliance_dreadnought, getPreset(rules), WEAPONS).warhead, rules).toBeUndefined();
  });
});

describe('an external warhead against a barrier', () => {
  const sovereign = () => {
    const sim = new BattleSimulation(buildCustomBattle({ seed: 1, rulesId: 'canon_me3', environment: 'deep_space', startingDistanceKm: 200, maxDuration: 30,
      sideA: { faction: 'alliance', name: 'A', formation: 'line_abreast', counts: { alliance_valkyrie: 1 } },
      sideB: { faction: 'reaper', name: 'B', formation: 'line_abreast', counts: { reaper_capital: 1 } } } as never));
    const ship = sim.ships.find((s) => s.side === 'A')!, target = sim.ships.find((s) => s.side === 'B')!;
    return { target, cell: ship.weapons.find((w) => w.def.id === 'nuclear_battery')!.def, torpedo: { ...ship.weapons.find((w) => w.def.id === 'nuclear_battery')!.def, barrierOverload: undefined } };
  };

  it('a barrier that is up stops all of it and loses twice what it stopped; nothing reaches the hull', () => {
    const { target, cell } = sovereign(), barriers = target.barriers, hull = target.hull;
    const out = applyDamage(target, cell.damage, cell, new Rng(1), 0);
    expect(out.hullDamage).toBe(0);
    expect(out.barrierDamage).toBeCloseTo(cell.damage * 2, 6);
    expect(target.barriers).toBeCloseTo(barriers - cell.damage * 2, 6);
    expect(target.hull).toBe(hull);
    expect(out.barriersCollapsed).toBe(false);
  });

  it('a barrier it brings down is reported down, and what is left of the strike goes on to the hull through its armour', () => {
    const { target, cell } = sovereign();
    target.barriers = cell.damage; // enough to stop half the strike
    const hull = target.hull;
    const out = applyDamage(target, cell.damage, cell, new Rng(1), 0);
    expect(target.barriers).toBe(0);
    expect(out.barriersCollapsed).toBe(true);
    expect(out.barrierDamage).toBeCloseTo(cell.damage, 6);
    expect(out.hullDamage).toBeGreaterThan(0);
    expect(out.hullDamage).toBeLessThan(cell.damage / 2);
    expect(target.hull).toBeCloseTo(hull - out.hullDamage, 6);
    // With no barrier at all it strikes the hull with everything its armour lets through.
    const bare = applyDamage(target, cell.damage, cell, new Rng(1), 0);
    expect(bare.barrierDamage).toBe(0);
    expect(bare.hullDamage).toBeGreaterThan(cell.damage * 0.8);
  });

  it('is not how any other warhead works: a torpedo still goes round a barrier, three quarters of it', () => {
    const { target, torpedo } = sovereign(), barriers = target.barriers;
    const out = applyDamage(target, torpedo.damage, torpedo, new Rng(1), 0);
    expect(out.barrierDamage).toBeCloseTo(torpedo.damage * 0.25, 6);
    expect(target.barriers).toBeCloseTo(barriers - torpedo.damage * 0.25, 6);
    expect(out.hullDamage).toBeGreaterThan(0);
    // Nor any other weapon in the catalogue, but those made to do it and marked so: an overload torpedo, and the
    // UNSC's two nuclear weapons, which overload a shield as the battery does (data/haloUnsc.ts; 18 Dec 2026).
    const overloaders = new Set(['nuclear_battery', 'unsc_shiva', 'unsc_hornet_mine']);
    for (const w of Object.values(WEAPONS)) if (!overloaders.has(w.id) && w.signature !== 'overload') expect(w.barrierOverload, w.id).toBeUndefined();
  });
});

describe('in a battle', () => {
  const fight = (rulesId: string, seed: number, maxDuration = 400) => new BattleSimulation(buildCustomBattle({ seed, rulesId, environment: 'deep_space', startingDistanceKm: 110, maxDuration,
    sideA: { faction: 'alliance', name: 'A', formation: 'line_abreast', counts: { alliance_omaha: 2, alliance_valkyrie: 1, alliance_cruiser: 6, alliance_frigate: 8 } },
    sideB: { faction: 'reaper', name: 'B', formation: 'line_abreast', counts: { reaper_capital: 3, reaper_destroyer: 6 } } } as never));

  it('the guns open, the battery’s salvo follows, point defence takes its share, and what strikes is an impact the picture can draw', () => {
    const sim = fight('canon_me3', 1);
    sim.run();
    const launched = sim.events.filter((e) => e.type === 'weapon_fired' && e.weaponId === 'nuclear_battery');
    const struck = sim.events.filter((e) => e.type === 'projectile_impact' && e.weaponId === 'nuclear_battery');
    const guns = sim.events.find((e) => e.type === 'weapon_fired' && e.kind === 'mass_accelerator')!;
    // Measured: 56 launched (fourteen cells, four rounds each), 25 strike, the rest shot down or outlived by their target.
    expect(launched.length).toBe(14 * 4);
    expect(struck.length).toBeGreaterThan(10);
    expect(struck.length).toBeLessThan(launched.length);
    expect(sim.events.some((e) => e.type === 'missile_intercepted')).toBe(true);
    expect(launched[0].t).toBeGreaterThan(guns.t + 3);
    expect(struck[0].t).toBeGreaterThan(launched[0].t + 4);
    // Every strike is on a Reaper, stripped barrier or struck hull, and never both nothing.
    for (const e of struck) if (e.type === 'projectile_impact') { expect(e.damageType).toBe('warhead'); expect(e.barrierDamage + e.hullDamage).toBeGreaterThan(0); }
    // It is not a penetrator: no internal detonation is ever reported for it.
    expect(sim.events.some((e) => e.type === 'hades_detonation' && e.weaponId === 'nuclear_battery')).toBe(false);
    expect(sim.result!.winner).toBe('A');
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('Annihilation ends in destruction of the squadron for seed %i', (seed) => {
    // Allow the longer clock for the fight that reaches a points verdict.
    const sim = fight('reaper_hardcore', seed, seed === 6 ? 600 : 400);
    expect(sim.run()).toMatchObject({ winner: 'B', reason: 'Side A fleet destroyed' });
    expect(sim.ships.filter(s => s.side === 'A' && s.alive && s.role !== 'fighter')).toHaveLength(0);
  });

  it('resolves seed 3 by destruction on both the 400 and 600 second clocks', () => {
    const short = fight('reaper_hardcore', 3, 400), long = fight('reaper_hardcore', 3, 600);
    for (const sim of [short, long]) {
      expect(sim.run()).toMatchObject({ winner: 'B', reason: 'Side A fleet destroyed' });
      expect(sim.ships.filter(s => s.alive && !s.escaped && s.role !== 'fighter').map(s => s.classId))
        .toEqual(Array(3).fill('reaper_destroyer'));
    }
    expect(short.tick).toBe(long.tick);
  });

  it('keeps the 400 second attrition verdict separate from eventual elimination in seed 6', () => {
    const sim = fight('reaper_hardcore', 6);
    expect(sim.run()).toMatchObject({ winner: 'A', reason: 'Time limit: attrition judgement' });
    const survivors = sim.ships.filter(s => s.alive && !s.escaped && s.role !== 'fighter');
    expect(survivors.filter(s => s.side === 'A').map(s => s.classId).sort()).toEqual(['alliance_cruiser', 'alliance_valkyrie']);
    expect(survivors.filter(s => s.side === 'B').map(s => s.classId)).toEqual(['reaper_destroyer', 'reaper_destroyer']);
  });
});
