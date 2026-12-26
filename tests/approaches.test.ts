import { describe, expect, it } from 'vitest';
import { distance, dot, normalize, scale } from '@/core/vec3';
import { buildCustomBattle, buildScenario, SCENARIOS, type CustomBattleInput } from '@/scenarios';
import { canApproach, WING_ARRIVAL_KM } from '@/scenarios/approaches';
import { BattleSimulation } from '@/simulation/battle';
import { isFixedDefence } from '@/simulation/defence';
import type { BattleConfig, FleetSpec } from '@/simulation/types';
import { lunarDefence, orbitalDefence } from '@/ui/screens/orbitalDefence';

const input = (seed: number, over: Partial<CustomBattleInput> = {}): CustomBattleInput => ({
  seed, rulesId: 'prime_apex', environment: 'deep_space', theatreLayout: 'multi_axis', startingDistanceKm: 90, maxDuration: 420,
  sideA: { faction: 'alliance', name: 'Fifth Fleet', formation: 'line_abreast', counts: { alliance_dreadnought: 8, alliance_carrier: 1, alliance_cruiser: 16, alliance_frigate: 30 } },
  sideB: { faction: 'reaper', name: 'Harvest', formation: 'strike_wedge', counts: { harbinger: 1, reaper_capital: 8, reaper_destroyer: 16 } }, ...over });
const totals = (c: BattleConfig, side: string) => {
  const n: Record<string, number> = {};
  for (const f of c.fleets) if (f.side === side) for (const s of f.ships) n[s.classId] = (n[s.classId] ?? 0) + s.count;
  return n;
};
const level = (f: FleetSpec) => Math.atan2(f.position.y, Math.hypot(f.position.x, f.position.z)) * 180 / Math.PI;

describe('multiple approaches', () => {
  it('divides each side into task groups without gaining, losing or renaming a hull', () => {
    const front = buildCustomBattle(input(4, { theatreLayout: 'three_dimensional' })), many = buildCustomBattle(input(4));
    for (const side of ['A', 'B']) {
      expect(totals(many, side)).toEqual(totals(front, side));
      expect(many.fleets.filter(f => f.side === side)).toHaveLength(3);
      const names = (c: BattleConfig) => c.fleets.filter(f => f.side === side).flatMap(f => f.ships.flatMap(s => (s.names ?? []).slice(0, s.count))).sort();
      expect(names(many)).toEqual(names(front));
    }
    // The flagship and the carrier stay with the main body.
    expect(many.fleets.find(f => f.ships.some(s => s.classId === 'harbinger' && s.count))!.id).toBe('custom-b');
    expect(many.fleets.find(f => f.ships.some(s => s.classId === 'alliance_carrier' && s.count))!.id).toBe('custom-a');
  });

  it('brings them in from above, below and abeam, each bow-on to the battle and none on top of an enemy', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const fleets = buildCustomBattle(input(seed)).fleets;
      for (const side of ['A', 'B']) {
        const heights = fleets.filter(f => f.side === side).map(level);
        expect(Math.max(...heights)).toBeGreaterThan(30);
        expect(Math.min(...heights)).toBeLessThan(-20);
      }
      for (const f of fleets) {
        expect(f.approach).toBe(true);
        expect(dot(f.heading, normalize(scale(f.position, -1)))).toBeGreaterThan(.99);
        for (const e of fleets) if (e.side !== f.side) expect(distance(f.position, e.position)).toBeGreaterThan(55);
      }
    }
  });

  it('closes along those lines: the battle stays far deeper than a single front', () => {
    const depth = (theatreLayout: CustomBattleInput['theatreLayout']) => {
      const sim = new BattleSimulation(buildCustomBattle(input(52, { theatreLayout })));
      const spread = () => { const y = sim.ships.filter(s => s.alive && s.role !== 'fighter').map(s => s.pos.y), m = y.reduce((a, b) => a + b, 0) / y.length;
        return Math.sqrt(y.reduce((n, v) => n + (v - m) ** 2, 0) / y.length); };
      while (sim.time < 20 && !sim.finished) sim.step();
      return { spread: spread(), fired: new Set(sim.ships.filter(s => s.stats.shotsFired > 0).map(s => s.fleetId)) };
    };
    const front = depth('three_dimensional'), many = depth('multi_axis');
    expect(many.spread).toBeGreaterThan(front.spread * 1.8);
    // Every group gets into it. None is left circling on its own level.
    expect(many.fired.size).toBe(6);
  }, 30_000);

  it('keeps an orbital grid with its garrison, and lands the relief from overhead', () => {
    for (const setup of [orbitalDefence(52), lunarDefence(52)]) {
      const c = buildCustomBattle(setup), sim = new BattleSimulation(c);
      const posts = sim.ships.filter(s => isFixedDefence(s.classId));
      expect(posts.every(s => !c.fleets.find(f => f.id === s.fleetId)!.approach)).toBe(true);
      const relief = c.fleets.find(f => f.arrivalTime)!;
      expect(level(relief)).toBeGreaterThan(50);
      expect(Math.hypot(relief.position.x, relief.position.y, relief.position.z)).toBeCloseTo(WING_ARRIVAL_KM);
    }
  });

  it('leaves a small force whole, and convoys and scripted holds where they were put', () => {
    const small = buildCustomBattle(input(3, { sideA: { faction: 'alliance', name: 'Patrol', formation: 'line_abreast', counts: { alliance_cruiser: 2, alliance_frigate: 4 } } }));
    expect(small.fleets.filter(f => f.side === 'A')).toHaveLength(1);
    const convoy = buildCustomBattle(input(3, { sideB: { faction: 'reaper', name: 'Convoy', formation: 'line_abreast', counts: { reaper_processor: 2, reaper_destroyer: 12 } } }));
    expect(canApproach(convoy)).toBe(false);
    expect(convoy.fleets).toHaveLength(2);
  });

  it('stages every written scenario it is offered for', () => {
    for (const s of SCENARIOS) {
      const c = buildScenario(s.id, s.recommendedRules[0] ?? 'prime_apex', 5, { theatre_layout: 'multi_axis' });
      for (const f of c.fleets) for (const v of [f.position.x, f.position.y, f.position.z, f.heading.x, f.heading.y, f.heading.z]) expect(Number.isFinite(v), s.id).toBe(true);
      const sim = new BattleSimulation(c);
      for (let i = 0; i < 40; i++) sim.step();
      expect(new Set(c.fleets.map(f => f.id)).size, s.id).toBe(c.fleets.length);
    }
  }, 180_000);
});
