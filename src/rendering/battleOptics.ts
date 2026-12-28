import * as T from 'three';
import { SparkBatch } from './effectBatches';
import { KM } from './geometry';
import { railStreak } from './projectileTrails';
import type { FlightDraw } from './signatures';
import { impactSize, SIGNATURE_LOOKS, tracerColour } from './visualWeight';
import type { Vec3 } from '@/core/vec3';

const CAPACITY = 256, MAX_ROUNDS = 8, HISTORY = 6;
const TAU = Math.PI * 2;

/** Secondary light in the lens of one camera. Bounded at one tiny draw,
 * with no new projectile search, point light, or screen-sized buffer. */
export class BattleOptics {
  readonly sparks: SparkBatch;
  private readonly hits = Array.from({length:HISTORY},()=>({
    when:-Infinity, point:new T.Vector3(), drift:new T.Vector3(), back:new T.Vector3(),
    size:0, shield:false
  }));
  private readonly point = new T.Vector3();
  private readonly ray = new T.Vector3();
  private readonly right = new T.Vector3();
  private readonly up = new T.Vector3();
  private readonly delta = new T.Vector3();
  private readonly tint = new T.Color();
  private readonly eye = new T.Vector3();
  private rounds = 0;
  private next = 0;
  private time = 0;
  private recoilAt = -Infinity;
  private force = 0;
  private shot = -1;
  owner?:string;

  constructor(texture:T.Texture) {
    this.sparks = new SparkBatch(texture,true,CAPACITY,true);
    this.sparks.mesh.name = 'Battle camera · field wakes and spall';
    this.sparks.mesh.visible = false;
  }
  select(owner?:string, shot = -1) {
    if (this.owner === owner && this.shot === shot) return;
    this.owner = owner;
    this.shot = shot;
    this.recoilAt = -Infinity;
    this.sparks.mesh.visible = false;
    for (const h of this.hits) h.when = -Infinity;
  }
  kick(time:number, power:number) {
    this.recoilAt = time;
    this.force = Math.min(1,Math.sqrt(power / 1200));
  }
  impact(time:number, point:T.Vector3, from:T.Vector3, velocity:Vec3, damage:number, shield:boolean) {
    if (damage <= 0 || from.distanceToSquared(point) < 1e-9) return;
    const h = this.hits[this.next];
    this.next = (this.next + 1) % HISTORY;
    h.when = time;
    h.point.copy(point);
    h.drift.copy(velocity).multiplyScalar(KM);
    h.back.subVectors(from,point).normalize();
    h.size = impactSize(damage);
    h.shield = shield;
  }
  private basis(d:T.Vector3) {
    if (Math.abs(d.y) < .96) this.right.set(-d.z,0,d.x);
    else this.right.set(0,d.z,-d.y);
    this.right.normalize();
    this.up.crossVectors(d,this.right);
  }

  /** Roll returns to zero without a random walk. Begin with the rig's
   * freshly solved orientation, never perturb a fixed optical axis. */
  pose(camera:T.PerspectiveCamera, time:number, shake:number) {
    const dt = time - this.recoilAt;
    if (shake && dt >= 0 && dt < .58) {
      const impulse = shake*this.force*Math.exp(-9*dt);
      camera.rotateX(.009*impulse*Math.sin(26*dt));
      camera.rotateZ(.015*impulse*Math.sin(19*dt));
    }
  }
  begin(eye:T.Vector3, time:number) {
    this.rounds = 0;
    this.time = time;
    this.eye.copy(eye);
    this.sparks.begin();
  }
  /** Eddies caught in the shoulder of the existing tracer. The base
   * batch has already chosen this round and interpolated its tip. */
  trace(it:FlightDraw, x:number,y:number,z:number, axis:T.Vector3, speed:number, alpha:number, tick:number) {
    if (this.rounds >= MAX_ROUNDS || !it.weapon || it.shooterId !== this.owner) return;
    const w = it.weapon;
    if (w.signature && w.signature !== 'mac' && w.signature !== 'plasma_cannon') return;
    const depth = this.point.set(x,y,z).distanceTo(this.eye);
    if (depth < .06 || depth > 620) return;
    const size = Math.min(depth*.042,.16 + Math.sqrt(w.damage)*.022,2.4);
    const span = railStreak(Math.min(size*19, speed*.12),speed,
      it.ttl === undefined ? undefined : it.ttl + (it.prevPos ? 1-alpha : 0)*tick,w);
    if (span <= .05) return;
    this.rounds++;
    this.basis(axis);
    // Normal slugs already have a blue field around their white core.
    const colour = w.signature ? SIGNATURE_LOOKS[w.signature].colour :
      w.blast || w.pierce ? tracerColour(w) : 0x7ccfff;
    const c = this.tint.setHex(colour);
    const phase = (it.id ?? 0)*.73 + this.time*3;
    for (let i=0;i<18;i++) {
      const p=(i+.5)/18, a=phase+i*2.4;
      const r=size*(.34+.71*p);
      const offset = this.delta.copy(this.right).multiplyScalar(r*Math.cos(a)).addScaledVector(this.up,r*Math.sin(a));
      const at = this.point.set(x,y,z).addScaledVector(axis,-p*span).add(offset);
      // Prevent an axial wake passing the camera from filling the lens.
      const width = Math.min(size*(.55-.21*p), at.distanceTo(this.eye)*.022);
      if (width < .001) continue;
      this.ray.copy(axis).multiplyScalar(span).addScaledVector(offset,-1);
      this.sparks.push(at.x,at.y,at.z,width,c.r,c.g,c.b,.7*(1-p),this.ray,.05);
    }
  }
  end() {
    for (const h of this.hits) {
      const t = this.time - h.when, u = t/(h.shield ? .26 : .46);
      if (u < 0 || u >= 1) continue;
      const centre = this.point.copy(h.point).addScaledVector(h.drift,t);
      const distance = this.eye.distanceTo(centre);
      if (distance > 750 || distance < .08) continue;
      const size = Math.min(h.size,distance*.065);
      this.basis(h.back);
      const count = h.shield ? 18 : 15;
      for (let i=0;i<count;i++) {
        const a = i*TAU/count + h.when;
        // Barrier light spreads laterally. Chips carry momentum out
        // from the strike and coast with their parent hull.
        const v = this.ray.copy(this.right).multiplyScalar(Math.cos(a)).addScaledVector(this.up,Math.sin(a));
        if (h.shield) v.multiplyScalar(5*size);
        else v.multiplyScalar(1.2 + (i*7%13)*.23).addScaledVector(h.back,1+(i*11%7)*.55).multiplyScalar(size);
        const at = this.delta.copy(centre).addScaledVector(v,t);
        const width = Math.min(size*(.37-.18*u), at.distanceTo(this.eye)*.025);
        if (h.shield) this.sparks.push(at.x,at.y,at.z,width,.18,.62,1.4,.62*(1-u));
        else this.sparks.push(at.x,at.y,at.z,width,1,.91-.52*u,.65-.48*u,1-u,v,Math.min(.085,t),1,false,true);
      }
    }
    this.sparks.commit();
    this.sparks.mesh.visible = this.sparks.count > 0;
  }
  dispose() { this.sparks.mesh.removeFromParent(); this.sparks.dispose(); }
}
