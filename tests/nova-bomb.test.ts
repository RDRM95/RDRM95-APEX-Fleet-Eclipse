import { describe, expect, it } from 'vitest';
import { v3 } from '@/core/vec3';
import { buildCustomBattle, type CustomBattleInput } from '@/scenarios';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { BATTLESPACE_SCALE } from '@/simulation/constants';
import { NOVA_RADIUS, isNovaTarget, novaAffected } from '@/simulation/nova';
import { RemoteBattle } from '@/simulation/remoteBattle';
import { SimWorkerCore, transferables, type FromWorker } from '@/simulation/simWorkerCore';
import { TickStream } from '@/simulation/tickStream';

const fleet = 'custom-a';
const config = (options: Partial<CustomBattleInput> = {}) => buildCustomBattle({
  seed: 42, rulesId: 'multiverse_crossover', environment: 'deep_space', startingDistanceKm: 80,
  ftlApproach: 'off',
  sideA: { faction: 'unsc', name: 'A', formation: 'line_abreast', counts: { unsc_marathon: 2 }, novaBomb: true },
  sideB: { faction: 'reaper', name: 'B', formation: 'line_abreast', counts: { reaper_capital: 3 }, oculus: 0 },
  ...options,
});

describe('One-use UNSC NOVA command', () => {
  it('leaves ordinary combat unchanged until a command and cannot be restocked by Annihilation', () => {
    const setup = config({ rulesId: 'reaper_hardcore' });
    const plain = structuredClone(setup);
    delete plain.fleets[0].novaBomb;
    const sim = new BattleSimulation(setup);
    const control = new BattleSimulation(plain);
    for (let i = 0; i < 20; i++) { sim.step(); control.step(); }
    expect(sim.ships).toEqual(control.ships);
    expect(sim.events).toEqual(control.events);
    const id = sim.ships.find(s => s.side === 'B')!.id;
    expect(control.releaseNova(fleet, id)).toBe(false);
    expect(sim.novaStatus(fleet)).toBe('ready');
    expect(sim.releaseNova(fleet, id)).toBe(true);
    expect(sim.novaStatus(fleet)).toBe('spent');
    expect(sim.releaseNova(fleet, id)).toBe(false);
    sim.step();
    expect(sim.novaStatus(fleet)).toBe('spent');
    expect(new BattleSimulation(setup).novaStatus(fleet)).toBe('ready');
  });

  it('counts actual losses on both sides once, uses map scale, and clears same-tick caches', () => {
    const sim = new BattleSimulation(config());
    const [owner, ally, centre, edge, outside] = sim.ships;
    centre.pos = v3();
    edge.pos = v3(0, NOVA_RADIUS, 0);
    outside.pos = v3(0, 0, NOVA_RADIUS + 0.01);
    ally.pos = v3(.05, 0, 0);
    const score = centre.barriers + centre.hull + edge.barriers + edge.hull;
    expect(NOVA_RADIUS).toBe(12 * BATTLESPACE_SCALE);
    expect(sim.enemiesOf('A')).toHaveLength(3);
    expect(sim.ships.filter(s => novaAffected(sim, s, centre.pos))).toEqual([ally, centre, edge]);
    expect(sim.releaseNova(fleet, centre.id)).toBe(true);
    expect(sim.releaseNova(fleet, outside.id)).toBe(false);
    expect(sim.enemiesOf('A')).toEqual([outside]);
    expect(owner.stats).toMatchObject({ kills: 2, hits: 1, shotsFired: 1 });
    expect(owner.stats.damageDealt).toBeCloseTo(score);
    expect(sim.events.filter(e => e.type === 'ship_destroyed')).toHaveLength(3);
    expect(sim.events.filter(e => e.type === 'nova_burst')).toEqual([{
      t: 0, type: 'nova_burst', fleetId: fleet, shipId: owner.id, targetId: centre.id, pos: v3(),
      radius: NOVA_RADIUS, caught: 3, friendly: 1, destroyed: 3,
    }]);
    expect(ally.hull).toBe(0);
    expect(centre.barriers).toBe(0);
    expect(outside.alive).toBe(true);
  });

  it('rejects missing, expired, allied and transit contacts without using the charge', () => {
    const sim = new BattleSimulation(config());
    const [source, , target] = sim.ships;
    expect(sim.releaseNova(fleet, 'unknown')).toBe(false);
    expect(sim.releaseNova(fleet, source.id)).toBe(false);
    target.escaped = true;
    expect(sim.releaseNova(fleet, target.id)).toBe(false);
    target.escaped = false;
    target.alive = false;
    expect(sim.releaseNova(fleet, target.id)).toBe(false);
    target.alive = true;
    sim.fleets.get(target.fleetId)!.ftl = {phase: 'transit'};
    expect(isNovaTarget(sim, fleet, target)).toBe(false);
    expect(novaAffected(sim, target, target.pos)).toBe(false);
    expect(sim.releaseNova(fleet, target.id)).toBe(false);
    expect(sim.novaStatus(fleet)).toBe('ready');
    sim.fleets.get(fleet)!.ftl = {phase: 'transit'};
    expect(sim.novaStatus(fleet)).toBe('unavailable');
    expect(sim.events.some(e => e.type === 'nova_burst')).toBe(false);
  });

  it('requires an active UNSC warship, a player-owned fleet and a custom space battle', () => {
    const setup = config();
    const sim = new BattleSimulation(setup);
    const spec = sim.fleets.get(fleet)!.spec;
    const canRelease = () => sim.releaseNova(fleet, sim.ships[2].id);
    spec.playerControlled = false;
    expect(canRelease()).toBe(false);
    spec.playerControlled = true;
    spec.faction = 'alliance';
    expect(canRelease()).toBe(false);
    spec.faction = 'unsc';
    setup.scenarioId = 'vancouver';
    expect(canRelease()).toBe(false);
    setup.scenarioId = 'custom';
    sim.ships[0].alive = false;
    sim.ships[1].escaped = true;
    expect(canRelease()).toBe(false);
    sim.ships[1].escaped = false;
    expect(sim.novaStatus(fleet)).toBe('ready');
    sim.finished = true;
    expect(canRelease()).toBe(false);
    const fighters = new BattleSimulation(config({sideA: {
      faction: 'unsc', name: 'Fighters', formation: 'line_abreast', counts: { unsc_longsword: 2 }, novaBomb: true,
    }}));
    expect(fighters.novaStatus(fleet)).toBe('unavailable');
  });

  it('keeps separate stock for each arriving fleet, regardless of formation control', () => {
    const sim = new BattleSimulation(config({ extraA: [{
      faction: 'unsc', name: 'Late', formation: 'line_abreast', counts: { unsc_paris: 1 }, novaBomb: true, arrivalTime: .1,
    }] }));
    const other = 'custom-a2';
    expect(sim.novaStatus(other)).toBe('unavailable');
    for (let i = 0; i < 4; i++) sim.step();
    sim.assignFleet(other, 'command');
    expect(sim.novaStatus(other)).toBe('ready');
    sim.assignFleet(other, 'player');
    const enemy = sim.ships.find(s => s.side === 'B')!;
    expect(sim.releaseNova(other, enemy.id)).toBe(true);
    expect(sim.novaStatus(other)).toBe('spent');
    expect(sim.novaStatus(fleet)).toBe('ready');
  });

  it.each([true, false])('uses the pre-burst Normandy escort state with plot armour %s', enabled => {
    const sim = new BattleSimulation(config({
      normandyPlotArmour: enabled,
      sideB: { faction: 'alliance', name: 'B', formation: 'line_abreast', counts: { alliance_cruiser: 1, normandy_sr2: 1 } },
    }));
    const sr2 = sim.ships.find(s => s.isNormandy)!;
    for (const s of sim.ships) if (s.side === 'B') s.pos = v3();
    expect(sim.releaseNova(fleet, sr2.id)).toBe(true);
    expect(sr2.alive).toBe(enabled);
    expect(sr2.barriers).toBe(0);
    expect(sim.events.find(e => e.type === 'nova_burst')).toMatchObject({caught: 2, destroyed: enabled ? 1 : 2});
    if (enabled) expect(sr2.hull).toBeGreaterThan(0);
  });
});

