import { describe, expect, it } from 'vitest';
import { buildCustomBattle } from '@/scenarios';
import { chooseTarget, IN_REACH, shipEngagementRange } from '@/simulation/ai';
import { BattleSimulation } from '@/simulation/battle';
import type { ShipState } from '@/simulation/types';

function situation() {
  const sim = new BattleSimulation(buildCustomBattle({
    rulesId: 'strict_lore', seed: 42, environment: 'deep_space', startingDistanceKm: 24, maxDuration: 120,
    sideA: { faction: 'alliance', name: 'Alliance', formation: 'line_abreast', counts: { alliance_frigate: 1 } },
    sideB: { faction: 'reaper', name: 'Reapers', formation: 'strike_wedge', counts: { reaper_destroyer: 2, reaper_capital: 1 } },
  }));
  const ship = sim.ships.find(s => s.side === 'A')!;
  const fleet = sim.fleets.get(ship.fleetId)!;
  const enemies = sim.enemiesOf('A');
  const [first, second] = enemies.filter(s => s.role === 'reaper_destroyer');
  const current = enemies.find(s => s.role === 'reaper_capital')!;
  const range = shipEngagementRange(ship);
  const place = (s: ShipState, x: number) => { s.pos = { x, y: 0, z: 0 }; };
  place(ship, 0);
  place(first, range * IN_REACH);
  place(second, range * 0.75);
  place(current, range * 1.3);
  ship.targetId = current.id;
  ship.targetLockUntil = sim.time + 2;
  const reads: string[] = [];
  sim.targetLoad = id => { reads.push(id); return 0; };
  // Keep array iteration order explicit. The first reachable promotion wins a lock.
  sim.enemiesOf = () => [first, second, current];
  const packed = () => new Float64Array(sim.enemiesOf('A').flatMap(s => [s.pos.x, s.pos.y, s.pos.z]));
  return { sim, ship, fleet, current, first, second, range, reads, place, packed };
}

describe('locked target choice', () => {
  it('refreshes load for a retained lock without reading another candidate', () => {
    const { sim, ship, fleet, current, range, reads, place } = situation();
    place(current, range);
    sim.enemiesOf = () => new Proxy([current], {
      get: (_array, key) => { throw Error('Unexpected candidate access ' + String(key)); },
    });
    expect(chooseTarget(sim, ship, fleet)).toBe(current.id);
    expect(reads).toEqual([current.id]);
  });
  for (const packed of [false, true]) {
    it('promotes the first reachable candidate on the exact boundary, packed=' + packed, () => {
      const s = situation();
      if (packed) s.sim.enemyPositions = s.packed;
      expect(chooseTarget(s.sim, s.ship, s.fleet)).toBe(s.first.id);
      expect(s.reads).toEqual([s.current.id, s.first.id]);
      s.place(s.first, s.range * IN_REACH * (1 + Number.EPSILON));
      expect(chooseTarget(s.sim, s.ship, s.fleet)).toBe(s.second.id);
    });
    it('does not prune an out-of-range command after a reachable contact, packed=' + packed, () => {
      const s = situation();
      if (packed) s.sim.enemyPositions = s.packed;
      s.ship.targetId = undefined;
      s.fleet.orders.order = 'attack_target';
      s.fleet.orders.targetId = s.current.id;
      s.fleet.focusTargetId = s.current.id;
      expect(chooseTarget(s.sim, s.ship, s.fleet)).toBe(s.current.id);
    });
  }
  it('sees an in-place reload, mount removal and range change without a tick', () => {
    const { ship } = situation();
    const torpedo = ship.weapons.find(w => w.def.kind === 'disruptor_torpedo')!;
    ship.weapons = [torpedo];
    torpedo.def = { ...torpedo.def, range: 37 };
    torpedo.ammo = 1;
    expect(shipEngagementRange(ship)).toBe(37);
    torpedo.ammo = 0;
    expect(shipEngagementRange(ship)).toBeLessThan(37);
    torpedo.ammo = 2;
    torpedo.def.range = 49;
    expect(shipEngagementRange(ship)).toBe(49);
    ship.weapons.length = 0;
    expect(shipEngagementRange(ship)).toBeLessThan(37);
  });
});
