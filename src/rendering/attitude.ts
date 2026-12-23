import * as THREE from 'three';
import { SIM_DT } from '@/simulation/battle';
import type { ShipState } from '@/simulation/types';

/**
 * The roll a hull holds about its own long axis, in radians. Drawing only: headings, hit geometry and the
 * simulation are untouched.
 *
 * A hull's drawn orientation was the shortest turn from "ahead" to its heading and nothing else, so every hull on
 * one heading sat at exactly the same angle. On Alliance ships that reads as a fleet in formation. On Reapers,
 * whose limbs make the roll of each hull plain to see, forty of them tilted alike read as one model pasted forty
 * times. There is no up in space and nothing makes a Reaper keep the same side toward the ecliptic as its
 * neighbour: each now holds its own roll and a few degrees of its own trim, fixed for the battle from its
 * identity, and sways about the roll slowly enough that it is a mass adjusting and not a wobble.
 */
export const REAPER_ROLL = {
  /** The most a hull's held roll differs from level. */
  capital: 0.38, // 22 degrees
  destroyer: 0.55, // 31 degrees
  /** The most a hull's bow is held off its heading, in yaw and in pitch: its own trim, as fixed as its roll. */
  capitalTrim: 0.07, // 4 degrees
  destroyerTrim: 0.1, // 6 degrees
  /** The slow sway about the held roll, and its period in seconds. */
  sway: 0.03,
  swaySeconds: 23,
} as const;

const LEVEL = new THREE.Euler();
/**
 * The attitude a hull is drawn at for a heading (of length one): its bow on the heading and its deck up, by the
 * battle's level. That is the simulation's own frame for a hull (its mounts are placed by the heading's bearing,
 * its hull contacts by a level right and up), so what is drawn is where the simulation has it.
 *
 * Until 7 Dec 2026 a hull was drawn at the shortest turn from "ahead" (+z) to its heading. For a heading near
 * astern that turn is about whichever axis happens to be nearest: a hull heading away and climbing a degree was
 * turned end over end and drawn on its back, and one a degree to port of it stayed upright. A fleet coming about
 * rolled as it turned; from a bridge the planet was overhead.
 */
export function hullAttitude(heading: { x: number; y: number; z: number }, out: THREE.Quaternion): THREE.Quaternion {
  const climb = Math.asin(Math.max(-1, Math.min(1, heading.y)));
  // Straight up or down there is no bearing to speak of: the bow is put on the heading and the bearing left at 0.
  const bearing = Math.abs(heading.x) + Math.abs(heading.z) > 1e-9 ? Math.atan2(heading.x, heading.z) : 0;
  return out.setFromEuler(LEVEL.set(-climb, bearing, 0, 'YXZ'));
}

const held = new WeakMap<object, { roll: number; phase: number; yaw: number; pitch: number }>();

/** A number in [0, 1) from a hull's identity and a salt: the same for the same hull in every run. */
function fromIdentity(id: string, salt: number): number {
  let hash = 2166136261 ^ salt;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  // Mix the low bits up: consecutive hull numbers differ only in their last characters.
  hash ^= hash >>> 15; hash = Math.imul(hash, 2246822519); hash ^= hash >>> 13;
  return (hash >>> 0) / 4294967296;
}

/** The roll this hull holds, without the sway: zero for anything that is not a Reaper hull. */
export function heldRoll(ship: Pick<ShipState, 'id' | 'role' | 'faction'>): number {
  if (ship.role !== 'reaper_capital' && ship.role !== 'reaper_destroyer') return 0;
  let found = held.get(ship);
  if (!found) {
    const limit = ship.role === 'reaper_capital' ? REAPER_ROLL.capital : REAPER_ROLL.destroyer;
    const trim = ship.role === 'reaper_capital' ? REAPER_ROLL.capitalTrim : REAPER_ROLL.destroyerTrim;
    // Not near level: between three tenths of the limit and all of it, either way. Drawn evenly across the whole
    // range, a third of the hulls sat within a few degrees of level and of one another.
    const side = fromIdentity(ship.id, 5) < 0.5 ? -1 : 1;
    found = { roll: side * (0.3 + 0.7 * fromIdentity(ship.id, 1)) * limit, phase: fromIdentity(ship.id, 2) * Math.PI * 2,
      yaw: (fromIdentity(ship.id, 3) * 2 - 1) * trim, pitch: (fromIdentity(ship.id, 4) * 2 - 1) * trim };
    held.set(ship, found);
  }
  return found.roll;
}

