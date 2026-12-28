import { groundUnit } from './homeGuard';

/**
 * Battlespace compression. Catalogue ranges and speeds are expressed in
 * "nominal km"; the simulation multiplies every distance and speed by this
 * factor so that a two-kilometre Reaper and a forty-kilometre engagement
 * range can share a camera frame. Ship lengths are NOT scaled, so hulls read
 * at their true relative sizes. Flight times, closing times and the balance
 * are unaffected because speeds and ranges scale together.
 */
export const BATTLESPACE_SCALE = 0.4;

/** User-facing distances are in unscaled km. */
export const FTL_MIN_OPENING_KM = 300;
/** At intermediate distances a commander may opt in, but neither side jumps by default. */
export const FTL_COMMAND_KM = 140;
export const FTL_TRANSIT_SECONDS = 1.6;
export const FTL_SPOOL_SECONDS = 6;
export const FTL_MIN_EXIT_KM = 80;

/** Only distances printed on instruments. Orders still use the engine's nominal coordinates. */
export function displayScale(ship: {fleetId: string; pos?: {y:number}}): number {
  // Guard fleets share IDs. Only the lunar deployment sits below the orbital plane.
  return ship.fleetId?.startsWith('van-') || (groundUnit(ship) && (ship.pos?.y ?? 0) >= 0) ? 1 : BATTLESPACE_SCALE;
}
