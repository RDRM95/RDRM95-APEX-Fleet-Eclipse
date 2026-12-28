import { Euler, MathUtils, Mesh, Quaternion, Vector3, type Object3D } from 'three';
import { SIM_DT } from '@/simulation/battle';
import type { ShipState } from '@/simulation/types';
import type { BuiltShip } from './ships';
import { contactHeight, legLift, legOffset, legPhase, legX, legZ, SUPPORT, TOE_LEAD, transfer, walkerBeat, walkerBeatSeconds, walkerDrive, WATER_CONTACT } from './stride';

type Walker = Pick<ShipState, 'id' | 'role' | 'heading' | 'prevHeading' | 'vel' | 'surfaceRoute'>
  & Partial<Pick<ShipState, 'pos' | 'prevPos' | 'lengthKm'>>;

/** Clearance above the planted pose in hull lengths. Read interpolated
 * motion, never integrate a second flight path on the render thread. */
function clearance(s:Walker, alpha:number) {
  if (!s.surfaceRoute || !s.lengthKm || !s.pos) return 0;
  return Math.max(0,MathUtils.lerp(s.prevPos?.y ?? s.pos.y,s.pos.y,alpha)/s.lengthKm-.44);
}
const KM = 10;
const euler = new Euler();
const yawOf = (s: Walker, alpha: number) => Math.atan2(
  -MathUtils.lerp(s.prevHeading.x, s.heading.x, alpha),
  -MathUtils.lerp(s.prevHeading.z, s.heading.z, alpha));
/** Compression travels from the leg hinges to the mantle, with a short rebound. */
function compress(beat: number): number {
  const age = beat - Math.floor(beat);
  return Math.sin(age * 19) * Math.exp(-age * 8) * (1 - age);
}

/** The mantle rises over the shoulders, ventral eye toward the march. */
export function getWalkerAttitude(ship: Walker, time: number, alpha: number, out: Quaternion): Quaternion {
  const beat = walkerBeat(ship, time - (1 - alpha) * SIM_DT);
  const altitude=clearance(ship,alpha);
  const drive = walkerDrive(ship)*(1-MathUtils.smoothstep(altitude,0,.11));
  const small = ship.role === 'reaper_destroyer';
  const cycle = Math.PI * beat;
  const pitch = Math.PI / 2 + (small ? .12 : .178) +
    ((small ? .023 : .018) * Math.cos(2 * cycle - .6) - .029 * compress(beat)) * drive;
  const lean = (small ? .043 : .024) * Math.sin(cycle + .41) * drive;
  const yaw = yawOf(ship, alpha) + (small ? .048 : .026) * Math.cos(cycle - .28) * drive;
  // Raise the ventral eye into the direction of flight after the feet
  // have left the water. Rotate about the pitch axis, never scale the mesh.
  const raised=MathUtils.smoothstep(altitude,.065,small?1.60:.62);
  return out.setFromEuler(euler.set(MathUtils.lerp(pitch,Math.PI-.17,raised), yaw, lean, 'YZX'));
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
  toe: Vector3;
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
      x: side * length * legX(small,front),
      z: length * legZ(small,front),
      offset: legOffset(side, front),
      foot: new Vector3(), toe: new Vector3(), strike: NaN,
    });
  }
  legs.set(built.group, out);
  return out;
}

const goal = new Vector3(), reach = new Vector3(), knee = new Vector3(), bend = new Vector3();
const inverse = new Quaternion(), unrotate = new Quaternion();
const flightShoulder = new Quaternion(), flightElbow = new Quaternion();

