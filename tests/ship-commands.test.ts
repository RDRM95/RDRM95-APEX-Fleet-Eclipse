import { describe, expect, it } from 'vitest';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { BATTLESPACE_SCALE as S } from '@/simulation/constants';
import { SimWorkerCore } from '@/simulation/simWorkerCore';
import type { BattleEvent, ShipState } from '@/simulation/types';

/**
 * Owner's request, 7 Dec 2026: "make good player control any unit".
 *
 * Before this the player could give a fleet its orders and tell ships what to attack. A ship could not be sent
 * anywhere by itself, held, or steered. Now any ship takes the player's own order: go there, hold, fire down this
 * line (a ship with a piercing gun), or the helm itself.
 */
const battle = (own: Record<string, number> = { alliance_dreadnought: 1, alliance_cruiser: 2, alliance_frigate: 2 }, distance = 90) => new BattleSimulation(buildCustomBattle({ seed: 9, rulesId: 'multiverse_crossover',
  environment: 'deep_space', startingDistanceKm: distance, maxDuration: 400,
  sideA: { faction: 'alliance', name: 'A', formation: 'line_abreast', counts: own },
  sideB: { faction: 'reaper', name: 'B', formation: 'line_abreast', counts: { reaper_destroyer: 4 } } } as never));
const run = (sim: BattleSimulation, seconds: number): void => { for (let i = 0; i < Math.round(seconds / SIM_DT); i++) sim.step(); };
const dist = (a: ShipState['pos'], b: ShipState['pos']): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const speed = (s: ShipState): number => Math.hypot(s.vel.x, s.vel.y, s.vel.z);

describe('a ship sent to a place', () => {
  it('goes there by itself and keeps it, while its fleet goes on without it', () => {
    const sim = battle(), ship = sim.ships.find((s) => s.classId === 'alliance_frigate')!, mate = sim.ships.find((s) => s.classId === 'alliance_cruiser')!;
    // Fifteen kilometres to starboard of where it is, in catalogue kilometres as the player's orders are.
    const place = { x: ship.pos.x / S + 15, y: ship.pos.y / S, z: ship.pos.z / S - 10 };
    sim.orderShips([ship.id], { kind: 'move', position: place });
    expect(ship.command).toMatchObject({ kind: 'move' });
    run(sim, 60);
    const there = { x: place.x * S, y: place.y * S, z: place.z * S };
    expect(dist(ship.pos, there)).toBeLessThan(1.5 * S);
    expect(speed(ship)).toBeLessThan(ship.maxSpeed * 0.2);
    // Its fleet has closed with the enemy meanwhile; the ship has not followed.
    expect(dist(mate.pos, there)).toBeGreaterThan(8 * S);
    expect(mate.command).toBeUndefined();
  });

  it('held, keeps the place it had; given back, takes its place in the fleet again', () => {
    const sim = battle(), ship = sim.ships.find((s) => s.classId === 'alliance_cruiser')!;
    run(sim, 5);
    const at = { ...ship.pos };
    sim.orderShips([ship.id], { kind: 'hold' });
    run(sim, 40);
    expect(dist(ship.pos, at)).toBeLessThan(1.2 * S);
    sim.orderShips([ship.id], null);
    expect(ship.command).toBeUndefined();
    run(sim, 40);
    expect(dist(ship.pos, at)).toBeGreaterThan(3 * S);
  });

  it('orders are reported once, a dead ship takes none, and a touch of the helm is not reported again', () => {
    const sim = battle(), [a, b] = sim.ships.filter((s) => s.side === 'A');
    const events: BattleEvent[] = [];
    sim.onEvent = (e) => events.push(e);
    b.alive = false;
    sim.orderShips([a.id, b.id, 'no-such-ship'], { kind: 'hold' });
    expect(a.command?.kind).toBe('hold');
    expect(b.command).toBeUndefined();
    sim.orderShips([a.id], { kind: 'helm', heading: { x: 1, y: 0, z: 0 }, throttle: 1 });
    sim.orderShips([a.id], { kind: 'helm', heading: { x: 1, y: 0, z: 0.1 }, throttle: 0.9 });
    sim.orderShips([a.id], null);
    expect(events.filter((e) => e.type === 'order_issued').map((e) => (e as Extract<BattleEvent, { type: 'order_issued' }>).order)).toEqual(['ships 1 hold', 'ships 1 helm', 'ships 1 rejoin']);
  });
});

