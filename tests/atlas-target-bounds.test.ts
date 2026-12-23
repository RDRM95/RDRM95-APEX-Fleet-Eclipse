import { describe, expect, it } from 'vitest';
import { v3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { chooseTarget, IN_REACH, shipEngagementRange } from '@/simulation/ai';
import { BattleSimulation } from '@/simulation/battle';
import { TargetBlocks, TARGET_BLOCK } from '@/simulation/targetBlocks';
import type { ShipState, TargetPriority } from '@/simulation/types';

function setup() {
  const sim = new BattleSimulation(buildCustomBattle({
    rulesId: 'prime_apex', seed: 36, environment: 'deep_space', startingDistanceKm: 24,
    sideA: { faction: 'alliance', name: 'Screen', formation: 'line_abreast', counts: { alliance_frigate: 1 } },
    sideB: { faction: 'reaper', name: 'Opposition', formation: 'strike_wedge',
      counts: { reaper_destroyer: TARGET_BLOCK * 3 + 5 } },
  }));
  const ship = sim.alliesOf('A')[0], fleet = sim.fleets.get(ship.fleetId)!;
  const enemies = sim.enemiesOf('A');
  const range = shipEngagementRange(ship);
  ship.pos = v3();
  ship.sensorRange = 100 * range;
  fleet.orders.priority = 'default';
  fleet.orders.protectCapitals = false;
  const index = new TargetBlocks(), packed = new Float64Array(3 * enemies.length);
  const place = (target: ShipState, times: number) => { target.pos = v3(range * times, 0, 0); };
  for (const target of enemies) place(target, 12);
  const reads: string[] = [];
  const loads = new Map<string, number>();
  sim.targetLoad = id => { reads.push(id); return loads.get(id) ?? 0; };
  const run = (bounded: boolean) => {
    reads.length = 0;
    const old = ship.targetLockUntil;
    sim.enemyPositions = () => bounded ? packed : undefined;
    sim.enemyBlocks = () => bounded ? index : undefined;
    const id = chooseTarget(sim, ship, fleet);
    const lock = ship.targetLockUntil;
    ship.targetLockUntil = old;
    return { id, lock };
  };
  const compare = () => {
    index.refresh(enemies, packed);
    const full = run(false);
    const accelerated = run(true);
    expect(accelerated).toEqual(full);
    return full.id;
  };
  return { sim, fleet, ship, enemies, compare, place, reads, loads };
}

describe('conservative target score bounds', () => {
  it('rejects distant blocks and distant members of a spanning block without changing the first load read', () => {
    const { enemies, ship, compare, place, reads } = setup();
    ship.targetId = enemies[0].id;
    place(enemies[0], 1.05);
    place(enemies[TARGET_BLOCK], 1.05);
    expect(compare()).toBe(ship.targetId);
    expect(reads).toEqual([ship.targetId, enemies[TARGET_BLOCK].id]);
  });

  it('preserves the lazy first hull load after a fighter and respects changes in health and focus', () => {
    const { enemies, ship, fleet, compare, place, reads } = setup();
    const craft = enemies[0], last = enemies.at(-1)!;
    for (const e of enemies.slice(0, TARGET_BLOCK)) e.role = 'fighter';
    place(craft, 1.01);
    ship.targetId = craft.id;
    expect(compare()).toBe(craft.id);
    expect(reads[0]).toBe(enemies[TARGET_BLOCK].id);
    last.hull = .01 * last.maxHull;
    last.barriers = 0;
    last.pointValue *= 100;
    fleet.focusTargetId = last.id;
    place(last, 1);
    expect(compare()).toBe(last.id);
    place(last, IN_REACH);
    ship.targetLockUntil = 10;
    expect(compare()).toBe(last.id);
  });

  it('shares the nearest non-fighter out of sight and retains roster order on ties', () => {
    const { ship, enemies, compare, place } = setup();
    ship.sensorRange = .001;
    ship.targetId = undefined;
    for (const e of enemies.slice(0, TARGET_BLOCK)) { e.role = 'fighter'; place(e, .5); }
    place(enemies[TARGET_BLOCK], 4);
    place(enemies.at(-1)!, 4);
    expect(compare()).toBe(enemies[TARGET_BLOCK].id);
  });

  it('agrees with unindexed scoring across range edges, priority orders, retreat and saturation', () => {
    const { sim, fleet, ship, enemies, compare, place, loads } = setup();
    const priorities: TargetPriority[] = ['default', 'fighters', 'capitals', 'escorts', 'reaper_destroyers'];
    const foe = sim.fleets.get(enemies[0].fleetId)!;
    const ranges = [1, 1 + Number.EPSILON, IN_REACH, IN_REACH * (1 + Number.EPSILON), 1.05, 2, 8, 20];
    for (let pass = 0; pass < 180; pass++) {
      ship.targetId = pass % 4 ? enemies[pass % enemies.length].id : undefined;
      ship.targetLockUntil = pass % 7 === 0 ? 10 : undefined;
      fleet.orders.priority = pass % 3 ? 'default' : priorities[pass % priorities.length];
      fleet.orders.protectCapitals = pass % 13 === 0;
      fleet.orders.order = pass % 11 === 0 ? 'attack_target' : 'attack';
      fleet.orders.targetId = fleet.focusTargetId = enemies.at(-1)!.id;
      foe.orders.order = pass % 2 ? 'retreat' : 'attack';
      for (let i = 0; i < enemies.length; i++) {
        const t = enemies[i];
        t.role = (pass + i) % 5 ? 'reaper_destroyer' : 'fighter';
        t.hull = t.maxHull * ((i * 7 + pass) % 100 + 1) / 100;
        t.barriers = (i + pass) % 2 ? t.maxBarriers : 0;
        t.alive = (i + pass) % 17 !== 0;
        t.pointValue = 10 + (i * 139 + pass * 23) % 10000;
        loads.set(t.id, ((i + pass) % 11) * .05);
        place(t, ranges[(i * 3 + pass) % ranges.length]);
      }
      compare();
    }
  });
});
