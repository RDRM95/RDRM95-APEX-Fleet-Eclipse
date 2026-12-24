import { describe, expect, it } from 'vitest';
import { distance } from '@/core/vec3';
import { buildCustomBattle, type CustomBattleInput, type CustomFleetInput } from '@/scenarios';
import { BattleSimulation, SILENCE_ENDS_BATTLE } from '@/simulation/battle';
import { BATTLESPACE_SCALE as S } from '@/simulation/constants';
import type { BattleConfig } from '@/simulation/types';

const wing = (counts: Record<string, number>, faction: CustomFleetInput['faction'] = 'alliance', arrivalTime = 0): CustomFleetInput =>
  ({ name: faction, faction, formation: 'line_abreast', counts, arrivalTime, oculus: 0 });
const line = { alliance_cruiser: 6, alliance_frigate: 8 }, raiders = { alliance_frigate: 10 };
const setup = (options: Partial<CustomBattleInput> = {}, world: Record<string, string> = {}): BattleConfig => {
  const config = buildCustomBattle({ sideA: wing({ alliance_dreadnought: 2, ...line }), sideB: wing({ turian_dreadnought: 2, turian_cruiser: 6, turian_frigate: 8 }, 'turian'),
    extraA: [wing(raiders), wing(line)], extraB: [wing({ turian_frigate: 10 }, 'turian'), wing({ turian_cruiser: 6, turian_frigate: 8 }, 'turian')],
    rulesId: 'multiverse_crossover', environment: 'deep_space', startingDistanceKm: 90, theatreLayout: 'three_dimensional', ftlApproach: 'off',
    seed: 52, ...options });
  config.worldState = { ...config.worldState, ...world };
  return config;
};
const run = (sim: BattleSimulation, seconds: number) => { while (!sim.finished && sim.time < seconds) sim.step(); };
const moves = (sim: BattleSimulation, side: 'A' | 'B') => sim.commanders.find(c => c.side === side)?.log ?? [];

describe('Side commanders', () => {
  it('gives each side one, and a battle can ask for the enemy alone or for none', () => {
    expect(new BattleSimulation(setup()).commanders.map(c => c.side).sort()).toEqual(['A', 'B']);
    expect(new BattleSimulation(setup({}, { command: 'enemy' })).commanders.map(c => c.side)).toEqual(['B']);
    expect(new BattleSimulation(setup({}, { command: 'none' })).commanders).toEqual([]);
    // One fleet a side leaves nothing to arrange.
    expect(new BattleSimulation(setup({ extraA: [], extraB: [] })).commanders).toEqual([]);
  });
  it('holds a line, sends a fleet round a flank, keeps a reserve and commits it, the same way every time', () => {
    const a = new BattleSimulation(setup()), b = new BattleSimulation(setup());
    run(a, 110); run(b, 110);
    for (const side of ['A', 'B'] as const) {
      const log = moves(a, side);
      expect(log).toEqual(moves(b, side));
      const kinds = log.map(m => m.kind);
      expect(kinds, side).toContain('reserve');
      expect(kinds, side).toContain('commit');
      // A reserve is never left out of the battle.
      const held = log.find(m => m.kind === 'reserve')!, sent = log.find(m => m.kind === 'commit')!;
      expect(sent.fleetId).toBe(held.fleetId);
      expect(sent.t - held.t).toBeLessThanOrEqual(72);
      expect(a.fleets.get(held.fleetId)!.orders.order).toBe('attack');
      if (kinds.includes('flank')) expect(kinds.indexOf('turn_in')).toBeGreaterThan(kinds.indexOf('flank'));
    }
    expect(a.events.filter(e => e.type === 'manoeuvre').length).toBe(moves(a, 'A').length + moves(a, 'B').length);
  }, 120000);
  it('hands a fleet to the player at the first order and never takes it back', () => {
    const sim = new BattleSimulation(setup());
    run(sim, 6);
    const held = moves(sim, 'A').find(m => m.kind === 'reserve')!;
    expect(sim.fleets.get(held.fleetId)!.orders.order).toBe('defend_position');
    // Fire settings are not taking command.
    sim.issueOrders(held.fleetId, { focusFire: true });
    run(sim, 10);
    expect(sim.fleets.get(held.fleetId)!.orders.order).toBe('defend_position');
    sim.issueOrders(held.fleetId, { order: 'hold_formation' });
    const before = moves(sim, 'A').filter(m => m.fleetId === held.fleetId).length;
    run(sim, 120);
    expect(sim.fleets.get(held.fleetId)!.orders.order).toBe('hold_formation');
    expect(moves(sim, 'A').filter(m => m.fleetId === held.fleetId)).toHaveLength(before);
  }, 120000);
  it('brings an enemy wave in at gun range of the fight and leaves the player\'s wave where the plan put it', () => {
    const late = setup({ extraA: [wing(raiders), wing(line, 'alliance', 30)],
      extraB: [wing({ turian_frigate: 10 }, 'turian'), wing({ turian_cruiser: 6, turian_frigate: 8 }, 'turian', 30)] });
    const planned = Object.fromEntries(late.fleets.map(f => [f.id, f.position]));
    const sim = new BattleSimulation(late);
    run(sim, 31);
    const arrived = (side: 'A' | 'B') => [...sim.fleets.values()].find(f => f.spec.side === side && f.spec.arrivalTime === 30)!;
    const ours = arrived('A'), theirs = arrived('B');
    expect(ours.spec.position).toEqual(planned[ours.spec.id]);
    expect(theirs.spec.position).not.toEqual(planned[theirs.spec.id]);
    expect(moves(sim, 'B').some(m => m.kind === 'arrival' && m.fleetId === theirs.spec.id)).toBe(true);
    const foes = sim.ships.filter(s => s.side === 'A' && s.alive && s.role !== 'fighter');
    const nearest = Math.min(...foes.map(s => distance(s.pos, { x: theirs.spec.position.x * S, y: theirs.spec.position.y * S, z: theirs.spec.position.z * S })));
    // Close enough to fight on arrival, not dropped on top of a hull.
    expect(nearest).toBeLessThan(45 * S * 2.5);
    expect(nearest).toBeGreaterThan(2 * S);
    // Its own officers call it. The commander itself says nothing.
    expect(sim.events.some(e => e.type === 'comms' && e.side === 'A' && /Jump signatures|reinforcing/.test(e.text))).toBe(true);
  }, 120000);
});

describe('Battle clock', () => {
  const quiet = (world: Record<string, string>) => {
    const config = setup({ extraA: [], extraB: [], startingDistanceKm: 900, maxDuration: 60 }, world);
    for (const f of config.fleets) f.initialOrder = { ...f.initialOrder, order: 'hold_formation', ftl: false };
    return new BattleSimulation(config);
  };
  it('ends a battle on its time limit when it has one', () => {
    const sim = quiet({});
    run(sim, 90);
    expect(sim.finished).toBe(true);
    expect(sim.time).toBeLessThan(61);
    expect(sim.result!.reason).toMatch(/^Time limit/);
  });
  it('runs on past it with no limit, and ends only after four minutes without a shot', () => {
    const sim = quiet({ timeLimit: 'none' });
    run(sim, SILENCE_ENDS_BATTLE - 1);
    expect(sim.finished).toBe(false);
    run(sim, SILENCE_ENDS_BATTLE + 5);
    expect(sim.finished).toBe(true);
    expect(sim.result!.reason).toMatch(/^No shot fired for four minutes/);
  }, 120000);
});
