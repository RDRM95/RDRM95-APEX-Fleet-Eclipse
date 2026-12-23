import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { Missile } from '@/simulation/types';
import { Torpedoes } from '@/rendering/torpedoes';

function sample(id: number, field: number) {
  const weapon = {
    id: field === 2 ? 'javelin' : field === 1 ? 'disruptor_torpedo' : 'missile',
    kind: field ? 'disruptor_torpedo' : 'missile',
    signature: field === 2 ? 'javelin' : undefined,
  } as Missile['weapon'];
  return {
    id, weapon, prevPos: { x: 0, y: 0, z: 0 }, pos: { x: .03, y: 0, z: .04 },
    vel: { x: .6, y: 0, z: .8 },
  };
}

const eye = new THREE.Vector3(0,0,-.2);

describe('Torpedo recognition and field roll', () => {
  it('keeps the opaque shell matched to the right plume across reordering and reuse', () => {
    const fx = new Torpedoes(), casings = fx.casings.geometry;
    const paint = casings.getAttribute('livery') as THREE.InstancedBufferAttribute;
    const state = fx.trails.geometry.getAttribute('state');
    const salvo = [sample(1,1), sample(2,2), sample(3,0)];
    fx.update(salvo,1,.05,eye,2);
    fx.update([salvo[2],salvo[1],salvo[0]],1,.05,eye,2.05);
    expect([0,1,2].map(i => paint.getX(i))).toEqual([0,2,1]);
    expect([0,1,2].map(i => state.getZ(i))).toEqual([1,2,0]);
    expect(paint.getY(0)).toBe(1);
    fx.update([],1,.05,eye,3);
    fx.update([sample(4,1)],1,.05,eye,3.05,true);
    expect(paint.getX(0)).toBe(1);
    expect(paint.getY(0)).toBeLessThan(.5);
    expect(paint.updateRanges).toEqual([{start: 0, count: 2}]);
    expect(fx.casings.count).toBe(1);
    expect(fx.trails.geometry.instanceCount).toBe(1);
  });

  it('rotates the casing and field together on simulation time with a fixed centre and course', () => {
    const fx = new Torpedoes(), flight = sample(9,1);
    const snapshot = structuredClone(flight);
    const frame = new THREE.Matrix4();
    const samplePose = (time: number) => {
      fx.update([flight],.5,.05,eye,time);
      fx.casings.getMatrixAt(0,frame);
      const state = fx.trails.geometry.getAttribute('state');
      const roll = state.getW(0);
      const axis = new THREE.Vector3(.6,0,.8);
      const shoe = new THREE.Vector3(Math.cos(roll),Math.sin(roll),0)
        .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),axis));
      expect(new THREE.Vector3().setFromMatrixColumn(frame,0).normalize().distanceTo(shoe)).toBeLessThan(1e-5);
      expect(new THREE.Vector3().setFromMatrixColumn(frame,2).normalize().distanceTo(axis)).toBeLessThan(1e-5);
      expect(new THREE.Vector3().setFromMatrixPosition(frame).distanceTo(new THREE.Vector3(.15,0,.2))).toBeLessThan(1e-5);
      return roll;
    };
    const first = samplePose(2);
    expect(samplePose(2)).toBe(first);
    expect(samplePose(2.15)).toBeGreaterThan(first);
    expect(samplePose(2)).toBe(first);
    expect(flight).toEqual(snapshot);
  });

  it('bounds the added shell attributes at 256 bytes with the original two draw batches', () => {
    const fx = new Torpedoes();
    const rows = Array.from({length:1536}, (_,i) => sample(i,i%3));
    fx.update(rows,1,.05,eye,3);
    const paint = fx.casings.geometry.getAttribute('livery') as THREE.InstancedBufferAttribute;
    expect(paint.array.byteLength).toBe(256);
    expect(paint.updateRanges[0].count).toBe(64);
    expect(fx.casings.count).toBe(32);
    expect(fx.trails.geometry.instanceCount).toBe(1536);
    expect(fx.trails.geometry.index?.count).toBe(60);
  });
});
