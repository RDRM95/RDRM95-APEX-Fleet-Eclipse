import type { Vec3 } from '@/core/vec3';

/**
 * The player's hand on one ship's helm: what the keys make of the ship's heading and throttle, before any of it
 * is sent to the simulation. Pure, so it can be tested without a battle.
 *
 * A key held turns the ship: the heading asked for is kept a fixed angle ahead of the ship's own, so it goes on
 * turning at its own rate for as long as the key is down. Let go, the ship steadies on the heading it has.
 */
export interface Helm {
  shipId: string;
  /** The heading asked for, of length one. */
  heading: Vec3;
  /** 0 stopped to 1 full ahead. */
  throttle: number;
  /** Whether a turn or climb key was down at the last step. */
  turning: boolean;
  /** What was last sent to the simulation, and when (seconds). */
  sent?: { heading: Vec3; throttle: number; at: number };
}

export interface HelmInput {
  /** −1 to port, 1 to starboard. */
  turn: number;
  /** −1 down, 1 up. */
  climb: number;
  /** −1 less throttle, 1 more. */
  power: number;
  /** All stop. */
  stop: boolean;
}

const rad = (deg: number): number => (deg * Math.PI) / 180;
/** How far ahead of the ship's own heading a held key asks for: enough that every hull turns at its full rate. */
export const HELM_LEAD = { yaw: rad(40), pitch: rad(24) } as const;
/** A ship under the helm is not stood on its nose or its tail. */
export const HELM_CLIMB_LIMIT = rad(50);
/** Throttle gained or lost a second while its key is held: stopped to full in under two seconds. */
export const THROTTLE_RATE = 0.6;
/** The simulation is told of a change no more often than this (seconds), and only of a change worth telling. */
export const HELM_SEND_EVERY = 0.08, HELM_SEND_ANGLE = rad(0.5), HELM_SEND_THROTTLE = 0.02;

/** Start with the ship as it is: its own heading, and the share of its speed it is making. */
export function takeHelm(shipId: string, heading: Vec3, speedShare: number): Helm {
  return { shipId, heading: { ...heading }, throttle: Math.max(0, Math.min(1, speedShare)), turning: false };
}

/** A heading turned to starboard by `yaw` and raised by `pitch` (radians), held within the climb limit. */
export function turned(heading: Vec3, yaw: number, pitch: number): Vec3 {
  const bearing = Math.atan2(heading.x, heading.z) + yaw;
  const climb = Math.max(-HELM_CLIMB_LIMIT, Math.min(HELM_CLIMB_LIMIT, Math.asin(Math.max(-1, Math.min(1, heading.y))) + pitch));
  return { x: Math.sin(bearing) * Math.cos(climb), y: Math.sin(climb), z: Math.cos(bearing) * Math.cos(climb) };
}

/** One step of the helm: `actual` is the ship's own heading now, `dt` in seconds of the wall clock. */
export function steerHelm(helm: Helm, input: HelmInput, actual: Vec3, dt: number): void {
  helm.throttle = input.stop ? 0 : Math.max(0, Math.min(1, helm.throttle + input.power * THROTTLE_RATE * dt));
  if (input.turn || input.climb) {
    helm.heading = turned(actual, input.turn * HELM_LEAD.yaw, input.climb * HELM_LEAD.pitch);
    helm.turning = true;
  } else if (helm.turning) {
    // Let go: steady on the heading the ship has.
    helm.heading = turned(actual, 0, 0);
    helm.turning = false;
  }
}

/** Whether what the helm asks for has changed enough, and long enough since the last time, to tell the simulation. */
export function helmDue(helm: Helm, now: number): boolean {
  const sent = helm.sent;
  if (!sent) return true;
  if (now - sent.at < HELM_SEND_EVERY) return false;
  const cos = sent.heading.x * helm.heading.x + sent.heading.y * helm.heading.y + sent.heading.z * helm.heading.z;
  return Math.acos(Math.max(-1, Math.min(1, cos))) > HELM_SEND_ANGLE || Math.abs(sent.throttle - helm.throttle) > HELM_SEND_THROTTLE
    // All stop and full ahead are told exactly, however small the last step to them was.
    || ((helm.throttle === 0 || helm.throttle === 1) && sent.throttle !== helm.throttle);
}

export function helmSent(helm: Helm, now: number): void {
  helm.sent = { heading: { ...helm.heading }, throttle: helm.throttle, at: now };
}
