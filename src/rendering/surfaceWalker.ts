import { Euler, MathUtils, Mesh, Quaternion, Vector3, type Object3D } from 'three';
import { SIM_DT } from '@/simulation/battle';
import type { ShipState } from '@/simulation/types';
import type { BuiltShip } from './ships';
import { walkerBeat, walkerBeatSeconds } from './stride';

type Walker = Pick<ShipState, 'id' | 'role' | 'heading' | 'prevHeading' | 'vel'>;
const KM = 10;
const euler = new Euler();
const yawOf = (s: Walker, alpha: number) => Math.atan2(
  -MathUtils.lerp(s.prevHeading.x, s.heading.x, alpha),
  -MathUtils.lerp(s.prevHeading.z, s.heading.z, alpha));
const pace = (s: Walker) => Math.min(1, Math.hypot(s.vel.x, s.vel.z) / (s.role === 'reaper_destroyer' ? .012 : .025));

/** The mantle rises over the shoulders, ventral eye toward the march. */
export function getWalkerAttitude(ship: Walker, time: number, alpha: number, out: Quaternion): Quaternion {
  const beat = walkerBeat(ship, time - (1 - alpha) * SIM_DT);
  const drive = pace(ship);
  const pitch = Math.PI / 2 + .16 + .014 * Math.cos(beat * 2 * Math.PI - .6) * drive;
  const lean = .023 * Math.sin(beat * Math.PI) * drive;
  return out.setFromEuler(euler.set(pitch, yawOf(ship, alpha), lean, 'YZX'));
}

interface Leg {
  shoulder: Object3D;
  elbow: Object3D;
  socket: Vector3;
  upper: Vector3;
  lower: Vector3;
  a: number;
  b: number;
  x: number;
  z: number;
  offset: number;
  foot: Vector3;
  strike: number;
}

const legs = new WeakMap<Object3D, Leg[]>();

/** Measure the actual cloned skeleton and claw tips once. No extra geometry. */
function measure(built: BuiltShip, small: boolean): Leg[] {
  const model = built.group.getObjectByName('reaper-model-root');
  const out: Leg[] = [];
  if (!model) return out;
  const scale = model.scale.x;
  const length = built.lengthUnits;
  for (const shoulder of model.children) {
    if (shoulder.userData.reaperRig !== 'shoulder') continue;
    const index = shoulder.userData.index;
    // A capital's two short outriggers remain articulated above the ground.
    if (!small && index < 2) continue;
    const elbow = shoulder.getObjectByName('reaper-elbow');
    const claw = elbow?.getObjectByName('reaper-claw');
    if (!elbow || !(claw instanceof Mesh)) continue;
    const p = claw.geometry.getAttribute('position');
    let tip = 0;
    for (let i = 1; i < p.count; i++) if (p.getZ(i) > p.getZ(tip)) tip = i;
    const lower = new Vector3().fromBufferAttribute(p, tip);
    const side = index % 2 ? -1 : 1;
    const front = index >= (small ? 2 : 4);
    out.push({
      shoulder, elbow, socket: shoulder.position.clone().multiplyScalar(scale).add(model.position),
      a: elbow.position.length() * scale, b: lower.length() * scale,
      upper: elbow.position.clone().normalize(), lower: lower.normalize(),
      x: side * length * (small ? (front ? .21 : .26) : (front ? .148 : .19)),
      z: length * (small ? (front ? -.26 : .115) : (front ? -.19 : .053)),
      offset: (side > 0) === front ? 0 : 1,
      foot: new Vector3(), strike: NaN,
    });
  }
  legs.set(built.group, out);
  return out;
}

const goal = new Vector3(), reach = new Vector3(), knee = new Vector3(), bend = new Vector3();
const inverse = new Quaternion(), unrotate = new Quaternion();

/** Place after flight articulation. World-locked stance, diagonal pairs, brief double support. */
export function poseWalker(ship: Walker, built: BuiltShip, time: number, alpha: number): void {
  const group = built.group, small = ship.role === 'reaper_destroyer';
  const bones = legs.get(group) ?? measure(built, small);
  const beat = walkerBeat(ship, time - (1 - alpha) * SIM_DT);
  const yaw = yawOf(ship, alpha), sin = Math.sin(yaw), cos = Math.cos(yaw);
  const halfStride = walkerBeatSeconds(ship);
  const drive = pace(ship);
  getWalkerAttitude(ship, time, alpha, group.quaternion);
  inverse.copy(group.quaternion).invert();
  for (const leg of bones) {
    const step = Math.floor((beat - leg.offset) / 2) * 2 + leg.offset;
    const phase = beat - step;
    const x = group.position.x + cos * leg.x + sin * leg.z;
    const z = group.position.z - sin * leg.x + cos * leg.z;
    const dx = ship.vel.x * KM * halfStride, dz = ship.vel.z * KM * halfStride;
    if (leg.strike !== step) {
      leg.foot.set(x + dx * (.58 - phase), 0, z + dz * (.58 - phase));
      leg.strike = step;
    }
    goal.copy(leg.foot);
    if (phase > 1.16) {
      const t = (phase - 1.16) / .84;
      const f = t * t * (3 - 2 * t);
      goal.x += (x + dx * (2.58 - phase) - goal.x) * f;
      goal.z += (z + dz * (2.58 - phase) - goal.z) * f;
      goal.y = built.lengthUnits * (small ? .073 : .039) * drive * Math.sin(Math.PI * t) ** 2;
    }
    // Two rigid segments. Solve the knee in the plane through the hip,
    // planted toe and outward pole, then convert both rotations to local space.
    reach.copy(goal).sub(group.position).applyQuaternion(inverse).sub(leg.socket);
    const d = MathUtils.clamp(reach.length(), Math.abs(leg.a - leg.b) + .0001, leg.a + leg.b - .0001);
    reach.normalize();
    const along = (d * d + leg.a * leg.a - leg.b * leg.b) / (2 * d);
    bend.set(Math.sign(leg.x), leg.z < 0 ? -.7 : .5, 0);
    bend.addScaledVector(reach, -bend.dot(reach)).normalize();
    knee.copy(reach).multiplyScalar(along).addScaledVector(bend, Math.sqrt(Math.max(0, leg.a * leg.a - along * along)));
    reach.multiplyScalar(d).sub(knee);
    leg.shoulder.quaternion.setFromUnitVectors(leg.upper, knee.normalize());
    unrotate.copy(leg.shoulder.quaternion).invert();
    leg.elbow.quaternion.setFromUnitVectors(leg.lower, reach.applyQuaternion(unrotate).normalize());
  }
}
