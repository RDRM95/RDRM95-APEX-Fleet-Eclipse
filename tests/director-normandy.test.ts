import { describe, expect, it } from 'vitest';
import { FILM_PRESETS, parseBrief, validatePlan } from '@/director/brief';
import { chooseSeat, LiveDirector } from '@/director/live';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { SimMirror, SnapshotEncoder } from '@/simulation/snapshot';
import type { BattleEvent, ShipState } from '@/simulation/types';

const stock = FILM_PRESETS.find(p => p.title === 'Normandy')!;
function squadron() {
  const config = buildCustomBattle({
    rulesId: 'prime_apex', seed: 61, environment: 'deep_space', startingDistanceKm: 80,
    sideA: { name: 'Escort', faction: 'alliance', formation: 'line_abreast',
      counts: { alliance_normandy_sr1: 1, normandy_sr2: 3, normandy_sr3: 1 } },
    sideB: { name: 'Opposition', faction: 'reaper', formation: 'line_abreast', counts: { reaper_capital: 1 } },
  });
  const sim = new BattleSimulation(config);
  const hero = sim.ships.find(s => s.isNormandy)!;
  const wing = sim.ships.find(s => !s.isNormandy && s.classId === 'normandy_sr2')!;
  const other = sim.ships.find(s => s.side === 'B')!;
  // Make the wrong ship more attractive to every ordinary class filter.
  wing.targetId = other.id;
  wing.name = 'SSV Normandy SR-2';
  hero.name = 'Task Force Lead';
  return { sim, hero, wing, other };
}
const volley = (t:number, ship:ShipState, target:ShipState): BattleEvent => ({
  type:'weapon_fired', t, shipId:ship.id, targetId:target.id, weaponIndex:0,
  kind:'mass_accelerator', weaponId:'alliance_frigate_main',
});

describe('Director crew identity', () => {
  it('uses crew aliases in both the shot list and the plain-English brief', () => {
    const { sim, hero, wing } = squadron();
    const aliases = ['Normandy', 'SSV Normandy', 'SSV Normandy SR-2', 'Normandy SR2', 'Shepard', 'Joker'];
    for (const name of aliases) {
      const result = parseBrief(`Track ${name} when ${name} fires`);
      expect(result.errors).toEqual([]);
      expect(result.cues[0]).toMatchObject({ subject: 'normandy', watch: 'normandy' });
      expect(chooseSeat(sim, 'track', name)).toBe(hero);
    }
    for (const name of ['normandy_sr2', 'SR2', 'SR-2']) {
      expect(parseBrief('Track ' + name).cues[0].subject).toBe('normandy_sr2');
      expect(chooseSeat(sim, 'track', name)).toBe(wing);
    }
    expect(chooseSeat(sim, 'track', 'SR1')?.classId).toBe('alliance_normandy_sr1');
    expect(chooseSeat(sim, 'track', 'SSV Normandy SR-3')?.classId).toBe('normandy_sr3');
    hero.alive = false;
    for (const name of aliases) expect(chooseSeat(sim, 'track', name)).toBeUndefined();
    expect(chooseSeat(sim, 'track', 'SR2')).toBe(wing);
  });

  it('never consumes a hero trigger for a sister ship, including on a worker mirror', () => {
    const { sim, hero, wing, other } = squadron();
    const mirror = new SimMirror(sim.config);
    mirror.apply(structuredClone(new SnapshotEncoder(sim).encode()));
    const cue = { ...stock.cues[2], subject: 'Joker', watch: 'Shepard' };
    const live = new LiveDirector({ ...stock, cues:[cue] }, mirror);
    expect(live.update(mirror, [volley(0, wing, other)])?.view).toBe('auto');
    expect(live.status(0)).toBe('Waiting');
    const frame = live.update(mirror, [volley(0, hero, other)]);
    expect(frame).toMatchObject({ view:'bridge', subjectId:hero.id });
    expect(live.status(0)).toBe('Shown');
    const classCue = { ...cue, subject:'event', watch:'SR2' };
    const hulls = new LiveDirector({ ...stock, cues:[classCue] }, mirror);
    expect(hulls.update(mirror, [volley(0, wing, other)])?.subjectId).toBe(wing.id);
  });

  it('respects a delayed first cut and holds on the same crew between scheduled cues', () => {
    const { sim, hero, wing } = squadron();
    const live = new LiveDirector({ ...stock, cues:parseBrief('Track Joker at 8s for 2s').cues }, sim);
    expect(live.update(sim, [])?.view).toBe('auto');
    sim.time = 8;
    expect(live.update(sim, [])?.subjectId).toBe(hero.id);
    sim.time = 14;
    expect(live.update(sim, [{ type:'barriers_down', shipId:wing.id, t:14 }])?.subjectId).toBe(hero.id);
    expect(live.completed).toBe(1);
  });

  it('keeps the stock film on the real crew and frames the wreck rather than transferring on loss', () => {
    const { sim, hero, wing, other } = squadron();
    const live = new LiveDirector(stock, sim);
    expect(live.update(sim, [])).toMatchObject({ subjectId:hero.id, view:'track' });
    sim.time = 5;
    expect(live.update(sim, [])).toMatchObject({ subjectId:hero.id, view:'chase' });
    sim.time = 11;
    live.update(sim, [volley(11, wing, other)]);
    expect(live.status(2)).toBe('Waiting');
    sim.time = 12;
    expect(live.update(sim, [volley(12, hero, other)])?.view).toBe('bridge');
    hero.alive = false;
    for (const t of [13, 16, 23, 42]) {
      sim.time = t;
      expect(live.update(sim, [{ type:'barriers_down', shipId:wing.id, t }])).toMatchObject({ subjectId:hero.id, view:'wide' });
    }
    expect(live.cuts.every(c => c.id === hero.id)).toBe(true);
    expect(live.status(3)).toBe('Waiting');
  });

  it('upgrades the original unedited preset without rewriting custom class filters', () => {
    const legacy = { ...stock, cues:stock.cues.map(c => ({
      ...c, subject:'normandy_sr2', watch:c.watch === 'normandy' ? 'normandy_sr2' : c.watch,
    })) };
    expect(validatePlan(legacy)).toEqual(stock);
    const custom = { ...legacy, title:'Patrol group' };
    expect(validatePlan(custom)).toEqual(custom);
    expect(legacy.cues[0].subject).toBe('normandy_sr2');
  });
});
