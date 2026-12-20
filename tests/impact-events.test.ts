import { expect, it } from 'vitest';
import { v3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { SimMirror, SnapshotEncoder, snapshotBuffers } from '@/simulation/snapshot';

function line() {
  const sim = new BattleSimulation(buildCustomBattle({
    seed: 52, rulesId: 'prime_apex', environment: 'deep_space', startingDistanceKm: 48,
    sideA: { name: 'Battery', faction: 'alliance', formation: 'line_abreast', counts: { alliance_dreadnought: 1 } },
    sideB: { name: 'Guard', faction: 'reaper', formation: 'line_abreast', counts: { reaper_capital: 1 }, oculus: 0 },
  }));
  const [ship, target] = sim.ships;
  for (const s of sim.ships) {
    s.maxSpeed = s.acceleration = s.turnRate = s.barrierRegen = s.armour = 0;
    s.vel = v3();
    for (const w of s.weapons) w.cooldown = 99;
  }
  target.pos = v3();
  target.barriers = 600;
  ship.pos = v3(-18, 0, 0);
  const main = ship.weapons.find(w => w.def.antiCapital && w.def.kind === 'mass_accelerator')!.def;
  const round = (damage: number, charge = false, stopped = false) => {
    const weapon = { ...main, damage, barrierEfficiencyMultiplier: charge && !stopped ? .6 : 1,
      internalWarheadFraction: charge ? .35 : 0 };
    sim.projectiles.push({ id: 30000 + sim.tick, shooterId: ship.id, side: ship.side, weapon,
      pos: v3(-2, 0, 0), prevPos: v3(-2, 0, 0), vel: v3(60, 0, 0), ttl: 1, intendedTargetId: target.id });
    sim.step();
  };
  return { sim, target, round };
}

it('preserves each field state and internal stage across four ticks in the same worker frame', () => {
  const { sim, target, round } = line();
  const encoder = new SnapshotEncoder(sim), mirror = new SimMirror(sim.config);
  mirror.apply(structuredClone(encoder.encode()));
  round(500);
  round(100, true);
  round(200);
  round(100);
  const snapshot = encoder.encode();
  mirror.apply(structuredClone(snapshot, { transfer: snapshotBuffers(snapshot) }));
  expect(mirror.getShip(target.id)?.barriers).toBe(0);
  const hits = mirror.events.filter(e => e.type === 'projectile_impact');
  expect(hits).toHaveLength(4);
  expect(hits[0]).toMatchObject({ barrierDamage: 500, barriersAfter: 100, hullDamage: 0, barriersCollapsed: false });
  expect(hits[1]).toMatchObject({ damage: 100, payloadDamage: 35, internalDamage: 35, barrierDamage: 39,
    hullDamage: 61, barriersAfter: 61, barriersCollapsed: false });
  expect(hits[2]).toMatchObject({ barrierDamage: 61, barriersAfter: 0, hullDamage: 139, barriersCollapsed: true });
  expect(hits[3]).toMatchObject({ barrierDamage: 0, barriersAfter: 0, hullDamage: 100, barriersCollapsed: false });
  expect(mirror.events.filter(e => e.type === 'hades_detonation')).toHaveLength(1);
  const ruptures = mirror.events.filter(e => e.type === 'barriers_down');
  expect(ruptures).toHaveLength(1);
  expect(ruptures[0]).toMatchObject({ located: true, t: hits[2].t });
  expect(mirror.events.indexOf(ruptures[0])).toBeGreaterThan(mirror.events.indexOf(hits[2]));
});

it('distinguishes a stopped HADES round and an exact field collapse from penetration', () => {
  const { sim, target, round } = line();
  target.barriers = 65;
  round(100, true, true);
  const hit = sim.events.find(e => e.type === 'projectile_impact');
  expect(hit).toMatchObject({ barrierDamage: 65, hullDamage: 0, barriersCollapsed: true, barriersAfter: 0, payloadDamage: 35 });
  expect(hit).not.toHaveProperty('internalDamage');
  expect(sim.events.some(e => e.type === 'hades_detonation')).toBe(false);
});
