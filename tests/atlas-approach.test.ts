import { describe, expect, it } from 'vitest';
import { distance, length, sub } from '@/core/vec3';
import { buildCustomBattle, type CustomBattleInput } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { BATTLESPACE_SCALE, FTL_MIN_EXIT_KM, FTL_SPOOL_SECONDS, FTL_TRANSIT_SECONDS } from '@/simulation/constants';
import { SimMirror, SnapshotEncoder } from '@/simulation/snapshot';

const setup = (patch: Partial<CustomBattleInput> = {}) => buildCustomBattle({
  sideA: { name: 'Vanguard', faction: 'alliance', counts: { alliance_titan: 1, alliance_omaha: 1, alliance_dreadnought: 2 }, formation: 'line_abreast' },
  sideB: { name: 'Hostiles', faction: 'reaper', counts: { reaper_destroyer: 3 }, oculus: 0, formation: 'line_abreast' },
  startingDistanceKm: 220, seed: 1923, environment: 'deep_space', rulesId: 'multiverse_crossover',
  theatreLayout: 'three_dimensional', ftlTransit: true, ...patch,
});
const advance = (sim: BattleSimulation, seconds: number) => {
  const end = sim.time + seconds;
  while (sim.time + 1e-6 < end && !sim.finished) sim.step();
};
const arrivals = (sim: BattleSimulation) => sim.events.filter(e => e.type === 'ftl_arrival');

describe('commanded long-distance approach', () => {
  it('leaves short, disabled and old engagements unchanged', () => {
    expect(setup({ startingDistanceKm: 138 }).ftlApproach).toBeUndefined();
    expect(setup({ ftlTransit: false }).ftlApproach).toBeUndefined();
    expect(setup({ ftlApproach: 'off' }).ftlApproach).toBe('off');
    expect(setup().ftlApproach).toBe('command');
    expect(setup({ startingDistanceKm: 300 }).ftlApproach).toBe('command');
  });

  it('holds the anchor while changing slots, then releases at sublight without spending the drive', () => {
    const sim = new BattleSimulation(setup());
    const f = sim.fleets.get('custom-a')!;
    const anchor = { ...f.anchor }, members = sim.ships.filter(s => s.side === 'A');
    const start = members.map(s => s.pos);
    sim.issueOrders('custom-a', { ftlWait: true });
    sim.issueOrders('custom-a', { formation: 'capital_column', spacing: 'wide' });
    advance(sim, 8);
    expect(f.anchor).toEqual(anchor);
    expect(members.some((s, i) => distance(start[i], s.pos) > .01)).toBe(true);
    expect(f.ftl?.total).toBe(4);
    expect(f.ftl?.aligned).toBeLessThan(4);
    sim.issueOrders('custom-a', { ftl: false });
    advance(sim, 3);
    expect(f.orders.ftlWait).toBe(false);
    expect(f.ftl?.phase).toBe('ready');
    expect(distance(anchor, f.anchor)).toBeGreaterThan(.01);
    expect(arrivals(sim)).toHaveLength(0);
  });

  it('moves a Titan and its screen continuously, including the worker mirror, then resumes combat', () => {
    const config = setup();
    const sim = new BattleSimulation(config), mirror = new SimMirror(config), encoder = new SnapshotEncoder(sim);
    const sync = () => mirror.apply(structuredClone(encoder.encode()));
    const f = sim.fleets.get('custom-a')!;
    const members = sim.ships.filter(s => s.side === 'A');
    sim.issueOrders('custom-a', { ftlWait: true });
    advance(sim, 1);
    sim.issueOrders('custom-a', { ftl: true });
    advance(sim, FTL_SPOOL_SECONDS);
    sync();
    expect(f.ftl?.phase).toBe('transit');
    expect(f.orders.ftlWait).toBe(false);
    const start = members.map(s => s.pos);
    const delta = f.ftl!.delta!;
    advance(sim, FTL_TRANSIT_SECONDS / 2);
    sync();
    expect(arrivals(sim)).toHaveLength(0);
    expect(mirror.fleets.get('custom-a')?.ftl).toEqual(f.ftl);
    for (const [i, s] of members.entries()) {
      expect(distance(start[i], s.pos)).toBeCloseTo(length(delta) / 2, 6);
      expect(distance(s.prevPos, s.pos)).toBeGreaterThan(.01);
      expect(distance(mirror.getShip(s.id)!.pos, s.pos)).toBeLessThan(.001);
      expect(s.stats.shotsFired).toBe(0);
    }
    advance(sim, FTL_TRANSIT_SECONDS / 2);
    expect(arrivals(sim)).toHaveLength(1);
    expect(f.ftl?.phase).toBe('used');
    expect(arrivals(sim)[0].delta).toEqual(delta);
    const enemy = sim.ships.filter(s => s.side === 'B');
    for (const s of members) for (const e of enemy)
      expect(distance(s.pos, e.pos) - s.radiusKm - e.radiusKm).toBeGreaterThanOrEqual(FTL_MIN_EXIT_KM * BATTLESPACE_SCALE);
    sim.issueOrders('custom-a', { ftlWait: true });
    expect(f.orders.ftlWait).toBe(false);
    advance(sim, 100);
    expect(members.some(s => s.stats.shotsFired > 0)).toBe(true);
  });

  it('reserves a second corridor when auto-charge is put on hold for alignment', () => {
    const sim = new BattleSimulation(setup({ startingDistanceKm: 300, ftlApproach: 'auto' }));
    advance(sim, 3);
    sim.issueOrders('custom-a', { ftlWait: true });
    advance(sim, 8);
    expect(arrivals(sim).map(e => e.side)).toEqual(['B']);
    expect(sim.fleets.get('custom-a')?.orders.ftlWait).toBe(true);
    sim.issueOrders('custom-a', { ftl: true });
    advance(sim, 8);
    expect(arrivals(sim).map(e => e.side)).toEqual(['B', 'A']);
  });

  it('never double-books the corridor for an opposing command one tick behind', () => {
    const sim = new BattleSimulation(setup({ startingDistanceKm: 600, ftlApproach: 'manual' }));
    sim.step();
    sim.issueOrders('custom-a', { ftl: true });
    advance(sim, FTL_SPOOL_SECONDS);
    expect(sim.fleets.get('custom-b')?.ftl?.phase).toBe('transit');
    expect(sim.fleets.get('custom-a')?.ftl?.phase).toBe('charging');
    advance(sim, FTL_TRANSIT_SECONDS * 2);
    const events = arrivals(sim);
    expect(events.map(e => e.side)).toEqual(['B', 'A']);
    expect(events[1].t - events[0].t).toBeCloseTo(FTL_TRANSIT_SECONDS);
    expect(length(sub(events[0].delta, events[1].delta))).toBeLessThan((600 - FTL_MIN_EXIT_KM) * BATTLESPACE_SCALE);
  });
});
