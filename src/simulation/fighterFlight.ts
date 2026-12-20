import { add, addScaled, cross, dot, length, normalize, scale, sub, v3, type Vec3 } from '@/core/vec3';
import type { MovementGoal } from './ai';
import { isCapitalShip } from './fireControl';
import { isFixedDefence } from './defence';
import type { ShipState } from './types';

/** Stations may have a carrier or dreadnought role for their loadout. Their
 * centre never moves, so the wing can turn sooner, cover the approach to
 * the station, and keep making passes until recalled for rearm. */
export function mobileCapital(target: ShipState): boolean {
  return isCapitalShip(target) && !isFixedDefence(target.classId);
}

/** Formation-wide roll plane, chosen once for each four-craft wing. */
export interface Flight {
  lateral: number;
  vertical: number;
  pass?: { target: string; axis: Vec3; offset: Vec3; exit?: Vec3; until: number };
  runs: number;
  thrust?: Vec3;
}

export function flightFor(index: number): Flight {
  // Golden-angle spacing avoids a procession of wings in one plane.
  const angle = 0.65 + index * Math.PI * (3 - Math.sqrt(5));
  return { lateral: Math.cos(angle), vertical: Math.sin(angle), runs: 0 };
}

/** A stable perpendicular even for a pass straight down onto the line. */
function across(flight: Flight, axis: Vec3): Vec3 {
  const right = Math.abs(axis.y) < 0.98 ? normalize(v3(axis.z, 0, -axis.x)) : v3(1, 0, 0);
  const rise = normalize(cross(axis, right));
  return addScaled(scale(right, flight.lateral), rise, flight.vertical);
}

/** A continuous flight command for the existing acceleration-limited motion
 * controller. A stationary goal at a wing or ship centre brakes to a stop.
 * Instead move the goal forward by the controller's velocity lag and ask for
 * lateral thrust into a bank. An about-face bleeds speed without reversing
 * the craft in place. The normal separation field and engine limits apply. */
function steer(ship: ShipState, aim: Vec3, cruise: number, bank: Vec3, flight: Flight, contact?: Vec3): MovementGoal {
  const v = length(ship.vel);
  const forward = v > ship.maxSpeed * .08 ? scale(ship.vel, 1 / v) : ship.heading;
  const course = normalize(aim);
  const cosine = dot(forward, course);
  let side = addScaled(course, forward, -cosine);
  if (cosine < -.8) {
    // Close to dead astern, remember which way to roll instead of alternating
    // sides every time the target moves across the tail.
    side = addScaled(side, addScaled(bank, forward, -dot(forward, bank)), (-cosine - .8) * 3.5);
  }
  const thrust = Math.max(1e-6, ship.acceleration);
  const response = Math.max(.4, ship.maxSpeed / thrust);
  const longitudinal = Math.max(-.72, Math.min(1, (cruise * ship.maxSpeed - v) / thrust * 1.7));
  const lateral = Math.min(4.5, .92 * Math.sqrt(1 - longitudinal * longitudinal) / Math.max(.001, length(side)));
  const steering = addScaled(scale(forward, longitudinal), side, lateral);
  flight.thrust = scale(steering, thrust);
  const position = addScaled(addScaled(ship.pos, ship.vel, response), flight.thrust, response * response * .25);
  // Lay the nose towards an opponent only on the forward leg. Heading otherwise
  // follows the actual velocity via the usual turn-rate controller.
  const face = contact && dot(forward, normalize(sub(contact, ship.pos))) > .53 ? contact : undefined;
  return { position, speedFraction: 1, face };
}

/** Close a moving formation slot without treating it as a parking place.
 * Stay on the leader's wake while the wing turns through the pass. */
