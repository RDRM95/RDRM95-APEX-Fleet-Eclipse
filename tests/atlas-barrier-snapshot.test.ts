import { expect, it } from 'vitest';
import { buildCustomBattle } from '@/scenarios';
import { klendagonDuel } from '@/scenarios/klendagon';
import { BattleSimulation } from '@/simulation/battle';
import { SimMirror, SnapshotEncoder, snapshotBuffers } from '@/simulation/snapshot';

function fixture() {
  const sim = new BattleSimulation(buildCustomBattle(klendagonDuel(52)));
  const encoder = new SnapshotEncoder(sim);
  const mirror = new SimMirror(sim.config);
  let recycle: ArrayBuffer[] | undefined;
  function send() {
    const packed = encoder.encode(recycle);
    const received = structuredClone(packed, { transfer: snapshotBuffers(packed) });
    mirror.apply(received);
    recycle = snapshotBuffers(received);
    expect(mirror.ships).toEqual(sim.ships);
    return received.details.length;
  }
  const baseline = send();
  return { ships: sim.ships, extra: () => send() - baseline };
}

it('transfers one barrier value through travel, braking, recharge and the first full tick', () => {
  const { ships: [ship], extra } = fixture();
  ship.travel = true;
  ship.barriers -= 14.25;
  expect(extra()).toBe(1);
  ship.travel = false;
  ship.braking = true;
  ship.barriers += 1;
  expect(extra()).toBe(1);
  ship.braking = false;
  ship.barriers = ship.maxBarriers;
  expect(extra()).toBe(1);
  expect(extra()).toBe(0);
});

it('gives full health precedence on transitions and keeps the following ship aligned', () => {
  const { ships: [ship, other], extra } = fixture();
  ship.barriers /= 2;
  other.barriers -= 25;
  expect(extra()).toBe(2);
  ship.subsystems.engines = .7;
  ship.lastHitAt = 1;
  expect(extra()).toBe(8 + 1);
  ship.subsystems.engines = 1;
  ship.lastHitAt = -100;
  ship.barriers += 10;
  other.barriers -= 5;
  expect(extra()).toBe(8 + 1);
  expect(extra()).toBe(2);
});
