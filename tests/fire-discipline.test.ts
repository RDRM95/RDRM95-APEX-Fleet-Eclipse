import { describe, expect, it } from 'vitest';
import { v3 } from '@/core/vec3';
import { buildCustomBattle, type CustomBattleInput } from '@/scenarios';
import { chooseTarget, shipEngagementRange } from '@/simulation/ai';
import { BattleSimulation } from '@/simulation/battle';
import { NORMANDY_FLOOR } from '@/simulation/damage';
import { COMPANY, CROWD, FIRING_SHIPS, KILL_SHOT_INTERVAL, KILL_SHOT_SECONDS, NORMANDY_ATTACKERS, FireDiscipline } from '@/simulation/fireDiscipline';
import { HADES_DIVISION, HadesVolleyCoordinator } from '@/simulation/volleys';

const battle = (seed: number, a: Record<string, number>, b: Record<string, number>, over: Partial<CustomBattleInput> = {}) => new BattleSimulation(buildCustomBattle({
  seed, rulesId: 'prime_apex', environment: 'deep_space', theatreLayout: 'multi_axis', startingDistanceKm: 90, maxDuration: 300,
  sideA: { faction: 'alliance', name: 'Fifth Fleet', formation: 'line_abreast', counts: a },
  sideB: { faction: 'reaper', name: 'Harvest', formation: 'strike_wedge', counts: b }, ...over }));

/** Warships firing their anti-ship guns at each hull, in two-second windows. */
function gunnery(sim: BattleSimulation, until: number) {
  const windows = new Map<string, Set<string>>();
  while (!sim.finished && sim.time < until) sim.step();
  let atNormandy = 0, total = 0;
  for (const e of sim.events) {
    if (e.type !== 'weapon_fired') continue;
    const from = sim.getShip(e.shipId)!, to = sim.getShip(e.targetId);
    if (!to || from.role === 'fighter' || to.role === 'fighter' || from.weapons.find(w => w.def.id === e.weaponId)?.def.antiSmall) continue;
    const key = `${from.side}|${to.id}|${Math.floor(e.t / 2)}`;
    (windows.get(key) ?? windows.set(key, new Set()).get(key)!).add(from.id);
    if (from.side === 'B') { total++; if (to.isNormandy) atNormandy++; }
  }
  const most = (side: string) => Math.max(...[...windows].filter(([k]) => k.startsWith(side)).map(([, s]) => s.size));
  return { most, share: atNormandy / total };
}

describe('Normandy among a fleet', () => {
  it('is not what the Reapers shoot at, and is never a wreck still flying', () => {
    for (const seed of [52, 7]) {
      const sim = battle(seed, { normandy_sr2: 1, alliance_dreadnought: 8, alliance_cruiser: 20, alliance_frigate: 32 }, { reaper_capital: 12, reaper_destroyer: 32 });
      const hero = sim.ships.find(s => s.isNormandy)!;
      expect(gunnery(sim, 80).share).toBeLessThan(.12);
      expect(hero.alive).toBe(true);
      expect(hero.hull).toBeGreaterThanOrEqual(hero.maxHull * NORMANDY_FLOOR - 1);
    }
  }, 60_000);

  it('is passed over even when she is the only ship in reach, and still chosen when she is the only ship', () => {
    const sim = battle(3, { normandy_sr2: 1, alliance_cruiser: 1 }, { reaper_destroyer: 1 });
    const reaper = sim.ships.find(s => s.side === 'B')!, hero = sim.ships.find(s => s.isNormandy)!, cruiser = sim.ships.find(s => s.classId === 'alliance_cruiser')!;
    const fleet = sim.fleets.get(reaper.fleetId)!, range = shipEngagementRange(reaper);
    reaper.pos = v3(); hero.pos = v3(range * .8, 0, 0); cruiser.pos = v3(0, 0, range * 1.3);
    reaper.targetId = undefined; reaper.targetLockUntil = 0;
    expect(chooseTarget(sim, reaper, fleet)).toBe(cruiser.id);
    // Already on her: it lets go as soon as there is a ship of the line in reach.
    reaper.targetId = hero.id; reaper.targetLockUntil = sim.time + 5; cruiser.pos = v3(0, 0, range * .8);
    expect(chooseTarget(sim, reaper, fleet)).toBe(cruiser.id);
    cruiser.alive = false; reaper.targetId = undefined;
    expect(chooseTarget(sim, reaper, fleet)).toBe(hero.id);
    // An order to hunt her is obeyed.
    cruiser.alive = true; sim.issueOrders(fleet.spec.id, { order: 'attack_target', targetId: hero.id });
    expect(chooseTarget(sim, reaper, fleet)).toBe(hero.id);
  });
});

