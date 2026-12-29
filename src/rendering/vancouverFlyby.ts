import { MathUtils, Vector3 } from 'three';
import { reliefFleet } from '@/simulation/vancouver';
import type { ShipState } from '@/simulation/types';
import type { CityFrame, CityPose } from './vancouverShots';

/** Inspect the flight line once, at a cut. Prefer a healthy fighter
 * sweeping across the inlet or diving back towards the action. The low
 * frigate patrols keep this angle available after the wing is gone.
 * Restrict the search to aircraft and escorts — several ground vehicles
 * also use a frigate or fighter as the base of their simulation model. */
export function pickFlyby(ships: readonly ShipState[], previous?: string): ShipState | undefined {
  // On successive cuts let each allied flight cross the frame. Continue
  // to prefer a live fighter over a larger escort on the next bank.
  const last=previous && ships.find(s=>s.id===previous)?.fleetId;
  const next=last==='van-guard'?'van-unsc':last==='van-unsc'?'van-covenant':'van-guard';
  let best:ShipState|undefined, score=-Infinity;
  for (const s of ships) {
    if ((s.fleetId !== 'van-guard' && !reliefFleet(s.fleetId)) || !s.alive || s.escaped || s.rearming || (s.rearmTimer ?? 0) > 0) continue;
    const fighter = s.role === 'fighter';
    const cruiser = s.role==='cruiser' && reliefFleet(s.fleetId);
    if (!fighter && !cruiser && s.role !== 'frigate') continue;
    const strength = (s.hull+s.barriers) / Math.max(1,s.maxHull+s.maxBarriers);
    const inbound = s.vel.x*s.pos.x + s.vel.z*s.pos.z < 0;
    const range = Math.abs(s.pos.x) + Math.abs(s.pos.z);
    const change = !last||s.fleetId===last?0:s.fleetId===next?10:5;
    // The two incoming wings fan out over opposite banks. An outboard
    // camera looks back across the group instead of through its wingman.
    const flank = reliefFleet(s.fleetId) ? Math.min(3,Math.abs(s.pos.x))*.9 : 0;
    const weight = (fighter ? 100 : cruiser ? -20 : 0) + change + flank + 3*strength + 2*Math.abs(s.vel.x) - 1.6*s.vel.y +
      (inbound ? .55 : 0) - s.pos.y*.65 - .18*range - (s.id===previous ? 4 : 0);
    if (weight>score) { score=weight; best=s; }
  }
  return best;
}

/** A local pan across the aircraft, or a bank over its wing. The aircraft
 * supplies the actual translation. Keep the skyline as a reference through
 * a roll and limit the pan rate when directly over a moving subject. */
export class FlybyCamera {
  private readonly anchor = new Vector3();
  private readonly axis = new Vector3();
  private readonly right = new Vector3();
  private readonly vertical = new Vector3();
  private yaw = 0;
  private pitch = 0;
  private initialized = false;
  private sign = 1;

  pose(frame:CityFrame, variant:number, side:1|-1, pose:CityPose):void {
    const {from,to,dt,age,hold,aspect,fov,held} = frame;
    const {eye,look,up} = pose;
    const {position:p,velocity:v,heading} = from;
    const t = MathUtils.clamp(age/Math.max(.001,hold),0,1);
    const escort = from.role!=='fighter';
    // Keep the last position through a breakup. Looking at the upper
    // body leaves room beneath it for buildings, footfalls and the pier.
    if (to) {
      this.anchor.copy(to.position);
      if (to.surface) this.anchor.y+=to.size*.08;
    } else if (!this.initialized) this.anchor.set(-10,3,4);
    const dir = this.axis.subVectors(this.anchor,p);
    const span = Math.hypot(dir.x,dir.z);
    const yaw = span>.02 ? Math.atan2(dir.x,dir.z) : this.initialized ? this.yaw : Math.atan2(heading.x,heading.z);
    const pitch = MathUtils.clamp(Math.atan2(dir.y,span),-1.14,.19);
    if (!this.initialized) {
      this.yaw=yaw; this.pitch=pitch;
      // Use the actual crossing direction. At deployment, before the
      // thrust comes up, the requested side breaks the tie.
      const cross=v.z*Math.sin(yaw)-v.x*Math.cos(yaw);
      this.sign=Math.abs(cross)>.18 ? Math.sign(cross) : side;
      this.initialized=true;
    } else if (!held) {
      const step = Math.max(0,dt), limit=.76*step;
      const pan = Math.atan2(Math.sin(yaw-this.yaw),Math.cos(yaw-this.yaw));
      this.yaw+=MathUtils.clamp(pan*(1-Math.exp(-7*step)),-limit,limit);
      this.pitch+=MathUtils.clamp((pitch-this.pitch)*(1-Math.exp(-7*step)),-limit,limit);
    }

    // The second pass trades the steep view down to the walker for the
    // long city horizon, rising from just above one wing to high quarter.
    const ride = variant%2!==0;
    const turn = t*t*(3-2*t);
    const az = this.yaw + (ride ? side*(.63-.8*turn) : 0);
    const tilt = ride ? Math.max(this.pitch,-.23-.47*turn) : this.pitch;
    dir.set(Math.sin(az)*Math.cos(tilt),Math.sin(tilt),Math.cos(az)*Math.cos(tilt));
    const right = this.right.set(-Math.cos(az),0,Math.sin(az));
    const vertical = this.vertical.crossVectors(right,dir);
    // Use a wider city lens while retaining the user's choice of zoom.
    pose.fov=fov+(ride?13:10);
    const scale = Math.tan(pose.fov*Math.PI/360);
    const narrow = Math.min(1,Math.max(.2,aspect));
    const size = Math.max(.04,from.size);
    // The first wing can be lost within seconds of deployment. Stage the
    // closest pass early and give the larger escorts a longer crossing.
    const travel = (t-.39)*(escort?4.3:8.6);
    const depth = size/(scale*narrow) * (ride ? 1.17+.93*turn : Math.hypot(1.05,travel));
    const width = depth*scale*Math.min(aspect,1.86);
    // In the pan, a straight lateral move crosses the field at closest
    // approach. In the bank the wing stays in the lower third instead.
    const offset = ride ? side*width*(.28-.43*turn) :
      this.sign*width*.56*travel/Math.hypot(.75,travel);
    const high = (ride ? -.28 : -.18)*depth*scale;
    eye.copy(p).addScaledVector(dir,-depth).addScaledVector(right,-offset).addScaledVector(vertical,-high);
    // Vancouver's antennas peak below the flight deck. Keep a low escort
    // camera above them when looking up at a capital on a portrait screen.
    eye.y=Math.max(5.85,eye.y);
    look.copy(eye).addScaledVector(dir,depth);
    const bank = ride ? side*(.15-.24*turn) : this.sign*.04*Math.cos(Math.PI*t);
    up.copy(vertical).addScaledVector(right,bank).normalize();
  }
}
