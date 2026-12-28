import * as T from 'three';
import type { CameraSubject } from './cameras';

/** A fast bank can put the damped camera offset inside the hull, even
 * when both ends of the turn are clear. Guard the final pose (including
 * shake) without feeding the correction back into the next dolly step. */
export class CinematicClearance {
  private readonly away = new T.Vector3();
  private readonly previous = new T.Vector3();
  private id?: string;

  protect(camera:T.PerspectiveCamera, focus:T.Vector3, subject:CameraSubject) {
    const offset = this.away.subVectors(camera.position, subject.position);
    const radius = subject.size * (subject.role === 'fighter' ? .65 : .56);
    const distance = offset.length();
    // Preserve space for the near corners. At fighter scale a centre-safe
    // position alone still lets an edge of the lens cut the armour.
    const floor = radius + camera.near * 1.8 + subject.size * .13;
    if (distance < floor) {
      if (distance > 1e-7) offset.divideScalar(distance);
      else if (this.id === subject.id) offset.copy(this.previous);
      else offset.set(0,1,0);
      camera.position.copy(subject.position).addScaledVector(offset, floor);
      camera.lookAt(focus);
    } else offset.divideScalar(distance);
    this.previous.copy(offset);
    this.id = subject.id;
  }
}
