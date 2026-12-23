import { describe, expect, it } from 'vitest';
import { addScaled, dot, normalize, sub, type Vec3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { witnessFlight, WITNESS_SEED } from '@/scenarios/witness';
import { BattleSimulation } from '@/simulation/battle';
import type { ShipState } from '@/simulation/types';

function offBow(observer: ShipState, target: Vec3): number {
  return Math.acos(dot(observer.heading, normalize(sub(target, observer.pos)))) * 180 / Math.PI;
}

describe('Rift patrol', () => {
  it('makes independent editable copies and accepts any seed', () => {
    const edited = witnessFlight(56);
    edited.sideB.counts.reaper_destroyer = 9;
    expect(buildCustomBattle(edited).seed).toBe(56);
    const fresh = witnessFlight(WITNESS_SEED);
    expect(fresh.sideB.counts.reaper_destroyer).toBe(5);
    expect(fresh.location).toBe('earth_orbit');
    expect(buildCustomBattle(fresh).fleets.every(f => !f.initialOrder || Object.keys(f.initialOrder).every(key => key === 'spacing'))).toBe(true);
  });

  it('keeps the prototype and its target in front of an ordinary carrier pilot through the first discharge', () => {
    const sim = new BattleSimulation(buildCustomBattle(witnessFlight(WITNESS_SEED)));
    const ship = sim.ships.find(s => s.classId === 'cerberus_klendagon')!;
    const target = sim.ships.find(s => s.classId === 'sovereign')!;
    const bore = ship.weapons.find(w => w.def.id === 'klendagon_rift')!.offset.z;
    const pilot = 'custom-a-cerberus_fighter-6';
    expect(sim.getShip(pilot)).toBeUndefined();
    for (let tick = 1; tick <= 300; ++tick) {
      sim.step();
      if (tick < 100 || tick > 180) continue;
      const observer = sim.getShip(pilot)!;
      expect(observer.command).toBeUndefined();
      expect(offBow(observer, ship.pos)).toBeLessThan(34);
      expect(offBow(observer, addScaled(ship.pos, ship.heading, bore))).toBeLessThan(21);
      expect(offBow(observer, target.pos)).toBeLessThan(12);
    }
    const observer = sim.getShip(pilot)!;
    expect(observer.alive).toBe(true);
    expect(observer.name).toContain('Golden Kestrel');
    expect(sim.getShip(observer.carrierId!)!.classId).toBe('cerberus_carrier');
    expect(sim.events).toContainEqual(expect.objectContaining({
      type: 'ship_destroyed', shipId: target.id, killerId: ship.id,
    }));
    expect(sim.finished).toBe(false);
    expect(sim.ships.some(s => s.classId === 'reaper_destroyer' && s.alive)).toBe(true);
  });
});
