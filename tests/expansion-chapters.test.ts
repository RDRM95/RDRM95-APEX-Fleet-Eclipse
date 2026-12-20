import { describe, expect, it } from 'vitest';
import { SHIP_CLASSES } from '@/data/ships';
import { buildScenario, SCENARIOS } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';

/**
 * The chapters that show the Alliance's, Cerberus's and the UNSC's emplacements at work (18 Dec 2026). The owner asked for
 * "Alliance and Cerberus Ships, weapons variety, capabiltiy, guns and orbital placements".
 */
// Its id, its rules, how many emplacements it has, and how many warships a side must still have after 150 s (the
// Covenant bring three ships in all; the Cronos defences are all but broken by then, as measured).
const CHAPTERS = [['alliance_orbital_line', 'canon_me3', 8, 5], ['cerberus_cronos_outer_defences', 'canon_me3', 10, 3], ['halo_platform_line', 'multiverse_crossover', 5, 1]] as const;
const still = (classId: string): boolean => SHIP_CLASSES[classId].maxSpeed.value === 0;

describe('the emplacement chapters', () => {
  it.each(CHAPTERS)('%s is listed, puts its emplacements in a fleet of their own, and they neither move nor fail to fight', (id, rules, emplacements, standing) => {
    expect(SCENARIOS.some(s => s.id === id)).toBe(true);
    const config = buildScenario(id, rules, 3);
    // A fleet advances at its slowest ship's pace: emplacements share a fleet with nothing that moves.
    for (const fleet of config.fleets) {
      const fixed = fleet.ships.filter(s => still(s.classId)).length;
      expect(fixed === 0 || fixed === fleet.ships.length, fleet.name).toBe(true);
    }
    expect(config.fleets.some(f => f.ships.every(s => still(s.classId)))).toBe(true);
    const sim = new BattleSimulation(config);
    const fixed = sim.ships.filter(s => still(s.classId));
    expect(fixed.length).toBe(emplacements);
    const start = new Map(fixed.map(s => [s.id, { ...s.pos }]));
    while (!sim.result && sim.time < 150) sim.step();
    for (const s of sim.ships) for (const v of [s.pos.x, s.pos.y, s.pos.z, s.vel.x, s.vel.y, s.vel.z, s.heading.x, s.heading.y, s.heading.z]) expect(Number.isFinite(v), s.id).toBe(true);
    for (const s of fixed) {
      const p = start.get(s.id)!;
      expect(Math.hypot(s.pos.x - p.x, s.pos.y - p.y, s.pos.z - p.z), s.id).toBe(0);
    }
    const fired = new Set(sim.events.filter(e => e.type === 'weapon_fired').map(e => (e as { shipId: string }).shipId));
    expect(fixed.filter(s => fired.has(s.id)).length).toBeGreaterThanOrEqual(fixed.length / 2);
    // Neither side has been swept away in the first two and a half minutes.
    for (const side of ['A', 'B'] as const) expect(sim.ships.filter(s => s.side === side && s.alive && s.role !== 'fighter').length).toBeGreaterThanOrEqual(standing);
  }, 180000);
});
