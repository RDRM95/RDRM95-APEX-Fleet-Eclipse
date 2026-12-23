import { describe, expect, it } from 'vitest';
import { add, distance, dot, length, scale, v3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { movementGoal, shipEngagementRange } from '@/simulation/ai';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { combatStride } from '@/simulation/lineFlight';
import { advanceMotion } from '@/simulation/motion';
import { SeparationField } from '@/simulation/separation';

function testLine(rulesId = 'prime_apex') {
  return new BattleSimulation(buildCustomBattle({
    seed: 19, rulesId, environment: 'deep_space', startingDistanceKm: 80,
    sideA: { faction: 'alliance', name: 'Line', formation: 'line_abreast', counts: { alliance_cruiser: 2 } },
    sideB: { faction: 'reaper', name: 'Contact', formation: 'strike_wedge', counts: { reaper_destroyer: 1 } },
  }));
}

describe('combat speed and passing room', () => {
  it('maintains the forward drive, trims transverse and reverse thrust, and never deletes momentum', () => {
    const [ship] = testLine().ships;
    ship.pos = v3();
    ship.heading = v3(0, 0, 1);
    const ahead = v3(0, 0, 20);
    expect(combatStride(ship, ahead)).toBe(ahead);
    const side = combatStride(ship, v3(12, 0, 0));
    const astern = combatStride(ship, v3(0, 0, -12));
    const coast = ship.maxSpeed ** 2 / ship.acceleration;
    expect(length(astern)).toBeLessThan(.3 * coast);
    expect(length(side)).toBeGreaterThan(.4 * coast);
    expect(length(side)).toBeLessThan(.7 * coast);
    ship.vel = scale(ship.heading, ship.maxSpeed);
    const before = ship.vel;
    advanceMotion(ship, { position: astern, speedFraction: 1 }, SIM_DT);
    expect(dot(ship.vel, before)).toBeGreaterThan(0);
    expect(distance(ship.vel, before)).toBeLessThanOrEqual(ship.acceleration * SIM_DT + 1e-9);
  });

  it('makes space alongside an ally without a second scan, without touching enemy clearance or urgent avoidance', () => {
    const [a, b] = testLine().ships;
    a.pos = v3();
    b.pos = v3((a.radiusKm + b.radiusKm) * 2.8, 0, 0);
    a.vel = b.vel = scale(a.heading, .8 * a.maxSpeed);
    const field = new SeparationField([a, b]);
    expect(field.acceleration(a)).toEqual(v3());
    const checks = field.pairChecks;
    const pressure = field.acceleration(a, true);
    expect(field.pairChecks).toBe(2 * checks);
    expect(pressure.x).toBeLessThan(0);
    expect(length(pressure)).toBeLessThan(a.acceleration);
    expect(field.acceleration(b, true).x).toBeGreaterThan(0);
    b.side = 'B';
    field.refresh([a, b]);
    expect(field.acceleration(a, true)).toEqual(field.acceleration(a));
    b.side = 'A';
    b.pos.x = a.radiusKm + b.radiusKm;
    field.refresh([a, b]);
    expect(field.acceleration(a, true)).toEqual(field.acceleration(a));
  });

  it('preserves the approach, manual orders and calibrated rulesets', () => {
    const sim = testLine(), [ship, , target] = sim.ships;
    const fleet = sim.fleets.get(ship.fleetId)!;
    fleet.opened = true;
    ship.targetId = target.id;
    target.pos = add(ship.pos, scale(ship.heading, 2 * shipEngagementRange(ship)));
    const course = () => movementGoal(sim, ship, fleet);
    expect(course().openLanes).toBeFalsy();
    target.pos = add(ship.pos, scale(ship.heading, .65 * shipEngagementRange(ship)));
    expect(course().openLanes).toBe(true);
    expect(distance(course().position, ship.pos)).toBeGreaterThan(0);
    ship.command = { kind: 'helm', heading: ship.heading, throttle: .32 };
    expect(course().speedFraction).toBe(.32);
    expect(course().openLanes).toBeFalsy();
    ship.command = undefined;
    sim.issueOrders(ship.fleetId, { order: 'hold_formation' });
    expect(course().openLanes).toBeFalsy();
    for (const id of ['strict_lore', 'reaper_hardcore']) {
      const battle = testLine(id);
      const [own, , foe] = battle.ships;
      const group = battle.fleets.get(own.fleetId)!;
      group.opened = true;
      own.targetId = foe.id;
      foe.pos = add(own.pos, scale(own.heading, .6 * shipEngagementRange(own)));
      expect(movementGoal(battle, own, group).openLanes).toBeFalsy();
    }
  });
});
