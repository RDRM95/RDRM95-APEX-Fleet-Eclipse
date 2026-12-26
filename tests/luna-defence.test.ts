import { Vector3 } from "three";
import { SurfaceWorks } from "@/rendering/surfaceWorks";
import { seatSurfaceGuns } from "@/simulation/surface";
import { describe, expect, it } from 'vitest';
import { distance, normalize, sub, v3, dot } from '@/core/vec3';
import { SHIP_CLASSES } from '@/data/ships';
import { gridLinks } from '@/rendering/defenceGrid';
import { LUNA_CENTRE, LUNA_RADIUS, lunarHeight } from '@/rendering/orbit/luna';
import { battleLocation } from '@/rendering/locations';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { isFixedDefence } from '@/simulation/defence';
import { battleSurface, clearOfGround, isSurfaceGun, layAboveHorizon, surfaceSites, TERRAIN_CLEARANCE_KM, TRUNNION_KM } from '@/simulation/surface';
import { lunarDefence, orbitalDefence } from '@/ui/screens/orbitalDefence';

const config = (seed = 52, over: Partial<ReturnType<typeof lunarDefence>> = {}) => {
  const c = buildCustomBattle({ ...lunarDefence(seed), ...over });
  c.worldState = { ...c.worldState, orbitalLocation: 'luna_orbit' };
  return c;
};
const guns = (sim: BattleSimulation) => sim.ships.filter(s => isSurfaceGun(s.classId));
const height = (sim: BattleSimulation, p: { x: number; y: number; z: number }) => distance(p, sim.surface!.centre) - sim.surface!.radiusKm;

describe('Luna as a battlefield', () => {
  it('has ground only where the view draws it, and draws it where the simulation has it', () => {
    expect(battleLocation(config())).toBe('luna_orbit');
    const { centre, radiusKm } = battleSurface(config())!;
    expect(LUNA_RADIUS).toBeCloseTo(radiusKm * 10);
    expect([LUNA_CENTRE.x, LUNA_CENTRE.y, LUNA_CENTRE.z]).toEqual([centre.x * 10, centre.y * 10, centre.z * 10]);
    expect(battleSurface(buildCustomBattle(orbitalDefence(1)))).toBeUndefined();
    // A named scenario keeps its own setting whatever is written in its state.
    expect(battleSurface({ ...config(), scenarioId: 'battle_of_earth' })).toBeUndefined();
  });

  it('keeps the modelled relief under the height at which hulls are stopped', () => {
    for (let x = -3000; x <= 3000; x += 37) for (let z = -3000; z <= 3000; z += 41)
      expect(lunarHeight(x, z)).toBeLessThan(TERRAIN_CLEARANCE_KM * 10);
  });

  it('stands every gun on the ground, clear of the others, on its own side of the battle', () => {
    const sim = new BattleSimulation(config());
    expect(guns(sim)).toHaveLength(4);
    for (const g of guns(sim)) {
      expect(height(sim, g.pos)).toBeCloseTo(TRUNNION_KM, 6);
      expect(g.pos.z).toBeLessThan(0);
      expect(g.heading.y).toBeGreaterThan(.5);
      for (const o of sim.ships) if (o !== g) expect(distance(g.pos, o.pos)).toBeGreaterThan(g.radiusKm + o.radiusKm);
    }
    for (const n of [1, 2, 3, 6, 7, 13]) {
      const sites = surfaceSites(n, v3(0, 0, 1), sim.surface!);
      sites.forEach((a, i) => sites.slice(i + 1).forEach(b => expect(distance(a, b)).toBeGreaterThan(SHIP_CLASSES.alliance_teraton_gun.lengthM.value / 1000)));
    }
  });

  it('keeps the fleet, and its line, in orbit: guns below do not pull it down', () => {
    const sim = new BattleSimulation(config());
    for (const s of sim.ships) if (!isSurfaceGun(s.classId)) expect(height(sim, s.pos)).toBeGreaterThan(15);
  });

  it('fights: the guns never move or aim into the ground, they hit from the surface, and no hull goes under it', () => {
    const sim = new BattleSimulation(config()), at = guns(sim).map(g => ({ ...g.pos }));
    while (sim.time < 60 && !sim.finished) {
      sim.step();
      if (sim.tick % 10) continue;
      for (const s of sim.ships) if (s.alive && s.maxSpeed > 0) expect(height(sim, s.pos)).toBeGreaterThan(TERRAIN_CLEARANCE_KM);
      for (const g of guns(sim)) expect(g.heading.y).toBeGreaterThan(.13);
    }
    guns(sim).forEach((g, i) => expect(g.pos).toEqual(at[i]));
    expect(guns(sim).filter(g => g.stats.shotsFired > 0).length).toBeGreaterThanOrEqual(3);
    expect(guns(sim).reduce((n, g) => n + g.stats.damageDealt, 0)).toBeGreaterThan(200_000);
  }, 30_000);

  it('repeats exactly for a seed', () => {
    const run = () => { const sim = new BattleSimulation(config(9)); while (sim.time < 20) sim.step(); return sim.ships.map(s => [s.id, s.pos, s.hull]); };
    expect(run()).toEqual(run());
  }, 30_000);

  it('lifts a point out of the ground straight up, and leaves everything else alone', () => {
    const surface = battleSurface(config())!, over = v3(30, 5, -10), under = v3(30, -60, -10);
    expect(clearOfGround(over, 1, surface)).toBe(over);
    const lifted = clearOfGround(under, 1, surface);
    expect(distance(lifted, surface.centre)).toBeCloseTo(surface.radiusKm + TERRAIN_CLEARANCE_KM + 1);
    expect(dot(normalize(sub(lifted, surface.centre)), normalize(sub(under, surface.centre)))).toBeCloseTo(1);
    expect(layAboveHorizon(normalize(v3(1, -1, 0))).y).toBeGreaterThan(0);
  });
});

