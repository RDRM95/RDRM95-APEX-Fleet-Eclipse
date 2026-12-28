import { describe, expect, it } from 'vitest';
import { buildScenario } from '@/scenarios';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { SimWorkerCore } from '@/simulation/simWorkerCore';
import { displayScale, BATTLESPACE_SCALE } from '@/simulation/constants';
import { CITY_SITES, CITY_PIVOT, cityGun, grounded, flightFloor, LIFTS, PIER } from '@/simulation/vancouver';

function battle(assault = 'mixed', guard = 'line') {
  return new BattleSimulation(buildScenario('vancouver', 'canon_me3', 42, { assault, guard }));
}

describe('Vancouver evacuation', () => {
  it.each([
    ['mixed', 7, 6], ['ground', 9, 0], ['air', 0, 12],
  ] as const)('deploys the %s formation and keeps aircraft clear of the skyline', (mode, walking, flying) => {
    const sim = battle(mode);
    const walkers = sim.ships.filter(grounded);
    expect(walkers).toHaveLength(walking);
    expect(sim.ships.filter(s => s.fleetId === 'van-sky')).toHaveLength(flying);
    const initial = walkers.map(s => s.pos.z);
    for (let tick = 0; tick < 2 / SIM_DT; tick++) sim.step();
    walkers.forEach((s,i) => {
      expect(s.pos.z).toBeLessThan(initial[i]);
      expect(s.pos.z).toBeGreaterThanOrEqual(initial[i] - 2 * s.maxSpeed - 1e-7);
      expect(s.pos.y).toBeCloseTo(s.lengthKm * .44);
      expect(s.travel).toBe(false);
    });
    for (const s of sim.ships) if (!grounded(s)) expect(s.pos.y).toBeGreaterThanOrEqual(flightFloor(s));
    const hits = sim.events.filter(e => e.type === 'surface_impact');
    expect(hits).toHaveLength(1);
    expect(sim.getShip(hits[0].shipId)?.role).toBe('reaper_capital');
  });

  it('sends the same surface impacts through the worker as on the main thread', () => {
    const sim = battle();
    const core = new SimWorkerCore();
    core.handle({type:'start', config:structuredClone(sim.config)});
    const ticks = 6 / SIM_DT;
    const reply = core.handle({type:'advance', ticks});
    for (let i=0; i<ticks; i++) sim.step();
    const onMain = sim.events.filter(e => e.type === 'surface_impact');
    expect(onMain).toHaveLength(2);
    expect(reply?.snapshot.events.filter(e => e.type === 'surface_impact')).toEqual(onMain);
  });

  it('keeps the three departures in order and holds to the last one', () => {
    const sim = battle('mixed', 'relief');
    sim.run();
    expect(sim.result?.winner).toBe('A');
    expect(sim.time).toBeCloseTo(90);
    const clear = sim.events.filter(e => e.type === 'objective_completed' && e.text.startsWith('Vancouver flight'));
    expect(clear.map(e => Math.round(e.t))).toEqual(LIFTS);
  }, 15000);

  it('ends immediately if a walker crosses the harbour gate', () => {
    const sim = battle('ground');
    sim.ships.find(grounded)!.pos.z = PIER;
    sim.step();
    expect(sim.result?.winner).toBe('B');
    expect(sim.result?.reason).toContain('overrun');
  });

  it('only offers Omaha on alternate timelines, preserving the escort count', () => {
    const escort = (rules: string) => new BattleSimulation(buildScenario('vancouver', rules, 42, {flagship:'omaha'}))
      .ships.filter(s => s.side === 'A' && !cityGun(s));
    const au = escort('prime_apex');
    expect(au).toHaveLength(32);
    expect(au.filter(s=>s.classId==='alliance_omaha')).toHaveLength(1);
    for (const rules of ['strict_lore', 'canon_me3'])
      expect(escort(rules).some(s=>s.classId==='alliance_omaha')).toBe(false);
  });

  it('uses a single city scale for downtown, walkers and ships', () => {
    const sim = battle();
    const walkers = sim.ships.filter(grounded);
    const capital = walkers.find(s=>s.role==='reaper_capital')!;
    const destroyer = walkers.find(s=>s.role==='reaper_destroyer')!;
    expect(capital.lengthKm).toBe(2);
    expect(destroyer.lengthKm).toBe(.16);
    expect(Math.abs(capital.pos.x)).toBeGreaterThan(.75);
    expect(destroyer.maxSpeed).toBeGreaterThan(capital.maxSpeed);
    expect(sim.ships.every(s=>displayScale(s)===1)).toBe(true);
    const before = destroyer.pos.x;
    for(let i=0;i<5/SIM_DT;i++) sim.step();
    expect(Math.abs(destroyer.pos.x-before)).toBeGreaterThan(.003);
    expect(capital.pos.z).toBeCloseTo(1.08,2);
  });
  it.each([['ring',4],['pair',2],['off',0]] as const)('deploys %s, anchored to the city sites', (batteries, count) => {
    const sim = new BattleSimulation(buildScenario('vancouver','canon_me3',42,{batteries}));
    const posts = sim.ships.filter(cityGun);
    expect(posts).toHaveLength(count);
    for(let i=0;i<10/SIM_DT;i++) sim.step();
    for(const [i,post] of posts.entries()) {
      expect(post.pos).toEqual({x:CITY_SITES[i].x,y:CITY_PIVOT,z:CITY_SITES[i].z});
      expect(post.maxSpeed).toBe(0);
    }
    if (count) {
      expect(sim.events.some(e=>e.type==='weapon_fired' && e.weaponId==='alliance_platform_cannon')).toBe(true);
      expect(posts.some(p=>p.stats.damageDealt>0)).toBe(true);
    }
  });
  it('excludes speculative emplacements on strict lore and cannot evacuate on static posts alone', () => {
    const strict = new BattleSimulation(buildScenario('vancouver','strict_lore',42,{batteries:'ring'}));
    expect(strict.ships.filter(cityGun)).toHaveLength(0);
    const sim = battle();
    for(const s of sim.ships) if(s.fleetId==='van-guard') s.alive=false;
    sim.step();
    expect(sim.result?.winner).toBe('B');
  });
  it('leaves Earth orbit in space without harbour events', () => {
    const sim = new BattleSimulation(buildScenario('battle_of_earth', 'canon_me3', 42));
    expect(sim.config.worldState?.surface_site).toBeUndefined();
    expect(sim.ships.some(grounded)).toBe(false);
    expect(sim.ships.some(cityGun)).toBe(false);
    expect(displayScale(sim.ships[0])).toBe(BATTLESPACE_SCALE);
    for (let i=0; i<2/SIM_DT; i++) sim.step();
    expect(sim.events.some(e=>e.type==='surface_impact')).toBe(false);
  });
});
