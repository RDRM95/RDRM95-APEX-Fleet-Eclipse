import { describe, expect, it } from 'vitest';
import { distance, v3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { SimMirror, SnapshotEncoder, snapshotBuffers } from '@/simulation/snapshot';

function burst(extraHull = false) {
  const config = buildCustomBattle({
    seed: 75, environment: 'deep_space', rulesId: 'canon_me3', startingDistanceKm: 48,
    sideA: { name: 'Target', faction: 'alliance', counts: { alliance_dreadnought: extraHull ? 2 : 1 }, formation: 'line_abreast' },
    sideB: { name: 'Shooter', faction: 'reaper', counts: { reaper_capital: 1 }, oculus: 0, formation: 'line_abreast' },
  });
  const sim = new BattleSimulation(config);
  const target = sim.ships[0], shooter = sim.ships.at(-1)!;
  for (const ship of sim.ships) {
    ship.maxSpeed = ship.acceleration = ship.turnRate = 0;
    ship.vel = v3();
    ship.pos = ship === shooter ? v3() : v3(0, 0, ship === target ? 19 : 8);
    ship.heading = v3(0, 0, ship === shooter ? 1 : -1);
    for (const gun of ship.weapons) gun.cooldown = 99;
  }
  const gun = shooter.weapons.find(w => w.def.id === 'reaper_capital_beam')!;
  // Resume a short in-progress discharge with a successful aim roll.
  gun.beamRemaining = SIM_DT * 9;
  gun.beamHit = true;
  gun.beamTargetId = target.id;
  return { sim, shooter, target, gun };
}

describe('Reaper kinetic stream travel and contact', () => {
  it('delays impact, sweeps across the surface, then lands the finite detached tail', () => {
    const { sim, target, shooter, gun } = burst();
    const before = target.barriers;
    const encoder = new SnapshotEncoder(sim), mirror = new SimMirror(sim.config);
    let recycled: ArrayBuffer[] | undefined;
    const tick = () => {
      sim.step();
      const snapshot = encoder.encode(recycled);
      const received = structuredClone(snapshot, { transfer: snapshotBuffers(snapshot) });
      mirror.apply(received);
      expect(mirror.streams).toEqual(sim.streams);
      recycled = snapshotBuffers(received);
      return sim.streams[0];
    };
    const first = tick();
    expect(first.hit).toBe(false);
    expect(distance(first.start, first.end)).toBeCloseTo(gun.def.projectileSpeed * SIM_DT);
    expect(shooter.stats.hits).toBe(0);
    tick(); tick();
    expect(target.barriers).toBe(before);
    const initial = { ...tick().end };
    expect(mirror.streams[0].continuous).toBe(false);
    expect(distance(initial, target.pos)).toBeCloseTo(target.radiusKm);
    expect(target.barriers).toBeLessThan(before);
    tick(); tick(); tick();
    const lastAttached = tick();
    expect(lastAttached.detached).toBe(false);
    expect(mirror.streams[0].continuous).toBe(true);
    expect(distance(initial, lastAttached.end)).toBeGreaterThan(.01);
    const beforeTail = target.barriers;
    const tail = tick();
    expect(gun.beamRemaining).toBe(0);
    expect(tail.detached && tail.hit).toBe(true);
    expect(distance(tail.start, tail.prevStart)).toBeCloseTo(gun.def.projectileSpeed * SIM_DT);
    expect(target.barriers).toBeLessThan(beforeTail);
    tick(); tick();
    expect(tick()).toBeUndefined();
    expect(shooter.stats.hits).toBe(1);
  });

  it('lets an evading hull break contact without bending the stream or awarding further damage', () => {
    const { sim, target } = burst();
    for (let i = 0; i < 4; i++) sim.step();
    expect(sim.streams[0].hit).toBe(true);
    const remaining = target.barriers;
    target.pos.x += 3;
    target.heading = v3(1, 0, 0);
    for (let i = 0; i < 5; i++) {
      sim.step();
      const row = sim.streams[0];
      expect(row.hit).toBe(false);
      expect(Math.abs(row.end.x)).toBeLessThan(1);
      expect(target.barriers).toBe(remaining);
    }
  });

  it('keeps a launched packet ballistic after cutoff and strikes the first intervening enemy', () => {
    const { sim, target, gun } = burst(true);
    const blocker = sim.ships[1];
    sim.step();
    expect(sim.streams[0].hit).toBe(false);
    gun.beamRemaining = 0;
    sim.step();
    expect(sim.streams[0]).toMatchObject({ hit: true, targetId: blocker.id, detached: true });
    expect(target.barriers).toBe(target.maxBarriers);
    expect(blocker.barriers).toBeLessThan(blocker.maxBarriers);
    sim.step();
    expect(sim.streams).toHaveLength(0);
  });
});

it('keeps one immutable stream rupture contact even when the burst ends between worker frames', () => {
  const { sim, target } = burst();
  target.barriers = 10;
  target.barrierRegen = 0;
  const encoder = new SnapshotEncoder(sim), mirror = new SimMirror(sim.config);
  mirror.apply(structuredClone(encoder.encode()));
  for (let i = 0; i < 4; i++) sim.step();
  const row = sim.streams[0];
  expect(row).toMatchObject({ barriersCollapsed: true, barrierDamage: 10, hit: true });
  expect(row.hullDamage).toBeGreaterThan(0);
  const contact = { ...row.end };
  for (let i = 0; i < 12; i++) sim.step();
  mirror.apply(structuredClone(encoder.encode()));
  expect(mirror.streams).toHaveLength(0);
  const drops = mirror.events.filter(e => e.type === 'barriers_down');
  expect(drops).toHaveLength(1);
  expect(drops[0]).toMatchObject({ shipId: target.id, pos: contact, damage: 10 });
  expect(drops[0].from).toBeDefined();
  expect(drops[0].located).toBeUndefined();
});
