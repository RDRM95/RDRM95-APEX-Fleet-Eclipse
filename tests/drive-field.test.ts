import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { CoreDischarges } from '@/rendering/coreDischarge';
import { NuclearDetonations, planDetonation } from '@/rendering/nuclear';

describe('core collapse and coasting wrecks', () => {
  it('keeps the ejection plane and momentum at release, independent of the original mesh', () => {
    const fx = new CoreDischarges();
    const c = new Vector3(3,2,1), v = new Vector3(0,8,0);
    const rot = new Quaternion().setFromAxisAngle(new Vector3(1,0,0),Math.PI/2);
    fx.start(c, v, rot, 20, true);
    c.setScalar(100);
    rot.identity();
    v.setScalar(0);
    fx.update(.15,.3);
    const mesh=fx.mesh, read=(name:string)=>mesh.geometry.getAttribute(name);
    expect(mesh.visible).toBe(true);
    expect(read('rotation').getX(0)).toBeCloseTo(Math.SQRT1_2);
    expect(read('phase').getW(0)).toBeCloseTo(.3);
    expect(read('phase').getZ(0)).toBe(1);
    expect(read('phase').getX(0)).toBe(0);
    fx.update(.25,1);
    expect(read('centreSize').getY(0)).toBe(4);
    fx.update(0,1);
    expect(read('centreSize').getY(0)).toBe(4);
    fx.update(3,1);
    expect(mesh.visible).toBe(false);
    expect(mesh.geometry.instanceCount).toBe(0);
  });

  it('uses one bounded draw for simultaneous ruptures and clears between sessions', () => {
    const fx = new CoreDischarges();
    for(let i=0;i<500;i++)fx.start(new Vector3(i,0,0),new Vector3(),new Quaternion(),10,false);
    fx.update(0,1);
    expect(fx.mesh.geometry.instanceCount).toBe(24);
    expect(fx.mesh.material.depthTest).toBe(true);
    expect(fx.mesh.material.forceSinglePass).toBe(true);
    fx.clear();
    expect(fx.mesh.visible).toBe(false);
    fx.start(new Vector3(),new Vector3(),new Quaternion(),2,true);
    fx.update(0,1);
    expect(fx.mesh.geometry.instanceCount).toBe(1);
  });

  it('advects a free flash without moving its simulation event', () => {
    const fx = new NuclearDetonations();
    const at = new Vector3(12,0,0);
    fx.detonate(planDetonation('external', 900, 10, 1),at,new Vector3(0,1,0),new Vector3(10,0,0));
    fx.update(.03);
    const packet=fx.group.children[0] as typeof fx.group.children[0] & {geometry: import('three').InstancedBufferGeometry};
    const centres=packet.geometry.getAttribute('centre');
    expect(centres.getX(0)).toBe(12);
    fx.update(.05);
    expect(centres.getX(0)).toBeCloseTo(12.5);
    expect(at.x).toBe(12);
    fx.dispose();
  });
});
