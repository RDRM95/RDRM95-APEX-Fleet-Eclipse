import { describe,expect,it } from 'vitest';
import * as THREE from 'three';
import { Torpedoes } from '@/rendering/torpedoes';
import { BreachEffects } from '@/rendering/breach';
import type { Missile } from '@/simulation/types';

const eye = new THREE.Vector3();
const round = (id: number, z: number) => ({
  id, prevPos: { x: .02, y: 0, z: z-.04 }, pos: { x: .02, y: 0, z }, vel: { x: 0, y: 0, z: .8 },
  weapon: { kind: 'disruptor_torpedo', id: 'fighter_torpedo' } as Missile['weapon'],
});

describe('Disruptor flight', () => {
  it('keeps casing and wake together between worker snapshots and never projects through the target', () => {
    const fx = new Torpedoes(), flight = round(7,.16);
    fx.update([flight],.25,.05,eye,.2);
    const mesh = fx.trails.geometry;
    expect(mesh.getAttribute('head').getZ(0)).toBeCloseTo(1.3);
    expect(mesh.getAttribute('state').getZ(0)).toBe(1);
    expect(fx.casings.count).toBe(1);
    const transform = new THREE.Matrix4();
    fx.casings.getMatrixAt(0,transform);
    expect(transform.elements[14]).toBeCloseTo(1.3);
    expect(transform.elements[10]).toBeGreaterThan(0);
    const wake = mesh.getAttribute('wake').getZ(0);
    flight.prevPos.z = -99; // worker reuses entries
    fx.update([round(7,.16)],.75,.05,eye,.2);
    expect(mesh.getAttribute('head').getZ(0)).toBeCloseTo(1.5);
    expect(mesh.getAttribute('wake').getZ(0)).toBeCloseTo(wake);
    expect(fx.casings.material.depthWrite).toBe(true);
    expect(fx.trails.material.depthWrite).toBe(false);
    expect(fx.trails.material.forceSinglePass).toBe(true);
  });

  it('holds an actual prior course through a turn and fades it independently of the casing', () => {
    const fx = new Torpedoes(), mesh = fx.trails.geometry;
    for (let i=1; i<=9; i++) fx.update([round(12,.04*i)],1,.05,eye,.05*i);
    const turned = round(12,.36);
    turned.pos.x = .06;
    turned.prevPos.z = .36;
    turned.vel = { x: .8, y: 0, z: 0 };
    fx.update([turned],1,.05,eye,.5);
    expect(mesh.getAttribute('course').getX(0)).toBeCloseTo(1);
    expect(mesh.getAttribute('wake').getZ(0)).toBeLessThan(2.2);
    fx.update([],1,.05,eye,.58);
    expect(fx.casings.count).toBe(0);
    expect(mesh.instanceCount).toBe(1);
    expect(mesh.getAttribute('wake').getW(0)).toBeGreaterThan(0);
    fx.update([],1,.05,eye,.8);
    expect(mesh.instanceCount).toBe(0);
    expect(fx.trails.visible).toBe(false);
  });

  it('limits volley uploads, removes unseen casing geometry and clears all history on replay rewind', () => {
    const fx = new Torpedoes(), mesh = fx.trails.geometry;
    const volley = Array.from({length:3000},(_,i)=>round(i,9));
    fx.update(volley,1,.05,eye,4);
    expect(mesh.instanceCount).toBe(1536);
    expect(fx.casings.count).toBe(0);
    fx.update([round(10,.3)],1,.05,eye,.05,true);
    expect(mesh.instanceCount).toBe(1);
    expect(mesh.getAttribute('state').getY(0)).toBeLessThan(.5);
    expect(fx.casings.count).toBe(1);
    expect(fx.casings.instanceMatrix.updateRanges[0].count).toBe(16);
    fx.clear();
    expect(mesh.instanceCount).toBe(0);
    expect(fx.casings.visible).toBe(false);
  });

  it('reserves geometry for a late nearby launch and keeps wake length steady on skipped snapshots', () => {
    const fx = new Torpedoes();
    const many = Array.from({length:100},(_,i)=>round(i,5));
    fx.update([...many,round(100,.1)],1,.05,eye,.05);
    expect(fx.casings.count).toBe(32);
    const m = new THREE.Matrix4();
    let nearest = Infinity;
    for (let i=0; i<fx.casings.count; i++) {
      fx.casings.getMatrixAt(i,m);
      nearest = Math.min(nearest,m.elements[14]);
    }
    expect(nearest).toBeCloseTo(1);
    fx.clear();
    for (const i of [1,5,9]) fx.update([round(1,i*.04)],1,.05,eye,i*.05);
    const g = fx.trails.geometry, head = g.getAttribute('head');
    expect(head.getZ(0)-head.getW(0)*.5-g.getAttribute('wake').getZ(0)).toBeCloseTo(.27*8);
  });

  it('shears only confirmed hits, follows the moving contact and obeys reduced flash', () => {
    const fx = new BreachEffects(), frame = new THREE.Group();
    const ship = { pos: eye, vel: eye, lengthKm: .16 };
    const strike = new THREE.Vector3(0,0,2);
    fx.disruptor(strike,eye,ship,0,frame);
    fx.disruptor(strike,eye,ship,120,frame);
    frame.position.x = 5;
    fx.update(.07,new THREE.PerspectiveCamera(),true);
    expect(fx.mesh.geometry.instanceCount).toBe(1);
    expect(fx.mesh.geometry.getAttribute('contact').getX(0)).toBeCloseTo(5);
    expect(fx.mesh.geometry.getAttribute('style').getX(0)).toBe(5);
    expect(fx.mesh.geometry.getAttribute('contact').getW(0)).toBeLessThan(.5);
    expect(fx.mesh.material.uniforms.flashScale.value).toBeLessThan(.4);
    fx.update(1,new THREE.PerspectiveCamera());
    expect(fx.mesh.visible).toBe(false);
    fx.dispose();
  });
});
