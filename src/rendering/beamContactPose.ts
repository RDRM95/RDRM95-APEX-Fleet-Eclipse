import * as THREE from 'three';
import type { WeaponState } from '@/simulation/types';
import type { ReaperStreamView } from '@/simulation/reaperStreams';
import { KM } from './geometry';

type Mount = Pick<WeaponState, 'beamLocalHit' | 'beamHit' | 'beamRemaining' | 'beamTargetId'>;

/** A projected point belongs to one emitter and burst. A scarce wound slot
 * or a neighbouring emitter must never own the visible tip of a stream. */
export class HullContact {
  private readonly aim = new THREE.Vector3();
  private readonly point = new THREE.Vector3();
  private joint?: THREE.Object3D;
  private frame?: THREE.Object3D;
  private lastTime = -Infinity;
  private stamp = -Infinity;
  private target = '';
  ready = false;

  follow(frame: THREE.Object3D | undefined, target: string, stamp: number, time: number,
         aim: THREE.Vector3, tolerance: number, continuous = true): this {
    if (this.target !== target || Math.abs(this.stamp - stamp) > 1e-6 || (this.frame && this.frame !== frame) ||
        (!continuous && this.lastTime !== time) || this.aim.distanceToSquared(aim) > tolerance * tolerance) {
      this.ready = false;
      this.joint = undefined;
    }
    this.stamp = stamp;
    this.target = target;
    this.frame = frame;
    this.lastTime = time;
    // Preserve the reference aim of the last ray, not each tiny movement
    // since then. Otherwise a slow sweep could never leave its first plate.
    if (!this.ready) this.aim.copy(aim);
    return this;
  }

  pin(point: THREE.Vector3, joint?: THREE.Object3D): void {
    this.ready = true;
    this.point.copy(point);
    this.joint = joint;
    if (joint && this.frame) joint.worldToLocal(this.point.applyQuaternion(this.frame.quaternion).add(this.frame.position));
  }

  place(end: THREE.Vector3): void {
    if (!this.ready || !this.frame) return;
    if (this.joint) this.joint.localToWorld(end.copy(this.point));
    else end.copy(this.point).applyQuaternion(this.frame.quaternion).add(this.frame.position);
  }
}

export class BeamContactPose {
  private marks = new WeakMap<Mount, HullContact>();
  private readonly aim = new THREE.Vector3();
  private readonly inverse = new THREE.Quaternion();

  clear(): void { this.marks = new WeakMap(); }
  forget(mount: Mount): void { this.marks.delete(mount); }

  private mark(mount: Mount): HullContact {
    let mark = this.marks.get(mount);
    if (!mark) this.marks.set(mount, mark = new HullContact());
    return mark;
  }

  /** The worker can rewrite a snapshot vector in place. Match the values
   * and burst end. Old recordings without a local point start in world space. */
  place(mount: Mount, time: number, frame: THREE.Object3D | undefined, shield: boolean, end: THREE.Vector3): HullContact | undefined {
    const hit = mount.beamLocalHit;
    if (!mount.beamHit || !frame || !mount.beamTargetId || !(mount.beamRemaining > 0)) {
      this.forget(mount);
      return;
    }
    if (hit) {
      this.aim.set(hit.x, hit.y, hit.z).multiplyScalar(KM);
      end.copy(this.aim).applyQuaternion(frame.quaternion).add(frame.position);
    } else this.aim.subVectors(end,frame.position).applyQuaternion(this.inverse.copy(frame.quaternion).invert());
    if (shield) { this.forget(mount); return; }
    const mark = this.mark(mount).follow(frame,mount.beamTargetId,time + mount.beamRemaining,time,this.aim,hit ? 0 : .01);
    mark.place(end);
    return mark;
  }

  stream(mount: Mount, pulse: ReaperStreamView, time: number, frame: THREE.Object3D, length: number, end: THREE.Vector3): HullContact {
    this.aim.subVectors(end,frame.position).applyQuaternion(this.inverse.copy(frame.quaternion).invert());
    const mark = this.mark(mount).follow(frame,pulse.targetId,time - pulse.age,time,this.aim,length * .035,pulse.continuous);
    mark.place(end);
    return mark;
  }

  pin(mount: Mount, time: number, point: THREE.Vector3): void {
    const hit = mount.beamLocalHit, target = mount.beamTargetId;
    if (!mount.beamHit || !hit || !target || !(mount.beamRemaining > 0)) return;
    this.aim.set(hit.x, hit.y, hit.z).multiplyScalar(KM);
    this.mark(mount).follow(undefined,target,time + mount.beamRemaining,time,this.aim,0).pin(point);
  }
}
