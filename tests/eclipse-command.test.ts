import { describe, expect, it } from 'vitest';
import { distance } from '@/core/vec3';
import { buildCustomBattle, type CustomBattleInput, type CustomFleetInput } from '@/scenarios';
import { BattleSimulation, SILENCE_ENDS_BATTLE, SIM_DT } from '@/simulation/battle';
import { BATTLESPACE_SCALE as S } from '@/simulation/constants';
import { DOCTRINES, TEMPERAMENTS, temperamentOf } from '@/simulation/command';
import { RemoteBattle } from '@/simulation/remoteBattle';
import { SimWorkerCore, transferables, type FromWorker } from '@/simulation/simWorkerCore';
import type { BattleConfig } from '@/simulation/types';
import { commandBadge } from '@/ui/screens/commandStrip';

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

describe('Commander temperaments', () => {
  const turian = { turian_cruiser: 6, turian_frigate: 8 }, pickets = { turian_frigate: 12 };
  const field = (temperament?: string): BattleSimulation => new BattleSimulation(setup({
    extraA: [wing({ alliance_frigate: 12 }), wing(line), wing(line, 'alliance', 45)],
    extraB: [wing(pickets, 'turian'), wing(pickets, 'turian'), wing(turian, 'turian'), wing(turian, 'turian', 45)],
  }, temperament ? { commanderB: temperament } : {}));
  const count = (sim: BattleSimulation, kind: string) => moves(sim, 'B').filter(m => m.kind === kind).length;

  it('takes a faction’s own unless the battle names one', () => {
    expect(temperamentOf('reaper')).toBe('relentless');
    expect(temperamentOf('asari')).toBe('guarded');
    expect(temperamentOf('salarian')).toBe('cunning');
    expect(temperamentOf('covenant')).toBe('bold');
    expect(temperamentOf('turian')).toBe('methodical');
    expect(temperamentOf('a faction nobody listed')).toBe('methodical');
    expect(temperamentOf('turian', 'bold')).toBe('bold');
    expect(temperamentOf('turian', 'not a temperament')).toBe('methodical');
    expect(field().commanders.find(c => c.side === 'B')!.temperament).toBe('methodical');
    expect(field('cunning').commanders.find(c => c.side === 'B')!.temperament).toBe('cunning');
    // Each is a different way of fighting, not a renamed copy.
    expect(new Set(TEMPERAMENTS.map(t => JSON.stringify(DOCTRINES[t]))).size).toBe(TEMPERAMENTS.length);
  });
  it('fights the same battle five different ways', () => {
    const fought = Object.fromEntries(TEMPERAMENTS.map(t => { const sim = field(t); run(sim, 95); return [t, sim]; }));
    const plan = (t: string) => moves(fought[t], 'B').map(m => `${m.t} ${m.kind} ${m.fleetId}`).join(',');
    expect(new Set(TEMPERAMENTS.map(plan)).size).toBe(TEMPERAMENTS.length);
    // Relentless: no manoeuvre, no retreat, and a second line sent in early.
    expect(count(fought.relentless, 'flank')).toBe(0);
    expect(count(fought.relentless, 'regroup')).toBe(0);
    const early = moves(fought.relentless, 'B').find(m => m.kind === 'commit')!, usual = moves(fought.methodical, 'B').find(m => m.kind === 'commit')!;
    expect(early.t).toBeLessThan(usual.t);
    // Bold: both wings, nothing held back, nobody falls back.
    expect(count(fought.bold, 'flank')).toBe(2);
    expect(count(fought.bold, 'reserve')).toBe(0);
    expect(count(fought.bold, 'regroup')).toBe(0);
    // Cunning: both wings and a reserve behind them.
    expect(count(fought.cunning, 'flank')).toBe(2);
    expect(count(fought.cunning, 'reserve')).toBe(1);
    // Guarded: it will not detach a flank at even odds, and it pulls a hurt fleet out sooner.
    expect(count(fought.guarded, 'flank')).toBe(0);
    expect(count(fought.guarded, 'reserve')).toBe(1);
    expect(moves(fought.guarded, 'B').find(m => m.kind === 'regroup')!.t).toBeLessThan(moves(fought.methodical, 'B').find(m => m.kind === 'regroup')!.t);
    expect(count(fought.methodical, 'flank')).toBe(1);
  }, 400000);
  it('marches a flank out wide and round the end of the line, not across the guns', () => {
    const sim = field('methodical');
    run(sim, 4);
    const sent = moves(sim, 'B').find(m => m.kind === 'flank')!;
    const hulls = () => sim.ships.filter(s => s.fleetId === sent.fleetId && s.alive && s.role !== 'fighter');
    const began = hulls().length;
    expect(sim.fleets.get(sent.fleetId)!.marching).toBe(true);
    while (!sim.finished && sim.time < 60 && !moves(sim, 'B').some(m => m.kind === 'turn_in')) sim.step();
    expect(moves(sim, 'B').find(m => m.kind === 'turn_in')!.fleetId).toBe(sent.fleetId);
    // It arrives whole, and well inside the time a march at its own speed would take.
    expect(hulls().length).toBe(began);
    expect(sim.time).toBeLessThan(40);
    // Off the end of the enemy's line and level with it: further to the side of him than in front of him.
    const centre = (list: { pos: { x: number; z: number } }[]) => ({ x: list.reduce((n, s) => n + s.pos.x, 0) / list.length, z: list.reduce((n, s) => n + s.pos.z, 0) / list.length });
    const mine = centre(hulls()), his = centre(sim.ships.filter(s => s.side === 'A' && s.alive && s.role !== 'fighter'));
    expect(Math.abs(mine.x - his.x)).toBeGreaterThan(Math.abs(mine.z - his.z) * 2);
    // The march is the commander's. An order from the player ends it.
    expect(sim.fleets.get(sent.fleetId)!.orders.order).toBe('attack');
  }, 240000);
});

