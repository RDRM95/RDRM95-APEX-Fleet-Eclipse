import { Matrix3, Matrix4, Vector3, type Object3D, type Intersection } from 'three';
import type { HullDamage } from './hullDamage';

export interface Plate {
  normal:Vector3;
  joint?:Object3D;
}

function jointOf(hit:Intersection) {
  for (let o:Object3D|null=hit.object;o;o=o.parent) if (o.userData.reaperRig) return o;
}

/** Convert the intersected triangle's normal to the rigid damage frame.
 * Both sides of a thin panel render, so orient each lip away from its bore. */
export function plateAt(hit:Intersection, hull:Object3D, incoming:Vector3, exit=false):Plate {
  const normal=hit.face?.normal.clone().applyNormalMatrix(new Matrix3().getNormalMatrix(hit.object.matrixWorld))
    .applyQuaternion(hull.quaternion.clone().invert()) ?? incoming.clone();
  if ((normal.dot(incoming)>0)!==exit) normal.negate();
  return {normal,joint:jointOf(hit)};
}

export function farPlate(hits:Intersection[], first:Intersection, articulated:boolean) {
  const joint=articulated?jointOf(first):undefined;
  let far=first;
  for(const hit of hits) {
    if (hit.distance>far.distance && (!articulated || jointOf(hit)===joint)) far=hit;
  }
  return far;
}

type Anchor={joint:Object3D;offset:Vector3;face:Vector3;way:Vector3};
const anchors=new WeakMap<HullDamage,Map<number,Anchor>>();
const scale=new Matrix4(), matrix=new Matrix4(), point=new Vector3();
function jointFrame(joint:Object3D,hull:Object3D) {
  // Work up the short hinge chain. The hull scale belongs to the plate,
  // but its translation and overall attitude are already in uHullInverse.
  matrix.identity();
  for(let o:Object3D|null=joint;o && o!==hull;o=o.parent) {
    if(o.matrixAutoUpdate) o.updateMatrix();
    matrix.premultiply(o.matrix);
  }
  return matrix.premultiply(scale.makeScale(hull.scale.x,hull.scale.y,hull.scale.z));
}

export function attachScar(damage:HullDamage, slot:number, hull:Object3D, joint?:Object3D) {
  if (slot<0) return;
  let marks=anchors.get(damage);
  if (!joint) { marks?.delete(slot);return; }
  if (!marks) anchors.set(damage,marks=new Map());
  const {uWounds,uWoundFace,uWoundWay}=damage.uniforms;
  const local=jointFrame(joint,hull).invert();
  marks.set(slot,{joint,
    offset:new Vector3().copy(uWounds.value[slot]).applyMatrix4(local),
    face:new Vector3().copy(uWoundFace.value[slot]).transformDirection(local),
    way:new Vector3().copy(uWoundWay.value[slot]).transformDirection(local)});
}

/** Only articulated hits need refitting. All the values stay in the
 * existing bounded wound array, even on a moving foot or shutter. */
export function trackScars(damage:HullDamage,hull:Object3D) {
  const marks=anchors.get(damage);
  if(!marks?.size) return;
  const {uWounds,uWoundFace,uWoundWay}=damage.uniforms;
  for(const [i,m] of marks) {
    const pose=jointFrame(m.joint,hull);
    point.copy(m.offset).applyMatrix4(pose);
    uWounds.value[i].set(point.x,point.y,point.z,uWounds.value[i].w);
    point.copy(m.face).transformDirection(pose);
    uWoundFace.value[i].set(point.x,point.y,point.z,uWoundFace.value[i].w);
    point.copy(m.way).transformDirection(pose);
    uWoundWay.value[i].set(point.x,point.y,point.z,uWoundWay.value[i].w);
  }
}