describe('orbital grid fire control', () => {
  const post = (orbitalGrid: boolean) => new BattleSimulation(buildCustomBattle({ ...orbitalDefence(52), orbitalGrid })).ships.find(s => s.classId === 'alliance_defence_platform')!;
  it('sees and shoots further with the grid, and exactly as before without it', () => {
    const grid = post(true), line = post(false);
    expect(grid.sensorRange / line.sensorRange).toBeCloseTo(1.7);
    const gun = (s: typeof grid) => s.weapons.find(w => w.def.id === 'alliance_platform_cannon')!.def;
    expect(gun(grid).range / gun(line).range).toBeCloseTo(1.65);
    // The longer shot takes no longer to arrive.
    expect(gun(grid).range / gun(grid).projectileSpeed).toBeCloseTo(gun(line).range / gun(line).projectileSpeed);
    const mobile = (g: boolean) => new BattleSimulation(buildCustomBattle({ ...orbitalDefence(52), orbitalGrid: g })).ships.find(s => s.classId === 'alliance_dreadnought')!;
    expect(mobile(true).weapons.map(w => w.def.range)).toEqual(mobile(false).weapons.map(w => w.def.range));
  });

  it('spreads its stations into sectors, each with platforms round it, and links them all', () => {
    const sim = new BattleSimulation(buildCustomBattle(orbitalDefence(52)));
    const posts = sim.ships.filter(s => isFixedDefence(s.classId));
    const stations = posts.filter(s => s.classId === 'alliance_orbital_station');
    stations.forEach((a, i) => stations.slice(i + 1).forEach(b => expect(distance(a.pos, b.pos)).toBeGreaterThan(9)));
    for (const s of stations) expect(posts.filter(p => p !== s && distance(p.pos, s.pos) < 9).length).toBeGreaterThanOrEqual(8);
    const links = gridLinks(posts);
    for (const p of posts) expect(links.filter(l => l.a === p || l.b === p).length).toBeGreaterThanOrEqual(2);
    expect(links.every(l => l.a.side === l.b.side && l.a !== l.b)).toBe(true);
  });
});

