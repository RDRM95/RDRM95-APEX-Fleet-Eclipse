import { describe, expect, it } from 'vitest';
import { v3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { combatCourse, newTraversal } from '@/simulation/combatCourse';

describe('destroyer crossing course', () => {
  it('eases out the formation pull continuously at short separation while retaining a crossing leg', () => {
    const sim = new BattleSimulation(buildCustomBattle({
      seed: 4, rulesId: 'canon_me3', environment: 'deep_space', startingDistanceKm: 60, maxDuration: 90,
      sideA: { faction: 'alliance', name: 'Screen', formation: 'line_abreast', counts: { alliance_cruiser: 1 } },
      sideB: { faction: 'reaper', name: 'Wing', formation: 'line_abreast', counts: { reaper_destroyer: 1 }, oculus: 0 },
    }));
    const ship = sim.ships.find(s => s.role === 'reaper_destroyer')!;
    const target = sim.ships.find(s => s.role === 'cruiser')!;
    target.pos = v3();
    const station = (gap: number, t = 0) => {
      ship.pos = v3(0,0,-gap);
      const goal = v3(8,0,-gap);
      combatCourse(ship,target,goal,newTraversal(ship,0),t,20,gap,0);
      expect(ship.pos).toEqual(v3(0,0,-gap));
      expect(goal.z).toBeGreaterThanOrEqual(-gap);
      return goal;
    };
    // At the beginning of the leg the independent crossing offset is zero.
    expect(station(12).x).toBe(8);
    expect(station(10).x).toBe(8);
    expect(station(9.999).x).toBeCloseTo(8, 2);
    expect(station(5).x).toBeCloseTo(4);
    expect(station(5,4).y).not.toBe(0);
    for (const role of ['dreadnought', 'carrier', 'reaper_capital'] as const) {
      target.role = role;
      expect(station(5).x).toBe(8);
      expect(station(5,4).y).not.toBe(0);
    }
  });
});
