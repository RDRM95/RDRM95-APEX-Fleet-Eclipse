import { v3, type Vec3 } from '@/core/vec3';
import type { ShipState, BattleEvent } from './types';

export const LAST_LIFT = 90;
export const LIFTS = [25,55,LAST_LIFT];
// Inner harbour gate, 500 m north of the terminal.
export const PIER = -.42;
export const grounded = (s:Pick<ShipState,'fleetId'>) => s.fleetId === 'van-ground';
export const flightsClear = (t:number) => LIFTS.filter(at=>t+1e-8>=at).length;

// A dedicated city layout. Distances are already in simulation kilometres, never scaled twice.
export function placeVancouver(ships:ShipState[]) {
  let destroyers=0, capitals=0, scouts=0;
  for(const s of ships) {
    const capital=s.role==='reaper_capital';
    if(grounded(s)) {
      const i=destroyers;
      if(!capital) destroyers++;
      const wing=i%2===0?-1:1;
      s.pos=v3(capital?0:wing*(.52+.15*(Math.floor(i/2)%2)),s.lengthKm*.44,
        capital?1.52:.72 + Math.floor(i/2)*.42 + (i%2)*.19);
      s.maxSpeed=capital ? .025 : .012;
      s.heading=v3(0,0,-1);
    } else {
      // A pair of forward frigates over each shore gives the player a familiar length reference.
      if(s.fleetId==='van-guard' && s.classId==='alliance_frigate' && scouts<4) {
        const j=scouts++;
        s.pos=v3((j%2?1:-1)*(.86+.19*Math.floor(j/2)),.86+.17*j,-.6-.62*Math.floor(j/2));
      }
      if(s.fleetId==='van-sky') {
        if(capital) s.pos=v3(capitals++===0?-2.45:2.65,3.17,4.9);
        else {
          const lane=destroyers++;
          s.pos=v3((lane%2?1:-1)*(.9+(lane%5)*.73),1.25+(lane%4)*.43,2.8+(lane%3)*.61);
        }
      }
      s.pos.y=Math.max(s.pos.y,flightFloor(s));
      s.maxSpeed*=s.role === 'fighter' ? .42 : capital ? .095 : .19;
      s.acceleration*=s.role === 'fighter' ? .46 : .22;
    }
    s.prevPos={...s.pos};
    s.prevHeading={...s.heading};
  }
}

export function flightFloor(s:ShipState):number {
  return .66 + s.lengthKm*.56;
}

export function overCity(s:ShipState) {
  const floor=flightFloor(s);
  if(s.pos.y < floor) {
    s.pos.y=floor;
    s.vel.y=Math.max(0,s.vel.y);
  }
}

// A fixed-step procession. A damaged drive slows a walker, and destroyed units stop striking districts.
export function march(s:ShipState,dt:number) {
  const speed=s.maxSpeed*(.4+.6*s.subsystems.engines);
  s.vel=v3(0,0,-speed);
  s.pos=v3(s.pos.x,s.lengthKm*.44,s.pos.z-speed*dt);
  s.heading=v3(0,0,-1);
  s.travel=false;
}

export function surfaceBeat(ships:readonly ShipState[],tick:number,time:number,dt:number,emit:(e:BattleEvent)=>void) {
  const ticksPerSecond = Math.round(1 / dt);
  if (tick % ticksPerSecond === 0 && LIFTS.includes(tick / ticksPerSecond)) emit({type:'objective_completed',side:'A',t:time,
    text:'Vancouver flight '+flightsClear(time)+' of 3 clear of the harbour.'});
  if (tick % (4 * ticksPerSecond) !== 2 * ticksPerSecond) return;
  const walkers=ships.filter(s=>grounded(s)&&s.alive&&!s.escaped);
  if(!walkers.length)return;
  const beat=Math.floor(tick / (4 * ticksPerSecond));
  const s=walkers[beat%3===0?0:(beat*5+1)%walkers.length];
  const edge=beat%2?1:-1;
  const pos:Vec3=v3(edge*(1.05+.22*(beat%4)),0,s.pos.z-.8-(beat%5)*.38);
  emit({type:'surface_impact',shipId:s.id,t:time,pos,strength:s.role==='reaper_capital'?1:.48});
}