describe('the helm', () => {
  it('the ship steers for the heading given, at its own rate of turn, and makes the speed asked for', () => {
    const sim = battle(), ship = sim.ships.find((s) => s.classId === 'alliance_cruiser')!;
    const before = { ...ship.heading };
    // Hard to starboard of its heading, level.
    const want = { x: before.z, y: 0, z: -before.x };
    sim.orderShips([ship.id], { kind: 'helm', heading: { x: want.x * 7, y: 0, z: want.z * 7 }, throttle: 1 });
    expect(ship.command).toMatchObject({ kind: 'helm', throttle: 1 });
    // The heading given is made of length one.
    const h = (ship.command as { heading: ShipState['heading'] }).heading;
    expect(Math.hypot(h.x, h.y, h.z)).toBeCloseTo(1, 9);
    // A step later it has turned by no more than its rate of turn allows.
    sim.step();
    const turned = Math.acos(Math.min(1, ship.heading.x * before.x + ship.heading.y * before.y + ship.heading.z * before.z));
    expect(turned).toBeGreaterThan(0);
    expect(turned).toBeLessThanOrEqual(ship.turnRate * SIM_DT + 1e-9);
    run(sim, 45);
    expect(ship.heading.x * want.x + ship.heading.z * want.z).toBeGreaterThan(0.995);
    expect(speed(ship)).toBeGreaterThan(ship.maxSpeed * 0.9);
    expect((ship.vel.x * want.x + ship.vel.z * want.z) / speed(ship)).toBeGreaterThan(0.98);
    // Half ahead: half the speed.
    sim.orderShips([ship.id], { kind: 'helm', heading: want, throttle: 0.5 });
    run(sim, 30);
    expect(speed(ship)).toBeGreaterThan(ship.maxSpeed * 0.42);
    expect(speed(ship)).toBeLessThan(ship.maxSpeed * 0.55);
  });

  it('all stop: the ship loses its way and does not turn back on itself', () => {
    const sim = battle(), ship = sim.ships.find((s) => s.classId === 'alliance_frigate')!;
    const way = { x: ship.heading.x, y: 0, z: ship.heading.z };
    // A throttle that is not a number, or out of range, is held to 0 to 1; a heading of no length is the ship's own.
    sim.orderShips([ship.id], { kind: 'helm', heading: way, throttle: 9 });
    expect((ship.command as { throttle: number }).throttle).toBe(1);
    sim.orderShips([ship.id], { kind: 'helm', heading: { x: 0, y: 0, z: 0 }, throttle: Number.NaN });
    expect(ship.command).toMatchObject({ kind: 'helm', throttle: 0, heading: ship.heading });
    sim.orderShips([ship.id], { kind: 'helm', heading: way, throttle: 1 });
    run(sim, 20);
    expect(speed(ship)).toBeGreaterThan(ship.maxSpeed * 0.8);
    sim.orderShips([ship.id], { kind: 'helm', heading: way, throttle: 0 });
    let back = 0;
    for (let i = 0; i < Math.round(40 / SIM_DT); i++) { sim.step(); back = Math.min(back, ship.vel.x * way.x + ship.vel.z * way.z); }
    expect(speed(ship)).toBeLessThan(ship.maxSpeed * 0.05);
    // It never made way astern to speak of.
    expect(back).toBeGreaterThan(-ship.maxSpeed * 0.05);
  });

  it('under the helm the ship still fights with its own guns', () => {
    const sim = battle({ alliance_cruiser: 2 }, 30), ship = sim.ships.find((s) => s.classId === 'alliance_cruiser')!, enemy = sim.ships.find((s) => s.side === 'B')!;
    const to = { x: enemy.pos.x - ship.pos.x, y: enemy.pos.y - ship.pos.y, z: enemy.pos.z - ship.pos.z };
    sim.orderShips([ship.id], { kind: 'helm', heading: to, throttle: 0.6 });
    run(sim, 40);
    expect(ship.stats.shotsFired).toBeGreaterThan(0);
  });
});

