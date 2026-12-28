import { describe, expect, it } from 'vitest';
import { Rng } from '@/core/rng';
import { v3 } from '@/core/vec3';
import { groundBattle, groundPreset } from '@/scenarios/groundBattle';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { BATTLESPACE_SCALE as S } from '@/simulation/constants';
import { applyDamage } from '@/simulation/damage';
import { groundLand, groundRadius, type GroundPost } from '@/simulation/groundPlan';
import { RemoteBattle } from '@/simulation/remoteBattle';
import { SimWorkerCore, transferables, type FromWorker } from '@/simulation/simWorkerCore';
import { SimMirror, SnapshotEncoder } from '@/simulation/snapshot';

const squad = (x = -1.2375,z = .0825):GroundPost => ({x,z,kind:'infantry',group:1,yaw:0});
const move = (x:number,z:number) => ({kind:'move' as const, position:v3(x/S,100,z/S)});

function deploy(...units:GroundPost[]) {
  const config=groundBattle({
    version:1,name:'Street test',seed:42,plan:{units,objective:'hold'},
    forces:[0,0,0,0,0,0,1,0],
  });
  // Give both the worker and the main thread a quiet window to redeploy.
  config.fleets.find(f=>f.side==='B')!.arrivalTime=100;
  const sim=new BattleSimulation(config);
  const teams=sim.ships.filter(s=>s.fleetId==='van-infantry');
  return {sim,config,teams,ids:teams.map(t=>t.id)};
}