/** Place after flight articulation. World-locked stance, diagonal pairs, brief double support. */
export function poseWalker(ship: Walker, built: BuiltShip, time: number, alpha: number): void {
  const group = built.group, small = ship.role === 'reaper_destroyer';
  const bones = legs.get(group) ?? measure(built, small);
  const beat = walkerBeat(ship, time - (1 - alpha) * SIM_DT);
  const yaw = yawOf(ship, alpha), sin = Math.sin(yaw), cos = Math.cos(yaw);
  const halfStride = walkerBeatSeconds(ship);
  const altitude=clearance(ship,alpha);
  const drive = walkerDrive(ship)*(1-MathUtils.smoothstep(altitude,0,.11));
  // The body settles onto the planted pair while the bent knees absorb
  // the load. Absolute height also holds the pose still on repeated frames.
  const heave = (small ? .019 : .011) * Math.sin(beat * Math.PI) ** 2;
  const drop = (small ? .037 : .021) * compress(beat);
  // Ease the body over the quay independently of each sharp toe contact.
  const shore = Math.min(Math.abs(group.position.x) - 7.5, Math.max(20 - group.position.z, group.position.z - 32));
  const level = WATER_CONTACT * (1 - MathUtils.smoothstep(shore, -.65, .65));
  const fold=MathUtils.smoothstep(altitude,.015,small?.62:.39);
  const since=ship.surfaceRoute ? time-(1-alpha)*SIM_DT-ship.surfaceRoute.land : -1;
  const settle=since>=0 ? Math.sin(since*(small?8:3.8))*Math.exp(-since*(small?5:2.7))*.044 : 0;
  group.position.y = level*(1-fold) + built.lengthUnits*(.44+altitude+(heave-drop)*drive-settle);
  getWalkerAttitude(ship, time, alpha, group.quaternion);
  inverse.copy(group.quaternion).invert();
  for (const leg of bones) {
    // Flight articulation ran first. As the machine leaves the deck, let
    // that rig carry the limbs. Retire stale footprints before the landing.
    if (fold>0) {
      leg.strike=NaN;
      if (fold===1) continue;
      flightShoulder.copy(leg.shoulder.quaternion);
      flightElbow.copy(leg.elbow.quaternion);
    }
    const phase = legPhase(beat,leg.offset);
    const step = Math.round(beat - phase);
    const x = group.position.x + cos * leg.x + sin * leg.z;
    const z = group.position.z - sin * leg.x + cos * leg.z;
    const stride = KM*halfStride*(1-MathUtils.smoothstep(altitude,0,.11));
    const dx = ship.vel.x * stride, dz = ship.vel.z * stride;
    if (leg.strike !== step) {
      leg.foot.set(x + dx * (TOE_LEAD - phase), 0, z + dz * (TOE_LEAD - phase));
      leg.foot.y = contactHeight(leg.foot.x,leg.foot.z);
      leg.strike = step;
    }
    goal.copy(leg.foot);
    if (phase > SUPPORT) {
      const t = (phase - SUPPORT) / (2 - SUPPORT);
      const f = transfer(t);
      goal.x += (x + dx * (2 + TOE_LEAD - phase) - goal.x) * f;
      goal.z += (z + dz * (2 + TOE_LEAD - phase) - goal.z) * f;
      const target = contactHeight(x + dx * (2 + TOE_LEAD - phase), z + dz * (2 + TOE_LEAD - phase));
      goal.y = MathUtils.lerp(leg.foot.y,target,f) + built.lengthUnits * legLift(small,t) * drive;
    }
    // Until the rig picks up the leg, draw the heel up with the shoulder.
    goal.y+=altitude*built.lengthUnits;
    leg.toe.copy(goal);
    solve(leg, group);
    if (fold>0) {
      leg.shoulder.quaternion.slerp(flightShoulder,fold);
      leg.elbow.quaternion.slerp(flightElbow,fold);
    }
  }
}

function solve(leg:Leg, group:Object3D) {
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

type Fall = { start: Vector3; tilt: Quaternion };
const falls = new WeakMap<Object3D,Fall>();
const axis = new Vector3(0,0,1), tilt = new Quaternion();

/** Replace the flying death roll with the knees yielding and the mantle
 * falling away from the harbour. The last planted feet act as pivots. */
export function collapseWalker(built: BuiltShip, fraction: number) {
  const group=built.group;
  const bones=legs.get(group);
  if(!bones?.length) return;
  let fall=falls.get(group);
  if(!fall) {
    fall={start:group.position.clone(),tilt:group.quaternion.clone()};
    falls.set(group,fall);
  }
  const length=built.lengthUnits;
  const side=fall.start.x<0?-1:1;
  const f=MathUtils.clamp(fraction,0,1);
  const buckle=MathUtils.smoothstep(f,.02,.36);
  const tip=Math.max(0,(f-.17)/.83)**2;
  const dip=(length<3?.214:.292)*tip + .045*buckle;
  group.position.copy(fall.start);
  group.position.y-=length*dip;
  group.position.x+=side*length*(.018*buckle+.222*tip);
  group.quaternion.copy(fall.tilt).premultiply(tilt.setFromAxisAngle(axis,-side*(.067*buckle+1.31*tip)));
  inverse.copy(group.quaternion).invert();
  for(const leg of bones) {
    goal.copy(leg.toe);
    goal.y=MathUtils.lerp(goal.y,contactHeight(goal.x,goal.z),buckle);
    solve(leg,group);
  }
}
