import { expect, it } from 'vitest';
import { v3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { SeparationField } from '@/simulation/separation';
import type { ShipState } from '@/simulation/types';
import { ReferenceSeparationField } from './helpers/separationReference';

it('keeps exact clearance and candidate order through reinforcements, losses and sparse redeployment', () => {
  const sim = new BattleSimulation(buildCustomBattle({
    seed: 23, rulesId: 'canon_me3', environment: 'deep_space', startingDistanceKm: 60, maxDuration: 180,
    sideA: { faction: 'alliance', name: 'Screen', formation: 'line_abreast', counts: { alliance_frigate: 2 } },
    sideB: { faction: 'reaper', name: 'Pressure', formation: 'line_abreast', counts: { reaper_capital: 2 } },
  }));
  const [enemy, other, leader, escort] = sim.ships;
  leader.targetId = enemy.id;
  leader.pos = v3(); escort.pos = v3(0, 0, 0.8); enemy.pos = v3(0, 0, 20);
  let field = new SeparationField(sim.ships, sim.shipById);
  const check = (ships: ShipState[]) => {
    const reference = new ReferenceSeparationField(ships);
    expect(field.pairChecks).toBe(0);
    for (const ship of ships) expect(field.acceleration(ship)).toStrictEqual(reference.acceleration(ship));
    expect(field.pairChecks).toBe(reference.pairChecks);
  };
  check(sim.ships);
  enemy.alive = false;
  other.escaped = true;
  expect(field.refresh(sim.ships, sim.shipById)).toBe(field);
  check(sim.ships);
  const arrivals = Array.from({ length: 80 }, (_, i) => ({
    ...escort, id: 'arrival-' + i, pos: v3(i % 4 - 2, i % 3 - 1, i % 5 - 2),
  }));
  const expanded = [...sim.ships, ...arrivals];
  field = field.refresh(expanded);
  check(expanded);
  // Force the bounded-memory sort fallback on each axis with negative and positive coordinates.
  for (const axis of ['x', 'y', 'z'] as const) {
    arrivals[0].pos = v3();
    arrivals[0].pos[axis] = -3000;
    expanded.reverse();
    field = field.refresh(expanded);
    check(expanded);
  }
  field = field.refresh([]);
  expect(field.acceleration(leader)).toStrictEqual(v3());
  check([]);
});
