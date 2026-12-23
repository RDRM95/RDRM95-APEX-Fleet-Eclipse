import {describe, expect, it} from 'vitest';
import {Vector3} from 'three';
import {ShuffleDirector} from '@/ui/director/shuffle';
import type {ShipState,BattleEvent} from '@/simulation/types';
import type {BattleLike} from '@/simulation/battleLike';
import {BattleSimulation} from '@/simulation/battle';
import {buildCustomBattle} from '@/scenarios';
import {witnessFlight,WITNESS_SEED} from '@/scenarios/witness';
import {CameraRig} from '@/rendering/cameras';
import {filmMode,type FilmShot} from '@/rendering/filmCamera';

function group() {
  const ships=['blue','red','flight'].map(id=>{
    const red=id==='red';
    return {id,name:id,alive:true,role:red?'reaper_capital':id==='flight'?'fighter':'dreadnought',
      side:red?'B':'A',faction:red?'reaper':'alliance',pos:{x:0,y:0,z:red?10:0},
      heading:{x:0,y:0,z:red?-1:1},targetId:red?'blue':'red'} as ShipState;
  });
  return {time:0,ships,getShip:(id:string)=>ships.find(s=>s.id===id)} as unknown as BattleLike;
}

describe('Shuffle cinema',()=>{
  it('mixes valid seat and exterior shots without back-to-back seats, respecting reduced motion',()=>{
    const sample=(seed:number, calm=false)=>{
      const sim=group(), run=new ShuffleDirector(seed,sim,calm);
      return Array.from({length:32},(_,i)=>{
        sim.time=i*10;
        return {...run.update(sim,[])};
      });
    };
    const takes=sample(47);
    expect(takes).toEqual(sample(47));
    expect(takes).not.toEqual(sample(48));
    expect(new Set(takes.map(f=>f.view)).size).toBe(6);
    for(let i=0;i<takes.length;i++){
      const f=takes[i];
      expect(f.duration).toBeGreaterThanOrEqual(3);
      expect(f.view).not.toEqual(takes[i-1]?.view);
      if (f.view==='fighter'||f.view==='bridge') {
        expect(f.subjectId).toBe(f.view==='fighter'?'flight':'blue');
        expect(['bridge','fighter']).not.toContain(takes[i-1]?.view);
      }
    }
    for(const f of sample(47,true)){
      expect(f.move).toBe('steady');
      expect(f.grade).toBe('film');
      expect(f.duration).toBeGreaterThanOrEqual(7);
      expect(['bridge','fighter']).not.toContain(f.view);
    }
  });

  it('adapts to a missing subject or empty battle, and never scans on ordinary frames',()=>{
    const sim=group(), run=new ShuffleDirector(123,sim), first=run.update(sim,[]);
    const ships=sim.ships;
    Object.defineProperty(sim,'ships',{configurable:true,get(){throw new Error('roster scanned');}});
    sim.time=1;
    expect(run.update(sim,[],.5)).toBe(first);
    expect(run.update(sim,[],.5).elapsed).toEqual(2);
    Object.defineProperty(sim,'ships',{value:ships});
    sim.getShip(first.subjectId)!.escaped=true;
    expect(run.update(sim,[]).subjectId).not.toEqual(first.subjectId);
    for(const ship of ships)ship.alive=false;
    expect(run.update(sim,[]).view).toBe('auto');
    sim.time++;
    const red=sim.getShip('red')!;
    red.alive=true;red.escaped=false;
    expect(run.update(sim,[]).subjectId).toEqual('red');
  });

  it('frames a fresh capital loss once, then leaves the wreck',()=>{
    const sim=group(), run=new ShuffleDirector(42,sim,false,'blue');
    run.update(sim,[]);
    sim.time=3;
    sim.getShip('red')!.alive=false;
    const loss={t:3,type:'ship_destroyed',role:'reaper_capital',shipId:'red'} as BattleEvent;
    expect(run.update(sim,[loss])).toMatchObject({subjectId:'red',move:'crane',grade:'ember',view:'track'});
    sim.time=5;
    expect(run.update(sim,[]).subjectId).toEqual('red');
    sim.time=6;
    expect(run.update(sim,[loss]).subjectId).not.toEqual('red');
  });

  it('leaves both the combat event stream and flight paths unchanged',()=>{
    const battle=()=>new BattleSimulation(buildCustomBattle(witnessFlight(WITNESS_SEED)));
    const sim=battle(),control=battle(),run=new ShuffleDirector(287,sim),events:BattleEvent[]=[];
    sim.onEvent=e=>events.push(e);
    for(let i=0;i<240;i++){
      sim.step();control.step();run.update(sim,events);events.length=0;
    }
    expect(run.cuts.length).toBeGreaterThan(1);
    expect(sim.events).toEqual(control.events);
    const state=(s:ShipState)=>[s.pos,s.heading,s.hull,s.targetId];
    expect(sim.ships.map(state)).toEqual(control.ships.map(state));
  });

  it.each(['crane','crossing','outrigger','steady'] as const)('keeps the lead framed through the %s path',move=>{
    const subject={id:'flight',role:'fighter' as const,heading:new Vector3(0,0,1),up:new Vector3(0,1,0),
      position:new Vector3(),velocity:new Vector3(),size:.36};
    const film:FilmShot={frame:{serial:1,duration:4,elapsed:0,subjectId:'flight',
      view:move==='outrigger'?'chase':'track',move}};
    const rig=new CameraRig(16/9);
    rig.setMode(filmMode(film.frame.view));
    const start=new Vector3();
    for(let i=0;i<=120;i++){
      film.frame.elapsed=i/30;
      rig.update(1/30,{subject,film,fleetCentre:new Vector3()});
      rig.camera.updateMatrixWorld();
      if(!i)start.copy(rig.camera.position);
      const p=subject.position.clone().project(rig.camera);
      expect(Math.max(Math.abs(p.x),Math.abs(p.y))).toBeLessThan(.75);
      expect(rig.camera.position.distanceTo(subject.position)).toBeGreaterThan(.83*subject.size);
    }
    expect(start.distanceTo(rig.camera.position)>.01).toBe(move!=='steady');
  });
});