/** The roll to draw this hull at now. `seconds` is battle time. */
export function hullRoll(ship: Pick<ShipState, 'id' | 'role' | 'faction'>, seconds: number): number {
  const roll = heldRoll(ship);
  if (ship.role !== 'reaper_capital' && ship.role !== 'reaper_destroyer') return 0;
  return roll + REAPER_ROLL.sway * Math.sin(seconds * (Math.PI * 2 / REAPER_ROLL.swaySeconds) + held.get(ship)!.phase);
}

/** The yaw and pitch a hull's bow is held off its heading: zero for anything that is not a Reaper hull. */
export function heldTrim(ship: Pick<ShipState, 'id' | 'role' | 'faction'>): { yaw: number; pitch: number } {
  heldRoll(ship);
  const found = held.get(ship);
  return found ? { yaw: found.yaw, pitch: found.pitch } : { yaw: 0, pitch: 0 };
}

const OFFSET = new THREE.Quaternion();
const EULER = new THREE.Euler();
/**
 * The turn to apply to a hull after it has been pointed along its heading: its trim, then its roll with any
 * banking added. Null where there is nothing to apply. The detailed model and the batched copy of a hull both
 * use this, so a hull does not change attitude when it changes level of detail.
 */
export function attitudeOffset(ship: Pick<ShipState, 'id' | 'role' | 'faction'>, seconds: number, bank = 0): THREE.Quaternion | null {
  // Crossing the vertical can turn the level frame upside down. Roll the
  // visible model back by that amount without bending the actual drive jet.
  if (ship.role === 'fighter') bank += rolls.get(ship)?.horizon ?? 0;
  // Do not allocate a zero-valued trim per conventional hull on a fleet frame.
  if (ship.role !== 'reaper_capital' && ship.role !== 'reaper_destroyer')
    return bank ? OFFSET.setFromEuler(EULER.set(0, 0, bank, 'YXZ')) : null;
  const roll = bank + hullRoll(ship, seconds);
  const trim = held.get(ship)!;
  return OFFSET.setFromEuler(EULER.set(trim.pitch, trim.yaw, roll, 'YXZ'));
}

type Flight = Pick<ShipState, 'role' | 'prevHeading' | 'heading' | 'vel'> & Partial<Pick<ShipState, 'maxSpeed' | 'turnRate' | 'isNormandy'>>;

// Maximum lean about the hull axis and response rate (rad, 1/s). These are
// animating the model only. A frigate can heel into a turn, while the same
// manoeuvre takes a capital several seconds to shift through a few degrees.
const RESPONSE = {
  fighter:          { limit: 1.17, rate: 12.5 },
  frigate:          { limit: .31,  rate: 5.8 },
  cruiser:          { limit: .11,  rate: 3.2 },
  dreadnought:      { limit: .032, rate: 1.55 },
  carrier:          { limit: .042, rate: 1.7 },
  reaper_destroyer: { limit: .135, rate: 3.6 },
  reaper_capital:   { limit: .048, rate: 1.35 },
};

interface RollState { at: number; angle: number; velocity: number; x: number; z: number; horizon: number }
const rolls = new WeakMap<object, RollState>();

/** Near a vertical loop, a tiny change in course can move the bow's bearing
 * through half a circle. Remove the rotation this adds about the long axis.
 * The fighter then rolls out of the loop at a bounded rate on the way down. */
function carryHorizon(state: RollState, hx: number, hz: number, hy: number, dt: number): void {
  const pole = THREE.MathUtils.smoothstep(Math.abs(hy), .76, .96);
  // At exactly vertical hullAttitude uses bearing zero.
  if (Math.abs(hx) + Math.abs(hz) <= 1e-9) { hx = 0; hz = 1; }
  if (pole) {
    const bearing = Math.atan2(state.z * hx - state.x * hz, state.x * hx + state.z * hz);
    state.horizon -= pole * hy * bearing;
    if (state.horizon > Math.PI) state.horizon -= 2 * Math.PI;
    if (state.horizon < -Math.PI) state.horizon += 2 * Math.PI;
  }
  state.x = hx;
  state.z = hz;
  if (state.horizon) {
    const recover = Math.min(2.3, Math.abs(state.horizon) * 4.5) * (1 - pole) * dt;
    state.horizon = Math.sign(state.horizon) * Math.max(0, Math.abs(state.horizon) - recover);
    if (Math.abs(state.horizon) < 1e-5) state.horizon = 0;
  }
}

