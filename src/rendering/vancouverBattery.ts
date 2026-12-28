import { MathUtils, Vector3 } from 'three';
import { guardKind } from '@/simulation/homeGuard';
import type { ShipState } from '@/simulation/types';
import { cityGun } from '@/simulation/vancouver';
import type { CityFrame, CityPose } from './vancouverShots';

/** Pick once on a cut. The first hardpoint is the main battery on all
 * three mounts. The fast-firing defensive lasers are a poor cue. */
export function pickBattery(ships:readonly ShipState[], previous?:string):ShipState|undefined {
  let best:ShipState|undefined, score = -Infinity;
  const previousTower = previous && ships.some(s=>s.id===previous && cityGun(s));
  for (const ship of ships) {
    if (!ship.alive || ship.escaped) continue;
    const tower = cityGun(ship), kind = guardKind(ship);
    if (!tower && kind !== 'artillery' && kind !== 'bastion') continue;
    const gun = ship.weapons[0];
    if (!gun || gun.ammo===0) continue;
    // The waterfront towers have the longest open view across the inlet.
    let weight = tower ? (previousTower ? .25 : 1.35) + (ship.pos.z < 0 ? .6 : 0)
      : kind === 'artillery' ? .85 : .45;
    // All else equal, stay with a mount likely to survive the take.
    weight += .35*(ship.hull+ship.barriers)/Math.max(1,ship.maxHull+ship.maxBarriers);
    const target = ship.targetId ? ships.find(s=>s.id===ship.targetId) : undefined;
    if (target?.alive && !target.escaped && target.side!==ship.side) {
      const dx=target.pos.x-ship.pos.x, dy=target.pos.y-ship.pos.y, dz=target.pos.z-ship.pos.z;
      const range=Math.hypot(dx,dy,dz);
      const h=ship.heading, alignment=(h.x*dx+h.y*dy+h.z*dz)/Math.max(.001,range);
      weight += MathUtils.smoothstep(alignment,.72,.995)*1.9 + (target.role==='reaper_capital' ? .65 : 0);
      if (range<=gun.def.range && gun.cooldown>-.45) {
        // Favour a discharge in the next second or two as well as a fresh one.
        weight += gun.cooldown < 1.85 ? 1.1 : gun.cooldown > gun.def.cooldown-.38 ? .8 : .2;
      }
    }
    if (ship.id===previous) weight -= 8;
    if (weight>score) { score=weight; best=ship; }
  }
  return best;
}

type Clear = (eye:Vector3, look:Vector3)=>boolean;
const WORLD_UP = new Vector3(0,1,0);

/** Fixed emplacement cameras. A deck camera moves with the actual
 * training gear. The flank camera stays on the street side chosen at the
 * cut so the gun can slew through the picture against a steady skyline. */
export class BatteryCamera {
  private readonly tower:boolean;
  private readonly tip:number;
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private readonly high = new Vector3();
  private readonly bore = new Vector3();
  private readonly initial = new Vector3();
  private readonly start = new Vector3();
  private flank = false;
  private side = 0;

  constructor(ship:ShipState, private readonly clear?:Clear) {
    this.tower = cityGun(ship);
    this.tip = ship.weapons[0].offset.z / ship.lengthKm;
  }

  pose(frame:CityFrame, variant:number, side:1|-1, pose:CityPose) {
    const {from,aspect,fov,age,hold} = frame;
    const t = MathUtils.smoothstep(age/Math.max(.01,hold),0,1);
    this.forward.copy(from.heading);
    // Home Guard's servo stops at horizontal, even against a low target.
    if (!this.tower) this.forward.y = Math.max(0,this.forward.y);
    this.forward.normalize();
    if (!this.forward.lengthSq()) this.forward.set(0,0,1);
    this.bore.copy(from.position).addScaledVector(this.forward,from.size*this.tip);
    pose.up.copy(WORLD_UP);
    pose.fov = MathUtils.clamp(fov+6,39,56);
    if (this.side===0) {
      this.side=side;
      this.flank = variant%2===1;
      this.initial.copy(this.forward).setY(0).normalize();
      if (!this.initial.lengthSq()) this.initial.set(0,0,1);
      if (this.flank && frame.to) {
        // When the gun is still coming around, take the bank that puts
        // the target across the barrel instead of outside the picture.
        this.right.crossVectors(WORLD_UP,this.initial);
        const across = this.start.subVectors(frame.to.position,from.position).normalize().dot(this.right);
        if (Math.abs(across)>.2) this.side = -Math.sign(across);
      }
      if (this.flank && this.clear) {
        // Test both sightlines and the track between them only at the
        // cut. Swap banks or move to the turret deck if the way is shut.
        for (let attempt=0;attempt<2;attempt++) {
          this.track(frame,0,pose);
          if (this.clear(pose.eye,pose.look)) {
            this.start.copy(pose.eye);
            this.track(frame,1,pose);
            if (this.clear(pose.eye,pose.look) && this.clear(pose.eye,this.start)) break;
          }
          this.side*=-1;
          if (attempt===1) this.flank=false;
        }
      }
    }
    if (this.flank) this.track(frame,t,pose);
    else {
      // Stand just above and inboard of the paired shoulder racks.
      // Height is measured from the breech along the gun's own up.
      const s = from.size;
      this.right.crossVectors(WORLD_UP,this.forward);
      if(this.right.lengthSq()<1e-7) this.right.crossVectors(WORLD_UP,this.initial);
      this.right.normalize();
      this.high.crossVectors(this.forward,this.right);
      const across = this.tower ? .092 : .19;
      pose.eye.copy(from.position).addScaledVector(this.forward,-s*(this.tower ? .29-.11*t : .59-.17*t))
        .addScaledVector(this.right,s*across*this.side*Math.min(1,aspect))
        .addScaledVector(this.high,s*(this.tower ? .21-.04*t : .32-.045*t));
      pose.eye.y=Math.max(pose.eye.y,from.position.y+.11*s);
      pose.look.copy(this.bore).addScaledVector(this.forward,.50*s);
    }
  }

  private track(frame:CityFrame,t:number,pose:CityPose) {
    const {from,aspect}=frame;
    const s=from.size, base=this.initial;
    this.right.crossVectors(WORLD_UP,base);
    const reach=s*Math.max(1,Math.min(1.45,.92/aspect));
    const width=MathUtils.clamp(aspect*Math.tan(pose.fov*Math.PI/360)/.75,.35,1);
    pose.eye.copy(from.position)
      .addScaledVector(base,-reach*(1.06-.27*t))
      .addScaledVector(this.right,reach*this.side*(.64+.12*t)*width)
      .addScaledVector(WORLD_UP,-s*(this.tower ? .21-.16*t : .085-.13*t));
    pose.eye.y=Math.max(.18,pose.eye.y);
    pose.look.copy(from.position).lerp(this.bore,.58);
    pose.look.y+=s*.11;
  }
}
