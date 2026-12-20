import { describe, expect, it } from 'vitest';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { hitProbability } from '@/simulation/damage';
import { apparentMotion, fleetMassSolution, massMissRadius } from '@/simulation/massSolution';
import type { ShipState } from '@/simulation/types';

const sim = new BattleSimulation(buildCustomBattle({
  seed: 17, rulesId: 'canon_me3', startingDistanceKm: 85, maxDuration: 120, environment: 'deep_space',
  sideA: { faction: 'alliance', name: 'Fifth', formation: 'line_abreast', counts: { alliance_dreadnought: 1 } },
  sideB: { faction: 'reaper', name: 'Vanguard', formation: 'line_abreast', counts: { reaper_capital: 1 } },
}));
const shooter = { ...sim.ships.find(s => s.side === 'A')!, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 } };
const target = { ...sim.ships.find(s => s.side === 'B')!, pos: { x: 0, y: 0, z: 20 }, vel: { x: 0, y: 0, z: 0 } };
const gun = shooter.weapons.find(w => w.def.id === 'alliance_dn_main')!.def;

describe('conventional fleet mass rounds', () => {
  it('gives a healthy crew a better opening shot while preserving range, sensors and crossing penalties', () => {
    const chance = (ship: ShipState, mark: ShipState, range = gun.range, speed = 0) => hitProbability(ship, mark, gun, range, speed);
    const far = chance(shooter, target);
    expect(far).toBeGreaterThan(.58);
    expect(far).toBeLessThan(.75);
    expect(chance(shooter, target, gun.range * .5)).toBeGreaterThan(far);
    const impaired = { ...shooter, subsystems: { ...shooter.subsystems, sensors: 0 } };
    expect(chance(impaired, target)).toBeCloseTo(far * .5);
    const approaching = { ...target, vel: { x: 0, y: 0, z: -1 } };
    const crossing = { ...target, vel: { x: 0, y: 1, z: 0 } };
    const ahead = chance(shooter, approaching, gun.range, 1);
    expect(ahead).toBeLessThan(far);
    expect(chance(shooter, crossing, gun.range, 1)).toBeLessThan(ahead);
    expect(apparentMotion(shooter, shooter, 0)).toBe(0);
    expect(apparentMotion(shooter, shooter, 1)).toBe(1);
  });

  it('keeps failed rolls beyond the nominal hit sphere without wild misses', () => {
    expect(fleetMassSolution(shooter, target, gun)).toBe(true);
    const offsets = [0, .5, 1].map(draw => massMissRadius(shooter, target, gun, draw));
    expect(offsets[0]).toBeGreaterThan(target.radiusKm);
    expect(offsets[2]).toBeLessThan(2 * target.radiusKm);
    expect(offsets[1] - offsets[0]).toBeLessThan(offsets[2] - offsets[1]);
  });

  it('preserves dispersion for superweapons, defensive mounts, small ships and crossovers', () => {
    const legacy = (ship: ShipState, other: ShipState, weapon = gun) => {
      expect(fleetMassSolution(ship, other, weapon)).toBe(false);
      expect(massMissRadius(ship, other, weapon, .5)).toBe(other.radiusKm * 3.1 + .05);
    };
    for (const id of ['apex_hyper_ma', 'klendagon_rift', 'cerberus_hades_spinal', 'valkyrie_nova']) {
      legacy(shooter, target, { ...gun, id });
    }
    legacy(shooter, target, { ...gun, antiSmall: true });
    legacy({ ...shooter, role: 'fighter' }, target);
    legacy(shooter, { ...target, role: 'frigate' });
    legacy(shooter, { ...target, faction: 'covenant' });
    legacy({ ...shooter, faction: 'unsc' }, target);
  });
});
