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
    const drift = dot(ship.vel, across);
    leg.side = Math.abs(drift) > .08 * ship.maxSpeed ? Math.sign(drift) : bearing.up < 0 ? -1 : 1;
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
