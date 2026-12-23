import { describe, expect, it } from 'vitest';
import { buildCustomBattle } from '@/scenarios';
import { normandyFlight } from '@/scenarios/normandy';
import { BattleSimulation } from '@/simulation/battle';
import { deploymentSummary } from '@/ui/screens/fleetSize';

describe('Normandy flight at Charon Relay', () => {
  it('loads the four Alliance generations and a complete Black Fleet group with the chosen seed', () => {
    const input = normandyFlight(52);
    expect(input.location).toBe('relay');
    expect(input.rosterMode).toBe('mass_effect');
    expect(deploymentSummary(input)).toEqual({ starting: 11, total: 11, later: 0, classes: 8 });
    const config = buildCustomBattle(input);
    expect(config.seed).toBe(52);
    expect(config.rules.id).toBe('prime_apex');
    expect(config.environment).toBe('relay');
    expect(config.worldState?.theatre_layout).toBe('three_dimensional');
    expect(config.fleets).toHaveLength(2);
    const [flight, interceptors] = config.fleets;
    expect(flight.faction).toBe('alliance');
    expect(flight.ships).toEqual([
      { classId: 'alliance_normandy_sr1', count: 1 },
      { classId: 'normandy_sr2', count: 1, names: ['SSV Normandy SR-2'] },
      { classId: 'normandy_sr3', count: 1, names: ['SSV Normandy SR-3'] },
      { classId: 'utah_sr4', count: 1, names: ['SSV Utah SR-4'] },
    ]);
    expect(interceptors.faction).toBe('cerberus');
    expect(interceptors.ships.map(g => [g.classId, g.count])).toEqual([
      ['cerberus_omaha', 1], ['cerberus_dreadnought', 1], ['cerberus_cruiser', 2], ['cerberus_frigate', 3],
    ]);
    expect(interceptors.position.z - flight.position.z).toBe(54);
  });

  it('restores a fresh roster after changes and lets both sides engage without scripted events', () => {
    const edited = normandyFlight(37);
    edited.sideA.counts.utah_sr4 = 0;
    edited.sideB.counts.cerberus_omaha = 0;
    const sim = new BattleSimulation(buildCustomBattle(normandyFlight(52)));
    expect(sim.ships).toHaveLength(11);
    sim.run();
    const sides = new Set(sim.events.filter(e => e.type === 'weapon_fired').map(e => sim.getShip(e.shipId)?.side));
    expect(sides).toEqual(new Set(['A', 'B']));
    expect(sim.events.some(e => e.type === 'ship_destroyed')).toBe(true);
  });
});
