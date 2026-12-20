import { expect, it } from 'vitest';
import { v3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { SeparationField } from '@/simulation/separation';
import { ReferenceSeparationField } from './helpers/separationReference';

it('preserves fighter priority and every thrust component when grid order differs from roster order', () => {
  const sim = new BattleSimulation(buildCustomBattle({
    seed: 42, rulesId: 'prime_apex', environment: 'deep_space', startingDistanceKm: 24,
    sideA: { faction: 'alliance', name: 'Line', formation: 'line_abreast', counts: { alliance_frigate: 1, alliance_fighter: 1 } },
    sideB: { faction: 'reaper', name: 'Wave', formation: 'strike_wedge', counts: { reaper_destroyer: 1 } },
  }));
  const fighter = sim.ships.find(s => s.role === 'fighter')!;
  const frigate = sim.ships.find(s => s.role === 'frigate')!;
  const destroyer = sim.ships.find(s => s.role === 'reaper_destroyer')!;
  const ships = Array.from({ length: 96 }, (_, i) => ({
    ...[fighter, frigate, destroyer][i % 3],
    id: 'packed-' + i,
    pos: v3((i * 11 % 13 - 6) * .41, (i % 7 - 3) * .13, (i * 17 % 9 - 4) * .56),
    vel: v3((i % 7 - 3) * .16, (i % 5 - 2) * .07, (i % 11 - 5) * .22),
  }));
  // A fighter emerging inside an escort must yield. The escort must ignore
  // that fighter, without treating an unrelated ship at zero distance as self.
  ships[0].pos = ships[1].pos = v3(40, 0, 0);
  ships[0].vel = ships[1].vel = v3();
  const field = new SeparationField(ships);
  expect(field.acceleration(ships[0])).not.toEqual(v3());
  expect(field.acceleration(ships[1])).toEqual(v3());
  for (let i = 0; i < 3; i++) {
    ships.reverse();
    for (const ship of ships) ship.pos.x += ship.vel.x * .25;
    field.refresh(ships);
    const reference = new ReferenceSeparationField(ships);
    for (const ship of ships) expect(field.acceleration(ship)).toStrictEqual(reference.acceleration(ship));
    expect(field.pairChecks).toBe(reference.pairChecks);
  }
});
