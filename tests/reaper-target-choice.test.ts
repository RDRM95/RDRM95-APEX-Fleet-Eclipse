import { describe, expect, it } from 'vitest';
import { v3 } from '@/core/vec3';
import { isReaperStream } from '@/data/weapons';
import { buildCustomBattle } from '@/scenarios';
import { groundBattle, haloPreset } from '@/scenarios/groundBattle';
import { chooseTarget } from '@/simulation/ai';
import { BattleSimulation } from '@/simulation/battle';
import { weaponTarget } from '@/simulation/fireControl';
import type { ShipState } from '@/simulation/types';

function screen() {
  const sim = new BattleSimulation(buildCustomBattle({
    seed: 42, rulesId: 'prime_apex', environment: 'deep_space', startingDistanceKm: 45,
    sideA: { faction: 'alliance', name: 'Screen', formation: 'line_abreast', counts: { alliance_fighter: 1, alliance_frigate: 1 } },
    sideB: { faction: 'reaper', name: 'Harvest', formation: 'line_abreast', counts: { reaper_capital: 1, reaper_destroyer: 8 }, oculus: 0 },
  }));
  const fighter = sim.ships.find(s => s.classId === 'alliance_fighter')!;
  const frigate = sim.ships.find(s => s.role === 'frigate')!;
  const reapers = sim.ships.filter(s => s.role === 'reaper_destroyer' || s.role === 'reaper_capital');
  const fleet = sim.fleets.get(reapers[0].fleetId)!;
  sim.issueOrders(fleet.spec.id, { order: 'attack' });
  fighter.pos = v3(0, 0, 2);
  frigate.pos = v3(0, 0, 250);
  for (const [i, ship] of reapers.entries()) {
    ship.pos = v3((i - 4) * .25, 0, 0);
    ship.heading = v3(0, 0, 1);
    for (const w of ship.weapons) w.cooldown = 0;
  }
  const stream = (s: ShipState) => weaponTarget(s, fleet, s.weapons.find(w => isReaperStream(w.def.id))!,
    id => sim.getShip(id), sim.enemiesOf(s.side));
  return { sim, fighter, frigate, reapers, fleet, stream };
}

describe('Reaper main target choice', () => {
  it('closes with the distant ship while independent emitters engage the fighter', () => {
    const { sim, fighter, frigate, reapers, fleet } = screen();
    expect(reapers).toHaveLength(9);
    for (const s of reapers) {
      expect(chooseTarget(sim, s, fleet)).toBe(frigate.id);
      s.targetId = fighter.id;
      s.targetLockUntil = 30;
      s.aiTimer = 0;
    }
    sim.step();
    expect(reapers.every(s => s.targetId === frigate.id)).toBe(true);
    expect(sim.events.some(e => e.type === 'weapon_fired' && e.weaponId === 'reaper_point_defence' && e.targetId === fighter.id)).toBe(true);
    expect(sim.events.some(e => e.type === 'weapon_fired' && isReaperStream(e.weaponId))).toBe(false);
  });

  it.each(['ship', 'fleet'])('honours a named %s order and drops it before the next AI update on cancellation', source => {
    const { sim, fighter, frigate, reapers, fleet, stream } = screen();
    const ship = reapers[4];
    if (source === 'ship') sim.orderShipsAttack([ship.id], fighter.id);
    else sim.issueOrders(fleet.spec.id, { order: 'attack_target', targetId: fighter.id });
    expect(chooseTarget(sim, ship, fleet)).toBe(fighter.id);
    expect(stream(ship)).toBe(fighter);
    sim.issueOrders(fleet.spec.id, { order: 'attack' });
    expect(ship.targetId).toBe(fighter.id);
    expect(stream(ship)).toBeUndefined();
    frigate.pos = v3(0, 0, 5);
    expect(stream(ship)).toBe(frigate);
    sim.step();
    expect(sim.events.some(e => e.type === 'weapon_fired' && isReaperStream(e.weaponId) && e.targetId === frigate.id)).toBe(true);
  });

  it('still picks a small deployed vehicle in Vancouver', () => {
    const sim = new BattleSimulation(groundBattle(haloPreset(42)));
    const rover = sim.ships.find(s => s.fleetId === 'sol-rover' && s.groundVariant === 'unsc')!;
    const ship = sim.ships.find(s => s.role === 'reaper_destroyer')!;
    const fleet = sim.fleets.get(ship.fleetId)!;
    for (const s of sim.ships) if (s.side === rover.side && s !== rover && s.role !== 'fighter') s.alive = false;
    ship.pos = v3(rover.pos.x, rover.pos.y, rover.pos.z - 1);
    expect(chooseTarget(sim, ship, fleet)).toBe(rover.id);
  });

  it('finishes when only fighters remain', () => {
    const { sim, frigate } = screen();
    frigate.alive = false;
    sim.step();
    expect(sim.events.some(e => e.type === 'battle_end' && e.winner === 'B')).toBe(true);
  });
});