describe('fire discipline', () => {
  it('does not put a whole fleet on one Reaper', () => {
    const sim = battle(52, { alliance_dreadnought: 8, alliance_cruiser: 20, alliance_frigate: 30 }, { reaper_capital: 2, reaper_destroyer: 4 });
    const { most } = gunnery(sim, 200);
    // It was 41. Two seconds see some ships leave and others take their place.
    expect(most('A')).toBeLessThanOrEqual(24);
    expect(sim.result?.winner).toBe('A');
  }, 60_000);

  function range() {
    const sim = battle(1, { normandy_sr2: 1, alliance_dreadnought: 24 }, { reaper_capital: 1 });
    const guns = sim.ships.filter(s => s.classId === 'alliance_dreadnought'), prey = sim.ships.find(s => s.side === 'B')!;
    return { sim, guns, prey, gun: guns[0].weapons.find(w => w.def.antiCapital)! };
  }

  it('fills a target by what the ships on it can do, and frees the place when they stop', () => {
    const { guns, prey, gun } = range(), d = new FireDiscipline(), most = FIRING_SHIPS.capital;
    for (let i = 0; i < most; i++) d.fired(guns[i], prey, gun, 0, .001, 10, 0);
    // Ten ships that hardly scratch it leave room for more, up to a crowd.
    expect(d.full(guns[23], prey, 1)).toBe(false);
    for (let i = most; i < most * CROWD; i++) d.fired(guns[i], prey, gun, 0, .001, 10, 0);
    expect(d.full(guns[23], prey, 1)).toBe(true);
    expect(d.full(guns[23], prey, 4)).toBe(false);
    for (let i = 0; i < most; i++) d.fired(guns[i], prey, gun, 0, .01, 10, 5);
    expect(d.full(guns[23], prey, 6)).toBe(true);
    // The ships already on it keep their place.
    expect(d.full(guns[0], prey, 6)).toBe(false);
  });

  it('does not throw rounds after ones that will already destroy it', () => {
    const { guns, prey, gun } = range(), d = new FireDiscipline();
    prey.barriers = 0; prey.hull = 1;
    d.fired(guns[0], prey, gun, .9, .01, gun.def.projectileSpeed * 2, 0);
    // One ship's fire is a duel: nobody holds back for it.
    expect(d.full(guns[9], prey, 1)).toBe(false);
    for (let i = 1; i < COMPANY; i++) d.fired(guns[i], prey, gun, .9, .01, gun.def.projectileSpeed * 2, 0);
    expect(d.full(guns[9], prey, 1)).toBe(true);
    // They have landed, and it is still there.
    expect(d.full(guns[9], prey, 2.5)).toBe(false);
  });

  it('opens a massed volley when a capital ship loses its barriers, and not again for a while', () => {
    const { sim, guns, prey, gun } = range(), d = new FireDiscipline(), hero = sim.ships.find(s => s.isNormandy)!;
    const crowd = (t: number) => { for (let i = 0; i < 20; i++) d.fired(guns[i], prey, gun, 0, .01, 10, t); };
    crowd(0);
    expect(d.full(guns[23], prey, 1)).toBe(true);
    expect(d.exposed(prey, 1)).toBe(true);
    expect(d.full(guns[23], prey, 1.1)).toBe(false);
    crowd(1 + KILL_SHOT_SECONDS);
    expect(d.full(guns[23], prey, 1.2 + KILL_SHOT_SECONDS)).toBe(true);
    expect(d.exposed(prey, 10)).toBe(false);
    expect(d.exposed(prey, 1 + KILL_SHOT_INTERVAL)).toBe(true);
    // Never on Normandy.
    expect(d.exposed(hero, 100)).toBe(false);
    for (let i = 0; i < NORMANDY_ATTACKERS; i++) d.fired(guns[i], hero, gun, 0, 0, 5, 100);
    expect(d.full(guns[9], hero, 101)).toBe(true);
  });

  it('opens as one volley, then its divisions fire in turn', () => {
    const { guns, gun } = range(), c = new HadesVolleyCoordinator(), fleet = guns[0].fleetId, line = guns.slice(0, 12);
    const loaded = new Map(line.map(s => [s.id, 0])), salvos: number[] = [];
    for (let t = 0; t < 60; t += .05) {
      const fired = line.filter(s => loaded.get(s.id)! <= t && c.canFire(t, fleet, s, gun));
      for (const s of fired) loaded.set(s.id, t + gun.def.cooldown);
      if (fired.length) salvos.push(fired.length);
    }
    expect(salvos[0]).toBe(12);
    expect(salvos.length).toBeGreaterThan(30);
    expect(Math.max(...salvos.slice(1))).toBe(HADES_DIVISION);
    // On a target the player names, the whole line fires together.
    c.canFire(100, fleet, line[0], gun, true);
    expect(line.every(s => c.canFire(100.6, fleet, s, gun, true))).toBe(true);
  });
});
