import { describe, expect, it } from 'vitest';
import { distance, scale, sub, v3, type Vec3 } from '@/core/vec3';
import { buildCustomBattle, type CustomBattleInput, type CustomFleetInput } from '@/scenarios';
import { buildApexOperation } from '@/scenarios/apexCampaign';
import { BattleSimulation, SILENCE_ENDS_BATTLE, SIM_DT } from '@/simulation/battle';
import { BATTLESPACE_SCALE as S } from '@/simulation/constants';
import { COMMAND_INTERVAL, DOCTRINES, TEMPERAMENTS, temperamentOf } from '@/simulation/command';
import { isFixedDefence } from '@/simulation/defence';
import { RemoteBattle } from '@/simulation/remoteBattle';
import { SimWorkerCore, transferables, type FromWorker } from '@/simulation/simWorkerCore';
import type { BattleConfig } from '@/simulation/types';
import { CHAPTERS, buildChapter } from '@/films/chronicle';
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
  it('re-places a wave in the Second Defence of Earth, which counts its waiting fleets, without losing it', () => {
    const config = buildApexOperation('second-earth', 95, 0.1);
    const wave = config.fleets.find(f => f.side === 'B' && (f.arrivalTime ?? 0) > 0)!;
    // Harbinger's wave, brought forward so that it is placed while the first is still fighting.
    wave.arrivalTime = 12;
    const planned = { ...wave.position };
    const sim = new BattleSimulation(config);
    expect(sim.commanders.map(c => c.side)).toContain('B');
    // It stopped here with an error: the objective looked the re-placed fleet up by its entry and found nothing.
    run(sim, 16);
    expect(moves(sim, 'B').map(m => m.kind)).toContain('arrival');
    const fleet = sim.fleets.get(wave.id)!;
    expect(distance(fleet.spec.position, planned)).toBeGreaterThan(1);
    // The battle's own plan is not written over: a second run from it starts from the same timetable.
    expect(wave.position).toEqual(planned);
    expect(sim.solDefence).toBeDefined();
    expect(sim.ships.some(s => s.fleetId === wave.id)).toBe(true);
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
  const field = (temperament?: string, seed = 52): BattleSimulation => new BattleSimulation(setup({
    seed,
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
    expect(count(fought.methodical, 'flank')).toBe(1);
  }, 400000);
  it('pulls a hurt fleet out sooner when it is guarded than when it is methodical', () => {
    // Over several battles: which loses hulls first in any one of them is the fortune of that battle.
    const first = (t: string, seed: number) => { const sim = field(t, seed); run(sim, 60); return moves(sim, 'B').find(m => m.kind === 'regroup')?.t ?? 60; };
    const mean = (t: string) => [1, 2, 3, 4, 5, 6, 7, 8].reduce((sum, seed) => sum + first(t, seed), 0) / 8;
    expect(mean('guarded')).toBeLessThan(mean('methodical') - 1);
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

describe('Standing on fixed defences', () => {
  const works = { alliance_defence_platform: 6, alliance_torpedo_platform: 4, alliance_frigate: 4 };
  const second = { alliance_dreadnought: 1, alliance_cruiser: 5, alliance_frigate: 6 }, third = { alliance_cruiser: 5, alliance_frigate: 8 };
  // A garrison and two fleets against rather more than twice the two fleets.
  const outmatched = (temper: string, options: Partial<CustomBattleInput> = {}, world: Record<string, string> = {}): BattleConfig => setup({
    sideA: wing(works), extraA: [wing(second), wing(third)],
    sideB: wing({ turian_dreadnought: 3, turian_cruiser: 8, turian_frigate: 8 }, 'turian'),
    extraB: [wing({ turian_cruiser: 8, turian_frigate: 10 }, 'turian'), wing({ turian_dreadnought: 2, turian_cruiser: 6, turian_frigate: 8 }, 'turian')],
    ...options }, { commanderA: temper, commanderB: 'methodical', ...world });
  const hulls = (sim: BattleSimulation, pick: (s: BattleSimulation['ships'][number]) => boolean) =>
    sim.ships.filter(s => s.alive && s.role !== 'fighter' && pick(s));
  const centre = (list: readonly { pos: Vec3 }[]): Vec3 =>
    scale(list.reduce((sum, s) => v3(sum.x + s.pos.x, sum.y + s.pos.y, sum.z + s.pos.z), v3()), 1 / list.length);
  /** Where a point is from the middle of side A's platforms: how far towards the enemy, who began straight ahead
   * of them up the z axis, and how far across. */
  const from = (sim: BattleSimulation, point: Vec3): { ahead: number; across: number } => {
    const off = sub(point, centre(hulls(sim, s => s.side === 'A' && isFixedDefence(s.classId))));
    return { ahead: off.z, across: off.x };
  };
  const kinds = (sim: BattleSimulation) => moves(sim, 'A').map(m => m.kind);

  it('forms an outmatched side on its platforms, one fleet off each end of them, and fights there', () => {
    const sim = new BattleSimulation(outmatched('guarded'));
    run(sim, 30);
    const stand = moves(sim, 'A').find(m => m.kind === 'stand')!;
    expect(stand.t).toBeLessThanOrEqual(4);
    const standing = [...sim.fleets.values()].filter(f => f.commandTask === 'stand');
    expect(standing.map(f => f.spec.side)).toEqual(['A', 'A']);
    const posts = hulls(sim, s => s.side === 'A' && isFixedDefence(s.classId)).map(s => from(sim, s.pos));
    const width = Math.max(...posts.map(p => Math.abs(p.across))), front = Math.max(...posts.map(p => p.ahead));
    const sides: number[] = [];
    for (const fleet of standing) {
      expect(fleet.orders.order).toBe('defend_position');
      const mine = hulls(sim, s => s.fleetId === fleet.spec.id), at = from(sim, centre(mine));
      // Off the end of the platform line and no farther forward than its front: nothing masks a platform's guns.
      expect(Math.abs(at.across), fleet.spec.id).toBeGreaterThan(width);
      expect(at.ahead, fleet.spec.id).toBeLessThan(front + 1);
      for (const s of mine) expect(Math.abs(from(sim, s.pos).across), s.id).toBeGreaterThan(width);
      sides.push(Math.sign(at.across));
      expect(commandBadge(fleet)).toMatchObject({ by: 'command', label: 'Command · Defences' });
    }
    expect(sides.sort()).toEqual([-1, 1]);
    // The enemy is told, once, and has to come to the platforms to get at them.
    expect(sim.events.filter(e => e.type === 'manoeuvre' && e.kind === 'stand')).toHaveLength(1);
    const before = hulls(sim, s => s.side === 'B').length;
    run(sim, 80);
    expect(kinds(sim)).not.toContain('sortie');
    expect(hulls(sim, s => s.side === 'B').length).toBeLessThan(before);
    expect(sim.ships.filter(s => s.side === 'A' && isFixedDefence(s.classId)).some(s => s.stats.shotsFired > 0)).toBe(true);
    // Nobody standing there sat the battle out.
    const line = sim.ships.filter(s => s.side === 'A' && s.role !== 'fighter' && !isFixedDefence(s.classId));
    expect(line.filter(s => s.stats.shotsFired > 0).length).toBeGreaterThanOrEqual(line.length * 0.9);
  }, 120000);

  it('costs the attacker more than going out to meet him does', () => {
    const left = (temper: string): number => {
      const sim = new BattleSimulation(outmatched(temper));
      run(sim, 400);
      expect(sim.finished, temper).toBe(true);
      return hulls(sim, s => s.side === 'B').length;
    };
    expect(left('guarded')).toBeLessThan(left('bold'));
  }, 240000);

  it('is a matter of temperament: the bold and the relentless go out, and the same battle is fought the same way twice', () => {
    for (const temper of ['bold', 'relentless']) {
      expect(DOCTRINES[temper as keyof typeof DOCTRINES].stands, temper).toBe(0);
      const sim = new BattleSimulation(outmatched(temper));
      run(sim, 30);
      expect(kinds(sim), temper).not.toContain('stand');
      expect([...sim.fleets.values()].filter(f => f.spec.side === 'A' && f.commandTask === 'stand'), temper).toEqual([]);
    }
    for (const temper of ['guarded', 'methodical', 'cunning']) {
      expect(DOCTRINES[temper as keyof typeof DOCTRINES].stands, temper).toBeGreaterThan(0);
      const a = new BattleSimulation(outmatched(temper)), b = new BattleSimulation(outmatched(temper));
      run(a, 40); run(b, 40);
      expect(kinds(a), temper).toContain('stand');
      expect(moves(a, 'A')).toEqual(moves(b, 'A'));
    }
    // A side that is not outmatched has no reason to, and a battle can ask that nobody does.
    const even = new BattleSimulation(outmatched('methodical', { sideB: wing({ turian_cruiser: 5, turian_frigate: 6 }, 'turian'),
      extraB: [wing({ turian_cruiser: 5, turian_frigate: 8 }, 'turian')] }));
    run(even, 30);
    expect(kinds(even)).not.toContain('stand');
    const forward = new BattleSimulation(outmatched('guarded', {}, { stand: 'never' }));
    run(forward, 30);
    expect(kinds(forward)).not.toContain('stand');
    // The prototype at Klendagon leaves its cradle, whatever the odds.
    expect(buildChapter(CHAPTERS.find(c => c.id === 'klendagon')!, 52).worldState?.stand).toBe('never');
    expect(buildChapter(CHAPTERS.find(c => c.id === 'arcturus')!, 52).worldState?.stand).toBeUndefined();
  }, 240000);

  it('goes out again when the enemy will not come', () => {
    // Far enough apart that no gun on either side reaches the other.
    const sim = new BattleSimulation(outmatched('guarded', { startingDistanceKm: 240 }));
    // The other side is told to stay where it is. Its commander leaves an ordered fleet alone.
    for (const fleet of sim.fleets.values()) if (fleet.spec.side === 'B')
      sim.issueOrders(fleet.spec.id, { order: 'defend_position', position: scale(fleet.anchor, 1 / S) });
    run(sim, 90);
    const log = moves(sim, 'A'), stand = log.find(m => m.kind === 'stand')!, sortie = log.find(m => m.kind === 'sortie')!;
    expect(sortie.t - stand.t).toBeGreaterThanOrEqual(DOCTRINES.guarded.waits - 2);
    expect(sortie.t - stand.t).toBeLessThanOrEqual(DOCTRINES.guarded.waits + 10);
    for (const fleet of sim.fleets.values()) if (fleet.spec.side === 'A' && fleet.commandedBy === 'command') {
      expect(fleet.commandTask, fleet.spec.id).not.toBe('stand');
      expect(fleet.orders.order, fleet.spec.id).toBe('attack');
    }
    // Once is all: it does not go back to them as a side.
    run(sim, 150);
    expect(kinds(sim).filter(k => k === 'stand')).toHaveLength(1);
  }, 180000);

  it('leaves the fleets to the guard on their fortification until the first shot, and stands them then', () => {
    // Far apart and closing: until a platform fires or is hit, the guard on a fortification holds its fleets.
    const sim = new BattleSimulation(outmatched('guarded', { startingDistanceKm: 240 }));
    const guarded = () => [...sim.fleets.values()].filter(f => f.spec.side === 'A' && f.guarding).length;
    run(sim, 6);
    expect(guarded()).toBeGreaterThan(0);
    expect(kinds(sim)).not.toContain('stand');
    let released = -1;
    while (!sim.finished && sim.time < 200 && !kinds(sim).includes('stand')) {
      sim.step();
      if (released < 0 && !guarded()) released = sim.time;
      // An order from the commander would have ended the guard: it gives none while the guard holds.
      if (released < 0) for (const f of sim.fleets.values()) if (f.spec.side === 'A') expect(f.orders.order, f.spec.id).toBe('attack');
    }
    const stand = moves(sim, 'A').find(m => m.kind === 'stand')!;
    expect(released).toBeGreaterThan(6);
    expect(stand.t).toBeGreaterThanOrEqual(released - 0.06);
    expect(stand.t - released).toBeLessThanOrEqual(COMMAND_INTERVAL + 0.06);
  }, 120000);

  it('goes out when the odds turn, and does not begin with help about to arrive', () => {
    const relief = (at: number): Partial<CustomBattleInput> => ({
      extraA: [wing(second), wing(third), wing({ alliance_dreadnought: 8, alliance_cruiser: 16, alliance_frigate: 16 }, 'alliance', at)] });
    const sim = new BattleSimulation(outmatched('guarded', relief(45)));
    run(sim, 44);
    expect(kinds(sim)).toContain('stand');
    expect(kinds(sim)).not.toContain('sortie');
    run(sim, 52);
    const sortie = moves(sim, 'A').find(m => m.kind === 'sortie')!;
    expect(sortie.t).toBeGreaterThanOrEqual(45);
    expect(sortie.t).toBeLessThanOrEqual(50);
    // With the same fleet twelve seconds out, there is nothing to stand and wait for.
    const soon = new BattleSimulation(outmatched('guarded', relief(12)));
    run(soon, 30);
    expect(kinds(soon)).not.toContain('stand');
  }, 120000);
});
