import { expect, it } from 'vitest';
import { v3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { SeparationField } from '@/simulation/separation';
import { ReferenceSeparationField } from './helpers/separationReference';

it('preserves exact neighbour order across depth boundaries and after replacing the live roster', () => {
  const sim = new BattleSimulation(buildCustomBattle({
    seed: 42, rulesId: 'strict_lore', environment: 'deep_space', startingDistanceKm: 24, maxDuration: 120,
    sideA: { faction: 'alliance', name: 'Screen', formation: 'line_abreast', counts: { alliance_frigate: 1 } },
    sideB: { faction: 'reaper', name: 'Wave', formation: 'strike_wedge', counts: { reaper_capital: 1 } },
  }));
  // Cells are 2.5 km. Include repeated depths, negative edges and gaps between occupied slabs.
  const ships = Array.from({ length: 128 }, (_, i) => ({
    ...sim.ships[i % 2], id: 'range-' + i, radiusKm: i % 2 ? 1 : 0.2,
    pos: v3((i % 3 - 1) * 7.5, (i % 5 - 2) * 1.25, (i % 9 - 4) * 2.5 + (i % 4 === 0 ? -1e-12 : 0)),
    vel: v3(0.02 * (i % 7), 0, 0.05 * (i % 3 - 1)),
  }));
  let field = new SeparationField(ships);
  for (let pass = 0; pass < 4; pass++) {
    const retired = ships.splice(0, 48);
    ships.push(...retired.map((ship, i) => ({ ...ship, id: 'replacement-' + pass + '-' + i })));
    // Detached hulls force the sparse lookup while the formation changes around them.
    ships[0].pos = pass % 2 ? v3() : v3(-4000, 5, 4000);
    field = field.refresh(ships);
    const reference = new ReferenceSeparationField(ships);
    for (const ship of retired) expect(field.acceleration(ship)).toStrictEqual(v3());
    for (const ship of ships) expect(field.acceleration(ship)).toStrictEqual(reference.acceleration(ship));
    expect(field.pairChecks).toEqual(reference.pairChecks);
    expect(field.pairChecks).toBeGreaterThan(0);
  }
});
