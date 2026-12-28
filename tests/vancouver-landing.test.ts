import { describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { buildScenario } from '@/scenarios';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { SimMirror, SnapshotEncoder } from '@/simulation/snapshot';
import { grounded, landingPhase, march, walkingRig } from '@/simulation/vancouver';
import { instantiateShip } from '@/rendering/ships';
import { animateReaperRig, captureReaperRig } from '@/rendering/reaperMotion';
import { poseWalker } from '@/rendering/surfaceWalker';
import { SurfaceFX } from '@/rendering/surfaceFX';
import { Footfalls } from '@/audio/surface';

function battle(assault='mixed') {
  return new BattleSimulation(buildScenario('vancouver','prime_apex',42,{assault,garrison:'apex'}));
}

describe('combined assault over Burrard Inlet',()=>{
  it('keeps the dedicated ground and air formations intact',()=>{
    for (const mode of ['ground','air']) {
      const {ships}=battle(mode);
      expect(ships.some(s=>s.surfaceRoute)).toBe(false);
      expect(ships.filter(grounded)).toHaveLength(mode==='ground'?9:0);
    }
    const {ships}=battle();
    expect(ships.filter(s=>s.surfaceRoute)).toHaveLength(4);
    expect(ships.find(s=>s.fleetId==='van-ground' && s.role==='reaper_capital')?.surfaceRoute).toBeUndefined();
  });

  it('lifts off, clears the bridge, then plants without teleporting or changing fleets',()=>{
    const pilots=battle().ships.filter(s=>s.surfaceRoute);
    for (const s of pilots) {
      const route=s.surfaceRoute!, fleet=s.fleetId;
      const states=new Set<string|undefined>();
      expect(walkingRig(s)).toBe(true);
      let peak=0;
      for (let i=1;i<=Math.round((route.land+1)/SIM_DT);i++) {
        const t=i*SIM_DT, prior=s.pos;
        march(s,SIM_DT,t);
        states.add(landingPhase(s));
        expect(Math.abs(s.pos.y-prior.y)).toBeLessThan(.011);
        expect(s.vel.y).toBeCloseTo((s.pos.y-prior.y)/SIM_DT);
        if (Math.abs(s.pos.z-1.85)<.08 && Math.abs(s.pos.x)<.87) expect(s.pos.y).toBeGreaterThan(.32);
        peak=Math.max(peak,s.pos.y);
      }
      expect(states.has('Taking off')).toBe(route.lift!==undefined);
      expect(states.has('Landing')).toBe(true);
      expect(peak).toBeCloseTo(route.height,4);
      expect(grounded(s)).toBe(true);
      expect(s.pos.y).toBeCloseTo(s.lengthKm*.44);
      expect(s.vel.z).toBeLessThan(0);
      expect(s.fleetId).toBe(fleet);
    }
  });

  it('draws the same height and articulated pose on the worker mirror after a camera pause',()=>{
    const sim=battle(), mirror=new SimMirror(sim.config), encoder=new SnapshotEncoder(sim);
    mirror.apply(structuredClone(encoder.encode()));
    const pilot=sim.ships.find(s=>s.surfaceRoute?.lift===2.8)!;
    const built=instantiateShip(pilot.classId), rig=captureReaperRig(built.group,pilot.id);
    const forward=new Vector3();
    for (const end of [1,3.5,6,11.5,12]) {
      while(sim.time+1e-8<end) sim.step();
      mirror.apply(structuredClone(encoder.encode()));
      const s=mirror.getShip(pilot.id)!;
      expect(s.surfaceRoute).toEqual(pilot.surfaceRoute);
      expect(s.pos).toEqual(pilot.pos);
      expect(grounded(s)).toBe(grounded(pilot));
      if (!s.alive) break;
      const draw=()=>{
        built.group.position.copy(s.pos).multiplyScalar(10);
        animateReaperRig(rig,s,end,0,false);
        poseWalker(s,built,end,1);
        return [built.group.position.toArray(),built.group.quaternion.toArray(),...rig.shoulders.map(j=>j.quaternion.toArray())];
      };
      const pose=draw();
      expect(draw()).toEqual(pose);
      expect(Math.abs(built.group.position.y-s.pos.y*10)).toBeLessThan(.16);
      forward.set(0,0,1).applyQuaternion(built.group.quaternion);
      if(end===6) expect(forward.y).toBeGreaterThan(-.25);
      if(grounded(s)) expect(forward.y).toBeLessThan(-.95);
    }
  });

  it('suppresses air footsteps, then plays a single heavier landing impulse',()=>{
    const s=battle().ships.find(s=>s.surfaceRoute?.lift===2.8)!;
    const feet=new Footfalls(), emit=vi.fn();
    const fx=new SurfaceFX(false,true), cam=new PerspectiveCamera();
    for(let i=1;i<=236;i++){
      const t=i*SIM_DT;
      march(s,SIM_DT,t);
      if (t<4) continue;
      cam.position.copy(s.pos).multiplyScalar(10);
      if (i%4===0) feet.update(t,[s],{emit});
      const kick=fx.update(t,cam,[s]);
      if(t<11.8) expect(kick).toBe(0);
      else expect(kick).toBeGreaterThan(0);
    }
    expect(fx.update(11.8,cam,[s])).toBe(0);
    feet.update(11.8,[s],{emit});
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit.mock.calls[0][2]).toBe(.84);
    fx.dispose();
  });
});
