import { set, type Vec3 } from '@/core/vec3';
import type { ShipState } from '@/simulation/types';

type Stepper = Pick<ShipState, 'id' | 'role'>;
type Walker = Stepper & Pick<ShipState, 'pos' | 'heading' | 'vel' | 'lengthKm'>;

export const walkerBeatSeconds = (ship: Pick<ShipState, 'role'>) =>
  ship.role === 'reaper_destroyer' ? .94 : 3.72;

/** Match the inlet and the open water north of the bridge. Inputs in kilometres. */
export const walkerOnLand = (xKm:number, zKm=0) => Math.abs(xKm) > .75 && (zKm <= 2 || zKm >= 3.2);

// The inlet surface sits at -.045 render units. Sink the tip a little below it.
export const WATER_CONTACT = -.055;
export const contactHeight = (x:number, z:number) => walkerOnLand(x / 10, z / 10) ? 0 : WATER_CONTACT;

/** Continuous half-strides in simulation time. Each integer is a support group touching down. */
export function walkerBeat(ship: Stepper, time: number): number {
  let offset = 0;
  for (let i = 0; i < ship.id.length; i++) offset = (offset * 31 + ship.id.charCodeAt(i)) & 255;
  return time / walkerBeatSeconds(ship) + (offset * 97 & 255) / 128;
}

export const walkerDrive = (ship: Pick<ShipState,'vel'|'role'>) =>
  Math.min(1, Math.hypot(ship.vel.x, ship.vel.z) / (ship.role === 'reaper_destroyer' ? .024 : .018));

/** The two diagonal feet share a touchdown. Their opposite pair stays planted for a little longer. */
export const legOffset = (side:number, front:boolean) => (side > 0) === front ? 0 : 1;
export const legX = (small:boolean, front:boolean) => small ? (front ? .21 : .26) : (front ? .148 : .19);
export const legZ = (small:boolean, front:boolean) => small ? (front ? -.26 : .097) : (front ? -.19 : .053);
export const TOE_LEAD = .58;
export const SUPPORT = 2 * TOE_LEAD;
export const legPhase = (beat:number, offset:number) => beat - (Math.floor((beat-offset)/2)*2 + offset);

/** Lift slowly at first. The tip hangs at the apex, then drops hard just before contact. */
export function legLift(small:boolean, swing:number):number {
  return (small ? .10 : .056) * 4 * swing * swing * (1 - swing * swing);
}
export const transfer = (swing:number) => swing * swing * (3 - 2*swing);

/** Position of one toe in render units, where +Z in the walking frame points aft.
 * pos, vel and heading describe the body at time. No additional scale applied to the hull.
 * Used by shoreline interactions and urban collisions without reading any scene graph. */
export function walkerFoot<T extends Vec3>(s:Walker, time:number, side:1|-1, front:boolean, out:T):T {
  const small = s.role === 'reaper_destroyer';
  const length = s.lengthKm * 10;
  const phase = legPhase(walkerBeat(s,time),legOffset(side,front));
  const swing = Math.max(0, (phase - SUPPORT) / (2 - SUPPORT));
  const x = side * length * legX(small,front), z = length * legZ(small,front);
  const stride = 10 * walkerBeatSeconds(s) * (TOE_LEAD - phase + 2*transfer(swing));
  const cos = -s.heading.z, sin = -s.heading.x;
  set(out,
    s.pos.x*10 + cos*x + sin*z + stride*s.vel.x,
    length * legLift(small,swing) * walkerDrive(s),
    s.pos.z*10 - sin*x + cos*z + stride*s.vel.z,
  );
  out.y += contactHeight(out.x, out.z);
  return out;
}
