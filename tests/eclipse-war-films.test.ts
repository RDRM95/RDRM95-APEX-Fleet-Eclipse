import { describe, expect, it } from 'vitest';
import { APEX_CAMPAIGN } from '@/scenarios/apexCampaign';
import { CHAPTERS, buildChapter, findChapter, nextChapter } from '@/films/chronicle';
import { ChronicleDirector } from '@/films/direction';
import { BattleSimulation } from '@/simulation/battle';
import { assertShipCounts, type BattleEvent } from '@/simulation/types';
import { LOCATIONS } from '@/rendering/locations';

describe('War films / Successful Refuse', () => {
  it('covers every operation, with the timed Bahak intercept outside combat', () => {
    const ids=CHAPTERS.map(c=>c.id);
    expect(new Set(ids).size).toBe(19);
    expect(ids.filter(id=>!['mars','menae','muster'].includes(id))).toEqual(APEX_CAMPAIGN.map(op=>op.id));
    expect(nextChapter('muster')?.id).toBe('second-earth');
    expect(nextChapter('second-earth')).toBeUndefined();
    expect(()=>buildChapter(findChapter('bahak'),52)).toThrow(/timed Bahak/);
    for(const c of CHAPTERS) {
      if(c.id==='bahak')continue;
      const config=buildChapter(c,52);
      assertShipCounts(config);
      expect(LOCATIONS[c.place],c.id).toBeDefined();
      expect(config.worldState?.orbitalLocation).toBe(c.place);
      expect(config.worldState?.refuseChapter).toBe(c.id);
      expect(new Set(config.fleets.map(f=>f.id)).size).toEqual(config.fleets.length);
      for(const f of config.fleets)expect(f.arrivalTime??0,c.id+' / '+f.id).toBeLessThan(c.seconds);
      const hulls=config.fleets.flatMap(f=>f.ships.map(s=>s.classId));
      expect(hulls).not.toContain('crucible');
      for(const id of c.focus)expect(hulls,c.id+' / '+id).toContain(id);
    }
  });
  it('keeps both Earth fleet counts and the final two commitments',()=>{
    const counts=(id:string)=>buildChapter(findChapter(id),42).fleets.map(f=>f.ships.reduce((n,s)=>n+s.count,0));
    expect(counts('first-sol')).toEqual([300,91]);
    expect(counts('second-earth')).toEqual([5694,1601,3551,1505]);
    expect(buildChapter(findChapter('second-earth'),42).fleets.slice(2).map(f=>f.arrivalTime)).toEqual([70,115]);
  });
  it('cuts to all eight real reinforcements even with batched worker events',()=>{
    const c=findChapter('muster');
    const sim=new BattleSimulation(buildChapter(c,52));
    const events:BattleEvent[]=[];
    sim.onEvent=e=>events.push(e);
    const run=new ChronicleDirector(c,sim);
    expect(run.update(sim,[])?.move).toBe('limb');
    while(!sim.finished&&sim.time<c.seconds) {
      for(let k=0;k<3&&!sim.finished;k++)sim.step();
      run.update(sim,events);events.length=0;
    }
    const shots=run.cuts.filter(c=>c.beat==='arrival');
    const waves=sim.config.fleets.filter(f=>f.arrivalTime);
    expect(shots.map(c=>sim.getShip(c.id)!.fleetId)).toEqual(waves.map(f=>f.id));
    expect(shots.map(c=>sim.getShip(c.id)!.classId)).toEqual([
      'normandy_sr2','turian_dreadnought','salarian_dreadnought','quarian_heavy','geth_dreadnought',
      'destiny_ascension','alliance_titan','reaper_capital',
    ]);
    shots.forEach((shot,i)=>expect(Math.abs(shot.time-waves[i].arrivalTime!)).toBeLessThan(.21));
  },90000);
  it('directs a real deployment without modifying the simulation or moving on pause',()=>{
    const c=findChapter('mars');
    const sim=new BattleSimulation(buildChapter(c,52)),control=new BattleSimulation(buildChapter(c,52));
    const events:BattleEvent[]=[];
    sim.onEvent=e=>events.push(e);
    const run=new ChronicleDirector(c,sim,true);
    const first=run.update(sim,[]);
    expect(run.update(sim,[])).toBe(first);
    expect(first?.move).toBe('steady');
    for(let i=0;i<190;i++){
      sim.step();control.step();
      run.update(sim,events);events.length=0;
    }
    expect(sim.ships).toEqual(control.ships);
    expect(run.cuts.some(c=>c.beat==='arrival')).toBe(true);
  },60000);
});
