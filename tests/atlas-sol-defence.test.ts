import { describe, expect, it } from 'vitest';
import { buildApexOperation } from '@/scenarios/apexCampaign';
import { SECOND_EARTH, SOL_BREACH_SECONDS, SOL_OBJECTIVE } from '@/simulation/apexObjectives';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { SimWorkerCore } from '@/simulation/simWorkerCore';
import { SimMirror, SnapshotEncoder } from '@/simulation/snapshot';
import type { BattleConfig } from '@/simulation/types';

/** Keep the actual operation and its reserve timetable, shortening the delay
 * and reducing the fleets to isolate the two independent defeat conditions. */
function battle(): BattleConfig {
  const config = buildApexOperation('second-earth', 95, .01);
  const classes: Record<string, string[]> = {
    sol: ['alliance_orbital_station', 'alliance_dreadnought', 'alliance_frigate'],
    'black-fleet': ['cerberus_frigate'], vanguard: ['reaper_capital'], harbinger: ['harbinger'],
  };
  for (const fleet of config.fleets) {
    fleet.ships = classes[fleet.id].map(classId => ({ classId, count: 1 }));
    if (fleet.arrivalTime) fleet.arrivalTime = fleet.side === 'B' ? 9 : 2;
    fleet.initialOrder = { order: 'hold_formation', fightersDeployed: false };
    fleet.position.z = fleet.side === 'A' ? -190 : 190;
  }
  return { ...config, maxDuration: 40, ftlApproach: 'off' };
}

function until(sim: BattleSimulation, seconds: number) {
  while (sim.tick < Math.round(seconds / SIM_DT) && !sim.finished) sim.step();
}

describe('the Second Defence of Earth', () => {
  it('accounts for both historical reserve waves before they arrive', () => {
    const config = buildApexOperation('second-earth', 95);
    expect(config.scenarioId).toBe(SECOND_EARTH);
    expect(config.objective).toBe(SOL_OBJECTIVE);
    expect(config.fleets.map(f => f.ships.reduce((sum, g) => sum + g.count, 0))).toEqual([5694, 1601, 3551, 1505]);
    const sim = new BattleSimulation(battle());
    expect(sim.solDefence).toMatchObject({ line: 1, fleet: 1, reapers: 1, alliedReserves: 1, reaperReserves: 1 });
    for (const ship of sim.ships) if (ship.side === 'A') ship.hull *= .05;
    until(sim, 8);
    expect(sim.solDefence).toMatchObject({ alliedReserves: 0, reaperReserves: 1, breachSeconds: 0, harbingerCommitted: false });
    until(sim, 12);
    expect(sim.solDefence).toMatchObject({ reaperReserves: 0, harbingerCommitted: true });
    expect(sim.solDefence!.breachSeconds).toBeCloseTo(3, 0);
    expect(sim.events.filter(e => e.type === 'comms' && e.text.includes('last reserve'))).toHaveLength(1);
  });

  it('requires simultaneous, sustained disablement rather than a momentary barrier outage', () => {
    const sim = new BattleSimulation(battle());
    until(sim, 10);
    const line = sim.ships.find(s => s.classId === 'alliance_orbital_station')!;
    for (const ship of sim.ships) ship.barriers = 0;
    until(sim, 11);
    expect(sim.solDefence).toMatchObject({ line: 1, fleet: 1 });
    for (const ship of sim.ships) ship.hull *= .12;
    until(sim, 25);
    expect(sim.solDefence!.breachSeconds).toBeCloseTo(14, 0);
    expect(sim.finished).toBe(false);
    // A surviving operational station can deny the breach even without the fleet.
    line.hull = line.maxHull;
    until(sim, 26);
    expect(sim.solDefence!.breachSeconds).toBe(0);
    const result = sim.run();
    expect(result.winner).toBe('A');
    expect(result.reason).toContain('out of time');
    expect(result.solDefence!.fleet).toBeLessThan(.3);
  });

  it('can break Sol with every ship still alive and report a pyrrhic victory', () => {
    const sim = new BattleSimulation(battle());
    until(sim, 10);
    for (const ship of sim.ships) { ship.hull *= .36; ship.subsystems.weapons = .25; }
    const result = sim.run();
    expect(result.winner).toBe('B');
    expect(result.duration).toBeCloseTo(10 + SOL_BREACH_SECONDS + SIM_DT);
    expect(result.solDefence?.breachSeconds).toBe(SOL_BREACH_SECONDS);
    expect(result.reason).toContain('pyrrhic');
    expect(sim.ships.every(s => s.alive)).toBe(true);
  });

  it('delivers the same strength, commitment and result through sparse worker snapshots', () => {
    const config = battle();
    const direct = new BattleSimulation(config), mirror = new SimMirror(config);
    mirror.apply(new SnapshotEncoder(direct).encode());
    const worker = new SimWorkerCore();
    worker.handle({ type: 'start', config: structuredClone(config) });
    for (const at of [1, 3, 12, 40]) {
      until(direct, at);
      const reply = worker.handle({ type: 'advance', ticks: direct.tick - mirror.tick })!;
      mirror.apply(structuredClone(reply.snapshot));
      expect(mirror.solDefence).toEqual(direct.solDefence);
    }
    expect(mirror.finished).toBe(true);
    expect(mirror.result).toEqual(direct.result);
    expect(mirror.result?.solDefence?.harbingerCommitted).toBe(true);
  });
});
