import { MathUtils, Vector3 } from 'three';
import { CITY_SITES } from '@/simulation/vancouver';
import type { CityFrame, CityPose } from './vancouverShots';

type Clear = (eye:Vector3, look:Vector3)=>boolean;
const street = (x:number) => (Math.round(x/1.65-.5)+.5)*1.65;

/** Stand at a junction, keeping the road as a fixed reference for the
 * walk cycle. The city is 100 metres per render unit. Find the intersection
 * once at the cut, including the end of the short walk along the lane. */
export class StreetCamera {
  private readonly start = new Vector3();
  private readonly step = new Vector3();
  private ready = false;

  constructor(private readonly clear:Clear) {}

  private choose(frame:CityFrame, variant:number, side:number) {
    const {position:p,velocity:v,size} = frame.from;
    const big = size>8, air = p.y>size*.72;
    const range = air ? Math.max(8,p.y*.92) : big ? [ .58,.47,.76 ][variant]*size : 2.25;
    const aim = p.clone(), end = new Vector3(), eye = new Vector3();
    let best = -Infinity;
    const tryCorner = (x:number,z:number,priority:number) => {
      // Cut the search off at the shore, cruise terminal and gun aprons.
      if (Math.abs(x)<7.8 || Math.abs(x)>34 || z>19.3 || z< -30 ||
          (x>0 && x<10.5 && z>5.6 && z<14.4) ||
          CITY_SITES.some(s=>(x-10*s.x)**2+(z-10*s.z)**2<2.4)) return;
      const distance = Math.hypot(p.x-x,p.z-z);
      if (!air && distance < size*.38+.32) return;
      eye.set(x,.018,z);
      const alongZ = Math.abs(z-p.z)>Math.abs(x-p.x);
      const dx = alongZ ? 0 : .084*Math.sign(p.x-x);
      const dz = alongZ ? .084*Math.sign(p.z-z) : 0;
      end.set(x+dx,.018,z+dz);
      aim.copy(p);
      if (!this.clear(eye,aim)) return;
      aim.addScaledVector(v,Math.min(5,frame.rate*frame.hold));
      if (!this.clear(end,aim)) return;
      // Reward an open view down to where the legs meet the pavement.
      aim.y = air ? p.y-size*.3 : size*.09;
      const score=priority + (this.clear(eye,aim)?3:0)-Math.abs(distance/range-1)*4;
      if (score<=best) return;
      best=score;
      this.start.copy(eye);
      this.step.set(dx,0,dz);
    };
    const lane=street(p.x), cross=street(p.z);
    for (const offset of [0,-1,1]) {
      const z=street(Math.min(18.9,p.z-range))+offset*1.65;
      tryCorner(lane,z,variant===0?4:-1);
      tryCorner(street(p.x+range*side)+offset*1.65,cross,variant===1?6:1);
      tryCorner(street(p.x-range*side)+offset*1.65,cross,variant===1?5:0);
      for (const sign of [side,-side])
        tryCorner(street(p.x+sign*range*.55),street(p.z-range*.84)+offset*1.65,variant===2?4:variant===1?2:0);
    }
    // The quay runs the length of the inlet. It also covers machines
    // wading outside the street grid and air-only approaches.
    for (const x of [-7.8,7.8]) for (const z of [p.z-2, p.z-6, p.z-range, 1, -13])
      tryCorner(x,Math.min(19,z),-1);
    if (best===-Infinity) this.start.set(-7.8,.018,MathUtils.clamp(p.z-5,-21,18));
    this.ready=true;
  }

  pose(frame:CityFrame,variant:number,side:number,out:CityPose) {
    if (!this.ready) this.choose(frame,variant,side);
    const {from,age,hold,fov,aspect}=frame;
    const t=MathUtils.smoothstep(age/hold,0,1);
    const p=from.position;
    out.eye.copy(this.start).addScaledVector(this.step,t);
    const d=Math.max(.05,Math.hypot(p.x-out.eye.x,p.z-out.eye.z));
    const top=Math.atan2(p.y+from.size*.52,d);
    const feet=Math.atan2(Math.max(0,p.y-from.size*.47),d);
    const tilt=feet+(top-feet)*(variant===1 ? .57-.12*t : .445+.135*t);
    out.look.set(p.x,out.eye.y+d*Math.tan(tilt),p.z);
    out.up.set(0,1,0);
    out.fov=MathUtils.clamp(MathUtils.radToDeg(top-feet)+12,54,76)
      + (fov-50)*.62 + Math.max(0,1.5-aspect)*10 - 2*t;
  }
}
