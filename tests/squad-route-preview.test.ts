import { describe, expect, it } from 'vitest';
import { v3 } from '@/core/vec3';
import { groundBattle } from '@/scenarios/groundBattle';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { BATTLESPACE_SCALE as S } from '@/simulation/constants';
import type { GroundPost } from '@/simulation/groundPlan';
import { SimMirror, SnapshotEncoder } from '@/simulation/snapshot';
import { SquadRoutePreview } from '@/simulation/squadMovement';

const moving = (x:number,z:number) => ({kind:'move' as const,position:v3(x/S,0,z/S)});
const squad = (x:number,z:number):GroundPost => ({x,z,kind:'infantry',yaw:0,group:1});

function district(...others:GroundPost[]) {
  const config=groundBattle({
    version:1,seed:42,name:'Route estimate',
    plan:{units:[squad(-1.2375,.0825),...others],objective:'hold',holdSeconds:120},
    forces:[0,0,0,0,0,0,1,0],
  });
  config.fleets.find(f=>f.side==='B')!.arrivalTime=110;
  const sim=new BattleSimulation(config);
  const teams=sim.ships.filter(s=>s.squadStatus);
  const preview=new SquadRoutePreview(config.groundPlan!);
  return {sim,config,teams,ids:teams.map(s=>s.id),preview};
}

describe('Street routes in paused squad orders',()=>{
  it('estimates a detour around a pad, not the straight-line time, and matches the actual arrival',()=>{
    const {sim,teams:[s],ids,preview}=district({...squad(-1.2375,.1575),kind:'rover'});
    sim.orderShips(ids,moving(-1.2345,.2325));
    const route=preview.get(s)!;
    expect(route.path.length).toBeGreaterThan(4);
    expect(route.path.some(p=>Math.abs(p.x+1.2375)>.16)).toBe(true);
    expect(route.metres).toBeCloseTo(513,4);
    expect(route.seconds).toBeCloseTo(86,4);
    expect(preview.get(s)).toBe(route);
    while(s.squadStatus!=='cover'&&!sim.finished)sim.step();
    expect(Math.abs(sim.time-route.seconds)).toBeLessThan(SIM_DT+.0001);
    expect(preview.get(s)).toBeUndefined();
  });

  it('mirrors distinct assigned kerbs and remaining movement without modifying either simulation',()=>{
    const {sim,teams,ids,preview,config}=district({...squad(-1.2375,.0225),variant:'unsc'});
    const encoder=new SnapshotEncoder(sim);
    const mirror=new SimMirror(config);
    const workerPreview=new SquadRoutePreview(config.groundPlan!);
    mirror.apply(structuredClone(encoder.encode()));
    sim.orderShips(ids,moving(-1.2345,.2325));
    mirror.apply(structuredClone(encoder.encode()));
    const first=teams.map(s=>preview.get(s)!);
    expect(first[0].path.at(-1)).not.toEqual(first[1].path.at(-1));
    for(const tick of [0,60]){
      for(let i=0;i<tick;i++)sim.step();
      mirror.apply(structuredClone(encoder.encode()));
      for(const [i,s] of teams.entries()){
        const before=structuredClone(s);
        const route=preview.get(s)!;
        expect(workerPreview.get(mirror.getShip(s.id)!)).toEqual(route);
        expect(route.seconds).toBeCloseTo(first[i].seconds-tick*SIM_DT,4);
        expect(s.command).toMatchObject({position:route.path.at(-1)});
        expect(s).toEqual(before);
      }
    }
  });

  it('accounts for impaired speed and the final kerb step, and clears hold or blocked routes',()=>{
    const {sim,teams:[s],ids,preview}=district();
    expect(preview.get(s)).toBeUndefined();
    sim.orderShips(ids,moving(-1.2345,.1425));
    const initial=preview.get(s)!;
    expect(initial.seconds).toBeCloseTo(11);
    s.subsystems.engines=.5;
    expect(preview.get(s)!.seconds).toBeCloseTo(15.5);
    s.subsystems.engines=1;
    for(let i=0;i<205;i++)sim.step();
    expect(s.squadStatus).toBe('seeking');
    expect(preview.get(s)!.seconds).toBeCloseTo(.75,4);
    sim.orderShips(ids,{kind:'hold'});
    expect(preview.get(s)).toBeUndefined();
    sim.orderShips(ids,moving(1.23,.23));
    expect(s.squadStatus).toBe('blocked');
    expect(preview.get(s)).toBeUndefined();
  });
});