it('anchors the orbital establishing shot to the real limb without rotating the formation',async()=>{
  const {orbitalDefence} = await import('@/ui/screens/orbitalDefence');
  const {FilmCamera} = await import('@/rendering/filmCamera');
  const sim=new BattleSimulation(buildCustomBattle(orbitalDefence(52)));
  const frame=new ShuffleDirector(42,sim).update(sim,[]);
  expect(frame.view).toBe('wide');
  expect(frame.move).toBe('limb');
  expect(sim.getShip(frame.subjectId)?.classId).toBe('alliance_orbital_station');
  const cam=new FilmCamera(), position=new Vector3(), heading=new Vector3(0,0,1);
  for(const centre of [new Vector3(-7000,-22900,10400),new Vector3(0,0,22500),new Vector3(21700,6000,-5000)]){
    cam.reset();
    cam.compose(1/60,16/9,{position,velocity:new Vector3(),size:10,heading},{frame,horizon:{centre,radius:21000}});
    const los=cam.look.clone().sub(cam.position).normalize(), radial=centre.clone().sub(cam.position);
    const clearance=los.angleTo(radial)-Math.asin(21000/radial.length());
    expect(clearance).toBeGreaterThan(.04);
    expect(clearance).toBeLessThan(.12);
    expect(Math.abs(los.dot(cam.up))).toBeLessThan(1e-6);
    expect(cam.up.dot(radial)).toBeLessThan(0);
    expect(heading.toArray()).toEqual([0,0,1]);
    expect(position.length()).toBe(0);
  }
});
