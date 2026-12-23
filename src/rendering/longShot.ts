import { Vector3 } from 'three';
import type { BattleLike } from '@/simulation/battleLike';
import type { Missile, Projectile, ShipState } from '@/simulation/types';
import { BATTLESPACE_SCALE } from '@/simulation/constants';
import { KM } from './geometry';
import { tracerShown } from './visualWeight';

type Track = Missile | Projectile;
type Scene = Pick<BattleLike,'tick'|'getShip'|'projectiles'|'missiles'>;
export interface FlightFrame { eye:Vector3; look:Vector3; up:Vector3 }
const guided=(p:Track):p is Missile=>'targetId' in p;
const destination=(p:Track)=>guided(p) ? p.targetId : p.intendedTargetId;
const live=(s?:ShipState):s is ShipState=>!!s && s.alive && !s.escaped;
const seconds=1.4;
const UP=new Vector3(0,1,0);

/** The tracer can live far beyond the ship it passes. Estimate readable
 * footage to the foreground ship, never from the effect's TTL alone. */
export function screenTime(p:Track,target:ShipState,rate:number) {
  const x=target.pos.x-p.pos.x, y=target.pos.y-p.pos.y, z=target.pos.z-p.pos.z;
  const distance=Math.sqrt(x*x+y*y+z*z);
  const speed=Math.hypot(p.vel.x,p.vel.y,p.vel.z);
  if (!speed || distance < (guided(p)?5:20)*BATTLESPACE_SCALE ||
      (x*p.vel.x+y*p.vel.y+z*p.vel.z)<.92*speed*distance) return 0;
  const toward=(x*target.vel.x+y*target.vel.y+z*target.vel.z)/distance;
  const clear=distance-.58*target.lengthKm;
  return Math.min(p.ttl,clear/Math.max(speed-toward,speed*.6))/(rate||1);
}

/** Camera 5. The worker reuses its array entries, so only retain a track
 * identity between frames. Once it is gone, keep looking through the end
 * of the shot, then give the director time to re-establish the fleet. */
export class LongShot {
  readonly eye=new Vector3();
  readonly look=new Vector3();
  readonly up=new Vector3();
  private readonly dir=new Vector3();
  private readonly side=new Vector3();
  private readonly tip=new Vector3();
  private readonly axis=new Vector3();
  private readonly delta=new Vector3();
  private current?:{id:number; guided:boolean; target:string};
  private linger=0;
  private cooldown=0;
  private lastTick=-1;
  private screenAge=0;
  private lastScale=1;
  get label() {return this.linger ? 'Holding end frame' : this.current ? (this.current.guided?'Torpedo':'Long flight') : 'Fleet view · waiting for long flight';}
  get tracerId() {return !this.current?.guided ? this.current?.id : undefined;}
  get trackId() {return this.current?.id;}

  private acquire(sim:Scene, rate:number, visible:(id:number)=>boolean) {
    let best:Track|undefined, high=-Infinity;
    // Once per new snapshot while waiting, never in the ordinary cameras.
    for (let pass=0;pass<2;pass++) {
      const pool=pass ? sim.missiles : sim.projectiles;
      for(const p of pool) {
        if (p.ttl<seconds*rate) continue;
        if (guided(p) ? !p.alive || !visible(p.id) : !tracerShown(p.weapon.damage,p.id)) continue;
        const target=sim.getShip(destination(p));
        if (!live(target)) continue;
        const remaining=screenTime(p,target,rate);
        if (remaining<seconds || guided(p) && remaining>5.5) continue;
        // Wait for room to put a lens behind the visible head. This also
        // skips ammunition still inside an emitter or a launch flash.
        const source=sim.getShip(p.shooterId);
        const back=guided(p) ? .14 : 1.95;
        if (source && this.delta.subVectors(p.pos,source.pos).lengthSq()<(source.lengthKm*.56+back)**2) continue;
        const score=Math.min(remaining,3)+Math.min(2,target.lengthKm)+(guided(p)?1:p.weapon.damage>=600?2:0);
        if(score>high) {best=p;high=score;}
      }
    }
    return best;
  }

  update(sim:Scene, alpha:number, dt:number, rate:number, visible:(id:number)=>boolean):FlightFrame|undefined {
    if(rate>0) this.lastScale=rate;
    else dt=0;
    if(this.linger>0) {
      this.linger=Math.max(0,this.linger-dt);
      if(this.linger>0) return this;
      this.cooldown=3.2;
    }
    if(this.cooldown>0) {this.cooldown=Math.max(0,this.cooldown-dt);return;}
    const id=this.current?.id;
    let p:Track|undefined;
    const fresh=!this.current;
    if(!fresh) {
      p=this.current!.guided ? sim.missiles.find(m=>m.id===id&&m.alive) : sim.projectiles.find(s=>s.id===id);
      if(!p || destination(p)!==this.current!.target) return this.finish();
    } else {
      if(sim.tick===this.lastTick) return;
      this.lastTick=sim.tick;
      p=this.acquire(sim,this.lastScale,visible);
      if(!p) return;
      this.current={id:p.id,guided:guided(p),target:destination(p)};
      this.screenAge=0;
    }
    this.screenAge+=dt;
    const target=sim.getShip(destination(p));
    this.tip.lerpVectors(p.prevPos,p.pos,alpha).multiplyScalar(KM);
    this.axis.copy(p.vel).normalize();
    if(!fresh) {
      if(!live(target) || this.screenAge>7 || this.axis.dot(this.dir)<.72) return this.finish();
      const relative=this.delta.lerpVectors(target.prevPos,target.pos,alpha).multiplyScalar(KM).sub(this.tip);
      // Stop flying at the encounter plane. A miss continues through the
      // frame without dragging the eye into empty space or around behind us.
      if(relative.dot(this.dir)<=0) return this.finish();
      this.dir.lerp(this.axis,1-Math.exp(-dt*8)).normalize();
    } else {
      this.dir.copy(this.axis);
      this.up.copy(UP);
      if(Math.abs(this.dir.y)>.96) this.up.set(0,0,1);
    }
    this.side.crossVectors(this.up,this.dir).normalize();
    this.up.crossVectors(this.dir,this.side).normalize();
    // A secondary streak subtends a fraction of a heavy wake. Move
    // closer to it without altering the game's tracer size or velocity.
    const back=guided(p) ? .75 : p.weapon.damage>=600 ? 18 : 6;
    this.eye.copy(this.tip).addScaledVector(this.dir,-back).addScaledVector(this.side,back*.37).addScaledVector(this.up,back*.21);
    this.look.copy(this.tip).addScaledVector(this.dir,back*.83);
    return this;
  }
  private finish() {
    this.current=undefined;
    this.linger=1.4;
    return this;
  }
}
