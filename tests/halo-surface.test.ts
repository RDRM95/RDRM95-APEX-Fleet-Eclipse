import { describe, expect, it } from 'vitest';
import { Line3, Vector3 } from 'three';
import { KM } from '@/rendering/geometry';
import { VancouverDirector } from '@/rendering/vancouverDirector';
import { getShipClass } from '@/data/ships';
import { pickFlyby } from '@/rendering/vancouverFlyby';
import { getShipTemplate } from '@/rendering/ships';
import { buildScenario } from '@/scenarios';
import { AIRCRAFT, editGroundBattle, groundBattle, groundPreset, launchIssue, readGroundSetup } from '@/scenarios/groundBattle';
import { addHaloSupport, editHaloSupport, HALO_SUPPORT, hasHaloEscort, readHaloSupport } from '@/scenarios/haloSurface';
import { BattleSimulation } from '@/simulation/battle';
import { HULL_CLEARANCE } from '@/simulation/slotClearance';
import { flightFloor, reliefFleet } from '@/simulation/vancouver';
import { SimMirror, SnapshotEncoder } from '@/simulation/snapshot';
import { SimWorkerCore, transferables } from '@/simulation/simWorkerCore';

const airGroups=Object.fromEntries(HALO_SUPPORT.map(entry=>[entry.id,entry.max]));
const full=()=>({...groundPreset(42),halo:airGroups});
const deployed=(setup=full())=>new BattleSimulation(groundBattle(setup));