export function flyWing(ship: ShipState, leader: ShipState, station: Vec3, sprint: number,
                        lead: Vec3, leaderFlight: Flight): MovementGoal {
  const response = Math.max(.4, ship.maxSpeed / Math.max(.01, ship.acceleration));
  // Follow the lead craft's bank with simultaneous thrust. Following just
  // its last position breaks a wing apart on every turn.
  const correction = addScaled(sub(station, ship.pos), sub(leader.vel, ship.vel), 2);
  const force = leaderFlight.thrust ? add(leaderFlight.thrust, correction) : correction;
  const position = addScaled(addScaled(ship.pos, ship.vel, response), force, response * response * .25);
  const face = dot(normalize(ship.vel), normalize(sub(lead, ship.pos))) > .53 ? lead : undefined;
  return { position, speedFraction: 1, face, sprint };
}

/** A spent wing returning to screen the line sweeps through its station
 * instead of parking in the sights of whichever capital it just passed. */
export function screenSweep(ship: ShipState, station: Vec3, axis: Vec3, time: number, flight: Flight): MovementGoal {
  flight.pass = undefined;
  const crossing = across(flight, axis);
  const a = time * .41 + flight.vertical * 3;
  const point = addScaled(addScaled(station, crossing, 1.8 * Math.sin(a)), axis, 1.7 * Math.cos(a));
  return steer(ship, sub(point, ship.pos), .56, crossing, flight);
}

/** Latch a crossing relative to a moving target. Pass above or below the
 * silhouette, fly out past it, then bank back for a fresh run. A dogfight
 * uses a shorter break and actively follows the opposing pilot. */
export function fighterRun(ship: ShipState, target: ShipState, lead: Vec3, distance: number,
                           time: number, flight: Flight): MovementGoal {
  const capital = mobileCapital(target);
  const dogfight = target.role === 'fighter';
  const interceptor = dogfight && ship.weapons.every(w => w.def.antiSmall);
  const speed = Math.max(.01, ship.maxSpeed);
  const to = sub(target.pos, ship.pos);
  let pass = flight.pass;
  if (!pass || pass.target !== target.id || pass.until <= time) {
    // Select a consistent arc through the target's transverse plane. On
    // later passes favour the side the craft's momentum already carries it.
    const axis = normalize(sub(lead, ship.pos));
    let offset = across(flight, axis);
    if (dot(offset, ship.vel) < -.2 * speed) offset = scale(offset, -1);
    pass = flight.pass = { target: target.id, axis, offset, until: time + 12 };
  }
  const radius = target.radiusKm * 1.4 + (dogfight ? .06 : capital ? .32 : .14);
  const relative = dot(to, pass.axis);
  const overshot = distance < radius + (dogfight ? .35 : 1.9) && dot(to, ship.vel) < 0;
  if (!pass.exit && (relative < radius * .55 || distance < radius * 1.1 || overshot)) {
    const forward = length(ship.vel) > .25 * speed ? normalize(ship.vel) : ship.heading;
    pass.exit = normalize(addScaled(forward, pass.offset, .28));
    pass.until = time + (capital ? 2.7 : interceptor ? .46 : dogfight ? .75 : 2.2);
    flight.runs++;
  }
  if (pass.exit) return steer(ship, pass.exit, capital ? .76 : interceptor ? .55 : .64, pass.offset, flight);
  // A wing weaves into the pass on its chosen roll plane. A short extra
  // jink on taking a hit never changes the simulation RNG or damage model.
  const evade = Math.max(0, 1 - (time - ship.lastHitAt) / 1.5);
  const weave = Math.min(1, Math.max(0, (distance - radius - .5) / 3));
  const side = cross(pass.axis, pass.offset);
  const offset = addScaled(scale(pass.offset, radius), side,
    weave * (.38 * Math.sin(relative * 1.12 + flight.runs) + evade * .74));
  const toward = add(sub(lead, ship.pos), offset);
  const banking = dot(ship.vel, toward) < 0;
  const cruise = banking ? .40 : interceptor ? .52 : dogfight ? .69 : capital ? .7 : .58;
  return steer(ship, toward, cruise, pass.offset, flight, target.pos);
}
