import { describe, expect, it } from 'vitest';
import { SHIP_CLASSES } from '@/data/ships';
import { WEAPONS } from '@/data/weapons';
import { railStreak } from '@/rendering/effects';
import { tracerColour } from '@/rendering/visualWeight';
import { hasModel } from '@/rendering/ships';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { ProjectileBroadphase } from '@/simulation/projectileBroadphase';
import type { Projectile, ShipState, BattleEvent } from '@/simulation/types';
import { MULTIVERSE_CROSSOVER, STRICT_LORE } from '@/timelines/presets';
import { isShipAllowedInRules } from '@/timelines/lore';

/**
 * Owner's request, 7 Dec 2026: "special railgun (make it super special offensive option)", and "special au ships".
 *
 * The ARTEMIS long rail is the one round in the catalogue that the hull it strikes does not stop. It goes on
 * along its line through up to five hulls, each taking seven tenths of what the one before it took. It is carried
 * by one class, the Agincourt rail ship, which is a gun with little protection.
 */
const battle = (enemy: Record<string, number> = { reaper_destroyer: 6 }) => new BattleSimulation(buildCustomBattle({ seed: 7, rulesId: 'multiverse_crossover', environment: 'deep_space',
  startingDistanceKm: 60, maxDuration: 240,
  sideA: { faction: 'alliance', name: 'A', formation: 'line_abreast', counts: { alliance_agincourt: 1 } },
  sideB: { faction: 'reaper', name: 'B', formation: 'line_abreast', counts: enemy } } as never));

/** Put the enemy in a line ahead of the rail ship, `gap` km apart, and send one round down it. */
function fireDownTheLine(sim: BattleSimulation, gap = 6): { ship: ShipState; line: ShipState[]; events: BattleEvent[]; round: Projectile } {
  const ship = sim.ships.find((s) => s.classId === 'alliance_agincourt')!, line = sim.ships.filter((s) => s.side !== ship.side);
  ship.pos = { x: 0, y: 0, z: 0 };
  line.forEach((s, i) => { s.pos = { x: 20 + i * gap, y: 0, z: 0 }; s.vel = { x: 0, y: 0, z: 0 }; });
  const rail = ship.weapons.find((w) => w.def.id === 'artemis_rail')!;
  const events: BattleEvent[] = [];
  sim.onEvent = (e) => events.push(e);
  const round: Projectile = { id: 999_001, shooterId: ship.id, side: ship.side, weapon: rail.def, pos: { x: 1, y: 0, z: 0 }, prevPos: { x: 1, y: 0, z: 0 },
    vel: { x: rail.def.projectileSpeed, y: 0, z: 0 }, ttl: 5, intendedTargetId: line[0].id };
  sim.projectiles.push(round);
  return { ship, line, events, round };
}
/** Move only the rounds: the ships stand where they were put. */
const step = (sim: BattleSimulation, n: number): void => {
  const rounds = sim as unknown as { updateProjectiles(dt: number, field: ProjectileBroadphase): void };
  for (let i = 0; i < n; i++) rounds.updateProjectiles(1 / 30, new ProjectileBroadphase(sim.ships));
};

describe('the catalogue', () => {
  it('the ARTEMIS long rail out-ranges and out-runs every other gun a ship can carry, and it alone pierces', () => {
    const rail = WEAPONS.artemis_rail;
    expect(rail.provenance.provenance).toBe('AU_MODIFIED');
    expect(rail.pierce).toEqual({ hulls: 5, keep: 0.7, spread: 3 });
    expect(Object.values(WEAPONS).filter((w) => w.pierce).map((w) => w.id)).toEqual(['artemis_rail']);
    for (const w of Object.values(WEAPONS)) if (w.id !== rail.id && w.id !== 'alliance_teraton_driver' && w.kind === 'mass_accelerator') {
      expect(rail.range, w.id).toBeGreaterThan(w.range);
      expect(rail.projectileSpeed, w.id).toBeGreaterThan(w.projectileSpeed);
    }
    // To one hull a round is a fraction of a NOVA or KRONOS strike: its worth is in the line behind.
    expect(rail.damage).toBeLessThan(WEAPONS.valkyrie_nova.damage / 10);
    expect(rail.damage).toBeLessThan(WEAPONS.kronos_lance.damage / 10);
    expect(rail.blast).toBeUndefined();
  });

  it('one class carries it: a rail ship with its sensors past its gun’s reach and little protection', () => {
    const carriers = Object.values(SHIP_CLASSES).filter((c) => c.hardpoints.some((h) => h.weaponId === 'artemis_rail'));
    expect(carriers.map((c) => c.id)).toEqual(['alliance_agincourt']);
    const ship = SHIP_CLASSES.alliance_agincourt, line = SHIP_CLASSES.alliance_dreadnought;
    expect(ship.sensorRange.value).toBeGreaterThan(WEAPONS.artemis_rail.range);
    expect(ship.hull.value).toBeLessThan(line.hull.value);
    expect(ship.barriers.value).toBeLessThan(line.barriers.value);
    expect(ship.lengthM.value).toBe(1450);
    expect(hasModel('alliance_agincourt')).toBe(true);
    // An AU ship: kept out of strict-lore battles, fielded in every AU timeline.
    expect(isShipAllowedInRules(ship, STRICT_LORE)).toBe(false);
    expect(isShipAllowedInRules(ship, MULTIVERSE_CROSSOVER)).toBe(true);
  });
});

