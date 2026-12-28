import { describe, expect, it } from 'vitest';
import { buildScenario } from '@/scenarios';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { SimWorkerCore } from '@/simulation/simWorkerCore';
import { grounded, flightFloor, LIFTS, PIER } from '@/simulation/vancouver';

function battle(assault = 'mixed', guard = 'line') {
  return new BattleSimulation(buildScenario('vancouver', 'canon_me3', 42, { assault, guard }));
}

describe('Vancouver evacuation', () => {
  it.each([
    ['mixed', 7, 6], ['ground', 9, 0], ['air', 0, 12],
  ] as const)('deploys the %s formation and keeps aircraft clear of the skyline', (mode, walking, flying) => {
    const sim = battle(mode);
    const walkers = sim.ships.filter(grounded);
    expect(walkers).toHaveLength(walking);
    expect(sim.ships.filter(s => s.fleetId === 'van-sky')).toHaveLength(flying);
    const initial = walkers.map(s => s.pos.z);
    for (let tick = 0; tick < 2 / SIM_DT; tick++) sim.step();
    walkers.forEach((s,i) => {
      expect(s.pos.z).toBeLessThan(initial[i]);
      expect(s.pos.z).toBeGreaterThanOrEqual(initial[i] - 2 * s.maxSpeed - 1e-7);
      expect(s.pos.y).toBeCloseTo(s.lengthKm * .44);
      expect(s.travel).toBe(false);
    });
    for (const s of sim.ships) if (!grounded(s)) expect(s.pos.y).toBeGreaterThanOrEqual(flightFloor(s));
    expect(sim.events.filter(e => e.type === 'surface_impact')).toHaveLength(walking ? 1 : 0);
  });

  it('sends the same surface impacts through the worker as on the main thread', () => {
    const sim = battle();
    const core = new SimWorkerCore();
    core.handle({type:'start', config:structuredClone(sim.config)});
    const ticks = 6 / SIM_DT;
    const reply = core.handle({type:'advance', ticks});
    for (let i=0; i<ticks; i++) sim.step();
    const onMain = sim.events.filter(e => e.type === 'surface_impact');
    expect(onMain).toHaveLength(2);
    expect(reply?.snapshot.events.filter(e => e.type === 'surface_impact')).toEqual(onMain);
  });

  it('keeps the three departures in order and holds to the last one', () => {
    const sim = battle('mixed', 'relief');
    sim.run();
    expect(sim.result?.winner).toBe('A');
    expect(sim.time).toBeCloseTo(90);
    const clear = sim.events.filter(e => e.type === 'objective_completed' && e.text.startsWith('Vancouver flight'));
    expect(clear.map(e => Math.round(e.t))).toEqual(LIFTS);
  }, 15000);

  it('ends immediately if a walker crosses the harbour gate', () => {
    const sim = battle('ground');
    sim.ships.find(grounded)!.pos.z = PIER;
    sim.step();
    expect(sim.result?.winner).toBe('B');
    expect(sim.result?.reason).toContain('overrun');
  });

  it('only offers Omaha on alternate timelines, preserving the escort count', () => {
    const escort = (rules: string) => new BattleSimulation(buildScenario('vancouver', rules, 42, {flagship:'omaha'}))
      .ships.filter(s => s.side === 'A');
    const au = escort('prime_apex');
    expect(au).toHaveLength(32);
    expect(au.filter(s=>s.classId==='alliance_omaha')).toHaveLength(1);
    for (const rules of ['strict_lore', 'canon_me3'])
      expect(escort(rules).some(s=>s.classId==='alliance_omaha')).toBe(false);
  });

  it('leaves Earth orbit in space without harbour events', () => {
    const sim = new BattleSimulation(buildScenario('battle_of_earth', 'canon_me3', 42));
    expect(sim.config.worldState?.surface_site).toBeUndefined();
    expect(sim.ships.some(grounded)).toBe(false);
    for (let i=0; i<2/SIM_DT; i++) sim.step();
    expect(sim.events.some(e=>e.type==='surface_impact')).toBe(false);
  });
});
