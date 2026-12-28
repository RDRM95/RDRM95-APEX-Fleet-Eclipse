import { MathUtils, type Vector3 } from 'three';
import type { CityFrame, CityPose } from './vancouverShots';
import type { ShipState } from '@/simulation/types';
import { grounded } from '@/simulation/vancouver';
import { BatteryCamera, pickBattery } from './vancouverBattery';
import { FlybyCamera, pickFlyby } from './vancouverFlyby';
import { StreetCamera } from './vancouverStreet';

export type CityCategory = 'street'|'flyby'|'battery'|'landing';
export interface CityTake {
  category:CityCategory;
  label:string;
  fromId:string;
  toId?:string;
  variant:number;
  side:1|-1;
  hold:number;
  camera:StreetCamera | FlybyCamera | BatteryCamera | LandingCamera;
}

function threat(ships:readonly ShipState[],preferDestroyer=false, near?:ShipState) {
  let best:ShipState|undefined, score=-Infinity;
  for (const s of ships) {
    if (!s.alive || s.escaped || (!grounded(s) && s.fleetId!=='van-sky')) continue;
    if (s.role!=='reaper_capital' && s.role!=='reaper_destroyer') continue;
    const distance=near?Math.hypot(s.pos.x-near.pos.x,s.pos.z-near.pos.z):0;
    const weight=(grounded(s)?100:0) + ((s.role==='reaper_destroyer')===preferDestroyer?50:0)
      + (Math.abs(s.pos.x)>.8 && s.pos.z<2 ? 4:0) - distance;
    if (weight>score) { best=s; score=weight; }
  }
  return best;
}

// Track the hull broadside over the inlet. Follow only a fraction of its
// altitude so there is a visible change in height against the far shore.
class LandingCamera {
  pose(frame:CityFrame,_variant:number,side:number,out:CityPose) {
    const {position:p,size}=frame.from;
    const t=MathUtils.smoothstep(frame.age/frame.hold,0,1);
    const span=size*Math.max(1,1.12/frame.aspect);
    out.eye.set(p.x+side*(1.37-.26*t)*span,.73*p.y+.28*size,p.z-(1.26+.22*t)*span);
    out.look.copy(p);
    out.up.set(0,1,0);
    out.fov=MathUtils.clamp(frame.fov+4,40,54);
  }
}

function inTransit(ships:readonly ShipState[],time:number,previous?:string) {
  let best:ShipState|undefined,score=Infinity;
  for (const s of ships) {
    const route=s.surfaceRoute;
    if (!route || !s.alive || s.escaped || time>route.land+.5) continue;
    const lift=route.lift;
    const next=lift!==undefined && time<lift+2 ? Math.max(0,lift-time) : Math.abs(route.land-time);
    const rank=next+(s.id===previous?30:0);
    if(rank<score){best=s;score=rank;}
  }
  return best;
}

// Return to the main director for establishing shots between ground sequences.
const beats = ['street','flyby','battery','street',undefined,'flyby','street','battery',undefined] as const;
export class VancouverDirector {
  private beat=0;
  private counts={street:0,flyby:0,battery:0,landing:0};
  private previous:Partial<Record<CityCategory,string>>={};
  constructor(private readonly clear:(eye:Vector3,look:Vector3)=>boolean) {}

  plan(ships:readonly ShipState[], requested?:CityCategory, time=0):CityTake|undefined {
    for (let i=0;i<beats.length;i++) {
      const category=requested ?? beats[this.beat++%beats.length];
      if (!category) return;
      const n=this.counts[category];
      const previous=this.previous[category];
      const from=category==='landing'?inTransit(ships,time,previous):category==='street'?threat(ships,n%3===2):
        category==='flyby'?pickFlyby(ships,previous):pickBattery(ships,previous);
      if (!from) {
        if (requested) return;
        continue;
      }
      this.previous[category]=from.id;
      this.counts[category]++;
      const side=n%2 ? -1:1;
      const variant=n%(category==='street'?3:2);
      const base={category,fromId:from.id,variant};
      if (category==='landing') return {...base,side:from.pos.x>0?-1:1,hold:5.8,
        label:from.surfaceRoute?.lift!==undefined && time<from.surfaceRoute.lift+2 ? 'Lift off' : 'Final descent',
        camera:new LandingCamera()};
      if (category==='street') return {...base,side,hold:n===0?2.6:4.7,
        label:!grounded(from)?'Skyline':variant===1?'Cross street':'Street level',
        camera:new StreetCamera(this.clear)};
      if (category==='flyby') return {...base,side,hold:2.8,toId:threat(ships,false,from)?.id,
        label:from.role!=='fighter'?'Escort pass':variant?'On the wing':'Fighter flyby',camera:new FlybyCamera()};
      return {...base,side,hold:3.8,toId:from.targetId??undefined,
        label:variant?'Battery flank':'Down the barrel',camera:new BatteryCamera(from,this.clear)};
    }
  }
}

/** The small Vancouver roster is polled only while the shot strip is visible. */
export function availableCityShots(ships:readonly ShipState[],time=0) {
  return {landing:!!inTransit(ships,time),street:!!threat(ships),flyby:pickFlyby(ships)?.role,battery:!!pickBattery(ships)};
}
