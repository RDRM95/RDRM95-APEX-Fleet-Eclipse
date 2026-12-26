import { describe, expect, it } from 'vitest';
import { distance, dot, v3, type Vec3 } from '@/core/vec3';
import { SHIP_CLASS_LIST } from '@/data/ships';
import { buildCustomBattle, type CustomFleetInput } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { isFixedDefence } from '@/simulation/defence';
import { slotToWorld } from '@/simulation/formations';
import { FORMATION_LABELS, type FormationType, type ShipState } from '@/simulation/types';

const formations = Object.keys(FORMATION_LABELS) as FormationType[];
const wing = (counts: Record<string, number>, faction: CustomFleetInput['faction'] = 'alliance',
  formation: FormationType = 'line_abreast', arrivalTime = 0): CustomFleetInput =>
  ({ name: faction, faction, formation, counts, arrivalTime });

const setup = (sideA: CustomFleetInput, sideB: CustomFleetInput, extraA: CustomFleetInput[] = [], km = 140) =>
  buildCustomBattle({ sideA, sideB, extraA, rulesId: 'multiverse_crossover', environment: 'deep_space',
    startingDistanceKm: km, theatreLayout: 'three_dimensional', seed: 325 });

function checkLine(ships: ShipState[], direction: Vec3) {
  const fixed = ships.filter(s => isFixedDefence(s.classId));
  const mobile = ships.filter(s => !isFixedDefence(s.classId));
  expect(fixed.length).toBeGreaterThan(0);
  expect(mobile.length).toBeGreaterThan(0);
  const front = Math.max(...mobile.map(s => dot(direction, s.pos) + s.radiusKm));
  for (const s of fixed) expect(dot(direction, s.pos) - s.radiusKm, s.id).toBeGreaterThan(front);
}

function checkDeployment(sim: BattleSimulation) {
  for (const [i, s] of sim.ships.entries()) {
    const f = sim.fleets.get(s.fleetId)!;
    expect(distance(slotToWorld(f.anchor, f.heading, s.openingSlot ?? s.slot), s.pos), s.id).toBeLessThan(1e-9);
    expect(s.prevPos).toEqual(s.pos);
    for (let j = 0; j < i; j++) {
      const other = sim.ships[j];
      expect(distance(s.pos, other.pos), s.id + ' / ' + other.id).toBeGreaterThanOrEqual((s.radiusKm + other.radiusKm) * 1.1 - 1e-9);
    }
  }
}

