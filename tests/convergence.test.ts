import { describe, expect, it } from 'vitest';
import { CONVERGENCE_SHIPS } from '@/data/convergence';
import { SHIP_CLASSES } from '@/data/ships';
import { buildScenario, getScenario } from '@/scenarios';
import { CONVERGENCE, CONVERGENCE_RULES, operationFleets } from '@/scenarios/convergence';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';

const schedule = [
  ['alliance', 0], ['turian', 0], ['reaper', 0], ['salarian', 6], ['asari', 13],
  ['quarian', 20], ['geth', 25], ['cerberus', 32], ['unsc', 40], ['sangheili', 48],
  ['starfleet', 56], ['reaper', 64], ['imperium', 72], ['galactic_empire', 80], ['super_earth', 88],
] as const;
const unique = ['alliance_titan', 'cerberus_omaha', 'destiny_ascension', 'harbinger'];

function launch(options: Record<string, string> = {}) {
  return buildScenario(CONVERGENCE, CONVERGENCE_RULES, 42, { theatre_layout: 'three_dimensional', ...options });
}

describe('Every Earth Answers', () => {
  it('stages thirteen commandable navies and two hostile waves above Earth', () => {
    expect(getScenario(CONVERGENCE)).toMatchObject({ auOnly: true, recommendedRules: [CONVERGENCE_RULES] });
    const config = launch();
    expect(config).toMatchObject({
      alternateHistory: true, environment: 'earth_orbit', perspectiveSide: 'A',
      worldState: { operation_size: 'vanguard', operation_view: 'cinematic', operation_threat: 'standard' },
    });
    const { fleets } = config;
    expect(fleets.map(f => [f.faction, f.arrivalTime])).toEqual(schedule);
    expect(new Set(fleets.map(f => f.id)).size).toBe(schedule.length);
    expect(fleets.filter(f => f.side === 'A')).toHaveLength(13);
    expect(fleets.some(f => f.position.y > 0)).toBe(true);
    expect(fleets.some(f => f.position.y < 0)).toBe(true);
    const roster = new Set<string>();
    for (const fleet of fleets) {
      const allied = fleet.faction !== 'reaper';
      expect(fleet.side).toBe(allied ? 'A' : 'B');
      expect(fleet.playerControlled).toBe(allied);
      expect(Math.hypot(fleet.heading.x, fleet.heading.y, fleet.heading.z)).toBeCloseTo(1);
      for (const group of fleet.ships) {
        expect(SHIP_CLASSES[group.classId].faction).toBe(fleet.faction);
        expect(Number.isInteger(group.count) && group.count > 0).toBe(true);
        roster.add(group.classId);
      }
    }
    for (const id of Object.keys(CONVERGENCE_SHIPS)) expect(roster.has(id), id).toBe(true);
  });

  it.each(['strict_lore', 'canon_me3'])('rejects the %s timeline before launching', rules => {
    expect(() => buildScenario(CONVERGENCE, rules, 42)).toThrow(/alternate universe/i);
  });

  it.each([['vanguard', 1], ['armada', 4], ['galaxy', 14]] as const)(
    '%s scales each wave, keeps flagships unique and strengthens only the Reapers in Last Stand', (size, factor) => {
      const standard = operationFleets(size);
      const lastStand = operationFleets(size, true);
      standard.forEach((fleet, i) => {
        if (fleet.side === 'A') expect(lastStand[i]).toEqual(fleet);
        else {
          const capitals = (groups: typeof fleet.ships) => groups.find(g => g.classId === 'reaper_capital')!.count;
          expect(capitals(lastStand[i].ships)).toBeGreaterThan(capitals(fleet.ships));
        }
      });
      for (const hard of [false, true]) {
        const preview = hard ? lastStand : standard;
        const { fleets } = launch({ operation_size: size, operation_threat: hard ? 'last_stand' : 'standard' });
        expect(fleets.map(f => f.ships)).toEqual(preview.map(f => f.ships));
        const groups = fleets.flatMap(f => f.ships);
        for (const id of unique) expect(groups.filter(g => g.classId === id).map(g => g.count)).toEqual([1]);
        const base = operationFleets('vanguard', hard);
        fleets.forEach((f, i) => {
          expect(f.ships).toEqual(base[i].ships.map(({ classId, count }) => ({
            classId, count: unique.includes(classId) ? 1 : count * factor,
          })));
        });
      }
    },
  );

  it('deploys every scheduled hull in live combat and accepts fleet and helm orders on the final arrival', () => {
    const config = launch();
    const sim = new BattleSimulation(config);
    expect([...sim.fleets.keys()]).toEqual(config.fleets.slice(0, 3).map(f => f.id));
    for (let i = 0; i < Math.ceil(88 / SIM_DT) + 2; i++) sim.step();
    expect(sim.finished).toBe(false);
    expect(sim.fleets.size).toBe(schedule.length);
    const arrivals = sim.events.filter(e => e.type === 'reinforcement_arrival');
    expect(arrivals).toHaveLength(schedule.length - 3);
    arrivals.forEach(({ t, fleetId, side }, i) => {
      const fleet = config.fleets[i + 3];
      expect([fleetId, side]).toEqual([fleet.id, fleet.side]);
      expect(Math.abs(t - schedule[i + 3][1])).toBeLessThanOrEqual(SIM_DT + 1e-6);
    });
    // Include casualties and exclude craft launched from hangars after deployment.
    for (const fleet of config.fleets) {
      const deployed = sim.ships.filter(s => s.fleetId === fleet.id && !s.carrierId);
      const expected = fleet.ships.flatMap(g => Array<string>(g.count).fill(g.classId));
      expect(deployed.map(s => s.classId).sort()).toEqual(expected.sort());
    }
    const relief = sim.ships.find(s => s.classId === 'se_bastion' && s.alive)!;
    sim.issueOrders(relief.fleetId, { order: 'hold_formation' });
    sim.orderShips([relief.id], { kind: 'helm', heading: { x: 0, y: 1, z: 0 }, throttle: 0.5 });
    sim.step();
    expect(sim.fleets.get(relief.fleetId)!.orders.order).toBe('hold_formation');
    expect(relief.command).toMatchObject({ kind: 'helm', heading: { x: 0, y: 1, z: 0 }, throttle: 0.5 });
  }, 120_000);
});
