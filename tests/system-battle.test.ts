import { describe, expect, it } from 'vitest';
import { SIM_DT } from '@/simulation/battle';
import { AU_KM, SOL_BODIES, SOL_SITES, SPOOL_SECONDS, bodyPosition, formatDistance, hopSeconds, siteDistanceKm } from '@/system/sol';
import { buildSolSystem } from '@/system/solScenario';
import { SystemBattle, type SystemConfig } from '@/system/systemBattle';
import { getPreset } from '@/timelines/presets';

/**
 * The owner, 18 Dec 2026: "system wide battle with correct scale but easy navigation and zoom out"; then "begin".
 * A battle across Sol: places at their true distances, a battle at each, fleets that cross between them.
 */
const run = (b: SystemBattle, seconds: number): void => { const until = b.time + seconds; while (b.time < until - 1e-9 && !b.result) b.step(); };
const small = (overrides: Partial<SystemConfig> = {}): SystemConfig => ({
  id: 'test', name: 'Test', description: 'A test', seed: 7, rules: getPreset('canon_me3'), year: 2186.7, objectiveSite: 'earth', perspectiveSide: 'A',
  fleets: [
    { id: 'home', name: 'Home', faction: 'alliance', side: 'A', formation: 'line_abreast', ships: [{ classId: 'alliance_cruiser', count: 3 }, { classId: 'alliance_frigate', count: 4 }], site: 'earth', playerControlled: true },
    { id: 'away', name: 'Away', faction: 'alliance', side: 'A', formation: 'line_abreast', ships: [{ classId: 'alliance_dreadnought', count: 1 }, { classId: 'alliance_carrier', count: 1 }], site: 'mars', playerControlled: true },
    { id: 'raid', name: 'Raid', faction: 'reaper', side: 'B', formation: 'strike_wedge', ships: [{ classId: 'reaper_destroyer', count: 2 }], site: 'charon', arrivalTime: 5 },
  ],
  ...overrides,
});

describe('the Sol system at its true size', () => {
  it('has each body at its orbit\'s distance, and the places the right distances apart', () => {
    const year = 2186.7;
    for (const b of SOL_BODIES) {
      if (b.orbits !== 'sun') continue;
      const p = bodyPosition(b.id, year);
      expect(Math.hypot(p.x, p.z) / b.orbitKm).toBeCloseTo(1, 9);
    }
    expect(siteDistanceKm('earth', 'luna', year)).toBeCloseTo(384_400, 0);
    // Earth and Mars are never nearer than 0.52 AU nor further than 2.52; the relay is 38.5 to 40.5 AU from Earth.
    const mars = siteDistanceKm('earth', 'mars', year) / AU_KM, relay = siteDistanceKm('earth', 'charon', year) / AU_KM;
    expect(mars).toBeGreaterThan(0.52); expect(mars).toBeLessThan(2.53);
    expect(relay).toBeGreaterThan(38.4); expect(relay).toBeLessThan(40.6);
    // A year on, Earth is back where it was and Mars is not.
    const e0 = bodyPosition('earth', year), e1 = bodyPosition('earth', year + 1), m0 = bodyPosition('mars', year), m1 = bodyPosition('mars', year + 1);
    expect(Math.hypot(e0.x - e1.x, e0.z - e1.z)).toBeLessThan(1);
    expect(Math.hypot(m0.x - m1.x, m0.z - m1.z)).toBeGreaterThan(AU_KM);
    expect(SOL_SITES.map((s) => s.id)).toEqual(['earth', 'luna', 'mars', 'jupiter', 'saturn', 'charon']);
    expect(formatDistance(384_400)).toBe('384,400 km');
    expect(formatDistance(5 * AU_KM)).toBe('5.00 AU');
  });

  it('a crossing takes seconds that grow with the distance, and a Reaper takes half as long', () => {
    const moon = hopSeconds(384_400), mars = hopSeconds(2 * AU_KM), relay = hopSeconds(40 * AU_KM);
    expect(moon).toBeGreaterThan(8); expect(moon).toBeLessThan(11);
    expect(mars).toBeGreaterThan(moon + 10);
    expect(relay).toBeGreaterThan(mars);
    expect(relay).toBeLessThan(40);
    expect(hopSeconds(40 * AU_KM, true)).toBeCloseTo(relay / 2, 9);
  });
});