describe('Allied Halo wings at Vancouver',()=>{
  it('leaves pre-existing layouts unchanged and rejects unknown or out-of-bounds classes',()=>{
    const plain=groundPreset(42);
    expect(readGroundSetup({...plain,halo:{unsc_longsword:0}})).toEqual(plain);
    expect(editHaloSupport(groundBattle(plain))).toBeUndefined();
    for(const data of [null,42,[],{constructor:1},{unsc_infinity:1},{covenant_ccs:2},{unsc_charon:-1},{covenant_crs:1.1},{unsc_paris:'1'}])
      expect(()=>readHaloSupport(data)).toThrow();
    for(const id of ['strict_lore','canon_me3'] as const){
      const config=buildScenario('vancouver',id,42);
      expect(()=>addHaloSupport(config,airGroups)).toThrow(/alternate Vancouver/);
      expect(config.fleets.some(f=>reliefFleet(f.id))).toBe(false);
    }
  });

  it('preserves both player wings, catalogue dimensions and crossover protection in the round trip',()=>{
    const layout=full(),config=groundBattle(layout);
    expect(editGroundBattle(config)).toEqual(layout);
    expect(config.alternateHistory).toBe(true);
    const wings=config.fleets.filter(f=>reliefFleet(f.id));
    expect(wings.map(f=>f.faction)).toEqual(['unsc','covenant']);
    expect(wings.every(f=>f.side==='A'&&f.playerControlled)).toBe(true);
    const sim=new BattleSimulation(config);
    for(const {id,faction,max} of HALO_SUPPORT){
      const ships=sim.ships.filter(s=>s.classId===id);
      const original=getShipClass(id);
      expect(ships).toHaveLength(max);
      expect(ships[0].faction).toBe(faction);
      expect(ships[0].lengthKm*1000).toBeCloseTo(original.lengthM.value);
      expect(ships[0].maxBarriers).toBe(original.barriers.value);
      const drawnM=getShipTemplate(id).lengthUnits*100;
      expect(drawnM).toBeCloseTo(original.lengthM.value*(original.role==='fighter'?2:1));
    }
  });

  it('keeps clearance at the maximum roster and respects the city flight floor in combat',()=>{
    const setup=full();setup.forces=AIRCRAFT.map(a=>a[2]);
    const sim=deployed(setup);
    const wings=sim.ships.filter(s=>reliefFleet(s.fleetId));
    let min=Infinity;
    for(const s of wings){
      expect(s.prevPos).toEqual(s.pos);
      expect(Math.sign(s.pos.x)).toBe(s.faction==='unsc'?-1:1);
      for(const other of sim.ships)if(s!==other){
        const d=Math.hypot(s.pos.x-other.pos.x,s.pos.y-other.pos.y,s.pos.z-other.pos.z);
        min=Math.min(min,d/(s.radiusKm+other.radiusKm));
      }
    }
    expect(min).toBeGreaterThanOrEqual(HULL_CLEARANCE);
    for(let i=0;i<80;i++)sim.step();
    for(const s of wings.filter(s=>s.alive))expect(s.pos.y).toBeGreaterThanOrEqual(flightFloor(s));
    for(const faction of ['unsc','covenant'])expect(wings.some(s=>s.faction===faction&&s.stats.shotsFired>0)).toBe(true);
  });

  it('accepts either relief fleet as the only mobile escort, but requires more than fighters',()=>{
    for(const id of ['unsc_charon','covenant_crs']){
      const setup=full();
      setup.plan.objective='evacuation';
      setup.plan.units=[];setup.forces.fill(0,0,4);
      setup.halo={unsc_longsword:3,covenant_seraph:3};
      expect(hasHaloEscort(setup.halo)).toBe(false);
      expect(launchIssue(setup)).toMatch(/escort/);
      setup.halo[id]=1;
      expect(launchIssue(setup)).toBeUndefined();
      const sim=deployed(setup);
      sim.step();expect(sim.finished).toBe(false);
    }
  });

  it('cycles flying factions and follows surviving escorts or cruisers instead of ground units',()=>{
    const sim=deployed();
    const a=pickFlyby(sim.ships)!;
    const b=pickFlyby(sim.ships,a.id)!;
    const c=pickFlyby(sim.ships,b.id)!;
    expect(new Set([a.faction,b.faction,c.faction])).toEqual(new Set(['alliance','unsc','covenant']));
    const relief=sim.ships.filter(s=>s.fleetId!=='van-guard'&&s.role!=='fighter');
    expect(pickFlyby(relief)?.role).toBe('frigate');
    expect(pickFlyby(relief.filter(s=>s.role!=='frigate'))?.role).toBe('cruiser');
    expect(pickFlyby(relief.filter(s=>!reliefFleet(s.fleetId)))).toBeUndefined();
  });

  it('keeps the opening flyby sightlines clear of wingmates at full density',()=>{
    const setup=full();setup.forces.fill(0,0,4);
    const sim=deployed(setup);
    const director=new VancouverDirector(()=>true);
    const subjects=sim.ships.map(s=>({
      id:s.id,role:s.role,position:new Vector3().copy(s.pos).multiplyScalar(KM),
      heading:new Vector3().copy(s.heading),velocity:new Vector3(),surface:s.fleetId==='van-ground',
      size:reliefFleet(s.fleetId)?getShipTemplate(s.classId).lengthUnits:s.lengthKm*KM,
    }));
    const pose={eye:new Vector3(),look:new Vector3(),up:new Vector3(),fov:48};
    const sight=new Line3(),closest=new Vector3();
    for(let cut=0;cut<4;cut++){
      if(cut===2)for(const s of sim.ships)if(s.role==='fighter')s.escaped=true;
      const shot=director.plan(sim.ships,'flyby')!;
      const from=subjects.find(s=>s.id===shot.fromId)!,to=subjects.find(s=>s.id===shot.toId)!;
      let clearance=Infinity;
      for(let frame=0;frame<=40;frame++){
        shot.camera.pose({from,to,dt:1/60,age:frame*shot.hold/40,hold:shot.hold,rate:1,
          aspect:16/9,fov:48,held:false},shot.variant,shot.side,pose);
        sight.set(pose.eye,from.position);
        subjects.forEach((other,i)=>{
          const s=sim.ships[i];
          if(s.escaped||s.id===from.id||!reliefFleet(s.fleetId))return;
          sight.closestPointToPoint(other.position,true,closest);
          clearance=Math.min(clearance,closest.distanceTo(other.position)/other.size);
        });
      }
      expect(clearance).toBeGreaterThan(.55);
    }
  });

  it('reproduces the opening march and both air groups on the worker',()=>{
    const config=groundBattle(full());
    const sim=new BattleSimulation(config);
    const worker=new SimWorkerCore();worker.handle({type:'start',config:structuredClone(config)});
    const mirror=new SimMirror(config);
    mirror.apply(structuredClone(new SnapshotEncoder(sim).encode()));
    const reply=worker.handle({type:'advance',ticks:20})!;
    mirror.apply(structuredClone(reply,{transfer:transferables(reply)}).snapshot);
    for(let i=0;i<20;i++)sim.step();
    for(const s of sim.ships.filter(s=>reliefFleet(s.fleetId))){
      const mirrored=mirror.getShip(s.id)!;
      expect(mirrored.pos).toEqual(s.pos);
      expect(mirrored.faction).toBe(s.faction);
    }
  });
});
