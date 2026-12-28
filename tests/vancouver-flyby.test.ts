import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { BattleSimulation } from '@/simulation/battle';
import { buildScenario } from '@/scenarios';
import { FlybyCamera, pickFlyby } from '@/rendering/vancouverFlyby';
import type { CityFrame, CityPose } from '@/rendering/vancouverShots';

const pose = ():CityPose => ({eye:new Vector3(), look:new Vector3(), up:new Vector3(), fov:40});
const frame = ():CityFrame => ({
  from:{ id:'fighter',size:.36,role:'fighter',position:new Vector3(4,33,30),velocity:new Vector3(-5,-1,3),heading:new Vector3(-5,-1,3).normalize() },
  to:{id:'walker',size:20,surface:true,role:'reaper_capital',position:new Vector3(-12.5,8.8,11.7),heading:new Vector3(0,0,-1),velocity:new Vector3(0,0,-.18)},
  dt:1/60, hold:3, age:0, rate:1, aspect:16/9, fov:40, held:false,
});
const project = (f:CityFrame, out:CityPose)=>{
  const cam=new PerspectiveCamera(out.fov,f.aspect,.001,1000);
  cam.position.copy(out.eye);cam.up.copy(out.up);cam.lookAt(out.look);cam.updateMatrixWorld();
  return f.from.position.clone().project(cam);
};

describe('Vancouver flyby',()=>{
  it('follows the surviving fighter flight, then the local escort patrol, never the rovers',()=>{
    const sim=new BattleSimulation(buildScenario('vancouver','prime_apex',42,{garrison:'apex'}));
    for (let i=0;i<50;i++)sim.step();
    const seed=sim.rng.getState(), before=JSON.stringify(sim.ships);
    const primary=pickFlyby(sim.ships);
    expect(primary?.role).toBe('fighter');
    expect(pickFlyby(sim.ships,primary!.id)?.id).not.toBe(primary!.id);
    const patrol=sim.ships.filter(s=>s.role!=='fighter');
    expect(pickFlyby(patrol)?.fleetId).toBe('van-guard');
    expect(pickFlyby(patrol)?.role).toBe('frigate');
    expect(pickFlyby(sim.ships.filter(s=>s.fleetId!=='van-guard'))).toBeUndefined();
    expect(pickFlyby([{...primary!,escaped:true},{...primary!,rearming:true},{...primary!,alive:false}])).toBeUndefined();
    expect(JSON.stringify(sim.ships)).toBe(before);
    expect(sim.rng.getState()).toBe(seed);
  });

  it('crosses the frame against a walker, drawing near and receding on a single pass',()=>{
    const f=frame(), camera=new FlybyCamera(), out=pose(), crosses:number[]=[], ranges:number[]=[];
    for (const t of [0,.39,1]) {
      f.age=f.hold*t;
      camera.pose(f,0,1,out);
      crosses.push(project(f,out).x);
      ranges.push(out.eye.distanceTo(f.from.position));
    }
    expect(crosses[0]*crosses[2]).toBeLessThan(-.2);
    expect(Math.abs(crosses[1])).toBeLessThan(.02);
    expect(Math.min(ranges[0],ranges[2])).toBeGreaterThan(ranges[1]*3);
  });

  it('clears the rooftops and keeps the subject through vertical turns and a lost backdrop in either shot',()=>{
    for(const aspect of [.46,16/9,32/9]) for(const variant of [0,1]) for(const fov of [33,50]){
      const f=frame(), camera=new FlybyCamera(), out=pose();
      f.aspect=aspect;f.fov=fov;
      f.from.size=1.7;f.from.role='frigate';
      f.from.position.set(-12.5,7.6,7.5);
      for(let i=0;i<=60;i++){
        f.age=i*f.hold/60;f.from.position.z+=.14;
        if(i===36) f.to=undefined;
        camera.pose(f,variant,-1,out);
        const ndc=project(f,out);
        expect(Math.max(Math.abs(ndc.x),Math.abs(ndc.y))).toBeLessThan(.8);
        expect(out.eye.y).toBeGreaterThan(5.8);
        expect(out.eye.distanceTo(f.from.position)).toBeGreaterThan(f.from.size);
      }
    }
  });

  it('keeps a held frame relative to the aircraft and does not advance on pause',()=>{
    const f=frame(), camera=new FlybyCamera(), out=pose();
    f.rate=0;f.held=true;
    camera.pose(f,1,1,out);
    const before=out.eye.clone();
    camera.pose(f,1,1,out);
    expect(out.eye.equals(before)).toBe(true);
    const motion=new Vector3(5,0,-7);
    f.from.position.add(motion);
    camera.pose(f,1,1,out);
    expect(out.eye.distanceTo(before.add(motion))).toBeLessThan(1e-8);
  });

  it('limits the pan as the fighter passes directly above a walker at fast forward',()=>{
    const f=frame(), camera=new FlybyCamera(), out=pose();
    f.rate=4;
    f.dt=1/120;
    f.from.position.set(-12.5,33,11.6);
    camera.pose(f,0,-1,out);
    const before=out.look.clone().sub(out.eye);
    f.age+=f.dt;
    f.from.position.z+=6*f.rate*f.dt;
    camera.pose(f,0,-1,out);
    expect(before.angleTo(out.look.clone().sub(out.eye))).toBeLessThan(f.dt);
    expect(out.up.y).toBeGreaterThan(0);
  });
});
