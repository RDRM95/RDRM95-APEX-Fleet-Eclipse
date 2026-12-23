import * as THREE from 'three';
import type { WeaponState } from '@/simulation/types';
import { KM } from './geometry';

type Mount = Pick<WeaponState, 'beamLocalHit' | 'beamHit' | 'beamRemaining' | 'beamTargetId'>;
type Frame = Pick<THREE.Object3D, 'quaternion' | 'position'>;

interface Mark {
  target: string;
  until: number;
  point: THREE.Vector3;
  contact: THREE.Vector3;
}

/** A sustained beam follows one material point between wound samples.
 * Snapshot vectors can change in place. Match the values and burst end
 * instead of retaining a reference to a mutable worker contact. */
export class BeamContactPose {
  private marks = new WeakMap<Mount, Mark>();

  clear(): void { this.marks = new WeakMap(); }

  /** The caller has already set end to the simulation's world contact.
   * Misses, hidden hulls and old saves without a local point keep it. */
  place(mount: Mount, time: number, frame: Frame | undefined, shield: boolean, end: THREE.Vector3): void {
    const hit = mount.beamLocalHit;
    if (!mount.beamHit || !hit || !frame || !mount.beamTargetId || !(mount.beamRemaining > 0)) {
      this.marks.delete(mount);
      return;
    }
    const mark = this.marks.get(mount);
    if (mark && !shield && mark.target === mount.beamTargetId &&
        Math.abs(mark.until - (time + mount.beamRemaining)) < 1e-6 &&
        mark.contact.x === hit.x && mark.contact.y === hit.y && mark.contact.z === hit.z) {
      end.copy(mark.point);
    } else {
      if (mark) this.marks.delete(mount);
      end.set(hit.x, hit.y, hit.z).multiplyScalar(KM);
    }
    // Both quantities already include physical scale. The model's raw
    // geometry scale must not be applied a second time.
    end.applyQuaternion(frame.quaternion).add(frame.position);
  }

  /** Record only actual plating resolved by the existing bounded ray pass. */
  pin(mount: Mount, time: number, point: THREE.Vector3): void {
    const hit = mount.beamLocalHit, target = mount.beamTargetId;
    if (!mount.beamHit || !hit || !target || !(mount.beamRemaining > 0)) return;
    const mark = this.marks.get(mount) ?? {
      target, until: 0, point: new THREE.Vector3(), contact: new THREE.Vector3(),
    };
    mark.target = target;
    mark.until = time + mount.beamRemaining;
    mark.contact.set(hit.x, hit.y, hit.z);
    mark.point.copy(point);
    this.marks.set(mount, mark);
  }
}
