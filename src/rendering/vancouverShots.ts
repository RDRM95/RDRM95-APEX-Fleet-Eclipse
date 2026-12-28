import type { Vector3 } from 'three';
import type { CameraSubject } from './cameras';

/** A live shot in Vancouver. Spatial values are render units, angles are
 * degrees and the director's clock measures real seconds. */
export interface CityPose { eye:Vector3; look:Vector3; up:Vector3; fov:number }
export interface CityFrame {
  from:CameraSubject;
  to?:CameraSubject;
  age:number;
  hold:number;
  aspect:number;
  fov:number;
  held:boolean;
  dt:number;
  rate:number;
}
