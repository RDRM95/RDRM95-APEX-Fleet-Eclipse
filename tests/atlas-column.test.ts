import { describe, expect, it } from 'vitest';
import { distance, type Vec3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { klendagonDuel } from '@/scenarios/klendagon';
import { BattleSimulation } from '@/simulation/battle';
import { assignSlots, type SlotShip } from '@/simulation/formations';
import { HULL_CLEARANCE, hullRadius } from '@/simulation/slotClearance';

const capitals = (count: number, lengthKm: number): SlotShip[] =>
  Array.from({ length: count }, (_, i) => ({ id: 'capital-' + i, role: 'dreadnought', lengthKm }));
const span = (points: Vec3[], axis: keyof Vec3) =>
  Math.max(...points.map(p => p[axis])) - Math.min(...points.map(p => p[axis]));

describe('Capital column', () => {
  it('retains a small squadron in single file and splits a larger column into staggered files', () => {
    const small = [...assignSlots(capitals(4, .9), 'capital_column').values()];
    expect(small.every(p => p.x === 0 && p.y === 0)).toBe(true);
    expect(small.map(p => p.z)).toEqual([...small.map(p => p.z)].sort((a, b) => b - a));
    const ships = capitals(12, .9);
    const slots = assignSlots(ships, 'capital_column', 52);
    expect(slots).toEqual(assignSlots(ships, 'capital_column', 52));
    const points = [...slots.values()];
    expect(span(points, 'x')).toBeGreaterThan(1);
    expect(span(points, 'y')).toBeGreaterThan(1);
    expect(span(points, 'z')).toBeGreaterThan(span(points, 'x') * 2);
    expect(Math.abs(points[0].z - points[1].z)).toBeGreaterThan(.01);
  });

  it('puts a late-listed supercapital at the head without stretching every rank behind it', () => {
    const ordinary = capitals(42, .9);
    const giant: SlotShip = { id: 'project', role: 'dreadnought', lengthKm: 4.8 };
    const baseline = [...assignSlots(ordinary, 'capital_column', 52).values()];
    const slots = assignSlots([...ordinary, giant], 'capital_column', 52);
    expect(slots).toEqual(assignSlots([giant, ...ordinary], 'capital_column', 52));
    expect(slots.get(giant.id)!.z).toBeGreaterThan(Math.max(...ordinary.map(s => slots.get(s.id)!.z)));
    expect(span([...slots.values()], 'z')).toBeLessThan(span(baseline, 'z') + 2 * giant.lengthKm);
  });

  it.each(['close', 'standard', 'wide'] as const)('keeps clearance in %s spacing across mixed ranks', spacing => {
    const ships: SlotShip[] = [...capitals(40, .9),
      ...capitals(3, 4.8).map(s => ({ ...s, id: 'large-' + s.id })),
      ...capitals(160, .56).map(s => ({ ...s, id: 'screen-' + s.id, role: 'cruiser' as const }))];
    const slots = assignSlots(ships, 'capital_column', 52, spacing);
    let clearance = Infinity;
    for (const [i, a] of ships.entries()) for (let j = 0; j < i; j++) {
      const b = ships[j];
      const safe = (hullRadius(a.lengthKm) + hullRadius(b.lengthKm)) * HULL_CLEARANCE;
      clearance = Math.min(clearance, distance(slots.get(a.id)!, slots.get(b.id)!) - safe);
    }
    expect(clearance).toBeGreaterThanOrEqual(-1e-8);
    expect(span([...slots.values()], 'z')).toBeLessThan(35);
  });

  it('uses both lateral and vertical room for thousands of oversized hulls', () => {
    const slots = assignSlots(capitals(2048, 4.8), 'capital_column', 52);
    const points = [...slots.values()];
    expect(slots.size).toBe(2048);
    expect(span(points, 'z')).toBeLessThan(300);
    expect(span(points, 'z')).toBeGreaterThan(3 * span(points, 'x'));
    expect(span(points, 'y')).toBeGreaterThan(30);
  });

  it('lets all three Klendagons join the opening battle even when added after forty dreadnoughts', () => {
    const setup = klendagonDuel(52);
    setup.startingDistanceKm = 84;
    setup.sideA.counts = { cerberus_dreadnought: 40, cerberus_klendagon: 3, cerberus_cruiser: 160 };
    setup.sideB.counts = { sovereign: 20 };
    const sim = new BattleSimulation(buildCustomBattle(setup));
    const fired = new Set<string>();
    sim.onEvent = e => {
      if (e.type === 'weapon_fired' && e.weaponId === 'klendagon_rift') fired.add(e.shipId);
    };
    while (!sim.finished && sim.time < 20 && fired.size < 3) sim.step();
    expect(fired.size).toBe(3);
  }, 30_000);
});
