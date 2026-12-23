import { describe, expect, it } from 'vitest';
import { add, cross, distance, dot, length, scale, sub, v3, type Vec3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { fighterController, movementGoal, resetApproach } from '@/simulation/ai';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { fighterRun, flightFor, transitSight, turnFighter } from '@/simulation/fighterFlight';
import { advanceMotion } from '@/simulation/motion';

function battle() {
  return new BattleSimulation(buildCustomBattle({
    seed: 3, rulesId: 'canon_me3', environment: 'deep_space', startingDistanceKm: 40,
    sideA: { faction: 'alliance', name: 'Wing', formation: 'fighter_screen',
      counts: { alliance_frigate: 2, alliance_carrier: 1, alliance_fighter: 8 } },
    sideB: { faction: 'reaper', name: 'Contact', formation: 'line_abreast',
      counts: { reaper_destroyer: 2, reaper_oculus: 8 }, oculus: 0 },
  }));
}

describe('AI fighter flight continuity', () => {
  it('builds angular velocity through an about-face and arrests it smoothly on a new bearing', () => {
    const ship = battle().ships.find(s => s.role === 'fighter')!;
    ship.heading = v3(0, 1, 0);
    const flight = flightFor(0);
    let rate = v3(), maxChange = 0, fastest = 0;
    for (let tick = 0; tick < 100; ++tick) {
      const before = ship.heading;
      const target = tick < 14 ? v3(0, -1, 0) : v3(1, 0, 0);
      turnFighter(ship, flight, add(ship.prevPos, target), ship.vel, 0, SIM_DT);
      const next = scale(cross(before, ship.heading), 1 / SIM_DT);
      maxChange = Math.max(maxChange, distance(next, rate));
      fastest = Math.max(fastest, length(next));
      rate = next;
    }
    expect(maxChange).toBeLessThan(.16 * ship.turnRate);
    expect(fastest).toBeGreaterThan(.85 * ship.turnRate);
    expect(fastest).toBeLessThanOrEqual(ship.turnRate);
    expect(ship.heading.x).toBeGreaterThan(.9999);
  });

  it('keeps the exit after a kill, without slewing the nose toward a new contact astern', () => {
    const sim = battle();
    const ship = sim.ships.find(s => s.role === 'fighter')!;
    const [first, next] = sim.ships.filter(s => s.classId === 'reaper_oculus');
    ship.vel = v3(0, 0, 1);
    first.pos = add(ship.pos, v3(0, 0, .1));
    next.pos = add(ship.pos, v3(0, 0, -12));
    const flight = fighterController(ship);
    fighterRun(ship, first, first.pos, .1, 10, flight);
    const pass = flight.pass;
    expect(pass?.exit).toBeDefined();
    first.alive = false;
    ship.targetId = next.id;
    sim.time = 10.1;
    const goal = movementGoal(sim, ship, sim.fleets.get(ship.fleetId)!);
    expect(flight.pass).toBe(pass);
    expect(dot(sub(goal.position, ship.pos), ship.vel)).toBeGreaterThan(0);
    expect(transitSight(ship, next.pos)).toBeUndefined();
    expect(goal.face).toBeUndefined();
  });

  it('lets collision avoidance override a bank immediately and drops pilot memory at handover', () => {
    const sim = battle();
    const ship = sim.ships.find(s => s.role === 'fighter')!;
    const fleet = sim.fleets.get(ship.fleetId)!;
    const pilot = fighterController(ship);
    ship.vel = v3();
    pilot.force = v3(ship.acceleration, 0, 0);
    pilot.turn = v3(0, 1, 0);
    const position = add(ship.pos, v3(-40, 0, 0));
    advanceMotion(ship, { position, speedFraction: 1 }, SIM_DT, pilot);
    const before = ship.vel;
    expect(before.x).toBeGreaterThan(0);
    advanceMotion(ship, { position, speedFraction: 1, avoidanceAcceleration: v3(-ship.acceleration, 0, 0) }, SIM_DT, pilot);
    expect(ship.vel.x).toBeLessThan(before.x);
    expect(distance(ship.vel, before)).toBeLessThanOrEqual(ship.acceleration * SIM_DT + 1e-9);
    resetApproach(sim.fleets, sim.ships, new Set());
    expect(pilot.turn).toBeDefined();
    resetApproach(sim.fleets, sim.ships, new Set([fleet]));
    expect(pilot.turn).toBeUndefined();
    pilot.force = pilot.turn = v3(1, 0, 0);
    ship.command = { kind: 'helm', heading: v3(0, 1, 0), throttle: .35 };
    expect(movementGoal(sim, ship, fleet).speedFraction).toBe(.35);
    expect(pilot.turn).toBeUndefined();
    expect(pilot.force).toBeUndefined();
  });

  it('lets the autonomous Oculus swivel to a contact astern without piloted bank lag', () => {
    const sim = battle();
    const drone = sim.ships.find(s => s.classId === 'reaper_oculus')!;
    const lead = add(drone.pos, scale(drone.heading, -10));
    expect(transitSight(drone, lead)).toEqual(lead);
    for (let tick = 0; tick < 20; ++tick) sim.step();
    expect(fighterController(drone).turn).toBeUndefined();
    expect(fighterController(drone).force).toBeUndefined();
  });

  it('limits changes in piloted turn rate and path acceleration in a live mixed battle', () => {
    const sim = battle();
    const prev = new Map<string, { rate: Vec3; path: Vec3; delta?: Vec3 }>();
    let samples = 0, turns = 0, sharp = 0, max = 0;
    while (!sim.finished && sim.time < 18) {
      sim.step();
      for (const s of sim.ships) {
        if (s.role !== 'fighter' || s.classId === 'reaper_oculus' || !s.alive || s.escaped) continue;
        const prior = prev.get(s.id);
        const rate = scale(cross(s.prevHeading, s.heading), 1 / (SIM_DT * s.turnRate));
        const path = sub(s.pos, s.prevPos);
        const delta = prior && sub(path, prior.path);
        prev.set(s.id, { rate, path, delta });
        if (!delta || !prior?.delta) continue;
        ++samples;
        if (length(rate) > .3) ++turns;
        max = Math.max(max, distance(rate, prior.rate));
        // Exceptional avoidance or an abrupt reduction of the sprint limit
        // can require a sharper correction than an ordinary bank.
        if (distance(delta, prior.delta) > s.acceleration * SIM_DT ** 2 * .4) ++sharp;
      }
    }
    expect(samples).toBeGreaterThan(1000);
    expect(turns).toBeGreaterThan(100);
    expect(max).toBeLessThan(.17);
    expect(sharp / samples).toBeLessThan(.02);
  });
});
