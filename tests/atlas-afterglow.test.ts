import { afterEach, describe, expect, it, vi } from 'vitest';
import { InstancedBufferAttribute, Texture, Vector3 } from 'three';
import { StreamRunout } from '@/rendering/streamRunout';
import { MoltenStreams } from '@/rendering/moltenStream';
import { approachHeat } from '@/rendering/emitterLights';
import { SparkBatch } from '@/rendering/effectBatches';
import { EffectsSystem } from '@/rendering/effects';

afterEach(() => vi.unstubAllGlobals());

describe('Aperture, interrupted contact and the breakup', () => {
  it('lights a cold approach only while closing from beyond effective range', () => {
    const ship = {pos:new Vector3(),vel:new Vector3(1,0,0)};
    const other = {pos:new Vector3(41,0,0),vel:new Vector3()};
    expect(approachHeat(ship,other,40)).toBeGreaterThan(.2);
    other.vel.x = 2;
    expect(approachHeat(ship,other,40)).toBe(0);
    other.vel.x = 0; other.pos.x = 45;
    expect(approachHeat(ship,other,40)).toBe(0);
    other.pos.x = 38;
    expect(approachHeat(ship,other,40)).toBe(0);
  });

  it('cools a cut stream on its last line, without a second impact or a moving target', () => {
    const key = {}, tail = new StreamRunout(), batch = new MoltenStreams();
    const a = new Vector3(1,2,3), b = new Vector3(21,2,3);
    const frame = (time:number, contact?:boolean, left=1) => {
      batch.begin(tail.begin(time)+1,time);
      if (contact !== undefined) tail.observe(key,a,b,.5,contact,left);
      tail.finish(batch); batch.end();
      return batch.mesh.geometry.instanceCount;
    };
    expect(frame(1,true)).toBe(0);
    b.x += 10;
    expect(frame(1.08)).toBe(1);
    const tip = batch.mesh.geometry.getAttribute('tipFlags');
    expect(tip.getX(0)).toBe(21);
    expect(tip.getW(0)).toBeLessThan(0);
    expect(frame(1.08)).toBe(1);
    expect(batch.mesh.geometry.getAttribute('timing').getX(0)).toBeCloseTo(.5);
    expect(frame(1.17)).toBe(0);
    frame(2,true); frame(2.01,false);
    expect(frame(2.03)).toBe(0);
    frame(3,true,.04);
    expect(frame(3.05)).toBe(0);
    batch.dispose();
  });

  it('uploads the occupied prefix once even with multiple commits in a frame', () => {
    const batch = new SparkBatch(new Texture());
    batch.begin();
    for(let i=0;i<12;i++){ batch.push(i,0,0,1,1,1,1,1); batch.commit(); }
    for (const key of ['centre','tint']) {
      expect((batch.mesh.geometry.getAttribute(key) as InstancedBufferAttribute).updateRanges).toEqual([{start:0,count:48}]);
    }
    batch.dispose();
  });

  it('stages ignition, keeps hot debris in the shared pool, then clears it', () => {
    const context = {createRadialGradient:()=>({addColorStop(){}}),fillRect(){}};
    vi.stubGlobal('document',{createElement:()=>({getContext:()=>context})});
    const fx = new EffectsSystem(), at = new Vector3(10,20,30);
    const live = () => fx['sparkBatches'].reduce((n,batch) => n+batch.count,0);
    fx.explosion(at,20,true,[],new Vector3(5,0,0));
    fx.update(.04);
    expect(fx['sparks'].some(s => (s.delay ?? 0)>0)).toBe(true);
    expect(live()).toBeGreaterThan(fx['sparks'].length);
    const count = live();
    fx.update(0);
    expect(live()).toBe(count);
    for(let i=0;i<130;i++) fx.rupture(at,20,new Vector3(),.85,1,true);
    fx.update(.05);
    expect(fx['fragments'].length).toBeLessThanOrEqual(700);
    expect(live()).toBeLessThanOrEqual(1081);
    for(let i=0;i<90;i++) fx.update(.25);
    expect(live()).toBe(0);
    expect(fx['fragments']).toHaveLength(0);
    fx.dispose();
  });
});
