import { describe, expect, it } from 'vitest';
import { buildCustomBattle } from '@/scenarios';
import { withOculus } from '@/scenarios/oculus';
import { BattleSimulation } from '@/simulation/battle';
import { battleSizes, deploymentSummary, fleetPreset, fourFleetPreset, type FleetSetup } from '@/ui/screens/fleetSize';

const custom: FleetSetup = {
  seed: 1729, environment: 'deep_space', location: 'dark_space', theatreLayout: 'three_dimensional',
  rulesId: 'multiverse_crossover', rosterMode: 'multiverse', startingDistanceKm: 76, maxDuration: 600,
  sideA: { name: 'Carrier group', faction: 'alliance', formation: 'defensive_screen', counts: { alliance_carrier: 3 } },
  sideB: { name: 'Harvesters', faction: 'reaper', formation: 'strike_wedge', counts: { reaper_capital: 2 }, oculus: 24 },
  extraA: [{ name: 'Reserves', faction: 'alliance', formation: 'line_abreast', counts: { alliance_cruiser: 7 }, arrivalTime: 18 }],
  extraB: [{ name: 'Wing', faction: 'reaper', formation: 'strike_wedge', counts: { reaper_capital: 1 } }],
  reinforcementTime: 30, reinforcementCounts: { reaper_destroyer: 9 }, reinforcementFaction: 'reaper',
};

describe('Fleet builder deployment sizes', () => {
  it.each(battleSizes)('deploys exactly %i real ships on each side immediately', (size) => {
    const input = fleetPreset(custom, size);
    expect(input).toMatchObject({ location: 'dark_space', seed: 1729, startingDistanceKm: 76, rulesId: 'strict_lore' });
    expect(deploymentSummary(input)).toEqual({ starting: 2 * size, later: 0, total: 2 * size, classes: 5 });
    const cfg = withOculus(buildCustomBattle(input), 'swarm');
    expect(cfg.rules).toMatchObject({ id: 'strict_lore', strictLore: true });
    expect(cfg.fleets).toHaveLength(2);
    const sim = new BattleSimulation(cfg);
    for (const side of ['A', 'B']) expect(sim.ships.filter(s => s.alive && s.side === side)).toHaveLength(size);
    expect(new Set(sim.ships.map(s => s.id)).size).toBe(2 * size);
    expect(sim.ships.filter(s => s.classId === 'reaper_destroyer').length).toBeGreaterThan(0.9 * size);
    expect(sim.ships.every(s => !s.hangar?.remaining)).toBe(true);
    sim.step();
    expect(sim.ships).toHaveLength(2 * size);
  });
  it.each(battleSizes)('offers the same %i per side in balanced Canon ME3', (size) => {
    const balanced = fleetPreset(custom, size, 'canon_me3');
    const strict = fleetPreset(custom, size);
    expect(balanced).toEqual({ ...strict, rulesId: 'canon_me3' });
    const cfg = withOculus(buildCustomBattle(balanced), 'swarm');
    expect(cfg.rules.id).toBe('canon_me3');
    expect(cfg.rules.strictLore).toBeFalsy();
    const sim = new BattleSimulation(cfg);
    for (const side of ['A', 'B']) expect(sim.ships.filter(s => s.alive && s.side === side)).toHaveLength(size);
  });

  it('opens the four APEX groups at once, including 5,000 deployed fighters', () => {
    const setup = fourFleetPreset();
    expect(deploymentSummary(setup)).toEqual({ starting: 12351, later: 0, total: 12351, classes: 10 });
    const config = buildCustomBattle(setup);
    expect(config.rules.id).toBe('prime_apex');
    expect(setup).toMatchObject({ seed: 42, environment: 'deep_space', theatreLayout: 'three_dimensional', startingDistanceKm: 24 });
    const totals = Object.fromEntries(config.fleets.map(f => [f.id, f.ships.reduce((n, ship) => n + ship.count, 0)]));
    expect(totals).toEqual({ 'custom-a': 5694, 'custom-a2': 3551, 'custom-b': 1601, 'custom-b2': 1505 });
    expect(config.fleets.every(f => !f.arrivalTime)).toBe(true);
    expect(setup.sideA.counts.alliance_fighter).toBe(3000);
    expect(setup.extraA![0].counts.cerberus_fighter).toBe(2000);
  });

  it('keeps edits local to one copy of the four-fleet setup', () => {
    const setup = fourFleetPreset();
    setup.sideA.counts.alliance_fighter = 0;
    setup.extraA![0].counts.cerberus_fighter = 0;
    setup.extraB![0].arrivalTime = 45;
    expect(deploymentSummary(setup)).toMatchObject({ starting: 5846, later: 1505, total: 7351 });
    expect(deploymentSummary(fourFleetPreset())).toMatchObject({ starting: 12351, later: 0 });
  });

  it('counts a named design in every active fleet and scheduled wave without duplicating its class', () => {
    const setup = fourFleetPreset();
    setup.sideB.counts = { sovereign: 4 };
    setup.extraB![0].counts = { sovereign: 3 };
    setup.extraB![0].arrivalTime = 10;
    setup.reinforcementCounts = { sovereign: 2 };
    setup.reinforcementTime = 30;
    expect(deploymentSummary(setup)).toEqual({ starting: 9249, later: 5, total: 9254, classes: 9 });
    setup.reinforcementTime = 0;
    expect(deploymentSummary(setup)).toEqual({ starting: 9249, later: 3, total: 9252, classes: 9 });
  });

  it('distinguishes hulls and classes, counts extra fleets once, and skips disabled waves', () => {
    expect(deploymentSummary(custom)).toEqual({ starting: 6, later: 16, total: 22, classes: 4 });
    expect(deploymentSummary({ ...custom, reinforcementTime: 0 })).toEqual({ starting: 6, later: 7, total: 13, classes: 3 });
    const editable = fleetPreset(custom, 128);
    editable.sideA.counts.alliance_frigate += 8193;
    expect(deploymentSummary(editable).total).toBe(8449);
    expect(custom.sideA.counts).toEqual({ alliance_carrier: 3 });
  });
});
