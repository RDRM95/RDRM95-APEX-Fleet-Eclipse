import { afterEach, expect, it, vi } from 'vitest';
import { InstancedMesh, Matrix4, Vector3 } from 'three';
import { v3 } from '@/core/vec3';
import { WEAPONS } from '@/data/weapons';
import { EffectsSystem } from '@/rendering/effects';
import { KM } from '@/rendering/geometry';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { SimMirror, SnapshotEncoder, snapshotBuffers } from '@/simulation/snapshot';
import type { BattleEvent } from '@/simulation/types';

const main = WEAPONS.alliance_dn_main;
const hit: Extract<BattleEvent, { type: 'projectile_impact' }> = {
  type: 'projectile_impact', t: 1, shipId: 'a', targetId: 'b', damage: 800, damageType: 'kinetic',
  barrierDamage: 800, hullDamage: 0, pos: v3(1, 2, 3), trailOrigin: v3(1, 1, 3),
};
const live = { weapon: main, pos: v3(0, 0, 1), vel: v3(0, 0, 30) };

function scene() {
  const ctx = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
  const fx = new EffectsSystem();
  const batch = fx.group.getObjectByName('Mass accelerator trails') as InstancedMesh;
  const ages = batch.geometry.getAttribute('cooling');
  return { fx, batch, ages };
}
afterEach(() => { vi.unstubAllGlobals(); });

it('keeps a short terminal wake between the actual launch and the corrected surface for 200 ms', () => {
  const { fx, batch, ages } = scene();
  const contact = new Vector3(1, 1.95, 3).multiplyScalar(KM);
  fx.terminalTracer(hit, contact, main);
  fx.setTracers([live], 1, SIM_DT);
  expect(batch.count).toBe(2);
  expect(ages.getX(0)).toBe(0);
  expect(ages.getX(1)).toBeCloseTo(.001, 6);
  const frame = new Matrix4();
  batch.getMatrixAt(1, frame);
  expect(new Vector3(0,0,.5).applyMatrix4(frame).distanceTo(contact)).toBeLessThan(1e-5);
  expect(new Vector3(0,0,-.5).applyMatrix4(frame).distanceTo(new Vector3(1,1,3).multiplyScalar(KM))).toBeLessThan(1e-5);
  fx.update(.1);
  fx.update(0);
  fx.setTracers([], 0, SIM_DT);
  expect(ages.getX(0)).toBeCloseTo(.5);
  fx.update(.1);
  fx.setTracers([], 1, SIM_DT);
  expect(batch.count).toBe(0);
  fx.setTracers([live], 1, SIM_DT);
  expect(ages.getX(0)).toBe(0);
  fx.dispose();
});

it('excludes unconfirmed, piercing, missile and light hits and always gives the live batch priority', () => {
  const { fx, batch, ages } = scene();
  const pos = new Vector3(1, 2, 3).multiplyScalar(KM);
  fx.terminalTracer({ ...hit, trailOrigin: undefined }, pos, main);
  fx.terminalTracer({ ...hit, barrierDamage: 0 }, pos, main);
  fx.terminalTracer({ ...hit, through: 0 }, pos, main);
  fx.terminalTracer(hit, pos, { ...main, kind: 'missile' });
  fx.terminalTracer(hit, pos, WEAPONS.alliance_cruiser_main);
  fx.setTracers([], 1, SIM_DT);
  expect(batch.count).toBe(0);
  for (let i = 0; i < 2000; i++) fx.terminalTracer(hit, pos, main);
  fx.setTracers([], 1, SIM_DT);
  expect(batch.count).toBe(64);
  fx.setTracers(Array(1024).fill(live), 1, SIM_DT);
  expect(batch.count).toBe(1024);
  expect(ages.getX(1023)).toBe(0);
  fx.setTracers([], 1, SIM_DT);
  expect(batch.count).toBe(0);
  fx.terminalTracer(hit, pos, main);
  fx.clear();
  fx.setTracers([], 1, SIM_DT);
  expect(batch.count).toBe(0);
  fx.dispose();
});

it('carries only the spent heavy track origin through worker snapshots, even across multiple ticks', () => {
  const sim = new BattleSimulation(buildCustomBattle({
    seed: 52, rulesId: 'prime_apex', environment: 'deep_space', startingDistanceKm: 48,
    sideA: { name: 'A', faction: 'alliance', formation: 'line_abreast', counts: { alliance_dreadnought: 1 } },
    sideB: { name: 'B', faction: 'reaper', formation: 'line_abreast', counts: { reaper_capital: 1 }, oculus: 0 },
  }));
  const [ship, target] = sim.ships;
  for (const s of sim.ships) {
    s.maxSpeed = s.acceleration = s.turnRate = 0;
    s.vel = v3();
    for (const w of s.weapons) w.cooldown = 99;
  }
  target.pos = v3();
  ship.pos = v3(-18, 0, 0);
  const encoder = new SnapshotEncoder(sim), mirror = new SimMirror(sim.config);
  mirror.apply(structuredClone(encoder.encode()));
  const def = ship.weapons.find(w => w.def.kind === 'mass_accelerator' && w.def.antiCapital)!.def;
  const origin = v3(-3.5, 0, 0);
  for (const damage of [600, 599]) {
    const weapon = { ...def, damage, projectileSpeed: 20 };
    sim.projectiles.push({ id: damage, shooterId: ship.id, side: ship.side, weapon,
      pos: { ...origin }, prevPos: { ...origin }, vel: v3(20, 0, 0),
      ttl: 1.6 * weapon.range / weapon.projectileSpeed + .5, intendedTargetId: target.id });
  }
  for (let i = 0; i < 5; i++) sim.step();
  const snapshot = encoder.encode();
  mirror.apply(structuredClone(snapshot, { transfer: snapshotBuffers(snapshot) }));
  const hits = mirror.events.filter(e => e.type === 'projectile_impact');
  expect(hits).toHaveLength(2);
  expect(hits[0].trailOrigin?.x).toBeCloseTo(origin.x, 8);
  expect(hits[1]).not.toHaveProperty('trailOrigin');
  expect(mirror.projectiles).toHaveLength(0);
});
