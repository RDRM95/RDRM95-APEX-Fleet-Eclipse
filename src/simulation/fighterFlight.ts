import { add, addScaled, cross, dot, length, normalize, scale, sub, v3, type Vec3 } from '@/core/vec3';
import type { MovementGoal } from './ai';
import { isCapitalShip } from './fireControl';
import { isFixedDefence } from './defence';
import { flightDoctrine } from './squadrons';
import type { ShipState } from './types';

/** Stations may have a carrier or dreadnought role for their loadout. Their
 * centre never moves, so the wing can turn sooner, cover the approach to
 * the station, and keep making passes until recalled for rearm. */
export function mobileCapital(target: ShipState): boolean {
  return isCapitalShip(target) && !isFixedDefence(target.classId);
}

/** The autonomous Oculus slews straight to a sensor contact. The piloted
 * flight model carries a bank and a pilot's forward sight through a pass. */
export function usesPilotControls(ship: ShipState): boolean {
  return ship.role === 'fighter' && ship.classId !== 'reaper_oculus';
}

/** Formation-wide roll plane, chosen once for each four-craft wing. */
export interface Flight {
  lateral: number;
  vertical: number;
  /** Computed once on deployment, never at render frequency. */
  ingressX: number;
  ingressY: number;
  clear: number;
  span?: Vec3;
  pass?: { target: string; axis: Vec3; offset: Vec3; exit?: Vec3; until: number };
  runs: number;
  thrust?: Vec3;
  /** AI angular velocity and commanded thrust, carried across contacts. */
  turn?: Vec3;
  force?: Vec3;
}

export function flightFor(index: number, faction: ShipState['faction'] = 'alliance'): Flight {
  // Golden-angle spacing breaks up the approach. Geth flights instead
  // share a common plane, duration and line of advance.
  const doctrine = flightDoctrine(faction);
  const lane = faction === 'geth' ? 0 : index * Math.PI * (3 - Math.sqrt(5));
  const angle = .65 + lane;
  // Keep the same three-dimensional spread, but avoid turning most of an
  // attack into a vertical loop when a wing drew a near-polar angle.
  const vertical = .64 * Math.sin(angle);
  const lateral = Math.sign(Math.cos(angle)) * Math.sqrt(1 - vertical * vertical);
  return { lateral, vertical, runs: 0, ingressX: doctrine.span * Math.sin(lane),
    ingressY: doctrine.rise * Math.cos(lane), clear: doctrine.clear };
}

/** Carry the pilot's turn through a merge. Tracking angular velocity in
 * world space keeps a bank over a pole free of Euler-angle wrap. Aim along
 * the next 170 ms of velocity change when flying by feel. A sight target
 * was already computed relative to the position at the start of the tick. */
export function turnFighter(ship: ShipState, flight: Flight, face: Vec3 | undefined,
                            before: Vec3, speed: number, dt: number): void {
  const h = ship.heading;
  const turn = flight.turn ??= v3();
  const limit = ship.turnRate * (.3 + .7 * ship.subsystems.engines);
  let x = 0, y = 0, z = 0;
  if (face || speed > ship.maxSpeed * .15) {
    const aim = face ? sub(face, ship.prevPos) : addScaled(ship.vel, sub(ship.vel, before), .17 / dt);
    const axis = cross(h, aim);
    const sine = length(axis);
    const behind = dot(h, aim) < 0;
    if (behind && sine < 1e-6) {
      // Directly astern, keep the existing turn or pick a stable wing side.
      const normal = length(turn) > 1e-5 ? normalize(turn) : cross(h, across(flight, h));
      x = normal.x * limit;
      y = normal.y * limit;
      z = normal.z * limit;
    } else if (sine > 1e-9) {
      // Proportional on final alignment, full rate for a hard break.
      const gain = behind ? limit / sine : Math.min(limit / sine, 5 / length(aim));
      x = axis.x * gain;
      y = axis.y * gain;
      z = axis.z * gain;
    }
  }
  const dx = x - turn.x, dy = y - turn.y, dz = z - turn.z;
  const change = Math.sqrt(dx * dx + dy * dy + dz * dz);
  // About four tenths of a second to wind up a full turn. Ease the last
  // correction over several ticks, including when the craft slows to dock.
  const blend = Math.min(dt / (.075 + dt), limit * 2.75 * dt / Math.max(1e-9, change));
  turn.x += dx * blend;
  turn.y += dy * blend;
  turn.z += dz * blend;
  const rate = length(turn);
  if (rate < 1e-7) return;
  // A damaged engine can reduce the available rate mid-turn.
  const step = dt * Math.min(1, limit / rate);
  ship.heading = normalize(addScaled(h, cross(turn, h), step));
}