describe('an ARTEMIS round', () => {
  it('goes through the line: five hulls struck by one round, each taking seven tenths of the last', () => {
    const sim = battle();
    const { ship, line, events, round } = fireDownTheLine(sim);
    const before = line.map((s) => s.barriers + s.hull);
    step(sim, 12);
    const hits = events.filter((e) => e.type === 'projectile_impact') as Extract<BattleEvent, { type: 'projectile_impact' }>[];
    expect(hits.map((h) => h.targetId)).toEqual(line.slice(0, 5).map((s) => s.id));
    expect(hits.map((h) => h.through)).toEqual([0, 1, 2, 3, 4]);
    const dealt = hits.map((h) => h.damage);
    expect(dealt[0]).toBeCloseTo(round.weapon.damage, 6);
    for (let i = 1; i < 5; i++) expect(dealt[i] / dealt[i - 1]).toBeCloseTo(0.7, 6);
    // Every one of the five lost something; the sixth, behind them, was not reached; the round is spent.
    for (let i = 0; i < 5; i++) expect(line[i].barriers + (line[i].alive ? line[i].hull : 0), `hull ${i}`).toBeLessThan(before[i]);
    expect(line[5].barriers + line[5].hull).toBe(before[5]);
    expect(sim.projectiles.some((p) => p.id === round.id)).toBe(false);
    expect(ship.stats.hits).toBe(5);
  });

  it('strikes each hull once, however long it is inside it, and two hulls in one step', () => {
    const sim = battle();
    // A kilometre apart: on the battle's scale the round covers five kilometres in a step of a thirtieth of a
    // second, so several hulls are met in one step.
    const { line, events, round } = fireDownTheLine(sim, 1);
    expect(round.weapon.projectileSpeed / 30).toBeGreaterThan(3);
    step(sim, 8);
    const hits = events.filter((e) => e.type === 'projectile_impact') as Extract<BattleEvent, { type: 'projectile_impact' }>[];
    expect(hits).toHaveLength(5);
    expect(new Set(hits.map((h) => h.targetId)).size).toBe(5);
    expect(hits.map((h) => h.targetId)).toEqual(line.slice(0, 5).map((s) => s.id));
  });

  it('through its first hull it is a spray about its line: a hull a little off the line behind is struck, one far off is not, and none is struck off the line ahead', () => {
    const sim = battle();
    const { line, events, round } = fireDownTheLine(sim);
    const spread = round.weapon.pierce!.spread;
    // What the rules do to the battle's distances they do to the spread.
    expect(spread).toBeCloseTo(3 * (round.weapon.range / 150), 9);
    // The second hull stands half the spread off the line; the third, twice the spread off it.
    line[1].pos = { ...line[1].pos, z: spread * 0.5 };
    line[2].pos = { ...line[2].pos, z: spread * 2 + line[2].radiusKm };
    step(sim, 12);
    const hit = (events.filter((e) => e.type === 'projectile_impact') as Extract<BattleEvent, { type: 'projectile_impact' }>[]).map((h) => h.targetId);
    expect(hit).toContain(line[0].id);
    expect(hit).toContain(line[1].id);
    expect(hit).not.toContain(line[2].id);
    // The first hull itself must be struck true: off the line by half the spread, it is missed, and so is all behind it.
    const other = battle(), again = fireDownTheLine(other);
    again.line.forEach((s) => { s.pos = { ...s.pos, z: spread * 0.5 + s.radiusKm * 2 }; });
    step(other, 12);
    expect(again.events.filter((e) => e.type === 'projectile_impact')).toHaveLength(0);
  });

  it('with nothing behind the hull it strikes, it strikes that hull and flies on to no effect', () => {
    const sim = battle({ reaper_destroyer: 1 });
    const { events, round } = fireDownTheLine(sim);
    step(sim, 4);
    expect(events.filter((e) => e.type === 'projectile_impact')).toHaveLength(1);
    // It is still flying (it may yet meet something) with seven tenths of its blow left.
    const flying = sim.projectiles.find((p) => p.id === round.id)!;
    expect(flying.power).toBeCloseTo(0.7, 9);
    expect(flying.struck).toHaveLength(1);
  });

  it('an ordinary round is stopped by the first hull, as it always was', () => {
    const sim = battle();
    const { ship, line, events } = fireDownTheLine(sim);
    sim.projectiles.length = 0;
    const gun = ship.weapons.find((w) => w.def.id === 'alliance_broadside')!;
    sim.projectiles.push({ id: 999_002, shooterId: ship.id, side: ship.side, weapon: gun.def, pos: { x: 1, y: 0, z: 0 }, prevPos: { x: 1, y: 0, z: 0 }, vel: { x: 400, y: 0, z: 0 }, ttl: 5, intendedTargetId: line[0].id });
    step(sim, 12);
    const hits = events.filter((e) => e.type === 'projectile_impact') as Extract<BattleEvent, { type: 'projectile_impact' }>[];
    expect(hits).toHaveLength(1);
    expect(hits[0].through).toBeUndefined();
    expect(sim.projectiles).toHaveLength(0);
  });
});

