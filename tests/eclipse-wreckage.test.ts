import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DRIFT_CAPACITY, DRIFT_SECONDS, DriftField } from '@/rendering/driftField';
import { Wrecks } from '@/rendering/wrecks';

const quiet = { busy:()=>0, ember:()=>{}, shard:()=>{}, blast:()=>{}, fireball:()=>{} };

describe('coasting wreckage', () => {
  it('keeps one bounded draw for 12,351 deaths with no per-frame instance uploads at rest', () => {
    const field=new DriftField(), shape=field.mesh.geometry;
    const pos=new THREE.Vector3(), speed=new THREE.Vector3(0,3,0);
    for(let i=0;i<12351;i++) field.release(pos.set(i,0,0), speed, .3,false,'fighter'+i);
    field.update(.05);
    expect(shape.instanceCount).toBe(DRIFT_CAPACITY);
    expect(shape.getAttribute('position').count/3 * DRIFT_CAPACITY).toBeLessThan(90000);
    const centres=shape.getAttribute('originBirth') as THREE.InstancedBufferAttribute;
    expect(centres.getX((12351-1)%DRIFT_CAPACITY)).toBeCloseTo(12350,0);
    expect(centres.updateRanges.length).toBeLessThanOrEqual(2);
    const version=centres.version;
    field.update(60);
    expect(field.mesh.visible).toBe(true);
    expect(centres.version).toBe(version);
    field.update(DRIFT_SECONDS);
    expect(field.mesh.visible).toBe(false);
    expect(shape.instanceCount).toBe(0);
  });

  it('uses copied momentum, an independent seed and a clock that stops on pause', () => {
    const a=new DriftField(), b=new DriftField();
    const pos=new THREE.Vector3(4,5,6), velocity=new THREE.Vector3(8,9,10);
    for (const f of [a,b]) f.release(pos,velocity,6,true,'harvest');
    pos.setScalar(90);
    velocity.setScalar(90);
    a.update(3); a.update(0);
    b.update(1); b.update(2);
    expect(a.mesh.material.uniforms.clock.value).toBe(3);
    expect(a.mesh.geometry.instanceCount).toBe(4);
    for(const key of ['originBirth','driftLength','axisRate','profile']){
      const attr=a.mesh.geometry.getAttribute(key), other=b.mesh.geometry.getAttribute(key);
      expect(attr.array.slice(0,16)).toEqual(other.array.slice(0,16));
    }
    const shape=a.mesh.geometry;
    expect(shape.getAttribute('driftLength').getX(0)).toBeCloseTo(8,0);
    expect(shape.getAttribute('originBirth').getY(0)).toBeLessThan(6);
    expect(shape.getAttribute('profile').getZ(0)).toBe(1);
    expect(shape.getAttribute('profile').getW(0)).toBeGreaterThanOrEqual(DRIFT_SECONDS*.7);
  });

  it('carries pending upload ranges over skipped draws, resets between battles and restarts', () => {
    const f=new DriftField(), p=new THREE.Vector3();
    const attr=f.mesh.geometry.getAttribute('driftLength') as THREE.InstancedBufferAttribute;
    for(let i=0;i<2;i++){
      f.release(p,p,.25,false,'hull'+i);
      f.update(.05);
    }
    expect(attr.updateRanges).toEqual([{start:0,count:8}]);
    f.clear();
    expect(attr.updateRanges).toHaveLength(0);
    expect(f.mesh.visible).toBe(false);
    f.release(p,p,.25,false,'new');
    f.update(.05);
    expect(f.mesh.geometry.instanceCount).toBe(1);
    expect(f.mesh.geometry.getAttribute('originBirth').getW(0)).toBe(0);
  });

  it('retains cold pieces beyond the detailed crumble without keeping the original model', () => {
    const wrecks=new Wrecks(quiet);
    wrecks.enableDrift();
    wrecks.enableDrift();
    const piece=new THREE.Mesh(new THREE.BoxGeometry(1,1,4),new THREE.MeshStandardMaterial());
    const v=new THREE.Vector3(4,0,0);
    wrecks.addPiece(piece,v,new THREE.Vector3(),.5,4,true,'arm');
    for(let i=0;i<60;i++) wrecks.update(.1);
    expect(wrecks.count).toBe(0);
    expect(wrecks.group.children).toHaveLength(1);
    const mesh=wrecks.group.children[0] as DriftField['mesh'];
    expect(mesh.visible).toBe(true);
    // The spar leaves when the first plates come away (~1.5s at four units/s).
    expect(mesh.geometry.getAttribute('originBirth').getX(0)).toBeCloseTo(6,0);
    expect(mesh.geometry.getAttribute('axisRate').getW(0)).toBeGreaterThan(0);
    expect(mesh.geometry.getAttribute('driftLength').getX(0)).toBeGreaterThan(3.8);
    wrecks.clear();
    expect(mesh.visible).toBe(false);
    expect(mesh.geometry.instanceCount).toBe(0);
  });
});
