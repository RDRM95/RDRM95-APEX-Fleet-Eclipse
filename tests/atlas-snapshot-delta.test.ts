import { expect, it } from 'vitest';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { SimMirror, SnapshotEncoder, snapshotBuffers } from '@/simulation/snapshot';

function fixture() {
  const sim = new BattleSimulation(buildCustomBattle({
    seed: 93, environment: 'deep_space', rulesId: 'prime_apex', startingDistanceKm: 55,
    sideA: { faction: 'alliance', name: 'Alliance', formation: 'line_abreast', counts: { alliance_cruiser: 3, alliance_fighter: 6 } },
    sideB: { faction: 'reaper', name: 'Reapers', formation: 'strike_wedge', counts: { reaper_destroyer: 2 } },
  }));
  const encoder = new SnapshotEncoder(sim);
  const mirror = new SimMirror(sim.config);
  let recycle: ArrayBuffer[] | undefined;
  function send() {
    const frame = encoder.encode(recycle);
    const received = structuredClone(frame, { transfer: snapshotBuffers(frame) });
    mirror.apply(received);
    recycle = snapshotBuffers(received);
    expect(mirror.ships).toEqual(sim.ships);
    return { mounts: received.weapons.length, details: received.details.length };
  }
  const mounts = sim.ships.flatMap(s => s.weapons);
  return { sim, mounts, mirror, encoder, send };
}

it('sends every cooldown, only changed mount scalars and a final beam reset through recycled buffers', () => {
  const { mounts, send, mirror, sim } = fixture();
  expect(send().mounts).toBe(mounts.length);
  const kept = mirror.ships[0].weapons[0];
  for (const [i, w] of mounts.entries()) {
    w.cooldown = -i / 13;
    w.facing = i % 2 ? -0 : i + .3;
    w.burstLeft = i;
    w.burstRecover = -0;
    w.ammo = 0;
    w.beamHit = true;
    w.beamRemaining = -.05;
    w.beamGlance = 0;
    w.beamStart = { x: i, y: -0, z: i + .5 };
    w.beamTargetId = sim.ships[1].id;
  }
  expect(send().mounts).toBeGreaterThan(mounts.length * 10);
  for (const w of mounts) w.beamStart!.z++;
  send();
  for (const w of mounts) {
    w.cooldown = -0;
    w.burstLeft = w.ammo = w.beamGlance = undefined;
    w.burstRecover = w.beamRemaining = w.facing = 0;
    w.beamHit = false;
    w.beamStart = w.beamTargetId = undefined;
  }
  send();
  expect(send().mounts).toBe(mounts.length);
  expect(mirror.ships[0].weapons[0]).toBe(kept);
});

it('keeps held and overridden targets independent on a zero-step order response', () => {
  const { sim, send } = fixture();
  const [s, first, second] = sim.ships;
  const quiet = send().details;
  s.targetId = s.firingTargetId = first.id;
  s.targetLockUntil = 8;
  expect(send().details).toBe(quiet + 6);
  expect(send().details).toBe(quiet + 4);
  s.targetLockUntil = -0;
  s.firingTargetId = second.id;
  send();
  s.targetId = second.id;
  send();
  s.targetId = s.targetLockUntil = undefined;
  send();
  s.firingTargetId = undefined;
  send();
  expect(send().details).toBe(quiet);
});

it('restores an initially active mount that fell silent between deployment and the first reply', () => {
  const { sim, encoder, mirror, send, mounts } = fixture();
  mounts[0].beamHit = true;
  mounts[0].beamRemaining = 1;
  mounts[0].burstRecover = .75;
  encoder.skipDeployment();
  mirror.apply(structuredClone(new SnapshotEncoder(sim).encode()));
  mounts[0].beamHit = false;
  mounts[0].beamRemaining = mounts[0].burstRecover = 0;
  send();
  expect(send().mounts).toBe(mounts.length);
});

it('reads a replaced mount in the same slot after a restore', () => {
  const { sim, mirror, send } = fixture();
  send();
  const ship = sim.ships[0], original = ship.weapons[1];
  ship.weapons[1] = { ...original, cooldown: 42, facing: -0, ammo: 7, burstRecover: -1 };
  send();
  expect(mirror.ships[0].weapons).toEqual(ship.weapons);
  ship.weapons[1] = original;
  send();
  expect(mirror.ships[0].weapons).toEqual(ship.weapons);
});
