import { expect, it } from 'vitest';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { SimMirror, SnapshotEncoder, snapshotBuffers } from '@/simulation/snapshot';

function fixture() {
  const sim = new BattleSimulation(buildCustomBattle({
    seed: 73, environment: 'deep_space', rulesId: 'strict_lore', startingDistanceKm: 24,
    sideA: { faction: 'alliance', name: 'A', formation: 'line_abreast', counts: { alliance_cruiser: 18, alliance_carrier: 2 } },
    sideB: { faction: 'reaper', name: 'B', formation: 'strike_wedge', counts: { reaper_destroyer: 20 } },
  }));
  const encoder = new SnapshotEncoder(sim);
  const mirror = new SimMirror(sim.config);
  let recycle: ArrayBuffer[] | undefined;
  function send() {
    const next = encoder.encode(recycle);
    const received = structuredClone(next, { transfer: snapshotBuffers(next) });
    expect(next.details.byteLength).toBe(0);
    mirror.apply(received);
    recycle = snapshotBuffers(received);
    return received;
  }
  return { sim, mirror, send };
}

it('transfers sparse rows including every optional block, then releases cleared data on the next frame', () => {
  const { sim, mirror, send } = fixture();
  const capacity = send().details.buffer.byteLength / 8;
  const before = structuredClone(sim.ships);
  const identities = [...mirror.ships];
  for (let i = 0; i < sim.ships.length; i++) {
    const s = sim.ships[i], target = sim.ships[(i + 1) % sim.ships.length];
    s.engineThrust = -0;
    s.inertialCoast = !!(i & 1);
    s.overheated = true;
    s.escaped = !!(i & 2);
    s.withdrawing = true;
    s.alive = false;
    s.destroyedAt = i;
    s.hull = i;
    s.subsystems.engines = 0.25;
    s.stats.hits = i;
    s.stats.damageDealt = i + 1 / 3;
    s.firstShotAt = i;
    s.lastHitAt = i;
    s.targetId = s.firingTargetId = s.escortId = s.forcedTargetId = target.id;
    s.firingOffset = { x: i, y: 0.1, z: -0 };
    s.targetLockUntil = i;
    s.rearming = false;
    s.rearmTimer = s.stationTimer = i;
    s.engagementMode = 'reposition';
    if (s.hangar) s.hangar.launchTimer = i;
    for (const weapon of s.weapons) {
      weapon.facing = i ? i / 3 : -0;
      weapon.beamRemaining = i ? -i / 5 : -0;
      weapon.burstRecover = -0;
    }
  }
  const full = send();
  expect(full.details.length).toBeGreaterThan(capacity);
  expect(mirror.ships).toEqual(sim.ships);
  for (let i = 0; i < before.length; i++) Object.assign(sim.ships[i], before[i]);
  // The next transfer will detach this view, so keep just the size.
  const clearedLength = send().details.length;
  expect(mirror.ships).toEqual(before);
  const quiet = send();
  expect(quiet.details.length).toBeLessThan(clearedLength);
  expect(mirror.ships).toEqual(before);
  expect(mirror.ships.every((s, i) => s === identities[i])).toBe(true);
});

it('uses fewer bytes than the old fixed ship and mount rows for a fresh deployment', () => {
  const { sim, send } = fixture();
  const { ships, details, weapons } = send();
  const mounts = sim.ships.reduce((sum, s) => sum + s.weapons.length, 0);
  const oldMinimum = 8 * (sim.ships.length * 54 + mounts * 4);
  expect(ships.byteLength + details.byteLength + weapons.byteLength).toBeLessThan(oldMinimum);
});
