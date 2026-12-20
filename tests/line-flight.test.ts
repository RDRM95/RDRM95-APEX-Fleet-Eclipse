import { describe, expect, it } from 'vitest';
import { cross, distance, dot, length, normalize, sub, v3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { movementGoal, shipEngagementRange } from '@/simulation/ai';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { crossScreen, trimHeavyCourse } from '@/simulation/lineFlight';
import { advanceMotion } from '@/simulation/motion';

function drill(classId = 'alliance_frigate') {
  const sim = new BattleSimulation(buildCustomBattle({
    seed: 42, rulesId: 'prime_apex', environment: 'deep_space', startingDistanceKm: 55, maxDuration: 300,
    sideA: { faction: 'alliance', name: 'Line', formation: 'line_abreast', counts: { [classId]: 4 } },
    sideB: { faction: 'reaper', name: 'Contact', formation: 'line_abreast', counts: { reaper_capital: 1 }, oculus: 0 },
  }));
  // Keep aiming, steering and separation live through the whole exercise.
  for (const ship of sim.ships) for (const mount of ship.weapons) mount.def = { ...mount.def, damage: 0 };
  sim.issueOrders('custom-b', { order: 'hold_formation' });
  return sim;
}

describe('line hulls under way', () => {
  it('keeps the wolfpack crossing its assigned flanks after the initial approach', () => {
    const sim = drill();
    const frigates = sim.ships.filter(s => s.side === 'A');
    const target = sim.ships.find(s => s.side === 'B')!;
    const rows = frigates.map(() => ({ shots: 0, samples: 0, crossing: 0, minY: Infinity, maxY: -Infinity, inside: 0 }));
    let clearance = Infinity;
    while (sim.time < 160 && !sim.finished) {
      sim.step();
      frigates.forEach((ship, i) => {
        const row = rows[i];
        if (sim.time < 100) { row.shots = ship.stats.shotsFired; return; }
        row.samples++;
        row.crossing += length(cross(normalize(sub(target.pos, ship.pos)), ship.vel)) / ship.maxSpeed;
        row.minY = Math.min(row.minY, ship.pos.y);
        row.maxY = Math.max(row.maxY, ship.pos.y);
        if (distance(ship.pos, target.pos) < shipEngagementRange(ship)) row.inside++;
        for (let j = 0; j < i; j++) clearance = Math.min(clearance,
          distance(ship.pos, frigates[j].pos) - ship.radiusKm - frigates[j].radiusKm);
      });
    }
    expect(clearance).toBeGreaterThan(0);
    rows.forEach((row, i) => {
      expect(row.samples).toBeGreaterThan(1150);
      expect(row.crossing / row.samples).toBeGreaterThan(.35);
      expect(row.maxY - row.minY).toBeGreaterThan(1);
      expect(row.inside / row.samples).toBeGreaterThan(.95);
      expect(frigates[i].stats.shotsFired - row.shots).toBeGreaterThan(30);
    });
  }, 60_000);

  it('adds depth after a hit while keeping the same radius and yielding to manual orders', () => {
    const sim = drill();
    const ship = sim.ships.find(s => s.side === 'A')!;
    const target = sim.ships.find(s => s.side === 'B')!;
    ship.pos = v3(0, 0, 4);
    target.pos = v3();
    const bearing = { swing: Math.PI / 2, right: .6, up: .8 };
    const leg = { target: target.id, side: 1 };
    const station = crossScreen(ship, target, ship.pos, bearing, leg, 4, 6, 10);
    ship.lastHitAt = 10;
    const jink = crossScreen(ship, target, ship.pos, bearing, leg, 4, 6, 10);
    expect(distance(station, jink)).toBeGreaterThan(.3);
    expect(distance(station, target.pos)).toBeCloseTo(4);
    expect(distance(jink, target.pos)).toBeCloseTo(4);
    ship.targetId = target.id;
    ship.command = { kind: 'helm', heading: v3(1, 0, 0), throttle: .35 };
    expect(movementGoal(sim, ship, sim.fleets.get(ship.fleetId)!).speedFraction).toBe(.35);
  });

  it('eases a dreadnought into a new lateral station and retains its forward acceleration', () => {
    const ship = drill('alliance_dreadnought').ships.find(s => s.side === 'A')!;
    ship.heading = v3(0, 0, 1);
    ship.pos = v3();
    ship.vel = v3();
    const station = v3(3, 0, 0);
    const full = { ...ship };
    advanceMotion(full, { position: station, speedFraction: 1 }, SIM_DT);
    advanceMotion(ship, { position: trimHeavyCourse(ship, station), speedFraction: 1 }, SIM_DT);
    expect(ship.vel.x / full.vel.x).toBeCloseTo(.42, 4);
    expect(dot(ship.vel, ship.heading)).toBeCloseTo(0);
    for (let i = 0; i < 1200; i++)
      advanceMotion(ship, { position: trimHeavyCourse(ship, station), speedFraction: 1 }, SIM_DT);
    expect(distance(ship.pos, station)).toBeLessThan(.01);
    ship.pos = v3();
    ship.vel = v3();
    const ahead = v3(0, 0, 3);
    expect(trimHeavyCourse(ship, ahead)).toEqual(ahead);
  });
});
