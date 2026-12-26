import { describe,expect,it } from 'vitest';
import { distance } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { isFixedDefence } from '@/simulation/defence';
import { orbitalDefence } from '@/ui/screens/orbitalDefence';
import { fourFleetPreset } from '@/ui/screens/fleetSize';

describe('orbital guard',()=>{
  const start = (distanceKm=76, orbitalGrid=true) => {
    const input=orbitalDefence(52);
    return new BattleSimulation(buildCustomBattle({...input,startingDistanceKm:distanceKm,orbitalGrid}));
  };
  it('does not disturb a legacy defence or the benchmark setup',()=>{
    const old=start(76,false), next=start();
    expect(new Set(old.ships.filter(s=>isFixedDefence(s.classId)).map(s=>s.pos.z)).size).toBe(1);
    expect(next.ships.map(s=>s.id)).toEqual(old.ships.map(s=>s.id));
    expect(buildCustomBattle(fourFleetPreset()).worldState?.defence_grid).toBeUndefined();
    expect(next.ships.map(s=>s.pos)).toEqual(start().ships.map(s=>s.pos));
  });
  it.each([10,76,440])('occupies distinct levels in front at %i km with no overlap',km=>{
    const sim=start(km);
    const fixed=sim.ships.filter(s=>isFixedDefence(s.classId));
    expect(fixed).toHaveLength(58);
    const span=(xs:number[])=>Math.max(...xs)-Math.min(...xs);
    expect(span(fixed.map(s=>s.pos.y))).toBeGreaterThan(8);
    expect(span(fixed.map(s=>s.pos.z))).toBeGreaterThan(3);
    // Ahead of their own garrison. The wings are off on other bearings, not behind the grid.
    const front=Math.max(...sim.ships.filter(s=>s.fleetId==='custom-a'&&!isFixedDefence(s.classId)).map(s=>s.pos.z+s.radiusKm));
    let clearance=Infinity;
    for(const s of fixed) {
      expect(s.pos.z-s.radiusKm).toBeGreaterThan(front);
      expect(s.pos.z+s.radiusKm).toBeLessThan(0);
      expect(s.pos).toEqual(s.prevPos);
      for (const o of sim.ships) if(o!==s) clearance=Math.min(clearance,distance(s.pos,o.pos)-s.radiusKm-o.radiusKm);
    }
    expect(clearance).toBeGreaterThan(0);
  });
  it('uses real armed stations and leaves surviving posts fixed through the relief arrival',()=>{
    const sim=start();
    const posts=sim.ships.filter(s=>isFixedDefence(s.classId)).map(s=>({s,p:{...s.pos}}));
    while(sim.time<25&&!sim.finished) sim.step();
    expect(sim.events.some(e=>e.type==='reinforcement_arrival' && e.fleetId==='custom-a2')).toBe(true);
    expect(sim.ships.some(s=>s.faction==='turian')).toBe(true);
    expect(posts.some(({s})=>s.stats.shotsFired>0)).toBe(true);
    for(const {s,p} of posts) if(s.alive) expect(s.pos).toEqual(p);
  },30000);
});
