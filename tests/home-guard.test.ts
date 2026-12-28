import { describe, expect, it } from 'vitest';
import { distance, v3 } from '@/core/vec3';
import { buildCustomBattle, buildScenario, type CustomBattleInput } from '@/scenarios';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { displayScale, BATTLESPACE_SCALE } from '@/simulation/constants';
import { GUARD_LABEL, GUARD_SPECS, guardKind, type Garrison } from '@/simulation/homeGuard';
import { summariseSide } from '@/simulation/results';
import { resolveQuickBattle } from '@/simulation/quickBattle';
import { SimWorkerCore } from '@/simulation/simWorkerCore';
import { SimMirror, SnapshotEncoder } from '@/simulation/snapshot';
import { walkerFoot } from '@/simulation/stride';

const city = (garrison?:Garrison, rules='prime_apex') =>
  new BattleSimulation(buildScenario('vancouver',rules,42,garrison ? {garrison} : {}));
const luna = (overrides:Partial<CustomBattleInput>={}) => new BattleSimulation(buildCustomBattle({
  seed:42, rulesId:'prime_apex', garrison:'apex', environment:'deep_space', location:'luna_orbit',
  startingDistanceKm:100, theatreLayout:'multi_axis', orbitalGrid:true,
  sideA:{faction:'alliance',name:'Defenders',counts:{alliance_cruiser:1},formation:'line_abreast'},
  sideB:{faction:'reaper',name:'Invasion',counts:{reaper_capital:3},formation:'line_abreast'},
  ...overrides,
}));
const guards = (sim:BattleSimulation) => sim.ships.filter(s=>guardKind(s));
const step = (sim:BattleSimulation,seconds:number) => {
  for (let tick=0;tick<seconds/SIM_DT;tick++) sim.step();
};

