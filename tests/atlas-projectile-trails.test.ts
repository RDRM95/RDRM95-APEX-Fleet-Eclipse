import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EffectsSystem } from '@/rendering/effects';
import { KM } from '@/rendering/geometry';

function fixture() {
  const context = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
  return new EffectsSystem();
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('Mass accelerator tracks', () => {
  it('seats the whole track behind its interpolated tip, including vertical shots', () => {
    const fx = fixture();
    const speed = 20, dt = .05;
    const prevPos = new THREE.Vector3(1, 2, 3);
    const dirs = [new THREE.Vector3(0,1,0), new THREE.Vector3(-2,1,3).normalize()];
    const shots = dirs.map(dir => ({
      prevPos, pos: prevPos.clone().addScaledVector(dir, speed * dt), vel: dir.clone().multiplyScalar(speed),
      weapon: { damage: 1000, range: 30, projectileSpeed: speed }, ttl: 30 * 1.6 / speed + .5 - dt,
    }));
    fx.setTracers(shots, .25, dt);
    const batch = fx.group.getObjectByName('Mass accelerator trails') as THREE.InstancedMesh;
    expect(batch.count).toBe(2);
    expect(batch.geometry.index!.count / 3).toBe(12);
    const frame = new THREE.Matrix4();
    for (let i = 0; i < shots.length; i++) {
      batch.getMatrixAt(i, frame);
      const tip = new THREE.Vector3(0,0,.5).applyMatrix4(frame);
      const tail = new THREE.Vector3(0,0,-.5).applyMatrix4(frame);
      expect(tip.distanceTo(prevPos.clone().lerp(shots[i].pos, .25).multiplyScalar(KM))).toBeLessThan(.00001);
      expect(tail.distanceTo(prevPos.clone().multiplyScalar(KM))).toBeLessThan(.00001);
      expect(frame.determinant()).toBeGreaterThan(0);
    }
    fx.setTracers(Array(12000).fill(shots[0]), 1, dt);
    expect(batch.count).toBeGreaterThan(900);
    expect(batch.count).toBeLessThanOrEqual(1024);
    expect(batch.instanceMatrix.updateRanges).toEqual([{ start: 0, count: batch.count * 16 }]);
    // An odd row is normally thinned away at stride two. A live camera
    // must keep it visible without adding an extra batch or buffer.
    const crowded=Array.from({length:2048},(_,id)=>({...shots[0],id}));
    crowded[11]={...crowded[11],pos:new THREE.Vector3(4,2,3)};
    fx.setTracers(crowded,1,dt,11);
    expect(batch.count).toBe(1024);
    batch.getMatrixAt(0,frame);
    const pinned=new THREE.Vector3(0,0,.5).applyMatrix4(frame);
    expect(pinned.x).toBeCloseTo(4*KM,4);
    fx.setTracers([], 0, dt);
    expect(batch.count).toBe(0);
    fx.dispose();
  });

  it('fades a miss at its far end and restores contact on the next use of the slot', () => {
    const fx = fixture();
    const beam = { start: new THREE.Vector3(), end: new THREE.Vector3(8,5,2), intensity: 1 };
    const count = fx.group.children.length;
    fx.setBeams([{ ...beam, kind: 'thanix', miss: true }]);
    const [core, glow, impact] = fx.group.children.slice(count) as [THREE.Mesh, THREE.Mesh, THREE.Sprite];
    expect(glow.geometry).toBe(core.geometry);
    expect(impact.visible).toBe(false);
    const p = core.geometry.getAttribute('position');
    const tint = core.geometry.getAttribute('color');
    for (let i = 0; i < p.count; i++) {
      if (p.getZ(i) > .49) {
        expect(tint.getW(i)).toBe(0);
        expect(Math.hypot(p.getX(i),p.getY(i))).toBeLessThan(.0001);
      } else if (p.getZ(i) < 0) expect(tint.getW(i)).toBe(1);
    }
    fx.setBeams([{ ...beam, kind: 'collector' }]);
    expect(fx.group.children).toHaveLength(count + 3);
    expect(impact.visible).toBe(true);
    expect(impact.position).toEqual(beam.end);
    expect(core.geometry.getAttribute('color').getW(0)).toBe(1);
    fx.clear();
    expect(impact.visible).toBe(false);
    fx.dispose();
  });
});
