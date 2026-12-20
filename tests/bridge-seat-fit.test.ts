import { expect, it } from 'vitest';
import { BRIDGE_CLEARANCE, fitBridgeSeat } from '@/rendering/seatFit';

const nominal = { forward: .2, up: .085 };

it('places the bridge on the centre deck beyond raised shoulders', () => {
  // A narrow, low deck runs between a pair of fins that end at station 0.3.
  const hull = {
    top: (x: number, z: number) => Math.abs(x) > .2 && z < 3 ? 1.3 : .1,
    blocked: () => false,
  };
  const seat = fitBridgeSeat(hull, 10, nominal);
  expect(seat.forward).toBeGreaterThanOrEqual(.3);
  expect(seat.up).toBeCloseTo(.01 + BRIDGE_CLEARANCE);
});

it('can still span the shoulders of a split hull with no centre deck', () => {
  const hull = { top: (x: number) => x === 0 ? -Infinity : .4, blocked: () => false };
  const seat = fitBridgeSeat(hull, 10, nominal);
  expect(seat.forward).toBeCloseTo(nominal.forward);
  expect(seat.up).toBeCloseTo(.04 + BRIDGE_CLEARANCE);
});