describe('fire down a line', () => {
  const rail = () => battle({ alliance_agincourt: 1, alliance_cruiser: 2 }, 140);

  it('the rail ship keeps its place, lays its bow on the point, and sends its rounds down that line with nothing in range', () => {
    const sim = rail(), ship = sim.ships.find((s) => s.classId === 'alliance_agincourt')!;
    const at = { ...ship.pos };
    // A point thirty kilometres off its port bow, in catalogue kilometres, where no enemy is.
    const point = { x: ship.pos.x / S + ship.heading.x * 30 - ship.heading.z * 12, y: ship.pos.y / S, z: ship.pos.z / S + ship.heading.z * 30 + ship.heading.x * 12 };
    const fired: Extract<BattleEvent, { type: 'weapon_fired' }>[] = [];
    sim.onEvent = (e) => { if (e.type === 'weapon_fired' && e.shipId === ship.id) fired.push(e); };
    sim.orderShips([ship.id], { kind: 'line', point });
    expect(ship.command).toMatchObject({ kind: 'line' });
    const gun = ship.weapons.find((w) => w.def.pierce)!, rounds = gun.ammo!;
    let seen: { x: number; z: number } | undefined;
    for (let i = 0; i < Math.round(40 / SIM_DT); i++) {
      sim.step();
      const round = sim.projectiles.find((p) => p.shooterId === ship.id && p.weapon.pierce);
      if (round && !seen) seen = { x: round.vel.x, z: round.vel.z };
    }
    expect(dist(ship.pos, at)).toBeLessThan(1.2 * S);
    const way = { x: point.x * S - ship.pos.x, z: point.z * S - ship.pos.z }, len = Math.hypot(way.x, way.z);
    expect((ship.heading.x * way.x + ship.heading.z * way.z) / len).toBeGreaterThan(0.999);
    // It has fired, more than once, and each round went down the line.
    expect(fired.filter((e) => e.weaponId === 'artemis_rail').length).toBeGreaterThanOrEqual(2);
    expect(gun.ammo).toBe(rounds - fired.filter((e) => e.weaponId === 'artemis_rail').length);
    expect(seen).toBeDefined();
    expect((seen!.x * way.x + seen!.z * way.z) / (Math.hypot(seen!.x, seen!.z) * len)).toBeGreaterThan(0.9995);
  });

  it('a round sent down a line through the enemy strikes what stands on it', () => {
    const sim = rail(), ship = sim.ships.find((s) => s.classId === 'alliance_agincourt')!, enemies = sim.ships.filter((s) => s.side === 'B');
    // The enemy drawn up in a line ahead of the rail ship, and the line drawn through them.
    enemies.forEach((e, i) => { e.pos = { x: ship.pos.x + ship.heading.x * (40 + i * 4) * S, y: ship.pos.y, z: ship.pos.z + ship.heading.z * (40 + i * 4) * S }; e.vel = { x: 0, y: 0, z: 0 }; });
    const struck = new Set<string>();
    sim.onEvent = (e) => { if (e.type === 'projectile_impact' && e.weaponId === 'artemis_rail') struck.add(e.targetId); };
    sim.orderShips([ship.id], { kind: 'line', point: { x: enemies[0].pos.x / S, y: enemies[0].pos.y / S, z: enemies[0].pos.z / S } });
    for (let i = 0; i < Math.round(4 / SIM_DT) && struck.size < 2; i++) sim.step();
    expect(struck.size).toBeGreaterThanOrEqual(2);
  });

  it('a ship with no piercing gun given a line holds instead', () => {
    const sim = rail(), cruiser = sim.ships.find((s) => s.classId === 'alliance_cruiser')!;
    sim.orderShips([cruiser.id], { kind: 'line', point: { x: 0, y: 0, z: 0 } });
    expect(cruiser.command?.kind).toBe('hold');
  });
});

describe('with the simulation in its worker', () => {
  it('a ship’s order crosses to the worker and is obeyed there', () => {
    const config = buildCustomBattle({ seed: 9, rulesId: 'multiverse_crossover', environment: 'deep_space', startingDistanceKm: 90, maxDuration: 400,
      sideA: { faction: 'alliance', name: 'A', formation: 'line_abreast', counts: { alliance_cruiser: 2 } }, sideB: { faction: 'reaper', name: 'B', formation: 'line_abreast', counts: { reaper_destroyer: 2 } } } as never);
    const core = new SimWorkerCore();
    core.handle({ type: 'start', config });
    const sim = (core as unknown as { sim: BattleSimulation }).sim, ship = sim.ships.find((s) => s.side === 'A')!;
    const answer = core.handle({ type: 'orderShips', shipIds: [ship.id], order: { kind: 'hold' } });
    expect(answer?.type).toBe('snapshot');
    expect(answer?.advanced).toBe(0);
    expect(ship.command?.kind).toBe('hold');
    core.handle({ type: 'orderShips', shipIds: [ship.id], order: null });
    expect(ship.command).toBeUndefined();
  });

  it('the same orders at the same moments give the same battle', () => {
    const play = (): string => {
      const sim = battle();
      const ship = sim.ships.find((s) => s.classId === 'alliance_dreadnought')!;
      run(sim, 5);
      sim.orderShips([ship.id], { kind: 'helm', heading: { x: 0.3, y: 0, z: -1 }, throttle: 0.8 });
      run(sim, 20);
      sim.orderShips([ship.id], { kind: 'move', position: { x: 10, y: 0, z: 5 } });
      run(sim, 20);
      return sim.ships.map((s) => `${s.pos.x.toFixed(6)},${s.pos.z.toFixed(6)},${s.hull.toFixed(3)}`).join(';');
    };
    expect(play()).toBe(play());
  });
});
