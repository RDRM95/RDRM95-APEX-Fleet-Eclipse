import { describe, expect, it } from 'vitest';
import { distance, v3 } from '@/core/vec3';
import { FACTIONS } from '@/data/factions';
import type { FactionId } from '@/data/types';
import { BattleSimulation } from '@/simulation/battle';
import { combatCourse, fleetTactic, newTraversal } from '@/simulation/combatCourse';
import { approachBoost, movementGoal } from '@/simulation/ai';
import { buildCustomBattle } from '@/scenarios';

function setup(id='alliance_cruiser') {
  return new BattleSimulation(buildCustomBattle({
    rulesId:'prime_apex', seed:38, environment:'deep_space', startingDistanceKm:240,
    sideA:{ name:'Fifth', faction:'alliance', formation:'line_abreast', counts:{[id]:2} },
    sideB:{ name:'Enemy', faction:'reaper', formation:'strike_wedge', counts:{reaper_capital:1} },
  }));
}

describe('Faction manoeuvres', () => {
  it('uses physically different station requests, without moving the hull directly', () => {
    const [a,,b]=setup().ships;
    const set=new Set<string>();
    for(const faction of Object.keys(FACTIONS) as FactionId[]) {
      const ship={...a, faction, pos:v3(0,0,-18), maxSpeed:1, barriers:a.maxBarriers};
      const goal={...ship.pos};
      const foe={...b,pos:v3()};
      combatCourse(ship,foe,goal,newTraversal(ship,0),8,24,18,0);
      expect(fleetTactic(faction).length).toBeGreaterThan(12);
      expect(ship.pos).toEqual(v3(0,0,-18));
      expect(distance(foe.pos,goal)).toBeLessThan(24);
      expect(distance(ship.pos,goal)).toBeGreaterThan(.3);
      set.add([goal.x,goal.y,goal.z].map(x=>x.toFixed(3)).join(','));
    }
    expect(set.size).toEqual(Object.keys(FACTIONS).length);
  });

  it('gives a Geth wing the same change of bearing, independent of ship serial numbers', () => {
    const [a,,b]=setup().ships;
    b.pos=v3();
    const aims=(time:number)=>['101','104','137','205'].map(id=>{
      const ship={...a,id,faction:'geth' as const,pos:v3(0,0,-18)};
      const aim={...ship.pos};
      combatCourse(ship,b,aim,newTraversal(ship,0),time,24,18,0);
      return aim;
    });
    const before=aims(10), after=aims(19);
    expect(before.every(g=>distance(g,before[0])===0)).toBe(true);
    expect(after.every(g=>distance(g,after[0])===0)).toBe(true);
    expect(before[0].x * after[0].x).toBeLessThan(0);
  });

  it('allows the player to hold instead of taking an attack leg', () => {
    const sim=setup(), [a,,target]=sim.ships;
    const fleet=sim.fleets.get(a.fleetId)!;
    sim.issueOrders(a.fleetId,{order:'hold_formation'});
    target.pos=v3(a.pos.x,0,a.pos.z+8);
    a.targetId=target.id;
    a.lastHitAt=0;
    fleet.opened=true;
    const still=movementGoal(sim,a,fleet).position;
    sim.time=18;
    expect(movementGoal(sim,a,fleet).position).toEqual(still);
  });

  it('reserves braking space and applies heavy cruise only out of reach', () => {
    const [capital,,reaper]=setup('alliance_titan').ships;
    expect(approachBoost(capital,84,48)).toBeGreaterThan(3);
    expect(approachBoost(capital,48,48)).toBe(1);
    expect(approachBoost(reaper,84,48)).toBe(1);
    const sprint=approachBoost(capital,52,48);
    expect((sprint*sprint-1)*capital.maxSpeed**2/(2*capital.acceleration)).toBeLessThanOrEqual(2.000001);
  });
});
