import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { KM } from '@/rendering/geometry';
import { BatteryCamera, pickBattery } from '@/rendering/vancouverBattery';
import type { CityFrame, CityPose } from '@/rendering/vancouverShots';
import { buildScenario } from '@/scenarios';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import type { ShipState } from '@/simulation/types';
import { cityGun } from '@/simulation/vancouver';

function battle() {
  return new BattleSimulation(buildScenario('vancouver','prime_apex',42,{garrison:'apex'}));
}
function subject(s:ShipState) {
  return {
    position:new Vector3().copy(s.pos).multiplyScalar(KM), size:s.lengthKm*KM,
    velocity:new Vector3(), heading:new Vector3().copy(s.heading).normalize(),
  };
}
function frame(s:ShipState):CityFrame {
  return {from:subject(s),age:0,hold:7,aspect:16/9,fov:40,held:false,dt:1/60,rate:1};
}
function pose():CityPose {
  return {eye:new Vector3(),look:new Vector3(),up:new Vector3(),fov:0};
}
function project(v:Vector3,p:CityPose,aspect:number) {
  const camera = new PerspectiveCamera(p.fov,aspect,.008,500);
  camera.position.copy(p.eye);
  camera.up.copy(p.up);
  camera.lookAt(p.look);
  camera.updateMatrixWorld();
  return v.clone().project(camera);
}

describe('Vancouver gun cameras',()=>{
  it('opens on Aurora, rotates through live guns and skips other platform types',()=>{
    const ships = battle().ships;
    const first = pickBattery(ships)!;
    expect(cityGun(first)).toBe(true);
    expect(pickBattery(ships,first.id)?.id).not.toBe(first.id);
    for(const gun of ships.filter(cityGun)) gun.alive=false;
    expect(pickBattery(ships)?.fleetId).toBe('sol-artillery');
    for(const gun of ships.filter(s=>s.fleetId==='sol-artillery')) gun.escaped=true;
    expect(pickBattery(ships)?.fleetId).toBe('sol-bastion');
    for(const gun of ships.filter(s=>s.fleetId==='sol-bastion')) gun.weapons[0].ammo=0;
    expect(pickBattery(ships)).toBeUndefined();
  });

  it('frames the main muzzle and its real target together during the opening salvo',()=>{
    const sim = battle();
    for(let i=0;i<5/SIM_DT;i++) sim.step();
    const gun=pickBattery(sim.ships)!;
    const shot=frame(gun);
    shot.to=subject(sim.getShip(gun.targetId!)!);
    const muzzle=shot.from.position.clone().addScaledVector(shot.from.heading,gun.weapons[0].offset.z*KM);
    for(const variant of [0,1]) {
      const rig = new BatteryCamera(gun);
      const p=pose();
      for(const age of [0,3.5,7]) {
        shot.age=age;
        rig.pose(shot,variant,1,p);
        for(const point of [muzzle,shot.to.position]) {
          const q=project(point,p,shot.aspect);
          expect(Math.max(Math.abs(q.x),Math.abs(q.y))).toBeLessThan(.95);
          expect(q.z).toBeLessThan(1);
        }
      }
    }
  });

  it('checks the flank path at the cut, mirrors a blocked take and retreats to the deck if enclosed',()=>{
    const gun=pickBattery(battle().ships)!;
    const shot=frame(gun), p=pose(), mirror=pose(), deck=pose();
    const open=vi.fn(()=>true).mockReturnValueOnce(false);
    const rig=new BatteryCamera(gun,open);
    rig.pose(shot,1,1,p);
    const checks=open.mock.calls.length;
    new BatteryCamera(gun).pose(shot,1,-1,mirror);
    expect(p).toEqual(mirror);
    shot.age=4;
    rig.pose(shot,1,1,p);
    expect(p.eye.distanceTo(mirror.eye)).toBeGreaterThan(.1);
    expect(open).toHaveBeenCalledTimes(checks);
    new BatteryCamera(gun,()=>false).pose(shot,1,1,p);
    new BatteryCamera(gun).pose(shot,0,1,deck);
    expect(p).toEqual(deck);
  });

  it('keeps the moving muzzle in frame on narrow screens without a surviving target',()=>{
    const ships=battle().ships;
    for(const fleet of ['van-grid','sol-artillery','sol-bastion']) {
      const gun=ships.find(s=>s.fleetId===fleet)!;
      for(const variant of [0,1]) {
        const rig=new BatteryCamera(gun);
        const shot=frame(gun), p=pose();
        shot.aspect=9/16;
        shot.fov=33;
        for(const age of [0,3,7]) {
          shot.age=age;
          shot.from.heading.set(0,age,7-age).normalize();
          rig.pose(shot,variant,-1,p);
          const muzzle=shot.from.position.clone().addScaledVector(shot.from.heading,gun.weapons[0].offset.z*KM);
          const q=project(muzzle,p,shot.aspect);
          expect(Math.max(Math.abs(q.x),Math.abs(q.y))).toBeLessThan(.95);
          expect(q.z).toBeLessThan(1);
          expect(p.eye.y).toBeGreaterThan(.15);
        }
      }
    }
  });
});
