import { addScaled, cross, dot, length, normalize, scale, sub, v3, type Vec3 } from '@/core/vec3';
import type { AttackBearing } from './manoeuvre';
import type { ShipState } from './types';

/** A frigate keeps its assigned flank. Across the face of that station it
 * alternates two running legs, banking high on one and low on the other.
 * Change legs on crossing the shoulder, never on a shared clock. Steering
 * remains subject to ordinary acceleration, damage and traffic avoidance. */
export interface ScreenLeg {
  target: string;
  side: number;
  bank?: { phase: number; at: number };
}

export function crossScreen(ship: ShipState, target: ShipState, station: Vec3, bearing: AttackBearing,
                            leg: ScreenLeg, distance: number, range: number, time: number): Vec3 {
  const outward = sub(station, target.pos);
  const radius = length(outward);
  if (radius < .1 || distance >= range || ship.maxSpeed <= 0) return station;
  const displacement = sub(ship.pos, station);
  // Blend in only after the ship has reached the flank. Do not pull an
  // approaching frigate out of formation or across a neighbour's track.
  const blend = Math.min(1, (range - distance) / (.13 * range), (radius * .65 - length(displacement)) / (.23 * radius));
  if (blend <= 0) return station;
  const normal = scale(outward, 1 / radius);
  const east = Math.abs(normal.y) < .96 ? normalize(v3(normal.z, 0, -normal.x)) : normalize(v3(0, normal.z, -normal.y));
  const across = addScaled(scale(east, bearing.up), cross(normal, east), bearing.right);
  const high = cross(normal, across);
  const width = radius * .32;
  const x = dot(displacement, across);
  if (leg.target !== target.id) {
    leg.target = target.id;
    if (ship.isNormandy) leg.bank = undefined;
    const drift = dot(ship.vel, across);
    leg.side = Math.abs(drift) > .08 * ship.maxSpeed ? Math.sign(drift) : bearing.up < 0 ? -1 : 1;
  }
  if (ship.isNormandy && ship.acceleration > 0) {
    // Joker carries his speed through a banked, climbing pass and rolls
    // down the opposite shoulder. Enter tangent to the incoming drift.
    const arc = leg.bank ??= {
      phase: Math.atan2(-dot(ship.vel, high), dot(ship.vel, across)), at: time,
    };
    const span = Math.min(width * 1.3, 1.25 * ship.maxSpeed ** 2 / ship.acceleration);
    const rate = Math.min(.8 * ship.maxSpeed / span, Math.sqrt(.65 * ship.acceleration / span), ship.turnRate * .8);
    arc.phase += rate * Math.min(.1, Math.max(0, time - arc.at));
    arc.at = time;
    // Lead the critically damped arrival controller through the turn.
    // Vary the steepness with the bend, then restore the firing radius.
    const phase = arc.phase + 2 * Math.atan(.5 * rate * ship.maxSpeed / ship.acceleration);
    const height = .75 * Math.cos(phase) + .1 * Math.sin(phase * 2);
    const radiusVector = addScaled(addScaled(outward, across, span * blend * Math.sin(phase)), high, span * blend * height);
    return addScaled(target.pos, radiusVector, radius / length(radiusVector));
  }
  // Anticipate the turn using a fraction of the stopping distance.
  const speed = dot(ship.vel, across);
  const lead = Math.min(.3 * width, speed * speed / Math.max(.01, 3 * ship.acceleration));
  if (leg.side * x >= width * .76 - lead) leg.side *= -1;
  const hit = Math.max(0, 1 - (time - ship.lastHitAt) / 3);
  const span = width * blend * leg.side;
  const rise = .52 - .32 * (x / width) ** 2 + hit * .36;
  // Project back onto the same engagement sphere. No extra range, hit
  // penalty or teleport is granted for this manoeuvre.
  const direction = addScaled(addScaled(outward, across, span), high, span * rise);
  return addScaled(target.pos, direction, radius / length(direction));
}

/** The motion controller already restricts side thrust on long transfers.
 * Within the final approach it permits full lateral thrust to meet a slot,
 * which makes a battleship snap sideways whenever the target changes.
 * Limit the lateral *command* there while retaining axial braking and the
 * independent clearance force. At rest the final station stays identical. */
export function trimHeavyCourse(ship: ShipState, station: Vec3): Vec3 {
  if (ship.acceleration <= 0 || ship.maxSpeed <= 0) return station;
  const delta = sub(station, ship.pos);
  if (length(delta) >= Math.max(8, ship.lengthKm * 3)) return station;
  // advanceMotion uses a critically damped PD controller. Its neutral
  // point is the hull's position extrapolated one response time ahead.
  const response = Math.max(.4, ship.maxSpeed / ship.acceleration);
  const demand = addScaled(delta, ship.vel, -response);
  const sideways = addScaled(demand, ship.heading, -dot(demand, ship.heading));
  const side = length(sideways);
  const fraction = ship.role === 'cruiser' ? .62 : ship.role === 'reaper_capital' ? .30 : .42;
  const limit = ship.acceleration * response * response * .25 * fraction;
  return side <= limit ? station : addScaled(station, sideways, limit / side - 1);
}

/** A firing station is a destination, not permission to make flank speed
 * backwards. Limit the requested cross-track and astern velocity separately
 * in hull space. The normal arrival controller still spends acceleration to
 * brake, and nearby hulls keep full authority to demand urgent separation. */
export function combatStride(ship: ShipState, station: Vec3): Vec3 {
  if (ship.maxSpeed <= 0 || ship.acceleration <= 0) return station;
  const offset = sub(station, ship.pos);
  const fore = dot(offset, ship.heading);
  const side = addScaled(offset, ship.heading, -fore);
  const beam = length(side);
  const light = ship.role === 'frigate' || ship.role === 'reaper_destroyer';
  // A moving hull coasts when the station is one response time ahead.
  const stride = ship.maxSpeed * Math.max(.4, ship.maxSpeed / ship.acceleration);
  const astern = stride * (light ? .28 : .18);
  const sideways = stride * (light ? .66 : ship.role === 'cruiser' ? .55 : .43);
  if (fore >= -astern && beam <= sideways) return station;
  if (fore < 0 && ship.faction !== 'reaper') {
    // Keep sliding through the formation on the chosen flank while
    // the weaker forward thrusters open a little more range.
    return addScaled(addScaled(ship.pos, ship.heading, Math.max(-astern, fore)), side,
      beam > sideways ? sideways / beam : 1);
  }
  // Preserve the bearing. Clipping each axis independently makes
  // adjacent tracks converge and can send a Reaper into reverse.
  const factor = Math.max(beam / sideways, -fore / astern);
  return addScaled(ship.pos, offset, 1 / factor);
}
