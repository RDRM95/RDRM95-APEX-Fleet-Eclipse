import { describe, expect, it } from 'vitest';
import { Rng } from '@/core/rng';
import { SHIP_CLASSES } from '@/data/ships';
import { WEAPONS } from '@/data/weapons';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { applyProjectileDamage } from '@/simulation/damage';
import { isCommandedBattery, isMagazineMainGun } from '@/simulation/fireControl';
import { isShipAllowedInRules } from '@/timelines/lore';
import { getPreset } from '@/timelines/presets';

const project = 'cerberus_klendagon';
const rift = 'klendagon_rift';
const encounter = (target = 'reaper_capital', count = 1, seed = 52) => buildCustomBattle({
  seed, rulesId: 'prime_apex', environment: 'deep_space', startingDistanceKm: 94, theatreLayout: 'three_dimensional',
  sideA: { faction: 'cerberus', name: 'Black Fleet', formation: 'line_abreast', counts: { [project]: count } },
  sideB: { faction: 'reaper', name: 'Vanguard', formation: 'line_abreast', counts: { [target]: 1 }, oculus: 0 },
});
const fired = (sim: BattleSimulation) => sim.events.filter(e => e.type === 'weapon_fired' && e.weaponId === rift);
const until = (sim: BattleSimulation, t: number) => {
  while (!sim.finished && sim.time + 1e-8 < t) sim.step();
};

describe('Project Klendagon', () => {
  it('is an original Destroy AU prototype with a single axial projector and no canonical deployment', () => {
    const ship = SHIP_CLASSES[project];
    expect(ship.name).toBe('Project Klendagon');
    expect(ship.designProvenance).toMatchObject({ provenance: 'AU_MODIFIED' });
    expect(ship.designProvenance.value).toMatch(/Illusive Man.*Destroy/);
    expect(ship.lengthM.value).toBe(4800);
    expect(isShipAllowedInRules(ship, getPreset('strict_lore'))).toBe(false);
    expect(isShipAllowedInRules(ship, getPreset('prime_apex'))).toBe(true);
    expect(ship.hardpoints.filter(h => h.weaponId === rift)).toEqual([
      { weaponId: rift, offset: [0, 0, 2300], facing: 0, count: 1 },
    ]);
    for (const hp of ship.hardpoints) expect(WEAPONS[hp.weaponId]).toBeDefined();
    expect(Object.values(SHIP_CLASSES).filter(s => s.hardpoints.some(h => h.weaponId === rift))).toEqual([ship]);
    expect(WEAPONS[rift].provenance.provenance).toBe('AU_MODIFIED');
  });

  it('fields all requested prototypes and rejects hand-edited strict lore saves', () => {
    const config = encounter('sovereign', 30);
    const sim = new BattleSimulation(config);
    const ships = sim.ships.filter(s => s.classId === project);
    expect(ships).toHaveLength(30);
    expect(ships[0].name).toBe('Project Klendagon');
    expect(ships[29].name).toBe('Project Klendagon · 30');
    expect(() => new BattleSimulation({ ...config, rules: getPreset('strict_lore') })).toThrow(/Project Klendagon/);
  });

  it.each(['reaper_capital', 'sovereign'])('charges then defeats a fully shielded %s in actual flight', target => {
    const sim = new BattleSimulation(encounter(target));
    const [ship, victim] = sim.ships;
    const gun = ship.weapons.find(w => w.def.id === rift)!;
    expect(isCommandedBattery(ship, gun)).toBe(true);
    expect(isMagazineMainGun(gun)).toBe(true);
    expect(gun.def.cooldown).toBe(90);
    expect(gun.ammo).toBe(3);
    until(sim, 7.95);
    expect(fired(sim)).toHaveLength(0);
    until(sim, 15);
    expect(fired(sim)).toHaveLength(1);
    expect(fired(sim)[0].t).toBeGreaterThanOrEqual(8 - 1e-8);
    expect(gun.ammo).toBe(2);
    const hit = sim.events.find(e => e.type === 'projectile_impact' && e.weaponId === rift);
    expect(hit).toMatchObject({ shipId: ship.id, targetId: victim.id, barrierDamage: victim.maxBarriers });
    expect(hit!.t).toBeGreaterThan(fired(sim)[0].t);
    expect(victim.alive).toBe(false);
    expect(sim.events.some(e => e.type === 'ship_destroyed' && e.shipId === victim.id && e.killerId === ship.id)).toBe(true);
    expect(sim.events.some(e => e.type === 'blast' || e.type === 'hades_detonation')).toBe(false);
  });

  it('respects a player hold through the opening charge', () => {
    const sim = new BattleSimulation(encounter());
    sim.issueOrders('custom-a', { primaryFire: 'hold' });
    until(sim, 15);
    expect(fired(sim)).toHaveLength(0);
    expect(sim.ships[0].weapons[0].ammo).toBe(3);
    expect(sim.releasePrimaryVolley('custom-a')).toBe(true);
    until(sim, 18);
    expect(fired(sim)).toHaveLength(1);
  });

  it('uses normal damage resolution so heavily reinforced AU hulls can survive', () => {
    const sim = new BattleSimulation(encounter('reaper_ascendant'));
    const [ship, victim] = sim.ships;
    const gun = ship.weapons.find(w => w.def.id === rift)!;
    const hit = applyProjectileDamage(victim, gun.def.damage, gun.def, new Rng(23), 9);
    expect(hit.barrierDamage).toBe(gun.def.damage);
    expect(victim.hull).toBe(victim.maxHull);
    expect(victim.alive).toBe(true);
  });

  it('runs out of field imprints after three shots with a full recharge between each', () => {
    const sim = new BattleSimulation(encounter('reaper_ascendant'));
    // A passive target allows the full firing cycle to run in isolation.
    sim.issueOrders('custom-b', { order: 'hold_formation' });
    sim.ships[1].weapons = [];
    until(sim, 290);
    const shots = fired(sim);
    expect(shots).toHaveLength(3);
    for (let i = 1; i < shots.length; i++) expect(shots[i].t - shots[i - 1].t).toBeGreaterThanOrEqual(90 - 1e-8);
    expect(sim.ships[0].weapons[0].ammo).toBe(0);
    expect(sim.events.filter(e => e.type === 'ammunition_depleted' && e.weaponId === rift)).toHaveLength(1);
  });
});