describe('orbital defence line', () => {
  it('recognises every installation by propulsion, including the station with fighter bays and the UNSC platform', () => {
    expect(SHIP_CLASS_LIST.map(c => c.id).filter(isFixedDefence).sort()).toEqual([
      'alliance_defence_platform', 'alliance_orbital_station', 'alliance_teraton_gun', 'alliance_torpedo_platform',
      'cerberus_defence_platform', 'cerberus_sentry_battery', 'unsc_moncton',
    ]);
    expect(isFixedDefence('unlisted')).toBe(false);
  });

  it.each(formations)('puts both sides’ fixed line ahead of even the fighter screen in %s', formation => {
    const sim = new BattleSimulation(setup(
      wing({ alliance_fighter: 6, alliance_cruiser: 3, alliance_defence_platform: 3, alliance_orbital_station: 1,
        alliance_torpedo_platform: 2 }, 'alliance', formation),
      wing({ cerberus_frigate: 6, cerberus_defence_platform: 2, cerberus_sentry_battery: 3 }, 'cerberus', formation),
      [wing({ unsc_moncton: 2 }, 'unsc'), wing({ unsc_charon: 4, unsc_epoch: 1 }, 'unsc', formation)],
    ));
    checkLine(sim.ships.filter(s => s.side === 'A'), v3(0, 0, 1));
    checkLine(sim.ships.filter(s => s.side === 'B'), v3(0, 0, -1));
    checkDeployment(sim);
  });

  it('keeps overlapping allied wings separated on a rotated, point-blank battlefield', () => {
    const config = setup(
      wing({ alliance_fighter: 5, alliance_defence_platform: 10 }, 'alliance', 'fighter_screen'),
      wing({ cerberus_fighter: 5, cerberus_defence_platform: 4 }, 'cerberus', 'fighter_screen'),
      [wing({ alliance_defence_platform: 10 }), wing({ alliance_defence_platform: 10 })], 10,
    );
    for (const fleet of config.fleets) {
      const x = fleet.side === 'A' ? 1 : -1;
      fleet.position = v3(-5 * x, 2, 1);
      fleet.heading = v3(x, 0, 0);
    }
    const sim = new BattleSimulation(config);
    for (const side of ['A', 'B'] as const) {
      const ships = sim.ships.filter(s => s.side === side);
      const dir = v3(side === 'A' ? 1 : -1, 0, 0);
      checkLine(ships, dir);
      for (const ship of ships) expect(dot(dir, ship.pos) + ship.radiusKm).toBeLessThan(0);
    }
    checkDeployment(sim);
  });

  it('places incoming platforms in front of an allied squadron, with later mobile reinforcements behind', () => {
    const sim = new BattleSimulation(setup(wing({ alliance_cruiser: 3 }), wing({ reaper_capital: 1 }, 'reaper'),
      [wing({ alliance_defence_platform: 4, alliance_cruiser: 1 }, 'alliance', 'strike_wedge', 1),
        wing({ alliance_fighter: 4, alliance_frigate: 3 }, 'alliance', 'fighter_screen', 2)], 160));
    while (!sim.finished && sim.time < 1.1) sim.step();
    const platforms = sim.ships.filter(s => isFixedDefence(s.classId));
    expect(platforms).toHaveLength(4);
    const positions = platforms.map(s => ({ ...s.pos }));
    checkLine(sim.ships.filter(s => s.side === 'A'), v3(0, 0, 1));
    while (!sim.finished && sim.time < 2.1) sim.step();
    expect(sim.ships.filter(s => s.classId === 'alliance_fighter')).toHaveLength(4);
    checkLine(sim.ships.filter(s => s.side === 'A'), v3(0, 0, 1));
    expect(platforms.map(s => s.pos)).toEqual(positions);
  });

  it('joins a station-only reserve to the live rank without moving the original stations', () => {
    const config = setup(wing({ alliance_orbital_station: 1, alliance_defence_platform: 4 }),
      wing({ reaper_capital: 1 }, 'reaper'), [wing({ alliance_orbital_station: 2 }, 'alliance', 'capital_column', 1)]);
    // Author both fleets on exactly the same arrival lane.
    config.fleets[2].position = { ...config.fleets[0].position };
    const sim = new BattleSimulation(config);
    const original = sim.ships.filter(s => isFixedDefence(s.classId));
    const positions = original.map(s => ({ ...s.pos }));
    while (!sim.finished && sim.time < 1.1) sim.step();
    const posts = sim.ships.filter(s => isFixedDefence(s.classId));
    expect(posts).toHaveLength(7);
    expect(original.map(s => s.pos)).toEqual(positions);
    for (const [i, post] of posts.entries()) {
      expect(post.pos.z).toBeCloseTo(positions[0].z, 8);
      for (const other of posts.slice(0, i))
        expect(distance(post.pos, other.pos)).toBeGreaterThanOrEqual(1.1 * (post.radiusKm + other.radiusKm) - 1e-9);
    }
  });

  it('keeps a stationary line fixed through formation changes while a mixed fleet can advance on command', () => {
    const sim = new BattleSimulation(setup(wing({ alliance_defence_platform: 2, alliance_cruiser: 3 }),
      wing({ reaper_capital: 1 }, 'reaper'), [], 160));
    const post = sim.ships.find(s => isFixedDefence(s.classId))!;
    const cruiser = sim.ships.find(s => s.classId === 'alliance_cruiser')!;
    const start = { ...post.pos }, before = cruiser.pos.z;
    sim.issueOrders(post.fleetId, { formation: 'strike_wedge', order: 'advance' });
    sim.orderShips([post.id], { kind: 'helm', heading: v3(1, 0, 0), throttle: 1 });
    while (!sim.finished && sim.time < 4) sim.step();
    expect(post.pos).toEqual(start);
    sim.orderShips([post.id], { kind: 'move', position: v3(40, 0, 40) });
    while (!sim.finished && sim.time < 8) sim.step();
    expect(post.pos).toEqual(start);
    expect(cruiser.pos.z).toBeGreaterThan(before + 0.5);
  });
});
