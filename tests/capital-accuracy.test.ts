import { describe, expect, it, vi } from 'vitest';
import { v3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { hitProbability } from '@/simulation/damage';

function duel(rulesId: string) {
  const sim = new BattleSimulation(buildCustomBattle({
    rulesId, seed: 42, startingDistanceKm: 85, maxDuration: 120, environment: 'deep_space',
    sideA: { name: 'Alliance', faction: 'alliance', formation: 'line_abreast', counts: { alliance_dreadnought: 1 } },
    sideB: { name: 'Reapers', faction: 'reaper', formation: 'line_abreast', counts: { reaper_capital: 1 } },
  }));
  const ship = sim.ships.find(s => s.classId === 'alliance_dreadnought')!;
  const target = sim.ships.find(s => s.classId === 'reaper_capital')!;
  const mount = ship.weapons.find(w => w.def.antiCapital)!;
  ship.pos = v3();
  ship.heading = v3(0, 0, 1);
  target.pos = v3(0, 0, mount.def.range * 0.95 + mount.offset.z);
  target.heading = v3(0, 0, -1);
  ship.vel = v3();
  target.vel = v3();
  return { sim, ship, target, mount, main: mount.def };
}

describe.each(['prime_apex', 'reaper_hardcore'])('%s capital accuracy', rulesId => {
  it('eases long-range misses against a steady capital without guaranteeing a hit', () => {
    const { ship, target, main } = duel(rulesId);
    const chance = (fraction: number, mode?: string) => hitProbability(ship, target, main, main.range * fraction, 0, mode);
    expect(chance(0.6, rulesId)).toBe(chance(0.6));
    expect(chance(0.8, rulesId)).toBeGreaterThan(chance(0.8));
    expect(chance(1, rulesId)).toBeGreaterThan(chance(1));
    expect(chance(1, rulesId)).toBeLessThan(chance(0.8, rulesId));
    expect(chance(1, rulesId)).toBeLessThan(0.98);
    const healthy = chance(1, rulesId);
    ship.subsystems.sensors = 0;
    expect(chance(1, rulesId)).toBeCloseTo(healthy * 0.5);
  });

  it('keeps sideways dodges, smaller craft, fixed defences and other rulesets on their original odds', () => {
    const { ship, target, main } = duel(rulesId);
    const bonus = (s = ship, t = target, w = main, speed = 0, mode = rulesId) =>
      hitProbability(s, t, w, w.range, speed, mode) - hitProbability(s, t, w, w.range, speed);
    const crossing = (speed: number) => bonus(ship, { ...target, vel: v3(speed, 0, 0) }, main, speed);
    expect(crossing(target.maxSpeed)).toBe(0);
    expect(crossing(target.maxSpeed / 2)).toBeGreaterThan(0);
    expect(crossing(target.maxSpeed / 2)).toBeLessThan(bonus());
    const approach = { ...target, vel: v3(0, 0, -target.maxSpeed) };
    expect(bonus(ship, approach, main, target.maxSpeed)).toBeGreaterThan(0);
    expect(bonus(ship, approach, main, target.maxSpeed)).toBeLessThan(bonus());
    expect(bonus(ship, { ...target, role: 'fighter' })).toBe(0);
    expect(bonus({ ...ship, role: 'frigate' })).toBe(0);
    expect(bonus(ship, { ...target, maxSpeed: 0 })).toBe(0);
    expect(bonus(ship, { ...target, faction: 'covenant' })).toBe(0);
    expect(bonus(ship, target, ship.weapons.find(w => w.def.id === 'alliance_broadside')!.def)).toBe(0);
    for (const mode of ['canon_me3', 'strict_lore', 'prepared_galaxy']) {
      expect(bonus(ship, target, main, 0, mode)).toBe(0);
    }
  });

  it('uses the selected rules in the actual opening roll', () => {
    const { sim, ship, target, mount, main } = duel(rulesId);
    for (const s of [ship, target]) {
      s.acceleration = 0;
      for (const w of s.weapons) w.cooldown = w === mount ? 0 : 120;
    }
    const expected = hitProbability(ship, target, main, main.range * 0.95, 0, rulesId);
    const rolls = vi.spyOn(sim.rng, 'chance');
    for (let tick = 0; tick < 120 && !ship.stats.shotsFired; tick++) sim.step();
    expect(ship.stats.shotsFired).toBe(1);
    expect(rolls).toHaveBeenCalledWith(expect.closeTo(expected, 6));
  });
});
