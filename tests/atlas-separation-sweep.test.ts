import { expect, it } from 'vitest';
import { v3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { SeparationField } from '@/simulation/separation';
import { ReferenceSeparationField } from './helpers/separationReference';

it('paired clearance keeps the original neighbour order, directional thrust and broad counts per query', () => {
  const sim = new BattleSimulation(buildCustomBattle({
    seed: 35, rulesId: 'prime_apex', environment: 'deep_space', startingDistanceKm: 25,
    sideA: { faction: 'alliance', name: 'Screen', formation: 'line_abreast', counts: { alliance_frigate: 1, alliance_fighter: 1 } },
    sideB: { faction: 'reaper', name: 'Wave', formation: 'strike_wedge', counts: { reaper_destroyer: 1, reaper_capital: 1 } },
  }));
  const classes = ['alliance_frigate', 'alliance_fighter', 'reaper_destroyer', 'alliance_fighter',
    'alliance_frigate', 'reaper_capital', 'reaper_destroyer', 'alliance_frigate'];
  const ships = Array.from({ length: 1024 }, (_, i) => {
    const template = sim.ships.find(s => s.classId === classes[i % classes.length])!;
    return {
      ...template, id: 's-' + i, targetId: template.side === 'A' ? 's-2' : 's-0',
      pos: v3((i * 31 % 47 - 23) * .38, (i * 23 % 17 - 8) * .32, (i * 19 % 41 - 20) * .42),
      vel: v3((i % 5 - 2) * .06, (i % 3 - 1) * .07, (i % 7 - 3) * .04),
      acceleration: .22 + (i % 11) * .02,
    };
  });
  ships[0].pos = ships[1].pos = ships[2].pos = v3();
  const detached = { ...ships[1], id: 'detached', vel: v3(), pos: v3(0, 0, 9000) };
  let field = new SeparationField(ships);
  for (let pass = 0; pass < 3; pass++) {
    if (pass) {
      // Clear any prior sweep, including the per-member directional count.
      field.refresh([]);
      ships.reverse();
      ships[20].escaped = true; ships[38].alive = false;
      for (let i = 0; i < ships.length; i++) {
        ships[i].pos.z += .14 * ships[i].vel.z;
        if (pass === 2) ships[i].vel.z = (i % 2 ? -1 : 1) * 1.9;
      }
      field = field.refresh(ships);
    }
    // The detached member forces scalar fallback, yet is far outside every local query.
    const scalar = new SeparationField([...ships, detached]);
    const reference = new ReferenceSeparationField(ships);
    expect(field['paired']).toBe(true);
    expect(scalar['paired']).toBe(false);
    expect(field.pairChecks).toBe(0);
    let moving = 0;
    for (let i = ships.length - 1; i >= 0; i--) {
      const ship = ships[i];
      const result = field.acceleration(ship);
      expect(result).toStrictEqual(reference.acceleration(ship));
      expect(field.pairChecks).toBe(reference.pairChecks);
      if (result.x || result.y || result.z) moving++;
    }
    expect(moving).toBeGreaterThan(100);
    const checks = field.pairChecks;
    for (const ship of ships) {
      expect(field.acceleration(ship, true)).toStrictEqual(scalar.acceleration(ship, true));
      expect(field.pairChecks - checks).toBe(scalar.pairChecks);
    }
  }
});

it('finds hulls after a skipped row, suffix changes and repeated out-of-order requests', () => {
  const sim = new BattleSimulation(buildCustomBattle({
    seed: 36, rulesId: 'prime_apex', environment: 'deep_space', startingDistanceKm: 24,
    sideA: { faction: 'alliance', name: 'A', formation: 'line_abreast', counts: { alliance_frigate: 12 } },
    sideB: { faction: 'reaper', name: 'B', formation: 'strike_wedge', counts: { reaper_destroyer: 5 } },
  }));
  const roster = sim.ships;
  roster.forEach((s, i) => { s.pos = v3(i * .02, (i % 3) * .08, i * .01); });
  let field = new SeparationField(roster);
  const survivors = roster.filter((_, i) => i !== 3 && i !== 6);
  for (const list of [roster, survivors, survivors.slice(0, 7), [...survivors].reverse(), [], roster]) {
    field = field.refresh(list);
    const exact = new ReferenceSeparationField(list);
    for (const i of [0, 2, 3, 15, 4, 8, 6, 6, 1, 16]) {
      expect(field.acceleration(roster[i])).toStrictEqual(exact.acceleration(roster[i]));
    }
  }
});

it('keeps near-field pressure when a pair separates and gives way only inside each ship’s reach', () => {
  const sim = new BattleSimulation(buildCustomBattle({
    seed: 37, rulesId: 'prime_apex', environment: 'deep_space', startingDistanceKm: 25,
    sideA: { faction: 'alliance', name: 'A', formation: 'line_abreast', counts: { alliance_frigate: 1 } },
    sideB: { faction: 'reaper', name: 'B', formation: 'strike_wedge', counts: { reaper_destroyer: 1 } },
  }));
  const r = .125, clearance = (r + r) * 1.08;
  const boundary = clearance + Math.max(.08, .55 * clearance);
  const gaps = [boundary * (1 - Number.EPSILON), boundary, boundary * (1 + Number.EPSILON), .2, .8];
  // The rows of pairs are far enough apart that each one is isolated.
  const ships = Array.from({ length: 800 }, (_, i) => {
    const pair = i >> 1, right = i % 2;
    const closing = pair % gaps.length === 4;
    return { ...sim.ships[0], id: 'pair-' + i, radiusKm: r,
      pos: v3((pair % 20) * 6, Math.floor(pair / 20) * 6, right * gaps[pair % gaps.length]),
      vel: v3(0, 0, right ? (closing ? -.4 : .04) : 0), acceleration: .5 };
  });
  const expected = new ReferenceSeparationField(ships);
  const field = new SeparationField(ships);
  expect(field['paired']).toBe(true);
  for (const ship of ships) expect(field.acceleration(ship)).toStrictEqual(expected.acceleration(ship));
  expect(field.pairChecks).toBe(expected.pairChecks);
  expect(field.acceleration(ships[0]).z).toBeLessThan(0);
  expect(field.acceleration(ships[2]).z).toBe(0);
  expect(field.acceleration(ships[4]).z).toBe(0);
  expect(field.acceleration(ships[8]).z).toBe(0);
  expect(field.acceleration(ships[9]).z).toBeGreaterThan(0);
});

it('adds lane spacing to the paired force in grid order as the largest friendly hull changes', () => {
  const sim = new BattleSimulation(buildCustomBattle({
    seed: 38, rulesId: 'prime_apex', environment: 'deep_space', startingDistanceKm: 25,
    sideA: { faction: 'alliance', name: 'Screen', formation: 'line_abreast', counts: { alliance_frigate: 1 } },
    sideB: { faction: 'reaper', name: 'Wave', formation: 'strike_wedge', counts: { reaper_capital: 1 } },
  }));
  const ships = Array.from({ length: 800 }, (_, i) => ({
    ...sim.ships[i % 5 === 4 ? 1 : 0], id: 'column-' + i, targetId: i % 5 === 4 ? 'column-0' : 'column-4',
    pos: v3((i % 20 - 10) * 1.7, (Math.floor(i / 20) % 10 - 5) * .8, (i % 3 - 1) * 2.6 + Math.floor(i / 200) * .31),
    vel: v3((i % 3 - 1) * .4, 0, 1.9), acceleration: .12, radiusKm: i % 5 === 4 ? 1 : .09,
  }));
  ships[0].pos = v3(-.001, 0, 0);
  ships[1].pos = v3(.45, 0, 0);
  ships[2].pos = v3(3.2, 0, 0);
  const far = { ...ships[0], id: 'distant', pos: v3(0, 0, 25000) };
  let paired = new SeparationField(ships);
  for (const radius of [.09, .75, .09]) {
    ships[2].radiusKm = radius;
    paired = paired.refresh(ships);
    const scalar = new SeparationField([...ships, far]);
    expect(paired['paired']).toBe(true);
    expect(scalar['paired']).toBe(false);
    let opened = 0;
    for (let j = 0; j < ships.length; j++) {
      const ship = ships[j * 137 % ships.length];
      const lane = paired.acceleration(ship, true);
      expect(lane).toStrictEqual(scalar.acceleration(ship, true));
      const normal = paired.acceleration(ship);
      expect(normal).toStrictEqual(scalar.acceleration(ship));
      expect(paired.pairChecks).toBe(scalar.pairChecks);
      if (normal.x !== lane.x || normal.y !== lane.y || normal.z !== lane.z) opened++;
    }
    expect(opened).toBeGreaterThan(0);
  }
});
