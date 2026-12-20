import { describe, it, expect } from 'vitest';
import { BattleSimulation } from '@/simulation/battle';
import { buildCustomBattle } from '@/scenarios';

// The reference describes a ship fighting back. Both forces keep their normal
// steering, fire, damage, heat and target choices throughout these encounters.
function duel(dreadnoughts: number, seed: number) {
  const sim = new BattleSimulation(buildCustomBattle({
    seed, rulesId: 'strict_lore', environment: 'deep_space', startingDistanceKm: 60, maxDuration: 420,
    sideA: { faction: 'alliance', name: 'Line', formation: 'line_abreast', counts: { alliance_dreadnought: dreadnoughts } },
    sideB: { faction: 'reaper', name: 'Sovereign', formation: 'strike_wedge', counts: { reaper_capital: 1 }, oculus: 0 },
  }));
  const capital = sim.ships.find(s => s.classId === 'reaper_capital')!;
  let breached = false;
  while (!sim.finished && sim.time < 420) {
    sim.step();
    if (capital.barriers === 0) breached = true;
  }
  return { breached, destroyed: !capital.alive };
}

describe('Strict Lore against a manoeuvring Sovereign', () => {
  it('holds two, comes under strain from three and usually falls to four', () => {
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
    const pairs = seeds.map(s => duel(2, s));
    const triples = seeds.map(s => duel(3, s));
    const groups = seeds.map(s => duel(4, s));
    expect(pairs.every(r => !r.breached && !r.destroyed)).toBe(true);
    expect(triples.filter(r => r.breached).length).toBeGreaterThanOrEqual(6);
    expect(triples.filter(r => r.destroyed).length).toBeLessThan(4);
    expect(groups.filter(r => r.destroyed).length).toBeGreaterThanOrEqual(6);
  });
});