describe('Worker command and acknowledgement', () => {
  function setup() {
    const core = new SimWorkerCore();
    const messages: FromWorker[] = [];
    const remote = new RemoteBattle(config(), message => {
      const reply = core.handle(structuredClone(message));
      if (reply) messages.push(structuredClone(reply, { transfer: transferables(reply) }));
    }, SIM_DT);
    return { remote, messages, core };
  }

  it('matches inline play at zero ticks and rejects repeated input before acknowledgement', () => {
    const {remote, messages} = setup();
    const local = new BattleSimulation(config());
    const id = local.ships[2].id;
    expect(remote.releaseNova(fleet, id)).toBe(true);
    expect(remote.releaseNova(fleet, remote.ships[3].id)).toBe(false);
    expect(messages).toHaveLength(1);
    expect(messages[0].advanced).toBe(0);
    remote.receive(messages.shift()!);
    remote.advance(0, .2);
    local.releaseNova(fleet, id);
    expect(remote.ships).toEqual(local.ships);
    expect(remote.events).toEqual(local.events);
    expect(remote.novaStatus(fleet)).toBe('spent');
    local.step();
    remote.receive(messages.shift()!);
    remote.advance(SIM_DT, .2);
    expect(remote.result).toEqual(local.result);
    expect(remote.novaStatus(fleet)).toBe('spent');
  });

  it('restores the charge if the worker rejects a stale selection', () => {
    const {remote, messages} = setup();
    // A live contact on the mirror is absent from the worker.
    const stale = remote.ships[2];
    remote.shipById.set('stale', stale);
    expect(remote.releaseNova(fleet, 'stale')).toBe(true);
    expect(remote.novaStatus(fleet)).toBe('spent');
    remote.present(messages.shift()!);
    expect(remote.novaStatus(fleet)).toBe('ready');
    expect(remote.releaseNova(fleet, stale.id)).toBe(true);
    remote.present(messages.shift()!);
    expect(remote.novaStatus(fleet)).toBe('spent');
  });

  it('retains the acknowledgement when a paused tick stream already has a frame in flight', () => {
    const {remote, core} = setup();
    const stream = new TickStream(core, 0);
    stream.receive({type:'stream', speed:0}, 0);
    const first = stream.poll(0)!;
    const inFlight = structuredClone(first, {transfer: transferables(first)});
    stream.receive({type:'releaseNova', fleetId:fleet, targetId:remote.ships[2].id}, 0);
    expect(stream.poll(0)).toBeUndefined();
    const ack = remote.present(inFlight);
    stream.receive({type:'consumed', ...ack}, 0);
    const reply = stream.poll(0)!;
    expect(reply.advanced).toBe(0);
    expect(reply.novaReplies).toEqual([fleet]);
    remote.present(reply);
    expect(remote.novaStatus(fleet)).toBe('spent');
  });
});