describe('Who commands a fleet', () => {
  const who = (sim: BattleSimulation, side: 'A' | 'B') => [...sim.fleets.values()].filter(f => f.spec.side === side).map(f => f.commandedBy);
  it('is written on each fleet, with what the commander has it doing', () => {
    const sim = new BattleSimulation(setup());
    run(sim, 6);
    expect(who(sim, 'A')).toEqual(['command', 'command', 'command']);
    expect(who(sim, 'B')).toEqual(['command', 'command', 'command']);
    const tasks = [...sim.fleets.values()].filter(f => f.spec.side === 'A').map(f => f.commandTask);
    expect(tasks).toContain('line');
    expect(tasks).toContain('reserve');
    const held = moves(sim, 'A').find(m => m.kind === 'reserve')!;
    expect(sim.fleets.get(held.fleetId)!.commandTask).toBe('reserve');
    expect(commandBadge(sim.fleets.get(held.fleetId)!)).toMatchObject({ by: 'command', label: 'Command · Reserve' });
    // A battle with no commanders marks nothing, and so shows no badge.
    const plain = new BattleSimulation(setup({}, { command: 'none' }));
    run(plain, 6);
    expect(who(plain, 'A')).toEqual([undefined, undefined, undefined]);
    expect(commandBadge([...plain.fleets.values()][0])).toBeUndefined();
  });
  it('changes to the player the moment a fleet is ordered or taken', () => {
    const sim = new BattleSimulation(setup());
    run(sim, 6);
    const [first, second] = [...sim.fleets.values()].filter(f => f.spec.side === 'A');
    sim.issueOrders(first.spec.id, { order: 'hold_formation' });
    expect(first.commandedBy).toBe('player');
    expect(commandBadge(first)).toMatchObject({ by: 'player', label: 'Yours' });
    // Taking a fleet changes who has it and nothing else.
    const order = second.orders.order, position = second.orders.position;
    sim.assignFleet(second.spec.id, 'player');
    expect(second.commandedBy).toBe('player');
    expect(second.commandTask).toBeUndefined();
    expect(second.orders.order).toBe(order);
    expect(second.orders.position).toEqual(position);
    const before = moves(sim, 'A').filter(m => m.fleetId === second.spec.id).length;
    run(sim, 60);
    expect(second.commandedBy).toBe('player');
    expect(moves(sim, 'A').filter(m => m.fleetId === second.spec.id)).toHaveLength(before);
  }, 120000);
  it('goes back to the commander when the player hands the fleet back', () => {
    const sim = new BattleSimulation(setup());
    run(sim, 6);
    const held = moves(sim, 'A').find(m => m.kind === 'reserve')!, fleet = sim.fleets.get(held.fleetId)!;
    sim.issueOrders(fleet.spec.id, { order: 'hold_formation' });
    run(sim, 20);
    expect(fleet.orders.order).toBe('hold_formation');
    sim.assignFleet(fleet.spec.id, 'command');
    expect(fleet.commandedBy).toBe('command');
    expect(fleet.orders.order).toBe('attack');
    expect(sim.events.some(e => e.type === 'order_issued' && e.fleetId === fleet.spec.id && e.order === 'returned to fleet command')).toBe(true);
    run(sim, 24);
    // The commander has it again and has given it something to do.
    expect(fleet.commandedBy).toBe('command');
    expect(fleet.commandTask).toBeDefined();
    // A side with no commander has nobody to hand a fleet to.
    const plain = new BattleSimulation(setup({}, { command: 'none' }));
    const lone = [...plain.fleets.values()][0];
    plain.issueOrders(lone.spec.id, { order: 'hold_formation' });
    plain.assignFleet(lone.spec.id, 'command');
    expect(lone.orders.order).toBe('hold_formation');
    expect(lone.commandedBy).toBeUndefined();
  }, 120000);
  it('crosses to a battle simulated in a worker, and shows at once on the drawing thread', () => {
    const core = new SimWorkerCore();
    const outbox: FromWorker[] = [];
    const remote = new RemoteBattle(setup(), message => {
      const answer = core.handle(structuredClone(message));
      if (answer) outbox.push(structuredClone(answer, { transfer: transferables(answer) }));
    }, SIM_DT);
    const frames = (n: number) => { for (let i = 0; i < n; i++) { remote.advance(1 / 60, 0.25); for (const answer of outbox.splice(0)) remote.receive(answer); } };
    frames(400);
    const fleet = [...remote.fleets.values()].find(f => f.spec.side === 'A')!;
    expect(fleet.commandedBy).toBe('command');
    remote.assignFleet(fleet.spec.id, 'player');
    expect(fleet.commandedBy).toBe('player');
    frames(200);
    expect(fleet.commandedBy).toBe('player');
    const inner = (core as unknown as { sim: BattleSimulation }).sim;
    expect(inner.fleets.get(fleet.spec.id)!.commandedBy).toBe('player');
    remote.assignFleet(fleet.spec.id, 'command');
    frames(200);
    expect(fleet.commandedBy).toBe('command');
    expect(inner.fleets.get(fleet.spec.id)!.commandedBy).toBe('command');
  }, 120000);
});
