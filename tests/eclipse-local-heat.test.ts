import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { BattleView, type ShipVisual } from '@/rendering/battleView';
import { createHullDamage, addWound } from '@/rendering/hullDamage';
import { contactFlash, NuclearDetonations, planDetonation } from '@/rendering/nuclear';
import { emitterLight, EmitterLightPool } from '@/rendering/emitterLights';
import { Rng } from '@/core/rng';

function sample(faction='reaper') {
  const d = createHullDamage(20,faction==='reaper');
  const damageClock = {seconds:0};
  const v = {ship:{id:'damaged',faction,role:'reaper_capital',vel:{x:0,y:0,z:0}},damage:d,
    glows:[],built:{group:new T.Group(),lengthUnits:20}, witnessed:true,innerFlash:2.5} as unknown as ShipVisual;
  const vents:T.Vector3[]=[];
  const sim = {time:0};
  const view = Object.assign(Object.create(BattleView.prototype),{
    plumeClock:damageClock, sim, surfaceCasts:1000, fxRng:new Rng(80), tmpM:new T.Matrix4(),
    tmpC:new T.Vector3(), tmpD:new T.Vector3(), unitScale:new T.Vector3(1,1,1),
    effects:{vent:(at:T.Vector3)=>vents.push(at.clone())}
  });
  const frame=(dt:number,advance=dt)=>{
    sim.time += advance; damageClock.seconds += advance;
    view.showDamage(v,.01,dt,true);
  };
  return {d,u:d.uniforms,v,vents,frame};
}

describe('Surviving Reaper armour',()=>{
  it('keeps a trace on the struck plate, cools it out of view, and never restarts an old burn on a later hit',()=>{
    const {v,d,u,frame,vents}=sample();
    const at=new T.Vector3(1,0,0), next=new T.Vector3(-1,0,4);
    const a=addWound(d,at,1);
    frame(.01);
    expect(vents).toEqual([at]);
    expect(u.uInner.value).toBe(0);
    expect(u.uChar.value).toBe(0);
    expect(u.uBurn.value.w).toBe(0);
    const hot=u.uWoundHeat.value[a];
    frame(0);
    expect(u.uWoundHeat.value[a]).toBe(hot);
    frame(.01,10);
    expect(vents).toHaveLength(1);
    expect(u.uWoundHeat.value[a]).toBeLessThan(.001);
    expect(u.uWounds.value[a].w).toBeGreaterThan(0);
    const b=addWound(d,next,1);
    v.innerFlash=2.5;
    frame(.02);
    expect(u.uWoundHeat.value[b]).toBeGreaterThan(.9);
    expect(u.uWoundHeat.value[a]).toBeLessThan(.001);
    expect(u.uInner.value).toBe(0);
    frame(1.6);
    expect(vents.at(-1)).toEqual(next);
  });
  it('keeps regular ship damage unchanged',()=>{
    const {u,frame}=sample('alliance');
    frame(.03);
    expect(u.uChar.value).toBeGreaterThan(0);
    expect(u.uInner.value).toBeGreaterThan(2);
  });
  it('draws a depth-tested glint at a live contact and keeps the full effect available to destruction',()=>{
    const full=planDetonation('internal',1e6,1.6,1000);
    const local=contactFlash(full,1.6);
    expect(local.flash.radius).toBeLessThan(1.6*.06);
    expect(local.light.intensity).toBe(0);
    expect(local.delay).toBe(full.delay);
    expect(full.pulses).toBeGreaterThan(1);
    const fx=new NuclearDetonations();
    for (const plan of [local,full]) {
      fx.detonate(plan,new T.Vector3(),new T.Vector3(1,0,0),new T.Vector3());
      fx.update(plan.delay+.001);
      const batches=fx.group.children as T.Mesh<T.InstancedBufferGeometry,T.Material>[];
      const glow=batches.filter(c=>!c.material.depthTest && c.geometry.instanceCount>0);
      expect(glow.length).toBe(plan===local ? 0 : 1);
      expect(batches.some(c=>c.visible && c.geometry.instanceCount>0)).toBe(true);
      fx.clear();
    }
    fx.dispose();
  });
  it('bounds reflected light at both scales without shrinking the visible eye or increasing light count',()=>{
    const pool=new EmitterLightPool();
    for(const size of [1.6,20]){
      pool.begin();
      pool.offer({id:'a',size,position:new T.Vector3(),distanceSq:1,charge:1,color:0xff745e,hood:true,aperture:1});
      pool.end();
      const light=pool.group.children[0] as T.PointLight;
      expect(light.distance/size).toBeLessThan(.15);
      expect(light.intensity).toBeLessThan(.1*emitterLight(size,1).intensity);
      expect(pool.visible[0].size).toBe(size);
      expect(pool.visible[0].aperture).toBe(1);
      expect(pool.lit).toBe(1);
    }
  });
});
