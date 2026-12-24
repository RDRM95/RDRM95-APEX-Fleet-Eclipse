import { describe, expect, it } from 'vitest';
import { CHAPTERS, FEATURES, buildChapter, findChapter, nextChapter, numberOf } from '@/films/chronicle';
import { ChronicleDirector } from '@/films/direction';
import { BattleSimulation } from '@/simulation/battle';
import { GRID_LEAD } from '@/simulation/ai';
import { assertShipCounts, type BattleEvent } from '@/simulation/types';

const film=()=>findChapter('armada');

describe('Fronts / a whole battlefield', () => {
  it('lists the long cut as a feature outside the nineteen chapters', () => {
    const c=film();
    expect(FEATURES).toContain(c);
    expect(CHAPTERS).not.toContain(c);
    expect(CHAPTERS).toHaveLength(19);
    expect(numberOf('armada')).toBe('F1');
    expect(numberOf('muster')).toBe('18');
    expect(nextChapter('armada')).toBeUndefined();
    expect(nextChapter('muster')?.id).toBe('second-earth');
    expect(c.seconds).toBe(262);
    const config=buildChapter(c,52);
    assertShipCounts(config);
    expect(new Set(config.fleets.map(f=>f.id)).size).toBe(config.fleets.length);
    const hulls=config.fleets.flatMap(f=>f.ships.map(s=>s.classId));
    expect(hulls).not.toContain('crucible');
    for(const id of c.focus)expect(hulls,id).toContain(id);
    const cues=c.score!;
    expect(cues.map(q=>q.at)).toEqual([...cues.map(q=>q.at)].sort((a,b)=>a-b));
    for(const q of cues){
      expect(q.at+q.hold,q.angle).toBeLessThanOrEqual(c.seconds);
      if(q.fleet)expect(config.fleets.map(f=>f.id)).toContain(q.fleet);
      if(q.hero)expect(hulls).toContain(q.hero);
    }
  });
  it('is the default, and a battle can ask for the older massed engagement', () => {
    for(const id of ['armada','muster','mars','second-earth'])
      expect(new BattleSimulation(buildChapter(findChapter(id),52)).fronts,id).toBe(true);
    const config=buildChapter(findChapter('muster'),52);
    config.worldState={...config.worldState,engagement:'massed'};
    expect(new BattleSimulation(config).fronts).toBe(false);
  });
  it('holds fire for the muster, then every fleet fights across a wide front with the garrison behind its guns', () => {
    const c=film(), config=buildChapter(c,52);
    const sim=new BattleSimulation(config);
    const firstShot=new Map<string,number>();
    let earliest=Infinity;
    sim.onEvent=e=>{
      if(e.type!=='weapon_fired')return;
      earliest=Math.min(earliest,e.t);
      if(!firstShot.has(e.shipId))firstShot.set(e.shipId,e.t);
    };
    const hostile=Math.min(...config.fleets.filter(f=>f.side==='B').map(f=>f.arrivalTime??0));
    let ahead=0, widest=0, next=120;
    while(!sim.finished&&sim.time<c.seconds){
      sim.step();
      if(sim.time<next)continue;
      next+=10;
      const posts=sim.ships.filter(s=>s.alive&&s.side==='A'&&s.maxSpeed===0);
      if(posts.length){
        const front=Math.max(...posts.map(s=>s.pos.z));
        const own=sim.ships.filter(s=>s.alive&&s.role==='fighter'&&s.fleetId===posts[0].fleetId&&!s.rearming);
        ahead=Math.max(ahead,own.filter(s=>s.pos.z>front+GRID_LEAD+1).length);
      }
      const xs=sim.ships.filter(s=>s.alive&&s.side==='A'&&s.role!=='fighter').map(s=>s.pos.x);
      const mean=xs.reduce((a,b)=>a+b,0)/xs.length;
      widest=Math.max(widest,Math.sqrt(xs.reduce((a,x)=>a+(x-mean)**2,0)/xs.length));
    }
    // Two minutes of arrivals. Nobody shoots until the enemy is there.
    expect(hostile).toBeGreaterThan(95);
    expect(earliest).toBeGreaterThanOrEqual(hostile);
    // The film ends on a battle still being fought, not on a result screen.
    expect(sim.finished).toBe(false);
    expect(ahead).toBe(0);
    expect(widest).toBeGreaterThan(25);
    for(const fleet of config.fleets.filter(f=>f.side==='A')){
      const hulls=sim.ships.filter(s=>s.fleetId===fleet.id&&s.role!=='fighter');
      const fought=hulls.filter(s=>firstShot.has(s.id)).length;
      // A fleet its commander holds in reserve or sends round a flank joins later than the rest.
      expect(fought/hulls.length,fleet.id).toBeGreaterThanOrEqual(.7);
    }
  },240000);
  it('scores the reveal, keeps the shots long before the first gun and cuts to each arrival', () => {
    const c=film();
    const sim=new BattleSimulation(buildChapter(c,52));
    const events:BattleEvent[]=[];
    sim.onEvent=e=>events.push(e);
    const run=new ChronicleDirector(c,sim);
    expect(run.update(sim,[])?.move).toBe('limb');
    let reveal:{at:number;fleet:string}|undefined, last='';
    while(!sim.finished&&sim.time<126){
      for(let k=0;k<3&&!sim.finished;k++)sim.step();
      const frame=run.update(sim,events);events.length=0;
      if(frame?.move==='reveal'&&last!=='reveal')reveal={at:sim.time,fleet:sim.getShip(frame.subjectId)!.fleetId};
      last=frame?.move??'';
    }
    expect(reveal?.fleet).toBe('hierarchy');
    expect(Math.abs(reveal!.at-80)).toBeLessThan(.4);
    const cuts=run.cuts, after=cuts.findIndex(q=>q.time>reveal!.at+1);
    // The climb is held through 1:29, the moment the world fills the frame.
    expect(cuts[after].time).toBeGreaterThanOrEqual(92.5);
    const waves=sim.config.fleets.filter(f=>f.arrivalTime&&f.arrivalTime<126).sort((a,b)=>a.arrivalTime!-b.arrivalTime!);
    const arrivals=cuts.filter(q=>q.beat==='arrival');
    expect(arrivals.map(q=>sim.getShip(q.id)!.fleetId)).toEqual([...new Set(waves.map(f=>f.id).filter(id=>!/-(east|west)$/.test(id)))]);
    const quiet=cuts.filter(q=>q.time<100);
    expect(quiet.length).toBeLessThan(22);
    expect(cuts.some(q=>q.beat==='volley'&&q.time>100)).toBe(true);
  },120000);
});
