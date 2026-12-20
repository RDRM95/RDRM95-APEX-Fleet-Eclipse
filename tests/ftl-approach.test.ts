import { describe, it, expect } from 'vitest';
import { distance, dot, normalize, sub, v3 } from '@/core/vec3';
import { buildCustomBattle, type CustomBattleInput, type CustomFleetInput } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { BATTLESPACE_SCALE as S } from '@/simulation/constants';
import { SimMirror, SnapshotEncoder } from '@/simulation/snapshot';
import type { BattleEvent } from '@/simulation/types';

const wing = (counts: Record<string, number>, faction: CustomFleetInput['faction'] = 'alliance', arrivalTime = 0): CustomFleetInput =>
  ({ name: faction, faction, formation: 'line_abreast', counts, arrivalTime, oculus: 0 });
const setup = (options: Partial<CustomBattleInput> = {}) =>
  buildCustomBattle({ sideA: wing({ alliance_cruiser: 2 }), sideB: wing({ reaper_destroyer: 2 }, 'reaper'),
    rulesId: 'multiverse_crossover', environment: 'deep_space', startingDistanceKm: 600, theatreLayout: 'three_dimensional',
    seed: 115, ...options });
const run = (sim: BattleSimulation, count: number) => {
  for (let i = 0; i < count && !sim.finished; i++) sim.step();
};
const jumps = (sim: BattleSimulation) => sim.events.filter(e => e.type === 'ftl_arrival');
const gap = (sim: BattleSimulation) => {
  const axis = normalize(sub(sim.config.fleets[1].position, sim.config.fleets[0].position));
  const edge = (side: 'A' | 'B') => Math.max(...sim.ships.filter(s => s.side === side).map(s => dot(s.pos, axis) * (side === 'A' ? 1 : -1) + s.radiusKm));
  return -(edge('A') + edge('B')) / S;
};
describe('opening FTL approach', () => {
  it.each([300, 600])('shares a corridor at %i km with a six-second charge and one safe jump per fleet', startingDistanceKm => {
    const sim = new BattleSimulation(setup({ startingDistanceKm }));
    run(sim, 119);
    expect(jumps(sim)).toHaveLength(0);
    const fleet = sim.fleets.get('custom-a')!;
    expect(fleet.ftl).toEqual({ phase: 'charging', until: 6 });
    sim.step();
    const events = jumps(sim);
    expect(events).toHaveLength(2);
    expect(events[0].t).toBeCloseTo(6);
    expect(events[0].delta.z).toBeCloseTo(-events[1].delta.z);
    expect(gap(sim)).toBeGreaterThanOrEqual(80);
    expect(gap(sim)).toBeLessThan(85);
    for (const s of sim.ships) expect(distance(s.prevPos, s.pos)).toBeLessThan(0.5);
    expect(fleet.ftl?.phase).toBe('used');
    sim.issueOrders('custom-a', { ftl: true });
    run(sim, 180);
    expect(jumps(sim)).toHaveLength(2);
  });

  it.each([300, 600])('reserves space for a manual order after the AI arrives from %i km', startingDistanceKm => {
    const sim = new BattleSimulation(setup({ startingDistanceKm, ftlApproach: 'manual' }));
    run(sim, 130);
    expect(jumps(sim).map(e => e.side)).toEqual(['B']);
    sim.issueOrders('custom-a', { ftl: true });
    run(sim, 120);
    expect(jumps(sim).map(e => e.side)).toEqual(['B', 'A']);
    expect(gap(sim)).toBeGreaterThanOrEqual(80);
  });

  it('brings a late wing up behind the friendly line without displacing the main body', () => {
    const sim = new BattleSimulation(setup({ extraA: [wing({ alliance_cruiser: 3 }, 'alliance', 12)] }));
    run(sim, 350);
    const anchor = { ...sim.fleets.get('custom-a')!.anchor };
    expect(jumps(sim)).toHaveLength(2);
    run(sim, 12);
    expect(jumps(sim).map(e => e.fleetId)).toEqual(['custom-a', 'custom-b', 'custom-a2']);
    expect(sim.fleets.get('custom-a2')!.anchor.z).toBeLessThan(sim.fleets.get('custom-a')!.anchor.z);
    expect(distance(anchor, sim.fleets.get('custom-a')!.anchor)).toBeLessThan(2);
  });

  it('keeps a fleet attack target through a jump without treating it as individual helm control', () => {
    const sim = new BattleSimulation(setup());
    const targetId = sim.ships.find(s => s.side === 'B')!.id;
    sim.issueOrders('custom-a', { order: 'attack_target', targetId });
    run(sim, 120);
    expect(jumps(sim)).toHaveLength(2);
    expect(sim.fleets.get('custom-a')!.orders.targetId).toBe(targetId);
  });

  it('does not wait for an unescorted harvest convoy to attack the line', () => {
    const sim = new BattleSimulation(setup({ rulesId: 'canon_me3', startingDistanceKm: 90,
      sideA: wing({ alliance_defence_platform: 1, alliance_cruiser: 1 }), sideB: wing({ reaper_transport: 1 }, 'reaper') }));
    run(sim, 2);
    expect(sim.fleets.get('custom-a')!.guarding).toBeFalsy();
    expect(sim.fleets.get('custom-a')!.advanceSpeed).toBeGreaterThan(0);
  });

  it('retains sublight in short, disabled and old saved games', () => {
    const old = setup();
    delete old.ftlApproach;
    for (const config of [setup({ startingDistanceKm: 298 }), setup({ ftlApproach: 'off' }), old]) {
      const sim = new BattleSimulation(config);
      sim.issueOrders('custom-a', { ftl: true });
      run(sim, 125);
      expect(jumps(sim)).toHaveLength(0);
      expect(sim.fleets.get('custom-a')?.ftl).toBeUndefined();
    }
  });

  it('permits manual activation, abort and a full recharge against a fixed line', () => {
    const sim = new BattleSimulation(setup({ ftlApproach: 'manual', sideB: wing({ cerberus_sentry_battery: 2 }, 'cerberus') }));
    const fixed = sim.ships.filter(s => s.side === 'B').map(s => ({ ...s.pos }));
    run(sim, 140);
    expect(jumps(sim)).toHaveLength(0);
    sim.issueOrders('custom-a', { ftl: true });
    run(sim, 119);
    sim.issueOrders('custom-a', { ftl: false });
    run(sim, 20);
    expect(sim.fleets.get('custom-a')?.ftl?.phase).toBe('ready');
    sim.issueOrders('custom-a', { ftl: true });
    run(sim, 119);
    expect(jumps(sim)).toHaveLength(0);
    sim.step();
    expect(jumps(sim).map(e => e.side)).toEqual(['A']);
    expect(gap(sim)).toBeGreaterThanOrEqual(80);
    expect(sim.ships.filter(s => s.side === 'B').map(s => s.pos)).toEqual(fixed);
  });

  it.each(['helm', 'underFire', 'hold', 'hit', 'engine', 'withdraw'] as const)('rechecks %s on the last tick', reason => {
    const sim = new BattleSimulation(setup());
    run(sim, 119);
    const f = sim.fleets.get('custom-a')!, s = sim.ships[0];
    if (reason === 'helm') s.command = { kind: 'helm', heading: v3(0, 0, 1), throttle: 1 };
    if (reason === 'underFire') f.underFire = true;
    if (reason === 'hold') sim.issueOrders('custom-a', { order: 'hold_formation' });
    if (reason === 'hit') s.lastHitAt = sim.time;
    if (reason === 'engine') s.subsystems.engines = 0.4;
    if (reason === 'withdraw') sim.issueOrders('custom-a', { order: 'withdraw' });
    sim.step();
    expect(jumps(sim).map(e => e.side)).toEqual(['B']);
    expect(f.ftl?.phase).toBe('locked');
    expect(gap(sim)).toBeGreaterThanOrEqual(80);
  });

  it('carries the whole group including fighters and emits once through a worker snapshot', () => {
    const config = setup({ sideA: wing({ alliance_carrier: 1, alliance_fighter: 3 }), extraA: [wing({ alliance_frigate: 2 })] });
    const sim = new BattleSimulation(config), mirror = new SimMirror(config), encoder = new SnapshotEncoder(sim);
    const heard: BattleEvent[] = [];
    mirror.onEvent = event => heard.push(event);
    const apply = () => mirror.apply(structuredClone(encoder.encode()));
    apply();
    run(sim, 119);
    apply();
    expect(mirror.fleets.get('custom-a')?.ftl?.phase).toBe('charging');
    sim.step();
    apply();
    const events = jumps(sim);
    expect(events).toHaveLength(3);
    expect(events.find(e => e.fleetId === 'custom-a')!.shipIds.length).toBeGreaterThanOrEqual(4);
    expect(events[0].delta).toEqual(events[1].delta);
    expect(mirror.fleets.get('custom-a')?.ftl).toEqual(sim.fleets.get('custom-a')?.ftl);
    for (const s of sim.ships) expect(distance(mirror.getShip(s.id)!.pos, s.pos)).toBeLessThan(0.001);
    sim.step();
    apply();
    expect(heard.filter(e => e.type === 'ftl_arrival')).toEqual(events);
    const same = new BattleSimulation(config);
    run(same, 121);
    expect(jumps(same)).toEqual(events);
  });

  it('holds escorts on defence through the hostile jump, then fights at sublight', () => {
    const sim = new BattleSimulation(setup({ sideA: wing({ alliance_defence_platform: 2, alliance_cruiser: 2 }),
      extraA: [wing({ alliance_frigate: 1 })] }));
    const front = sim.ships.filter(s => s.classId === 'alliance_defence_platform');
    const start = front.map(s => ({ ...s.pos }));
    run(sim, 121);
    expect(jumps(sim).map(e => e.side)).toEqual(['B']);
    expect(sim.fleets.get('custom-a2')!.guarding).toBe(true);
    expect(gap(sim)).toBeGreaterThanOrEqual(80);
    run(sim, 2300);
    expect(front.some(s => s.stats.shotsFired > 0)).toBe(true);
    expect(front.map(s => s.pos)).toEqual(start);
    expect(sim.fleets.get('custom-a2')!.guarding).toBe(false);
  });

  it('releases a guarded line on Advance and avoids double-guard deadlock', () => {
    const sideA = wing({ alliance_orbital_station: 1, alliance_cruiser: 1 });
    const sim = new BattleSimulation(setup({ sideA }));
    expect(sim.fleets.get('custom-a')!.guarding).toBe(true);
    sim.issueOrders('custom-a', { order: 'advance' });
    run(sim, 4);
    expect(sim.fleets.get('custom-a')!.guarding).toBe(false);
    expect(sim.fleets.get('custom-a')!.advanceSpeed).toBeGreaterThan(0);
    const two = new BattleSimulation(setup({ sideA, sideB: wing({ cerberus_defence_platform: 1, cerberus_cruiser: 1 }, 'cerberus') }));
    for (const f of two.fleets.values()) expect(f.guarding).toBeFalsy();
  });
});
