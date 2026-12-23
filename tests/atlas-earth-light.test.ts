import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { easeEmitterCharge, emitterGather, GATHER_SECONDS } from '@/rendering/emitterLights';
import { MoltenStreams } from '@/rendering/moltenStream';

describe('The light under a Reaper capital’s hood', () => {
  it('gathers on the displayed countdown, allowing for a damaged mount and interpolation', () => {
    expect(GATHER_SECONDS).toBeCloseTo(2.3);
    expect(emitterGather(2.45, 1, 0)).toBe(0);
    const middle = emitterGather(1.15, 1, 0);
    expect(middle).toBeGreaterThan(.4);
    expect(middle).toBeLessThan(.6);
    expect(emitterGather(.77, .5, .05)).toBeCloseTo(middle, 6);
    expect(emitterGather(1.15, .3, 0)).toBeLessThan(middle);
    expect(emitterGather(.01, 1, 0)).toBeGreaterThan(.98);
    expect(emitterGather(-3, 1, 0)).toBe(0);
  });
  it('warms once, freezes on pause and loses light without another shot', () => {
    let q = 0;
    for (let i=0; i<138; ++i) {
      const next = easeEmitterCharge(q,emitterGather((138-i)/60,1,0),1/60);
      expect(next).toBeGreaterThanOrEqual(q);
      q = next;
    }
    expect(q).toBeGreaterThan(.89);
    expect(easeEmitterCharge(q,0,0)).toBe(q);
    for (let i=0; i<120; ++i) q = easeEmitterCharge(q,0,1/60);
    expect(q).toBeLessThan(.03);
  });
  it('batches a depth-tested light without creating any false streak, impact or trailing instance', () => {
    const m = new MoltenStreams(), p = new Vector3(2,3,4), b = new Vector3(8,10,5);
    m.begin(2,1);
    m.gather(p,20,0);
    m.gather(p,20,.85);
    m.add(p,b,.92,false,true,.9);
    m.end();
    const g = m.mesh.geometry, a = g.getAttribute('originRadius'), z = g.getAttribute('tipFlags');
    expect(g.instanceCount).toBe(2);
    expect(g.index!.count).toBe(18);
    expect(m.mesh.material.depthTest).toBe(true);
    expect([z.getX(0),z.getY(0),z.getZ(0)]).toEqual([a.getX(0),a.getY(0),a.getZ(0)]);
    expect(z.getW(0)).toBe(4);
    expect(z.getW(1)).toBe(3);
    expect(g.getAttribute('timing').getX(0)).toBeCloseTo(.85);
    m.begin(1,2); m.add(p,b,.92,true,false); m.end();
    expect(g.instanceCount).toBe(1);
    expect(z.getW(0)).toBe(0);
    m.begin(0,3); m.end();
    expect(m.mesh.visible).toBe(false);
    m.dispose();
  });
});