describe('Home Guard', () => {
  it('honours scenario defaults, location, timeline and strict-lore restrictions', () => {
    expect(guards(city())).toHaveLength(0);
    expect(guards(city('guard'))).toHaveLength(12);
    expect(guards(city('apex'))).toHaveLength(16);
    expect(guards(city('apex','canon_me3'))).toHaveLength(12);
    expect(guards(city('apex','strict_lore'))).toHaveLength(0);
    expect(guards(luna({location:'deep_space'}))).toHaveLength(0);
    expect(guards(luna({rulesId:'canon_me3'}))).toHaveLength(12);
    expect(guards(luna({rulesId:'strict_lore'}))).toHaveLength(0);
  });

  it('keeps regular platforms intact, patrols the waterfront and fires all five variants', () => {
    const sim=city('apex');
    const units=guards(sim);
    const before=units.map(s=>({...s.pos}));
    const aurora=sim.ships.find(s=>s.fleetId==='van-grid')!;
    expect(aurora.weapons.length).toBeGreaterThan(1);
    expect(aurora.lengthKm).toBe(.42);
    step(sim,15);
    for (const [i,s] of units.entries()) {
      const kind=guardKind(s)!;
      expect(displayScale(s)).toBe(1);
      expect(s.lengthKm).toBe(GUARD_SPECS[kind].lengthKm);
      expect(s.pos.y).toBe(GUARD_SPECS[kind].pivotKm);
      expect(s.weapons).toHaveLength(1);
      if(kind==='rover') {
        expect(s.pos.z).not.toBe(before[i].z);
        expect(s.pos.z).toBeGreaterThanOrEqual(-.30);
        expect(s.pos.z).toBeLessThanOrEqual(.48);
      } else expect(s.pos).toEqual(before[i]);
    }
    const active=units.filter(s=>s.stats.shotsFired).map(guardKind);
    expect(new Set(active)).toEqual(new Set(Object.keys(GUARD_SPECS)));
    expect(units.some(s=>s.stats.damageDealt>0)).toBe(true);
    expect(units.find(s=>guardKind(s)==='silo')!.weapons[0].def.warhead).toBe('nuclear');
    expect(units.find(s=>guardKind(s)==='hades')!.weapons[0].def.internalWarheadFraction).toBeGreaterThan(0);
  });

  it('seats lunar units on the curved surface, leaving orbital platforms in their grid', () => {
    const sideA:CustomBattleInput['sideA']={faction:'alliance',name:'Orbit',formation:'line_abreast',
      counts:{alliance_cruiser:1,alliance_defence_platform:2}};
    const sim=luna({sideA});
    const units=guards(sim);
    expect(units).toHaveLength(16);
    step(sim,12);
    const moon=sim.surface!;
    for (const s of units) {
      expect(displayScale(s)).toBe(BATTLESPACE_SCALE);
      expect(distance(s.pos,moon.centre)-moon.radiusKm).toBeCloseTo(GUARD_SPECS[guardKind(s)!].pivotKm,7);
      expect(s.stats.shotsFired).toBeGreaterThan(0);
    }
    for (const s of sim.ships.filter(s=>s.fleetId==='custom-a'))
      expect(distance(s.pos,moon.centre)-moon.radiusKm).toBeGreaterThan(15);
    expect(units.some(s=>s.stats.damageDealt>0)).toBe(true);
  });

  it('reports ground units separately from ordinary platforms in live and estimated results', () => {
    const sim=luna({sideA:{faction:'alliance',name:'Orbit',formation:'line_abreast',
      counts:{alliance_cruiser:1,alliance_defence_platform:2}}});
    guards(sim)[0].alive=false;
    const live=summariseSide(sim,'A');
    expect(live.lossesByClass['sol-rover'].lost).toBe(1);
    const estimate=resolveQuickBattle(sim.config).battle.sides.A;
    for (const summary of [live,estimate]) {
      const rows=summary.lossesByClass;
      expect(rows.alliance_defence_platform.deployed).toBe(2);
      expect(rows.alliance_cruiser.deployed).toBe(1);
      for (const s of guards(sim)) {
        const k=guardKind(s)!;
        expect(rows[s.fleetId].name).toBe(GUARD_LABEL[k]);
        expect(rows[s.fleetId].deployed).toBe(GUARD_SPECS[k].count);
      }
      expect(Object.values(rows).reduce((sum,row)=>sum+row.deployed,0)).toBe(19);
    }
    expect(estimate.pointsDeployed).toBe(live.pointsDeployed);
    expect(summariseSide(city('guard'),'A').lossesByClass.alliance_defence_platform.name).toBe('Aurora tower');
  });

  it('credits a casualty when a giant plants a claw over a post', () => {
    const sim=city('guard');
    const post=guards(sim).find(s=>guardKind(s)==='bastion')!;
    const giant=sim.ships.find(s=>s.fleetId==='van-ground' && s.role==='reaper_capital')!;
    step(sim,SIM_DT);
    const toe=v3();
    walkerFoot(giant,sim.time+SIM_DT,1,true,toe);
    if(toe.y>0) walkerFoot(giant,sim.time+SIM_DT,-1,true,toe);
    post.pos=v3(toe.x/10,post.pos.y,toe.z/10);
    sim.step();
    expect(post.alive).toBe(false);
    expect(sim.events.some(e=>e.type==='ship_destroyed' && e.shipId===post.id && e.killerId===giant.id)).toBe(true);
  });

  it('does not count ground forces as mobile escorts', () => {
    const sim=city('apex');
    for (const s of sim.ships) if(s.fleetId==='van-guard') s.alive=false;
    sim.step();
    expect(sim.result?.winner).toBe('B');
  });

  it('matches an independently stepped worker including mutable shots, losses and motion', () => {
    const sim=city('apex');
    const worker=new SimWorkerCore(), mirror=new SimMirror(sim.config);
    worker.handle({type:'start',config:structuredClone(sim.config)});
    mirror.apply(structuredClone(new SnapshotEncoder(sim).encode()));
    step(sim,6);
    const result=worker.handle({type:'advance',ticks:6/SIM_DT})!;
    mirror.apply(structuredClone(result.snapshot));
    for (const s of guards(sim)) {
      const other=mirror.getShip(s.id)!;
      expect(other.pos).toEqual(s.pos);
      expect(other.stats).toEqual(s.stats);
      expect(other.alive).toBe(s.alive);
      expect(other.weapons[0].ammo).toBe(s.weapons[0].ammo);
    }
  });
});
