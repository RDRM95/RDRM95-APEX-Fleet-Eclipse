import { describe, expect, it } from 'vitest';
import { buildCustomBattle } from '@/scenarios';
import { witnessFlight, WITNESS_SEED } from '@/scenarios/witness';
import { SimMirror, SnapshotEncoder } from '@/simulation/snapshot';
import { BattleSimulation } from '@/simulation/battle';
import type { BattleEvent } from '@/simulation/types';
import { FILM_PRESETS } from '@/director/brief';
import { LiveDirector } from '@/director/live';

function patrol() {
  return new BattleSimulation(buildCustomBattle(witnessFlight(WITNESS_SEED)));
}

describe('Live director', () => {
  it('observes real events from one seat and never changes flight or combat', () => {
    const sim=patrol(), control=patrol(), events:BattleEvent[]=[];
    const film=new LiveDirector(FILM_PRESETS[1],sim);
    sim.onEvent=e=>events.push(e);
    film.update(sim,[]);
    const serials=new Set<number>();
    for(let tick=1;tick<=300;tick++){
      sim.step();control.step();
      const frame=film.update(sim,events);
      events.length=0;
      if (tick>120 && tick<175 && frame?.view==='fighter') serials.add(frame.serial);
      expect(film.update(sim,[])).toBe(frame);
    }
    expect(film.cuts.filter(c=>c.cue!==undefined).map(c=>c.beat)).toEqual(['open','charge','rift','impact']);
    const charge=film.cuts.find(c=>c.beat==='charge')!;
    const rift=film.cuts.find(c=>c.beat==='rift')!;
    expect(sim.getShip(charge.id)?.role).toBe('fighter');
    expect(rift.id).toBe(charge.id);
    expect(serials.size).toBe(1);
    expect(rift.time).toBeCloseTo(sim.events.find(e=>e.type==='weapon_fired' && e.weaponId==='klendagon_rift')!.t,1);
    expect(film.cuts.find(c=>c.beat==='impact')!.time-rift.time).toBeCloseTo(1,2);
    expect(sim.events).toEqual(control.events);
    expect(sim.ships.map(s=>[s.pos,s.hull,s.heading])).toEqual(control.ships.map(s=>[s.pos,s.hull,s.heading]));
  });
  it('holds the same pilot when several simulation ticks share a worker message',()=>{
    const sim=patrol(), encoder=new SnapshotEncoder(sim), mirror=new SimMirror(sim.config);
    const events:BattleEvent[]=[];
    mirror.onEvent=e=>events.push(e);
    mirror.apply(structuredClone(encoder.encode()));
    const film=new LiveDirector(FILM_PRESETS[1],mirror);
    for(let i=0;i<64;i++){
      film.update(mirror,events);
      events.length=0;
      for(let step=0;step<4;step++) sim.step();
      mirror.apply(structuredClone(encoder.encode()));
    }
    const planned=film.cuts.filter(c=>c.cue!==undefined);
    expect(planned.map(c=>c.beat)).toEqual(['open','charge','rift','impact']);
    expect(planned[1].id).toBe(planned[2].id);
    expect(mirror.getShip(planned[1].id)?.role).toBe('fighter');
  });

  it('holds a selected pilot, transfers on loss and covers an empty flight deck',()=>{
    const sim=patrol();
    const boarding=new LiveDirector(FILM_PRESETS[0],sim);
    expect(boarding.update(sim,[])?.view).toBe('auto');
    for(let i=0;i<70;i++)sim.step();
    const ship=sim.ships.filter(s=>s.role==='fighter').at(-1)!;
    expect(boarding.update(sim,[])?.view).toBe('fighter');
    const film=new LiveDirector(FILM_PRESETS[0],sim,ship.id);
    expect(film.update(sim,[])?.subjectId).toBe(ship.id);
    for(let i=0;i<200;i++){sim.step(); film.update(sim,[]);}
    expect(film.frame?.subjectId).toBe(ship.id);
    sim.step();ship.alive=false;
    expect(film.update(sim,[])?.subjectId).not.toBe(ship.id);
    expect(film.frame?.view).toBe('fighter');
  });
  it('anchors timed cues to the start of a take, ignoring unavailable viewpoints',()=>{
    const sim=patrol();
    for(let i=0;i<30;i++)sim.step();
    const film=new LiveDirector({...FILM_PRESETS[2],cues:[
      {...FILM_PRESETS[0].cues[0],subject:'no such ship'},
      {beat:'time',at:1,hold:5,view:'bridge',subject:'cerberus',rate:.5,watch:''},
    ]},sim);
    for(let i=0;i<21;i++){film.update(sim,[]);sim.step();}
    expect(film.status(0)).toBe('Waiting');
    expect(film.completed).toBe(1);
    expect(film.frame?.view).toBe('bridge');
    expect(film.cuts.at(-1)?.time).toBeCloseTo(film.origin+1,3);
  });
});
