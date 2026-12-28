import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { BattleSimulation } from '@/simulation/battle';
import { buildScenario } from '@/scenarios';
import { CameraRig } from '@/rendering/cameras';
import { VancouverCity } from '@/rendering/vancouverCity';
import { availableCityShots, VancouverDirector } from '@/rendering/vancouverDirector';
import type { CityFrame } from '@/rendering/vancouverShots';

const scenario=()=>new BattleSimulation(buildScenario('vancouver','prime_apex',42,{garrison:'apex'}));
describe('Vancouver battle camera',()=>{
  it('books the fighter while its wing is still alive and returns to fleet coverage',()=>{
    const sim=scenario(),director=new VancouverDirector(()=>true);
    const {ships}=sim;
    const state=sim.rng.getState();
    const first=director.plan(ships)!;
    expect(first.category).toBe('street');
    expect(sim.getShip(first.fromId)?.fleetId).toBe('van-ground');
    expect(sim.rng.getState()).toBe(state);
    for (let i=0;i<first.hold*20;i++) sim.step();
    const pass=director.plan(ships)!;
    expect(pass.category).toBe('flyby');
    expect(sim.getShip(pass.fromId)?.role).toBe('fighter');
    expect(pass.toId).toBe(first.fromId);
    expect(director.plan(ships)?.category).toBe('battery');
    expect(director.plan(ships)?.variant).toBe(1);
    expect(director.plan(ships)).toBeUndefined();
  });

  it('can cut directly, skip missing units and identify a frigate as an escort',()=>{
    const {ships}=scenario();
    const director=new VancouverDirector(()=>true);
    const patrol=ships.filter(s=>s.fleetId==='van-guard' && s.role==='frigate');
    expect(availableCityShots(patrol)).toEqual({landing:false,street:false,flyby:'frigate',battery:false});
    expect(director.plan(patrol,'battery')).toBeUndefined();
    expect(director.plan(patrol)?.label).toBe('Escort pass');
    expect(director.plan(ships.filter(s=>s.fleetId==='van-sky'),'street')?.label).toBe('Skyline');
    expect(director.plan(ships.map(s=>({...s,alive:false})))).toBeUndefined();
    expect(director.plan(ships.filter(s=>s.fleetId==='van-grid'),'battery')?.variant).toBe(0);
  });

  it('tracks the next departure and later arrival only on combined assaults',()=>{
    const {ships}=scenario();
    const director=new VancouverDirector(()=>true);
    expect(director.plan(ships,'landing',1)?.label).toBe('Lift off');
    expect(director.plan(ships,'landing',16)?.label).toBe('Final descent');
    expect(director.plan(ships,'landing',30)).toBeUndefined();
    expect(availableCityShots(ships,30).landing).toBe(false);
  });

  it('stays at eye level even on impact, with street visibility checks confined to the cut',()=>{
    const {ships}=scenario(),city=new VancouverCity('low',false,ships);
    let checks=0;
    const director=new VancouverDirector((a,b)=>{checks++;return city.clearSight(a,b)});
    const take=director.plan(ships,'street')!;
    const f:CityFrame={age:0,dt:1/60,rate:1,held:false,hold:take.hold,fov:40,aspect:16/9,
      from:{id:take.fromId,size:20,role:'reaper_capital',position:new Vector3(-12.5,8.8,11.7),
        heading:new Vector3(0,0,-1),velocity:new Vector3(0,0,-.18)}};
    const pose={eye:new Vector3(),look:new Vector3(),up:new Vector3(),fov:50};
    const rig=new CameraRig(f.aspect);
    rig.setMode('cinematic');
    take.camera.pose(f,0,1,pose);
    const initial=checks, start=pose.eye.clone();
    expect(initial).toBeGreaterThan(0);
    expect(initial).toBeLessThanOrEqual(75);
    expect(city.clearSight(start,f.from.position)).toBe(true);
    // A segment through the base of the landmark building must fail.
    expect(city.clearSight(new Vector3(-18,.1,-9),new Vector3(-12,.1,-9))).toBe(false);
    for(let i=0;i<150;i++){
      f.age+=f.dt;
      f.from.position.addScaledVector(f.from.velocity,f.dt);
      take.camera.pose(f,0,1,pose);
      if (i===60) rig.addShake(1);
      rig.update(f.dt,{cinematic:{city:pose,from:f.from,shot:1,age:f.age},fleetCentre:new Vector3()});
      rig.camera.updateMatrixWorld();
      const centre=f.from.position.clone().project(rig.camera);
      expect(Math.hypot(centre.x,centre.y)).toBeLessThan(.59);
      expect(rig.camera.position.y).toBeCloseTo(.018,6);
      expect(rig.camera.near).toBeLessThan(.01);
    }
    expect(checks).toBe(initial);
    expect(start.distanceTo(pose.eye)).toBeLessThan(.09);
    city.dispose();
  });
});
