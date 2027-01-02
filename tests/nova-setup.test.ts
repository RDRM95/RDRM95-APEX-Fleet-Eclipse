import { describe, expect, it } from 'vitest';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { NOVA_RADIUS } from '@/simulation/nova';
import { novaPreset } from '@/ui/screens/custom';
import { deploymentSummary } from '@/ui/screens/fleetSize';

describe('NOVA in Fleet Builder', () => {
  it('keeps the one-use ability separate from the 35 deployed ships', () => {
    const setup = novaPreset(42);
    expect(setup).toMatchObject({ seed: 42, rosterMode: 'multiverse', rulesId: 'multiverse_crossover',
      environment: 'deep_space', ftlApproach: 'off', sideA: { faction: 'unsc', novaBomb: true } });
    const copy = JSON.parse(JSON.stringify(setup));
    const config = buildCustomBattle(copy);
    expect(config.fleets.filter(f => f.novaBomb).map(f => f.id)).toEqual(['custom-a']);
    expect(deploymentSummary(setup)).toMatchObject({ starting: 35, total: 35, later: 0 });
    delete setup.sideA.novaBomb;
    expect(buildCustomBattle(setup).fleets.some(f => 'novaBomb' in f)).toBe(false);
    expect(deploymentSummary(setup)).toEqual(deploymentSummary(copy));
    expect(novaPreset(43).sideA.novaBomb).toBe(true);
  });

  it('keeps both flanks and the UNSC outside the initial vanguard pulse', () => {
    const sim = new BattleSimulation(buildCustomBattle(novaPreset(42)));
    const centre = sim.ships.find(s => s.role === 'reaper_capital')!.pos;
    const inPulse = sim.ships.filter(({ pos }) =>
      Math.hypot(pos.x - centre.x, pos.y - centre.y, pos.z - centre.z) <= NOVA_RADIUS);
    expect(inPulse.filter(s => s.role === 'reaper_capital')).toHaveLength(3);
    expect(inPulse.some(s => s.role === 'reaper_destroyer')).toBe(true);
    expect(inPulse.every(s => s.fleetId === 'custom-b')).toBe(true);
    expect(sim.ships.filter(s => s.side === 'B' && s.fleetId !== 'custom-b')).toHaveLength(8);
  });

  it('allows opt-in UNSC allies, excluding opponents, stale flags and wrong factions', () => {
    const setup = novaPreset(99);
    setup.extraA = [{ ...setup.sideA, arrivalTime: 10 }];
    setup.extraB = [{ ...setup.sideA }];
    setup.sideA = { ...setup.sideB, novaBomb: true };
    expect(buildCustomBattle(setup).fleets.filter(f => f.novaBomb).map(f => f.id)).toEqual(['custom-a2']);
    for (const rulesId of ['strict_lore', 'canon_me3']) {
      expect(() => buildCustomBattle({ ...setup, rulesId })).toThrow(/Crossover fleets/);
    }
  });
});
