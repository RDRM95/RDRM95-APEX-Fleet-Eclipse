import { expect, it } from 'vitest';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { RemoteBattle } from '@/simulation/remoteBattle';
import { SimMirror, SnapshotEncoder, snapshotBuffers } from '@/simulation/snapshot';
import { SimWorkerCore, transferables, type FromWorker } from '@/simulation/simWorkerCore';

function config() {
  return buildCustomBattle({
    seed: 42, rulesId: 'strict_lore', environment: 'deep_space', startingDistanceKm: 24, maxDuration: 200,
    sideA: { faction: 'alliance', name: 'A', formation: 'line_abreast', counts: { alliance_cruiser: 3 } },
    sideB: { faction: 'reaper', name: 'B', formation: 'strike_wedge', counts: { reaper_destroyer: 3 } },
  });
}

it('recycles only consumed buffers, retaining at most one future tick when paused', () => {
  const core = new SimWorkerCore();
  const replies: FromWorker[] = [];
  let reused = 0;
  const remote = new RemoteBattle(config(), (message, transfer = []) => {
    const copy = structuredClone(message, { transfer });
    const reply = core.handle(copy);
    if (!reply) return;
    if (copy.type === 'advance' && copy.recycle) {
      expect(transfer[0].byteLength).toBe(0);
      expect(reply.snapshot.ships.buffer).toBe(copy.recycle[0]);
      expect(reply.snapshot.weapons.buffer).toBe(copy.recycle[1]);
      reused++;
    }
    replies.push(structuredClone(reply, { transfer: transferables(reply) }));
  }, SIM_DT);
  remote.advance(0, 0.2);
  for (let tick = 1; tick <= 10; tick++) {
    expect(replies).toHaveLength(1);
    remote.receive(replies.shift()!);
    remote.advance(0, 0.2);
    expect(remote.tick).toBe(tick - 1);
    expect(replies).toHaveLength(0);
    remote.advance(SIM_DT, 0.2);
    expect(remote.tick).toBe(tick);
  }
  expect(reused).toBe(9);
});

it('round trips sparse mount fields and clears stale data in reused storage', () => {
  const sim = new BattleSimulation(config());
  const encoder = new SnapshotEncoder(sim);
  const mirror = new SimMirror(sim.config);
  mirror.apply(structuredClone(encoder.encode()));
  const ship = sim.ships[0], weapon = ship.weapons[0];
  ship.command = { kind: 'hold', position: { x: 9, y: 8, z: 7 } };
  ship.openingSlot = { x: 1, y: 2, z: 3 };
  Object.assign(weapon, {
    beamTargetId: sim.ships[1].id, beamRemaining: -0.25, beamHit: true, beamGlance: 0,
    beamEnd: { x: 3, y: 2, z: 1 }, ammo: 0, burstLeft: 0, burstRecover: -0.1,
  });
  sim.projectiles.push({
    id: 1, shooterId: ship.id, intendedTargetId: sim.ships[1].id, side: 'A', weapon: weapon.def,
    pos: { ...ship.pos }, prevPos: { ...ship.pos }, vel: { ...ship.vel }, ttl: 2, power: 0.6, struck: [sim.ships[2].id],
  });
  const frame = encoder.encode();
  mirror.apply(structuredClone(frame));
  expect(mirror.ships[0]).toEqual(ship);
  expect(mirror.projectiles).toEqual(sim.projectiles);
  sim.projectiles[0].power = undefined;
  sim.projectiles[0].struck = undefined;
  ship.command = undefined;
  ship.openingSlot = undefined;
  Object.assign(weapon, {
    beamTargetId: undefined, beamHit: false, beamGlance: undefined, beamEnd: undefined,
    ammo: undefined, burstLeft: undefined, burstRecover: 0,
  });
  mirror.apply(structuredClone(encoder.encode(snapshotBuffers(frame))));
  expect(mirror.ships[0]).toEqual(ship);
  expect(mirror.projectiles).toEqual(sim.projectiles);
});

it('keeps a late worker busy between display frames, up to one future tick', () => {
  const core = new SimWorkerCore();
  const replies: FromWorker[] = [];
  const remote = new RemoteBattle(config(), (message, transfer = []) => {
    const answer = core.handle(structuredClone(message, { transfer }));
    if (answer) replies.push(structuredClone(answer, { transfer: transferables(answer) }));
  }, SIM_DT);
  remote.advance(0, .2);
  remote.advance(SIM_DT, .2);
  const due = replies.shift()!;
  remote.receive(due);
  expect(replies).toHaveLength(1);
  expect(due.snapshot.ships.byteLength).toBeGreaterThan(0);
  expect(remote.tick).toBe(0);
  remote.receive(replies.shift()!);
  expect(replies).toHaveLength(0);
  remote.advance(0, .2);
  expect(remote.tick).toBe(1);
  for (let i = 0; i < 10; i++) remote.advance(0, .2);
  expect(replies).toHaveLength(0);
  remote.advance(SIM_DT, .2);
  expect(remote.tick).toBe(2);
  expect(replies).toHaveLength(1);
});
