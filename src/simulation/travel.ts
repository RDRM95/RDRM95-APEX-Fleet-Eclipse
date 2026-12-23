import { BATTLESPACE_SCALE as S } from './constants';
import type { FleetState, ShipState } from './types';

// Sublight drive figures in the same compressed units as the rest of flight.
// Engines divert power from kinetic barriers while the field is sustained.
export const TRAVEL_SPEED = 6 * S;
export const TRAVEL_THRUST = 1.8 * S;
export const TRAVEL_BRAKE = 3.6 * S;
const RESERVE = .65;
const DRAW_PER_SECOND = .018;

export function travelAllowed(ship: ShipState, fleet: FleetState, now: number): boolean {
  return ship.role !== 'fighter' && ship.maxSpeed > 0 && ship.acceleration > 0 &&
    ship.subsystems.engines >= .5 && !ship.command && !ship.escortId && !ship.withdrawing &&
    !fleet.guarding && !fleet.orders.ftlWait && fleet.ftl?.phase !== 'charging' && fleet.ftl?.phase !== 'transit' &&
    now - ship.lastHitAt > 3 && (ship.maxBarriers === 0 || ship.barriers >= ship.maxBarriers * .4);
}

/** The slowest hulls need travel even for modest gaps. Short approaches by
 * agile screens still use their usual tactical sprint. A lower exit threshold
 * prevents pulsing on and off while the target manoeuvres. */
export function travelGap(ship: ShipState): number {
  // Compare the run-in to time at normal speed. Slow supercapitals benefit
  // from diverting power on a shorter leg than a fast picket would.
  if (ship.faction === 'reaper') return Math.max(84 * S, ship.maxSpeed * 95);
  if (ship.role === 'dreadnought') {
    if (ship.maxSpeed < .5 * S) return Math.max(32 * S, ship.maxSpeed * 85);
    return Math.max(72 * S, ship.maxSpeed * 90);
  }
  return Math.max(100 * S, ship.maxSpeed * 140);
}

/** Brake to combat speed by first contact, allowing for the other hull's
 * closing velocity. Extra half-length lets the bow arrive before the centre. */
export function travelLimit(ship: ShipState, gap: number, closing: number): number {
  const engine = .25 + .75 * ship.subsystems.engines;
  const speed = ship.maxSpeed * engine;
  const clear = gap - ship.lengthKm * .5 - .3 * S;
  if (clear <= 0) return 0;
  const limit = (ship.faction === 'reaper' ? 4.5 * S : TRAVEL_SPEED) * engine;
  const v = speed + closing;
  return Math.min(limit, Math.sqrt(v * v + 2 * TRAVEL_THRUST * engine * clear) - closing);
}

export function spendTravelPower(ship: ShipState, dt: number): void {
  // Never raise a partially depleted barrier, inflict damage, or manufacture a hit.
  const available = ship.barriers - RESERVE * ship.maxBarriers;
  if (available > 0) ship.barriers -= Math.min(available, DRAW_PER_SECOND * ship.maxBarriers * dt);
}