/** Track yaw relative to the hull's available turn rate. A hull rotating on
 * station stays upright. In flight the velocity vector lags the bow, so the
 * hull gradually levels as it accelerates onto the new course. */
function bankDemand(s: Flight, hx: number, hz: number): number {
  const vx = s.vel.x, vy = s.vel.y, vz = s.vel.z;
  const speedSq = vx * vx + vy * vy + vz * vz;
  if (speedSq < 1e-10) return 0;
  const top = s.maxSpeed ?? Math.sqrt(speedSq);
  const underway = Math.min(1, Math.sqrt(speedSq) / (.65 * top));
  const turn = s.prevHeading.x * s.heading.z - s.prevHeading.z * s.heading.x;
  const authority = Math.max(1e-5, (s.turnRate ?? 1) * SIM_DT);
  const yaw = THREE.MathUtils.clamp(turn / authority, -1, 1);
  const slip = (vx * hz - vz * hx) / top;
  // Only Joker leans the frigate deep into a slip. The rate filter
  // below still drives every camera and detail level from one angle.
  if (s.isNormandy) return .62 * underway * THREE.MathUtils.clamp(yaw + slip * .85, -1, 1);
  return RESPONSE[s.role].limit * underway * THREE.MathUtils.clamp(yaw * 1.08 + slip * .48, -1, 1);
}

/** Exact critically damped step on the battle clock. The camera, the fully
 * detailed ship and the instanced copy all sample the same response. Repeated
 * draws at one simulation time, including a pause, cannot wind the bank up.
 * Without a clock return the steady bank requested by the current turn. */
export function turnBank(s: Flight, hx: number, hz: number, seconds?: number, alpha = 1): number {
  if (!s.role || !s.vel || s.maxSpeed === 0) return 0;
  if (seconds === undefined) return bankDemand(s, hx, hz);
  const at = seconds - (1 - alpha) * SIM_DT;
  const prior = rolls.get(s);
  if (prior && at <= prior.at && prior.at - at <= SIM_DT + 1e-8) return prior.angle;
  const target = bankDemand(s, hx, hz);
  if (!prior) {
    // A new sighting in the middle of a turn should already be leaning.
    // A hull seen pulling away from rest first takes up the load.
    const angle = seconds <= SIM_DT ? 0 : target;
    const vertical = Math.abs(hx) + Math.abs(hz) <= 1e-9;
    rolls.set(s, { at, angle, velocity: 0, x: vertical ? 0 : hx, z: vertical ? 1 : hz, horizon: 0 });
    return angle;
  }
  const dt = at - prior.at;
  prior.at = at;
  if (dt < 0 || dt > 2) {
    prior.velocity = prior.horizon = 0;
    prior.x = hx;
    prior.z = hz;
    return prior.angle = target;
  }
  if (s.role === 'fighter') carryHorizon(prior, hx, hz, s.heading.y, dt);
  if (!target && Math.abs(prior.angle) + Math.abs(prior.velocity) < 1e-5)
    return prior.angle = prior.velocity = 0;
  const rate = RESPONSE[s.role].rate;
  const error = prior.angle - target;
  const momentum = (prior.velocity + error * rate) * dt;
  const decay = Math.exp(-rate * dt);
  prior.velocity = (prior.velocity - momentum * rate) * decay;
  return prior.angle = target + (error + momentum) * decay;
}

const DRAWN = new THREE.Quaternion();
/**
 * Which way a hull's own "up" points as it is drawn, at right angles to `heading` (the hull's drawn heading, of
 * length one). A camera that sits in or on a hull must use this, not the level of the battle: a hull is drawn with
 * its deck up (hullAttitude), then its bank and any held roll, so a banking fighter or a Reaper holding its own
 * roll is not level. A seat placed "above" such a hull by the battle's level is beside it.
 */
export function drawnUp(ship: Pick<ShipState, 'id' | 'role' | 'faction' | 'prevHeading' | 'heading' | 'vel'>, heading: THREE.Vector3, seconds: number, out: THREE.Vector3, alpha = 1): THREE.Vector3 {
  hullAttitude(heading, DRAWN);
  const offset = attitudeOffset(ship, seconds, turnBank(ship, heading.x, heading.z, seconds, alpha));
  if (offset) DRAWN.multiply(offset);
  out.set(0, 1, 0).applyQuaternion(DRAWN);
  // A Reaper's trim holds its bow a few degrees off its heading: keep only what is across the heading.
  out.addScaledVector(heading, -out.dot(heading));
  return out.lengthSq() > 1e-9 ? out.normalize() : out.set(0, 1, 0);
}