/** An enemy that is not due for a long while: with no enemy at all a battle is over before it begins. */
const LATER = { id: 'later', name: 'Later', faction: 'reaper' as const, side: 'B' as const, formation: 'strike_wedge' as const, ships: [{ classId: 'reaper_destroyer', count: 1 }], site: 'charon', arrivalTime: 5000 };

describe('a battle across the system', () => {
  it('puts each fleet in the battle of the place it is at, and brings the awaited in when they are due', () => {
    const b = new SystemBattle(small());
    expect(b.sites.sort()).toEqual(['earth', 'mars']);
    expect(b.simAt('earth')!.ships.filter((s) => s.role !== 'fighter').length).toBe(7);
    expect(b.fleets.get('raid')!.where.state).toBe('awaited');
    run(b, 4);
    expect(b.simAt('charon')).toBeUndefined();
    run(b, 2);
    expect(b.fleets.get('raid')!.where).toMatchObject({ state: 'present', site: 'charon' });
    expect(b.simAt('charon')!.ships.filter((s) => s.alive && s.side === 'B').length).toBe(2);
    // A place with one side in it is not a battle that has been won: nothing has ended.
    expect(b.simAt('earth')!.finished).toBe(false);
    expect(b.result).toBeUndefined();
  });

  it('a fleet ordered away spins up, is gone, and arrives with the same ships in the state they left in', () => {
    const b = new SystemBattle(small({ fleets: [...small().fleets.slice(0, 2), LATER] }));
    const away = b.fleets.get('away')!, mars = b.simAt('mars')!;
    // Hurt the dreadnought and empty part of the carrier's hangar before it goes.
    const dn = mars.ships.find((s) => s.classId === 'alliance_dreadnought')!, carrier = mars.ships.find((s) => s.classId === 'alliance_carrier')!;
    dn.hull = dn.maxHull * 0.4;
    const name = dn.name, aboard = carrier.hangar!.remaining;
    expect(b.orderJump('away', 'mars')).toBe(false);
    expect(b.orderJump('away', 'earth')).toBe(true);
    run(b, SPOOL_SECONDS - 1);
    expect(away.where.state).toBe('present');
    run(b, 1.2);
    expect(away.where.state).toBe('crossing');
    expect(mars.ships.filter((s) => s.alive && !s.escaped).length).toBe(0);
    expect(b.shipsOf(away).length).toBe(2);
    const crossing = away.where as { arriveAt: number; departedAt: number };
    expect(crossing.arriveAt - crossing.departedAt).toBeCloseTo(hopSeconds(siteDistanceKm('mars', 'earth', 2186.7)), 6);
    run(b, crossing.arriveAt - b.time + 2 * SIM_DT);
    expect(away.where).toMatchObject({ state: 'present', site: 'earth' });
    const earth = b.simAt('earth')!, arrived = earth.ships.find((s) => s.name === name && s.alive && !s.escaped)!;
    expect(arrived.classId).toBe('alliance_dreadnought');
    expect(arrived.hull / arrived.maxHull).toBeCloseTo(0.4, 2);
    // Its barriers are up again after the crossing, and the carrier has what it had (flying craft were recovered).
    expect(arrived.barriers).toBeCloseTo(arrived.maxBarriers, 6);
    const carrierThere = earth.ships.find((s) => s.classId === 'alliance_carrier' && s.alive && !s.escaped)!;
    expect(carrierThere.hangar!.remaining + earth.ships.filter((s) => s.carrierId === carrierThere.id && s.alive && !s.escaped).length).toBe(aboard);
    // It came in well out from the centre, and is the player's to command there.
    expect(Math.hypot(arrived.pos.x, arrived.pos.z)).toBeGreaterThan(20);
    expect(earth.fleets.get(`away@1`)!.spec.playerControlled).toBe(true);
    for (const s of earth.ships) for (const v of [s.pos.x, s.pos.y, s.pos.z]) expect(Number.isFinite(v)).toBe(true);
  });

  it('a departure can be called off, and what cannot move is left behind', () => {
    const b = new SystemBattle(small({ fleets: [
      { id: 'line', name: 'Line', faction: 'alliance', side: 'A', formation: 'line_abreast', ships: [{ classId: 'alliance_defence_platform', count: 2 }, { classId: 'alliance_cruiser', count: 2 }], site: 'earth', playerControlled: true },
      { id: 'fort', name: 'Fort', faction: 'alliance', side: 'A', formation: 'line_abreast', ships: [{ classId: 'alliance_defence_platform', count: 1 }], site: 'luna', playerControlled: true },
      LATER,
    ] }));
    expect(b.orderJump('fort', 'earth')).toBe(false);
    expect(b.orderJump('line', 'luna')).toBe(true);
    expect(b.cancelJump('line')).toBe(true);
    run(b, SPOOL_SECONDS + 2);
    expect(b.fleets.get('line')!.where).toMatchObject({ state: 'present', site: 'earth' });
    expect(b.orderJump('line', 'luna')).toBe(true);
    run(b, SPOOL_SECONDS + 1);
    expect(b.fleets.get('line')!.where.state).toBe('crossing');
    expect(b.shipsOf(b.fleets.get('line')!).map((s) => s.classId)).toEqual(['alliance_cruiser', 'alliance_cruiser']);
    // The platforms are still at Earth, as a fleet of their own.
    expect(b.simAt('earth')!.ships.filter((s) => s.alive && !s.escaped && s.classId === 'alliance_defence_platform').length).toBe(2);
    expect(b.fleetsAt('earth').length).toBe(1);
  });

  it('with no enemy in the system or due in it, the battle is over at once', () => {
    const b = new SystemBattle(small({ fleets: small().fleets.slice(0, 2) }));
    b.step();
    expect(b.result).toMatchObject({ winner: 'A' });
  });

  it('the Reapers go to the nearest place with an enemy and then to the next, and the battle is over when a side has nothing left', () => {
    const b = new SystemBattle(small());
    const places: string[] = [];
    let last = '';
    while (!b.result && b.time < 900) {
      b.step();
      const w = b.fleets.get('raid')!.where;
      if (w.state === 'present' && w.site !== last) { last = w.site; places.push(w.site); }
    }
    // Through the relay, then to whichever of Earth and Mars was nearer, then to the other (if it lived).
    expect(places[0]).toBe('charon');
    expect(['earth', 'mars']).toContain(places[1]);
    expect(b.result).toBeDefined();
    expect(b.result!.time).toBeLessThan(900);
    const side = b.result!.winner;
    expect(['A', 'B']).toContain(side);
    const loser = side === 'A' ? 'B' : 'A';
    for (const f of b.fleets.values()) if (f.spec.side === loser) expect(b.shipsOf(f).length).toBe(0);
    expect(b.log.some((l) => /arrived at Charon Relay/.test(l.text))).toBe(true);
  }, 120000);

  it('is the same battle every time from the same configuration', () => {
    const sum = (): string => { const b = new SystemBattle(small()); run(b, 120); return [...b.fleets.values()].map((f) => `${f.spec.id}:${f.where.state}:${b.strength(f).toFixed(3)}`).join('|'); };
    expect(sum()).toBe(sum());
  }, 120000);

  it('the Sol scenario builds under the canon rules and under Strict Lore, which fields it without the invented emplacements', () => {
    const canon = buildSolSystem(getPreset('canon_me3'), 3), strict = buildSolSystem(getPreset('strict_lore'), 3);
    expect(canon.fleets.some((f) => f.id === 'orbital')).toBe(true);
    expect(strict.fleets.some((f) => f.id === 'orbital')).toBe(false);
    const b = new SystemBattle(strict);
    run(b, 30);
    expect(b.sites.sort()).toEqual(['charon', 'earth', 'jupiter', 'luna', 'mars', 'saturn']);
    expect(b.fleets.get('vanguard')!.where.state).toBe('present');
  }, 120000);
});
