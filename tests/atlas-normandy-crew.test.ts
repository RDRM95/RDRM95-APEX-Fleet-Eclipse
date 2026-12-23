import { expect, it } from 'vitest';
import { buildCustomBattle } from '@/scenarios';
import { normandyFlight } from '@/scenarios/normandy';
import { BattleSimulation } from '@/simulation/battle';
import { SimMirror, SnapshotEncoder } from '@/simulation/snapshot';

it('commissions the first SR-2 once, then ordinary Alliance sisters in all later groups and on the worker mirror', () => {
  const input = normandyFlight(61);
  input.sideA.counts = { normandy_sr2: 2 };
  input.sideA.arrivalTime = 0.5;
  input.extraA = [{ ...input.sideA, arrivalTime: 0 }];
  input.sideB = { ...input.sideA, name: 'Opposition', arrivalTime: 0.25 };
  const config = buildCustomBattle(input);
  // Leave hostiles at deployment to avoid an early end and exercise a repeated name template.
  config.fleets.push({ ...config.fleets[1], id: 'screen', arrivalTime: 0, ships: [{ classId: 'alliance_frigate', count: 1 }] });
  const sim = new BattleSimulation(config), encoder = new SnapshotEncoder(sim), mirror = new SimMirror(config);
  mirror.apply(structuredClone(encoder.encode()));
  for (let i = 0; i < 12; ++i) sim.step();
  mirror.apply(structuredClone(encoder.encode()));
  for (const roster of [sim.ships, mirror.ships]) {
    const flight = roster.filter(s => s.classId === 'normandy_sr2');
    expect(flight).toHaveLength(6);
    expect(flight.filter(s => s.isNormandy)).toEqual([flight[0]]);
    expect(flight[0]).toMatchObject({ name: 'SSV Normandy SR-2', fleetId: 'custom-a2' });
    expect(new Set(flight.map(s => s.name)).size).toBe(6);
    for (const ship of flight.slice(1)) {
      expect(ship.name).toMatch(/^SSV .+ SR-2$/);
      expect(ship.name).not.toContain('Normandy');
      expect(ship.isNormandy).toBe(false);
    }
  }
});
