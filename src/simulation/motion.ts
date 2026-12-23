import { addScaled, dot, length, v3 } from '@/core/vec3';
import { TRAVEL_BRAKE, TRAVEL_THRUST } from './travel';
import type { MovementGoal } from './ai';
import type { Flight } from './fighterFlight';
import type { ShipState } from './types';

/** Acceleration-limited arrival, independent of gun facing (mass-effect thrusters).
 * The old fixed arrival radius ignored stopping distance and lateral momentum.
 * A critically damped controller brakes both components rather than orbiting a
 * waypoint. Catalogue acceleration/speed remain the authoritative class limits.
 */
export function advanceMotion(ship: ShipState, goal: MovementGoal, dt: number, pilot?: Flight): void {
  if (dt <= 0) return;
  const health = Math.max(0,Math.min(1,ship.subsystems.engines));
  // No thrust means zero commanded acceleration — conserve inertial velocity.
  // Damaged but functional engines keep limited RCS capability.
  if (health <= 0.025 || ship.acceleration <= 0) {
    if (pilot) pilot.force = undefined;
    ship.engineThrust = 0;
    ship.inertialCoast = length(ship.vel) > 0.0001;
    ship.pos = addScaled(ship.pos, ship.vel, dt);
    return;
  }
  const engine = 0.25 + 0.75 * health;
  // A closing sprint raises both the speed limit and the thrust; everything below works in those terms.
  // A hull that is steering clear of a neighbour eases off: the clearance rules are tuned for combat speed, and at
  // twice that two frigates sprinting side by side touched before they could part.
  const avoid = goal.avoidanceAcceleration;
  const avoidLength = avoid ? length(avoid) : 0;
  const before = ship.vel;
  const initialSpeed = length(before);
  const avoiding = avoid ? avoidLength /
    Math.max(1e-9, ship.travel ? TRAVEL_THRUST * engine : ship.acceleration) : 0;
  const asked = Math.max(1, goal.sprint ?? 1);
  const sprint = ship.braking || (ship.travel && !goal.travelSpeed) ? 1
    : 1 + (asked - 1) * Math.max(0, 1 - avoiding * 2);
  const combat = ship.maxSpeed * engine;
  const travel = goal.travelSpeed ?? 0;
  // Match speed with a neighbouring hull on the same course. A small
  // sideways clearance request in a column must not stop forward progress.
  const braking = travel && goal.avoidanceAcceleration
    ? Math.max(0, -dot(goal.avoidanceAcceleration, ship.vel) / (Math.max(.001, initialSpeed) * TRAVEL_THRUST * engine)) : 0;
  const maxSpeed = travel
    ? combat + (travel - combat) * Math.max(0, 1 - braking * .45)
    : combat * Math.max(0, Math.min(1, goal.speedFraction)) * sprint;
  const acceleration = travel ? TRAVEL_THRUST * engine : ship.acceleration * engine * sprint;
  // The thrust that took a hull above its combat speed is still there to give way and to slow with. Easing the
  // sprint used to take the thrust away with the speed limit, at the moment a hull doing twice its combat speed
  // began to give way: it had half the thrust to shed twice the speed, and sprinting frigates grazed each other.
  // Steering for the goal keeps the eased figure, so the extra goes to giving way and not to pressing on.
  const carried = Math.min(asked, initialSpeed / Math.max(1e-9, combat));
  const thrust = travel || ship.travel || ship.braking ? TRAVEL_BRAKE * engine
    : ship.acceleration * engine * Math.max(sprint, carried);
  // This runs for every hull every tick. Keep intermediate vectors in
  // registers and preserve the component operation order for exact replays.
  const p = ship.pos;
  const ex = goal.position.x - p.x, ey = goal.position.y - p.y, ez = goal.position.z - p.z;
  const dist = Math.sqrt(ex * ex + ey * ey + ez * ez);

  // A full-speed hull needs v/a seconds to stop. Choose damping on that
  // timescale and retain a small numerical settling zone, not a hull-size dead
  // zone that can put short-range guns permanently outside firing range.
  const response = travel ? 1 : Math.max(0.4, ship.maxSpeed * engine * sprint / acceleration);
  const omega = 2 / response;
  const k = omega * omega, damping = 2 * omega;
  let fx = ex * k - before.x * damping;
  let fy = ey * k - before.y * damping;
  let fz = ez * k - before.z * damping;
  const forceLength = Math.sqrt(fx * fx + fy * fy + fz * fz);
  if (forceLength > acceleration) {
    const factor = acceleration / forceLength;
    fx *= factor; fy *= factor; fz *= factor;
  }
  if (pilot) {
    // Smooth normal thrust changes. Store the pilot's own request before
    // applying clearance so a near miss cannot bias the next frame.
    const last = pilot.force;
    if (last) {
      const dx = fx - last.x, dy = fy - last.y, dz = fz - last.z;
      const step = acceleration * dt * 4, change = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (change > step) {
        const factor = step / change;
        fx = last.x + dx * factor; fy = last.y + dy * factor; fz = last.z + dz * factor;
      }
    }
    pilot.force = v3(fx, fy, fz);
    if (avoid && avoiding > .35 && !ship.rearming) {
      const into = fx * avoid.x + fy * avoid.y + fz * avoid.z;
      if (into < 0) {
        const yieldFactor = -into * Math.min(1, (avoiding - .35) / .65) / dot(avoid, avoid);
        fx += avoid.x * yieldFactor; fy += avoid.y * yieldFactor; fz += avoid.z * yieldFactor;
      }
    }
  }
  if (avoid) {
    fx += avoid.x; fy += avoid.y; fz += avoid.z;
    const combined = Math.sqrt(fx * fx + fy * fy + fz * fz);
    if (combined > thrust) {
      const factor = thrust / combined;
      fx *= factor; fy *= factor; fz *= factor;
    }
  }
  // Visual and physical honesty: capital hulls cannot magically translate
  // sideways as fast as their powerful rear main engines accelerate forward.
  // Side RCS can still align formations, turn under fire and avoid collisions.
  // Fighters retain near-full vector thrust. These are class-wide AU/cutscene
  // manoeuvre parameters, not random per-ship animation.
  const facing = ship.heading;
  const axial = fx * facing.x + fy * facing.y + fz * facing.z;
  const ax = facing.x * axial, ay = facing.y * axial, az = facing.z * axial;
  const typicalLateralFraction = ship.role === 'fighter' ? 0.85 :
    ship.role === 'frigate' || ship.classId === 'utah_sr4' || ship.classId === 'normandy_sr3' ? 0.68 :
    ship.role === 'reaper_destroyer' ? 0.36 :
    ship.role === 'cruiser' ? 0.46 :
    ship.role === 'carrier' ? 0.24 :
    ship.role === 'reaper_capital' ? 0.12 :
    ship.role === 'dreadnought' ? 0.28 : 0.42;
  // Fine station keeping and collision avoidance use small omnidirectional
  // thrusters. Do not cripple the final arrival controller or clearance field
  // merely to prevent conspicuous sideways motion during powered cruising.
  const stationKeeping = Math.max(8, ship.lengthKm * 3);
  const lateralFraction = dist < stationKeeping || avoidLength > 1e-6
    ? 1 : typicalLateralFraction;
  // Slowing/braking is allowed through forward-facing RCS. Only forward
  // acceleration lights the dominant aft engine; inertia alone does not.
  fx = ax + (fx - ax) * lateralFraction;
  fy = ay + (fy - ay) * lateralFraction;
  fz = az + (fz - az) * lateralFraction;
  const actual = Math.sqrt(fx * fx + fy * fy + fz * fz);
  if (actual > thrust) {
    const factor = thrust / actual;
    fx *= factor; fy *= factor; fz *= factor;
  }
  const drive = fx * facing.x + fy * facing.y + fz * facing.z;
  ship.engineThrust = Math.max(0, Math.min(1, Math.max(0, drive) / acceleration));
  ship.inertialCoast = ship.engineThrust < 0.065 && initialSpeed > ship.maxSpeed * 0.04;
  let vx = before.x + fx * dt, vy = before.y + fy * dt, vz = before.z + fz * dt;
  const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
  if (speed > maxSpeed && speed > 0) {
    const factor = maxSpeed / speed;
    vx *= factor; vy *= factor; vz *= factor;
  }
  // Keep acceleration bounded while braking toward the new speed limit.
  const dx = vx - before.x, dy = vy - before.y, dz = vz - before.z;
  const dvLength = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dvLength > thrust * dt) {
    const factor = thrust * dt / dvLength;
    vx = before.x + dx * factor; vy = before.y + dy * factor; vz = before.z + dz * factor;
  }
  // An order, sudden hit or target switch can interrupt a run before its
  // planned brake point. Retain deceleration until the excess speed is gone.
  ship.braking = !travel && !!(ship.travel || ship.braking) && Math.sqrt(vx * vx + vy * vy + vz * vz) > combat + .00001;
  if (dist < 0.002 && initialSpeed <= acceleration * dt &&
      Math.sqrt(vx * vx + vy * vy + vz * vz) <= acceleration * dt &&
      (!avoid || avoidLength < acceleration * 0.01)) {
    ship.pos = { ...goal.position };
    ship.vel = v3();
    if (pilot) pilot.force = undefined;
    ship.engineThrust = 0;
    ship.inertialCoast = false;
  } else {
    // Keep old position and velocity objects valid for interpolation and
    // fighter steering. Only these two vectors escape an ordinary update.
    ship.vel = v3(vx, vy, vz);
    const half = dt * .5;
    ship.pos = v3(p.x + (before.x + vx) * half, p.y + (before.y + vy) * half, p.z + (before.z + vz) * half);
  }
}