describe('in a fleet action', () => {
  const run = (): string[] => {
    const sim = new BattleSimulation(buildCustomBattle({ seed: 21, rulesId: 'multiverse_crossover', environment: 'deep_space', startingDistanceKm: 90, maxDuration: 150,
      sideA: { faction: 'alliance', name: 'A', formation: 'line_abreast', counts: { alliance_agincourt: 2, alliance_cruiser: 6, alliance_frigate: 6 } },
      sideB: { faction: 'reaper', name: 'B', formation: 'line_abreast', counts: { reaper_capital: 1, reaper_destroyer: 10 } } } as never));
    const out: string[] = [];
    sim.onEvent = (e) => { if (e.type === 'projectile_impact' && e.weaponId === 'artemis_rail') out.push(`${e.t.toFixed(2)} ${e.targetId} ${e.through} ${e.damage.toFixed(1)}`); };
    while (!sim.finished && sim.time < 150) sim.step();
    return out;
  };

  it('the rail ship opens the action from beyond every other gun’s reach, and the battle is the same every time from one seed', () => {
    const first = run();
    expect(first.length).toBeGreaterThan(3);
    expect(run()).toEqual(first);
    // Its first strike lands before a line dreadnought's gun could have reached (74 km on the catalogue's scale).
    expect(Number(first[0].split(' ')[0])).toBeLessThan(20);
  });
});

describe('the colour of a round', () => {
  it('a piercing round is its own colour: neither a slug’s amber nor a blast round’s blue to violet', () => {
    const rail = tracerColour(WEAPONS.artemis_rail);
    expect(rail).not.toBe(tracerColour(WEAPONS.alliance_dn_main));
    expect(rail).not.toBe(tracerColour(WEAPONS.kronos_lance));
    expect(rail).not.toBe(tracerColour(WEAPONS.imperator_siege_rail));
    // Green-white: more green than red, more green than blue.
    expect((rail >> 8) & 255).toBeGreaterThan((rail >> 16) & 255);
    expect((rail >> 8) & 255).toBeGreaterThanOrEqual(rail & 255);
  });
});

describe('the lance a piercing round is drawn as', () => {
  it('trails the round and is never longer than the way the round has come', () => {
    const rail = { range: 60, projectileSpeed: 160 }, life = (60 * 1.6) / 160 + 0.5;
    // Just fired: almost nothing. A tenth of a second out: a tenth of a second's flight. Far out: its full length.
    expect(railStreak(400, 1600, life, rail)).toBeCloseTo(0.05, 6);
    expect(railStreak(400, 1600, life - 0.1, rail)).toBeCloseTo(160, 6);
    expect(railStreak(400, 1600, life - 0.5, rail)).toBe(400);
    // With no age to go by it is drawn at its full length, as any round is.
    expect(railStreak(400, 1600, undefined, rail)).toBe(400);
  });
});