describe('Vancouver squad orders',()=>{
  it('follows the roads, takes cover and mirrors zero-step orders and motion through the worker',()=>{
    const {sim,config,teams:[team],ids}=deploy(squad());
    expect(team.squadStatus).toBe('cover');
    const worker = new SimWorkerCore();
    worker.handle({type:'start',config:structuredClone(config)});
    const mirror=new SimMirror(config);
    mirror.apply(structuredClone(new SnapshotEncoder(sim).encode()));
    const order=move(-1.2345,.1425);
    sim.orderShips(ids,order);
    const check=(ticks:number)=>{
      const reply=worker.handle(ticks ? {type:'advance',ticks} : {type:'orderShips',shipIds:ids,order})!;
      mirror.apply(structuredClone(reply,{transfer:transferables(reply)}).snapshot);
      for(let i=0;i<ticks;i++) sim.step();
      expect(mirror.getShip(team.id)).toEqual(team);
    };
    check(0);
    expect(team.squadStatus).toBe('moving');
    check(100);
    expect(team.pos.x).toBeCloseTo(-1.2375,6);
    expect(team.pos.z).toBeCloseTo(.1125,6);
    expect(team.vel.z).toBeCloseTo(.006,6);
    expect(team.command).toEqual({kind:'move',position:{x:expect.closeTo(-1.2345,8),y:team.pos.y,z:.1425}});
    check(105);
    expect(team.squadStatus).toBe('seeking');
    check(16);
    expect(team.squadStatus).toBe('cover');
    expect(team.vel).toEqual(v3());
    expect(team.pos.y).toBeLessThan(.01);
    expect(team.command).toMatchObject({position:team.pos});
    expect(sim.finished).toBe(false);
    sim.orderShips(ids,order);
    check(0);
    expect(team.squadStatus).toBe('cover');
  });

  it('shows acknowledged squad orders behind a paused future tick without leaking motion',()=>{
    const {config,ids}=deploy(squad());
    const worker = new SimWorkerCore();
    const replies:FromWorker[]=[];
    const remote=new RemoteBattle(config,(message,transfer=[])=>{
      const reply=worker.handle(structuredClone(message,{transfer}));
      if(reply) replies.push(structuredClone(reply,{transfer:transferables(reply)}));
    },SIM_DT);
    const team=remote.getShip(ids[0])!;
    const start={...team.pos};
    remote.advance(0,.2);
    remote.receive(replies.shift()!);
    remote.orderShips(ids,move(1.2,.11));
    remote.receive(replies.shift()!);
    expect(team.squadStatus).toBe('blocked');
    remote.orderShips(ids,move(-1.2345,.1425));
    remote.receive(replies.shift()!);
    expect(team.squadStatus).toBe('moving');
    expect(team.command).toMatchObject({kind:'move',position:{z:.1425}});
    remote.advance(0,.2);
    expect(remote.tick).toBe(0);
    expect(team.pos).toEqual(start);
    remote.advance(SIM_DT,.2);
    expect(remote.tick).toBe(1);
    expect(team.squadStatus).toBe('moving');
    remote.receive(replies.shift()!);
    remote.advance(SIM_DT,.2);
    expect(team.pos.z).toBeGreaterThan(start.z);
  });

  it('holds immediately in the open and can seek new cover after clearing the order',()=>{
    const {sim,teams:[team],ids}=deploy(squad(-1.21,.096));
    sim.orderShips(ids,move(-1.2375,.33));
    for(let i=0;i<35;i++) sim.step();
    const stopped={...team.pos};
    sim.orderShips(ids,{kind:'hold'});
    for(let i=0;i<10;i++) sim.step();
    expect(team.squadStatus).toBe('exposed');
    expect(team.pos).toEqual(stopped);
    expect(team.vel).toEqual(v3());
    sim.orderShips(ids,null);
    for(let i=0;i<200;i++) sim.step();
    expect(team.squadStatus).toBe('cover');
    expect(team.command).toBeUndefined();
    expect(team.pos).not.toEqual(stopped);
  });

  it('keeps group destinations separate and refuses to traverse the inlet',()=>{
    const {sim,teams:[a,b],ids}=deploy(squad(),squad(-1.2375,.1125));
    sim.orderShips(ids,move(-1.2375,.1725));
    for(let i=0;i<420;i++) sim.step();
    expect(a.squadStatus).toBe('cover');
    expect(b.squadStatus).toBe('cover');
    expect(Math.hypot(a.pos.x-b.pos.x,a.pos.z-b.pos.z)).toBeGreaterThanOrEqual(.018);
    const start={...a.pos};
    for (const x of [0,1.2375,Infinity]) {
      sim.orderShips(ids,move(x,.22));
      sim.step();
      expect(a.squadStatus).toBe('blocked');
      expect(a.pos).toEqual(start);
      expect(a.vel).toEqual(v3());
    }
  });

  it('fans out a full 48-squad order onto distinct reachable kerbs near the map edge',()=>{
    const units=Array.from({length:48},(_,i)=>squad(-.9075-.165*(i%8),.7425+.165*Math.floor(i/8)));
    const {sim,teams,ids}=deploy(...units);
    sim.orderShips(ids,move(-2.67,1.935));
    const goals=teams.map(s=>{
      if(s.command?.kind!=='move') throw new Error('No route for '+s.name);
      return s.command.position;
    });
    let gap=Infinity;
    goals.forEach((goal,i)=>{
      expect(groundLand(goal.x,goal.z,groundRadius('infantry'))).toBe(true);
      for(let j=0;j<i;j++) gap=Math.min(gap,Math.hypot(goals[j].x-goal.x,goals[j].z-goal.z));
    });
    expect(gap).toBeGreaterThanOrEqual(2*groundRadius('infantry'));
  });

  it('keeps squads firing during a redeployment under combat conditions',()=>{
    const sim=new BattleSimulation(groundBattle(groundPreset(42,'harbour')));
    const squads=sim.ships.filter(s=>s.squadStatus);
    for(const s of squads) sim.orderShips([s.id],move(s.pos.x,s.pos.z+.06));
    for(let i=0;i<120;i++) sim.step();
    expect(squads.some(s=>s.alive && s.squadStatus==='moving' && s.stats.shotsFired>0)).toBe(true);
  });

  it('detours around a static gun pad without crossing blocked land or teleporting',()=>{
    const pad:GroundPost={...squad(-1.2375,.1575),kind:'rover'};
    const {sim,teams:[team],ids}=deploy(squad(),pad);
    sim.orderShips(ids,move(-1.2345,.2325));
    let detour=0, minGap=Infinity, maxStep=0;
    while(!sim.finished && team.squadStatus!=='cover' && sim.time < 89) {
      sim.step();
      const {x,z}=team.pos;
      detour=Math.max(detour,Math.abs(x-pad.x));
      minGap=Math.min(minGap,Math.hypot(x-pad.x,z-pad.z));
      maxStep=Math.max(maxStep,Math.hypot(x-team.prevPos.x,z-team.prevPos.z));
      if (!groundLand(x,z)) throw new Error('Left the district');
    }
    expect(detour).toBeGreaterThan(.16);
    expect(minGap).toBeGreaterThanOrEqual(groundRadius('rover')+groundRadius('infantry'));
    expect(maxStep).toBeLessThanOrEqual(team.maxSpeed*SIM_DT+1e-10);
    expect(team.squadStatus).toBe('cover');
  });

  it('mitigates direct fire only in deployed cover and leaves blast damage intact',()=>{
    const {teams:[team]}=deploy(squad());
    const hit=(cover:boolean,blast:boolean)=>{
      const target=structuredClone(team);
      target.squadStatus=cover?'cover':'moving';
      target.barriers=0;
      const weapon=target.weapons[0].def;
      if(blast) weapon.damageType='warhead';
      return applyDamage(target,1,weapon,new Rng(1),0).hullDamage;
    };
    expect(hit(true,false)).toBeCloseTo(hit(false,false)*.6,8);
    expect(hit(true,true)).toBe(hit(false,true));
  });

  it('holds without a fleet until the final defender is lost',()=>{
    const {sim,teams:[team]}=deploy(squad());
    sim.step();
    expect(sim.finished).toBe(false);
    team.alive=false;
    sim.step();
    expect(sim.result).toMatchObject({winner:'B',reason:expect.stringContaining('last defenders')});
  });
});