/** A stable perpendicular even for a pass straight down onto the line. */
function across(flight: Flight, axis: Vec3): Vec3 {
  const right = Math.abs(axis.y) < 0.98 ? normalize(v3(axis.z, 0, -axis.x)) : v3(1, 0, 0);
  const rise = normalize(cross(axis, right));
  return addScaled(scale(right, flight.lateral), rise, flight.vertical);
}

function smooth(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

/** Track a forward contact within a shallow cone. As the line of sight
 * sweeps across the nose, progressively release it to the flight path.
 * Snapping from aim to velocity at the merge used to throw the pilot's
 * view across nearly sixty degrees, then immediately back again. */
function sight(ship: ShipState, forward: Vec3, contact: Vec3): Vec3 | undefined {
  const to = sub(contact, ship.pos);
  const projected = dot(forward, to);
  if (projected <= .1) return;
  const d = length(to);
  const tracking = usesPilotControls(ship) ? .96 : .86;
  const blend = tracking * smooth((projected / d - .72) / .27) * smooth((projected - .1) / .74);
  if (!blend) return;
  return addScaled(addScaled(ship.pos, forward, 1 - blend), to, blend / d);
}

/** Respect the forward arc throughout rendezvous. A distant contact can
 * change while a wing is still closing on its new leader. */
export function transitSight(ship: ShipState, lead: Vec3): Vec3 | undefined {
  if (!usesPilotControls(ship)) return lead;
  const speed = length(ship.vel);
  return sight(ship, speed > ship.maxSpeed * .15 ? scale(ship.vel, 1 / speed) : ship.heading, lead);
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
  const face = contact && sight(ship, forward, contact);
  return { position, speedFraction: 1, face };
}

export function bankToContact(ship: ShipState, lead: Vec3, flight: Flight): MovementGoal {
  const bearing = sub(lead, ship.pos);
  return steer(ship, bearing, .63, across(flight, normalize(bearing)), flight, lead);
}

/** Close a moving formation slot without treating it as a parking place.
 * Stay on the leader's wake while the wing turns through the pass. */
export function flyWing(ship: ShipState, leader: ShipState, station: Vec3, sprint: number,
                        lead: Vec3 | undefined, leaderFlight: Flight): MovementGoal {
  const response = Math.max(.4, ship.maxSpeed / Math.max(.01, ship.acceleration));
  // Follow the lead craft's bank with simultaneous thrust. Following just
  // its last position breaks a wing apart on every turn.
  const correction = addScaled(sub(station, ship.pos), sub(leader.vel, ship.vel), 2);
  let force = leaderFlight.thrust ? add(leaderFlight.thrust, correction) : correction;
  // A wingmate cutting the inside corner can overtake the lead pilot.
  // Restore forward thrust into the turn rather than braking to zero
  // and sliding backwards to the station. The ordinary thrust cap and
  // immediate hull avoidance are still applied by advanceMotion.
  const v = length(ship.vel);
  if (v < ship.maxSpeed * .55 && usesPilotControls(ship)) {
    const forward = v > ship.maxSpeed * .15 ? scale(ship.vel, 1 / v) : ship.heading;
    const needed = (ship.maxSpeed * .46 - v) * 2 - dot(force, forward);
    if (needed > 0) force = addScaled(force, forward, needed);
  }
  const position = addScaled(addScaled(ship.pos, ship.vel, response), force, response * response * .25);
  const face = lead && (usesPilotControls(ship) ? transitSight(ship, lead) : sight(ship, normalize(ship.vel), lead));
  return { position, speedFraction: 1, face, sprint };
}

/** A spent wing returning to screen the line sweeps through its station
 * instead of parking in the sights of whichever capital it just passed. */
export function screenSweep(ship: ShipState, station: Vec3, axis: Vec3, _time: number, flight: Flight): MovementGoal {
  flight.pass = undefined;
  const crossing = across(flight, axis);
  // A wide patrol circuit with enough room to coast along the fleet.
  const delta = sub(ship.pos, station);
  const x = dot(delta, crossing), z = dot(delta, axis);
  // Look ahead on the ellipse from the craft's actual position. A late
  // arrival should never reverse to meet a clock-driven moving point.
  const a = Math.atan2(x / 4.3, z / 3.5) - .71;
  const point = addScaled(addScaled(station, crossing, 4.3 * Math.sin(a)), axis, 3.5 * Math.cos(a));
  return steer(ship, sub(point, ship.pos), .56, crossing, flight);
}

/** Latch a crossing relative to a moving target. Pass above or below the
 * silhouette, fly out past it, then bank back for a fresh run. A dogfight
 * uses a shorter break and actively follows the opposing pilot. */
export function fighterRun(ship: ShipState, target: ShipState, lead: Vec3, distance: number,
                           time: number, flight: Flight): MovementGoal {
  // Keep a safe outbound line when the contact is destroyed or the wing
  // retargets. Resetting the pass at that instant caused a hard reversal.
  const piloted = usesPilotControls(ship);
  if (piloted && flight.pass?.exit && flight.pass.until > time && flight.pass.target !== target.id)
    return steer(ship, flight.pass.exit, .67, flight.pass.offset, flight);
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
  // Fly through a merge even when the other fighter turns to match our
  // speed. In a parallel chase neither nose ever crosses the old aim plane.
  const merge = dogfight && distance < radius + speed * .31;
  const relative = dot(to, pass.axis);
  const overshot = distance < radius + (dogfight ? .35 : 1.9) && dot(to, ship.vel) < 0;
  if (!pass.exit && (relative < radius * .55 || distance < radius * 1.1 || overshot || merge)) {
    const forward = length(ship.vel) > .25 * speed ? normalize(ship.vel) : ship.heading;
    // Separate toward open space when the other pilot flies parallel.
    const drift = dogfight ? (dot(pass.offset, to) > 0 ? -.23 : .23) : .14;
    pass.exit = normalize(addScaled(forward, pass.offset, drift));
    // Wings clear the same contact at slightly different times without
    // consuming simulation RNG. Interceptors turn back first.
    const duration = capital ? 2.7 : interceptor ? 1.8 : dogfight || !piloted ? 2.2 : 2.5;
    pass.until = time + duration + flight.clear + flight.vertical * .31;
    flight.runs++;
  }
  if (pass.exit) return steer(ship, pass.exit, capital ? .76 : interceptor ? .69 : .67, pass.offset, flight);
  // Keep a clear line on the chosen side. A hit can prompt one modest
  // course correction outside the merge. No periodic slalom on approach.
  const evade = Math.max(0, 1 - (time - ship.lastHitAt) / 1.5);
  let toward = addScaled(sub(lead, ship.pos), pass.offset, radius);
  if (evade > 0 && distance > radius + .5) {
    const amount = .43 * evade * smooth((distance - radius - .5) / 3);
    toward = addScaled(toward, cross(pass.axis, pass.offset), amount);
  }
  const banking = dot(ship.vel, toward) < 0;
  const inbound = interceptor ? .61 : dogfight ? .68 : capital ? .7 : .58;
  const cruise = banking ? (dogfight ? .57 : .51) : inbound;
  return steer(ship, toward, cruise, pass.offset, flight, target.pos);
}