it('keeps the lunar turntable aligned with the barrel between ticks on sloping ground', () => {
  const sim = new BattleSimulation(config()), gun = guns(sim)[0];
  gun.prevHeading = v3(0, .8, .6);
  gun.heading = v3(.6, .8, 0);
  const works = new SurfaceWorks();
  works.update([gun], LUNA_CENTRE, () => false, .5);
  const table = works.group.getObjectByName('turntable')!;
  const pivot = table.localToWorld(new Vector3(0, TRUNNION_KM * 10, 0));
  expect(pivot.distanceTo(new Vector3().copy(gun.pos).multiplyScalar(10))).toBeLessThan(1e-7);
  expect(table.getWorldDirection(new Vector3()).distanceTo(new Vector3(1, 0, 1).normalize())).toBeLessThan(1e-7);
  works.dispose();
});

it('does not put a later lunar battery across an occupied site', () => {
  const sim = new BattleSimulation(config()), group = guns(sim);
  const compact = { ...sim.surface!, corridor: false };
  seatSurfaceGuns(group.slice(0, 3), sim.fleets, 0, compact);
  const original = group.slice(0, 3).map(s => ({ ...s.pos }));
  seatSurfaceGuns(group, sim.fleets, 3, compact);
  expect(group.slice(0, 3).map(s => s.pos)).toEqual(original);
  for (const p of original) expect(distance(group[3].pos, p)).toBeGreaterThan(13);
});

it('places the two wings on opposite sides of the terminator and retains the compact option', () => {
  const spread = guns(new BattleSimulation(config())).map(g => g.pos.x);
  const compact = guns(new BattleSimulation(config(52, {lunaLayout:'compact'}))).map(g => g.pos.x);
  expect(spread.filter(x => x < 0)).toHaveLength(2);
  expect(spread.filter(x => x > 0)).toHaveLength(2);
  expect(Math.max(...spread) - Math.min(...spread)).toBeGreaterThan(3 * (Math.max(...compact) - Math.min(...compact)));
});

it('shares static geometry and keeps the number of draw objects per site bounded', () => {
  const sim = new BattleSimulation(config()), works = new SurfaceWorks();
  works.update(guns(sim), LUNA_CENTRE, () => false);
  const [first, second] = works.group.children;
  expect(first.children[0]).toHaveProperty('geometry');
  expect((first.children[0] as import('three').Mesh).geometry).toBe((second.children[0] as import('three').Mesh).geometry);
  let meshes = 0;
  first.traverse(o => { if (o.type === 'Mesh') meshes++; });
  expect(meshes).toBeLessThanOrEqual(14);
  works.dispose();
});

it('fires beyond the previous range at maximum builder distance and isolates AU payloads', () => {
  const setup = lunarDefence(52);
  const sim = new BattleSimulation(config(52, {startingDistanceKm:600, ftlApproach:'off', lunarNuclear:true,
    sideA:{...setup.sideA, counts:{alliance_teraton_gun:4}}, extraA:[],
    sideB:{...setup.sideB, counts:{reaper_capital:5}}}));
  const main = guns(sim)[0].weapons[0].def;
  const standard = guns(new BattleSimulation(config()))[0].weapons[0].def;
  expect(main.warhead).toBe('nuclear');
  expect(standard.warhead).toBeUndefined();
  expect(main.blast!.radius).toBeGreaterThan(standard.blast!.radius);
  expect(main.damage).toBeLessThan(standard.damage);
  let far = 0;
  while (!sim.finished && sim.time < 25) {
    sim.step();
    for (const p of sim.projectiles) if (p.weapon.id === main.id) {
      const target = sim.getShip(p.intendedTargetId)!;
      far = Math.max(far, distance(sim.getShip(p.shooterId)!.pos, target.pos));
    }
  }
  expect(far).toBeGreaterThan(120);
});
