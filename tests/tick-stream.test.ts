import { expect, it } from 'vitest';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { RemoteBattle } from '@/simulation/remoteBattle';
import { SimWorkerCore, transferables, type FromWorker } from '@/simulation/simWorkerCore';
import { TickStream } from '@/simulation/tickStream';

function setup() {
  const config = buildCustomBattle({
    seed: 42, rulesId: 'strict_lore', environment: 'deep_space', startingDistanceKm: 24, maxDuration: 210,
    sideA: { faction: 'alliance', name: 'A', formation: 'line_abreast', counts: { alliance_carrier: 1, alliance_cruiser: 4 } },
    sideB: { faction: 'reaper', name: 'B', formation: 'strike_wedge', counts: { reaper_destroyer: 8 } },
  });
  const core = new SimWorkerCore();
  core.handle({type: 'start', config});
  const stream = new TickStream(core, 0);
  const remote = new RemoteBattle(config, () => {}, SIM_DT);
  function display(reply: FromWorker, now: number) {
    const answer = remote.present(structuredClone(reply, {transfer: transferables(reply)}));
    stream.receive(structuredClone({ type: 'consumed' as const, ...answer }, {transfer: answer.recycle}), now);
  }
  return { stream, display, remote, reference: new BattleSimulation(config) };
}

it('continues all fixed steps while presentation stalls and delivers every event in order', () => {
  const {stream, display, remote, reference} = setup();
  stream.receive({type: 'stream', speed: 1}, 0);
  display(stream.poll(0)!, 0);
  expect(stream.delay(16)).toBe(34);
  const first = stream.poll(50)!;
  expect(first.advanced).toBe(1);
  reference.step();
  const fleetId = reference.ships[0].fleetId;
  for (let i = 2; i <= 200; i++) {
    if (i === 20) {
      const patch = { fightersDeployed: true };
      stream.receive({ type: 'issueOrders', fleetId, patch }, 975);
      reference.issueOrders(fleetId, patch);
    }
    expect(stream.poll(i * 50)).toBeUndefined();
    reference.step();
  }
  expect(remote.tick).toBe(0);
  display(first, 10000);
  const final = stream.poll(10000)!;
  expect(final.advanced).toBe(199);
  display(final, 10000);
  expect(remote.tick).toBe(200);
  expect(remote.time).toBe(reference.time);
  expect(remote.events).toEqual(reference.events);
  expect(remote.ships).toEqual(reference.ships);
  expect(remote.missiles).toEqual(reference.missiles);
  expect(remote.projectiles).toEqual(reference.projectiles);
});

it('preserves fractional time and freezes the clock across speed changes and long pauses', () => {
  const {stream, display, remote} = setup();
  stream.receive({type: 'stream', speed: 0}, 0);
  display(stream.poll(0)!, 0);
  expect(stream.delay(100)).toBeUndefined();
  stream.receive({type: 'stream', speed: 1}, 100);
  stream.receive({type: 'stream', speed: 0}, 125);
  expect(stream.poll(60000)).toBeUndefined();
  stream.receive({type: 'stream', speed: .5}, 60000);
  expect(stream.delay(60000)).toBe(50);
  expect(stream.poll(60049)).toBeUndefined();
  display(stream.poll(60050)!, 60050);
  expect(remote.tick).toBe(1);
  stream.receive({type: 'stream', speed: 2}, 60050);
  expect(stream.delay(60050)).toBe(25);
  display(stream.poll(60075)!, 60075);
  expect(remote.tick).toBe(2);
});

it('plays three quarters of a second at the same fixed step and returns to real time', () => {
  const {stream, display, remote, reference} = setup();
  stream.receive({type: 'stream', speed: .75}, 0);
  display(stream.poll(0)!, 0);
  for (let now = 10; now <= 1250; now += 10) {
    const reply = stream.poll(now);
    if (reply) display(reply, now);
    if (now === 1000) {
      expect(remote.tick).toBe(15);
      stream.receive({type: 'stream', speed: 1}, now);
    }
  }
  for (let i = 0; i < 20; i++) reference.step();
  expect(remote.tick).toBe(reference.tick);
  expect(remote.ships.map(s => s.pos)).toEqual(reference.ships.map(s => s.pos));
});

it('sends paused orders without advancing and stops waking at the end of battle', () => {
  const {stream, display, remote, reference} = setup();
  const fleetId = reference.ships[0].fleetId;
  stream.receive({type: 'stream', speed: 0}, 0);
  display(stream.poll(0)!, 0);
  stream.receive({type: 'issueOrders', fleetId, patch: {primaryFire: 'hold'}}, 100);
  display(stream.poll(100)!, 100);
  expect(remote.tick).toBe(0);
  expect(remote.fleets.get(fleetId)?.orders.primaryFire).toBe('hold');
  expect(stream.delay(200)).toBeUndefined();

  const core = new SimWorkerCore();
  core.handle({type: 'start', config: {...reference.config, maxDuration: .1}});
  const end = new TickStream(core, 0);
  end.receive({type: 'stream', speed: 1}, 0);
  expect(end.poll(0)?.snapshot.finished).toBe(false);
  expect(end.poll(50)).toBeUndefined();
  expect(end.poll(100)).toBeUndefined();
  expect(end.delay(100)).toBeUndefined();
  end.receive({type: 'consumed', recycle: []}, 200);
  const last = end.poll(200);
  expect(last?.advanced).toBe(2);
  expect(last?.snapshot.finished).toBe(true);
  expect(end.delay(200)).toBeUndefined();
});
