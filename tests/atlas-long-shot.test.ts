import {describe, expect, it} from 'vitest';
import type {Missile,Projectile,ShipState} from '@/simulation/types';
import {buildCustomBattle} from '@/scenarios';
import {witnessFlight} from '@/scenarios/witness';
import {BattleSimulation,SIM_DT} from '@/simulation/battle';
import {LongShot, screenTime} from '@/rendering/longShot';
import {CameraRig} from '@/rendering/cameras';
import {Vector3} from 'three';

function scene() {
  const target={alive:true,pos:{x:0,y:0,z:30},prevPos:{x:0,y:0,z:30},vel:{x:0,y:0,z:0},lengthKm:1} as ShipState;
  const live={id:7,prevPos:{x:0,y:0,z:-.5},pos:{x:0,y:0,z:0},vel:{x:0,y:0,z:10},
    ttl:10,intendedTargetId:'target',shooterId:'source',weapon:{damage:800}} as Projectile;
  return {live,target,sim:{tick:0,getShip:(id:string)=>id==='target'?target:undefined,
    projectiles:[live],missiles:[] as Missile[]}};
}
const visible=()=>true;

describe('Long shot camera',()=>{
  it('skips short flights, overshoots and long-lived effects at accelerated playback',()=>{
    const {live,target,sim}=scene();
    const shot=new LongShot();
    expect(screenTime(live,target,1)).toBeGreaterThan(2);
    expect(shot.update(sim,1,.016,4,visible)).toBeUndefined();
    sim.tick++;
    live.pos.z=24;
    expect(shot.update(sim,1,.016,.25,visible)).toBeUndefined();
    live.pos.z=40;
    expect(screenTime(live,target,1)).toBe(0);
    live.pos.z=0;live.ttl=.15;
    sim.tick++;
    expect(shot.update(sim,1,.016,1,visible)).toBeUndefined();
  });
  it('rides one interpolated tip across pooled row reuse and stops to watch the aftermath',()=>{
    const {live,sim}=scene();
    const shot=new LongShot();
    const first=shot.update(sim,.1,.01,1,visible)!.eye.clone();
    const second=shot.update(sim,.5,.01,1,visible)!.eye.clone();
    expect(second.z-first.z).toBeCloseTo(2,7);
    sim.projectiles.push({...live});
    live.id=8;live.weapon={...live.weapon,damage:10000};
    sim.tick++;
    expect(shot.update(sim,.5,.01,1,visible)?.eye.equals(second)).toBe(true);
    expect(shot.tracerId).toBe(7);
    sim.projectiles.pop();
    sim.tick++;
    expect(shot.update(sim,.5,.01,1,visible)?.eye.equals(second)).toBe(true);
    expect(shot.trackId).toBeUndefined();
    expect(shot.update(sim,.5,30,0,visible)).toBeDefined();
    expect(shot.update(sim,.5,1.3,1,visible)).toBeDefined();
    expect(shot.update(sim,.5,.11,1,visible)).toBeUndefined();
    expect(shot.update(sim,.5,2,1,visible)).toBeUndefined();
  });
  it('takes only rendered torpedoes and keeps the horizon stable through vertical flight',()=>{
    const {live,target,sim}=scene();
    const missile={...live,targetId:'target',alive:true,vel:{x:0,y:8,z:0}} as unknown as Missile;
    target.pos={x:0,y:30,z:0};target.prevPos=target.pos;
    sim.missiles.push(missile);sim.projectiles=[];
    const shot=new LongShot();
    expect(shot.update(sim,1,.01,1,()=>false)).toBeUndefined();
    sim.tick++;
    const view=shot.update(sim,1,.01,1,visible)!;
    expect(view.up.length()).toBeCloseTo(1);
    const rig=new CameraRig(16/9);
    rig.setMode('projectile');
    rig.update(.016,{projectile:view,fleetCentre:new Vector3()});
    expect(rig.camera.position.distanceTo(view.eye)).toBeLessThan(1e-8);
    rig.camera.updateMatrixWorld();
    const tip=new Vector3().project(rig.camera);
    expect(Math.abs(tip.x)).toBeLessThan(1);
    expect(Math.abs(tip.y)).toBeLessThan(1);
  });
  it('keeps the 200 ms Rift discharge in context and locks a subsequent real flight',()=>{
    const sim=new BattleSimulation(buildCustomBattle(witnessFlight(2186)));
    const shot=new LongShot();
    let selected:number|undefined, start=0;
    for(let i=0;i<300;i++) {
      sim.step();shot.update(sim,.5,SIM_DT,1,visible);
      if(sim.time<9) expect(shot.trackId).toBeUndefined();
      if(!selected && shot.tracerId!==undefined) {
        selected=shot.tracerId;start=sim.time;
        expect(sim.projectiles.some(p=>p.id===selected)).toBe(true);
      }
      if(selected) {
        if(shot.trackId===undefined) break;
        expect(shot.trackId).toBe(selected);
      }
    }
    expect(selected).toBeDefined();
    expect(sim.time-start).toBeGreaterThan(1.4);
    expect(shot.label).toContain('Holding');
  });
});
