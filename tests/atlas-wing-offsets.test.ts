import { expect, it } from 'vitest';
import { addScaled, cross, dot, normalize, v3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { fighterController, wingStation } from '@/simulation/ai';
import { BattleSimulation } from '@/simulation/battle';
import { STATIONS, WING_SPACING } from '@/simulation/squadrons';

it('preserves exact wing offsets across leader losses and a near-vertical bank in every pattern', () => {
  for (const shape of Object.keys(STATIONS) as (keyof typeof STATIONS)[]) {
    const sim = new BattleSimulation(buildCustomBattle({
      rulesId: 'prime_apex', seed: 42, environment: 'deep_space', startingDistanceKm: 24,
      sideA: { faction: 'alliance', name: 'Pilots', formation: 'line_abreast', counts: { alliance_fighter: 4 } },
      sideB: { faction: 'reaper', name: 'Contact', formation: 'strike_wedge', counts: { reaper_destroyer: 1 } },
    }));
    const flight = sim.ships.filter(s => s.side === 'A');
    for (const pilot of flight) pilot.squadron = { ...pilot.squadron!, shape };
    for (const leader of flight) {
      expect(wingStation(sim, leader)).toBeUndefined();
      const h = leader.heading = normalize(v3(.01, .99, -.02));
      const span = fighterController(leader).span = normalize(v3(.45, .21, -.65));
      const right = normalize(addScaled(span, h, -dot(span, h)));
      const seat = leader.squadron!.seat;
      for (const pilot of flight.slice(seat)) {
        const [side, height, aft] = STATIONS[shape][pilot.squadron!.seat - seat - 1];
        const flat = addScaled(addScaled(leader.pos, right, side * WING_SPACING), h, -aft * WING_SPACING);
        const expected = height ? addScaled(flat, cross(h, right), height * WING_SPACING) : flat;
        const place = wingStation(sim, pilot);
        expect(place?.leader).toBe(leader);
        expect(place?.station).toStrictEqual(expected);
        expect(fighterController(leader).span).toBe(span);
      }
      leader.alive = false;
    }
  }
});
