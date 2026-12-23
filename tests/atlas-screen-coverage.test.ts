import { describe, expect, it } from 'vitest';
import { buildCustomBattle } from '@/scenarios';
import { chooseTarget, fireOn, shipEngagementRange } from '@/simulation/ai';
import { BattleSimulation } from '@/simulation/battle';

describe('escort assignment on approach', () => {
  it.each(['alliance_cruiser', 'alliance_frigate'])('%s can cover an open flank once its lock expires', id => {
    const sim = new BattleSimulation(buildCustomBattle({
      seed: 32, rulesId: 'canon_me3', environment: 'deep_space', startingDistanceKm: 48, maxDuration: 90,
      sideA: { faction: 'alliance', name: 'Escort', formation: 'line_abreast', counts: { [id]: 1 } },
      sideB: { faction: 'reaper', name: 'Screen', formation: 'line_abreast', counts: { reaper_destroyer: 2 }, oculus: 0 },
    }));
    const escort = sim.ships.find(s => s.classId === id)!;
    const fleet = sim.fleets.get(escort.fleetId)!;
    const [busy, open] = sim.enemiesOf('A').filter(s => s.role === 'reaper_destroyer');
    const range = shipEngagementRange(escort);
    escort.pos = { x: 0, y: 0, z: 0 };
    busy.pos = { x: 0, y: 0, z: range * 1.3 };
    open.pos = { x: range * 1.3, y: 0, z: 0 };
    fleet.orders.focusFire = false;
    escort.targetId = busy.id;
    const own = fireOn(escort,busy);
    // Both contacts start equally distant. Other ships have committed
    // enough fire to give the uncovered flank a 15% score advantage.
    let load = .115;
    sim.targetLoad = id => id === busy.id ? own + load : 0;
    escort.targetLockUntil = sim.time + 1;
    expect(chooseTarget(sim,escort,fleet)).toBe(busy.id);
    escort.targetLockUntil = sim.time;
    load = .102;
    expect(chooseTarget(sim,escort,fleet)).toBe(busy.id);
    load = .115;
    expect(chooseTarget(sim,escort,fleet)).toBe(open.id);
    escort.targetLockUntil = sim.time;
    escort.forcedTargetId = busy.id;
    expect(chooseTarget(sim,escort,fleet)).toBe(busy.id);
    escort.forcedTargetId = undefined;
    busy.pos.z = open.pos.x = range * .8;
    expect(chooseTarget(sim,escort,fleet)).toBe(busy.id);
  });
});
