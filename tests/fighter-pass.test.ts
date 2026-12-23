import { describe, expect, it } from 'vitest';
import { distance, dot, length, normalize, v3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { chooseTarget, movementGoal } from '@/simulation/ai';
import { BattleSimulation } from '@/simulation/battle';

const exercise = (opponents: Record<string, number>) => {
  const sim = new BattleSimulation(buildCustomBattle({
    seed: 3, rulesId: 'canon_me3', environment: 'deep_space', startingDistanceKm: 30,
    sideA: { faction: 'alliance', name: 'Screen', formation: 'fighter_screen', counts: { alliance_frigate: 1, alliance_fighter: 8 } },
    sideB: { faction: 'reaper', name: 'Contact', formation: 'line_abreast', counts: opponents, oculus: 0 },
  }));
  // Observe the same pilots for the entire exercise, with the normal thrust,
  // turn, shot, avoidance and formation logic but no deaths.
  for (const ship of sim.ships) {
    ship.hull = ship.maxHull = 1e12;
    if (ship.side === 'A' && ship.role === 'fighter') continue;
    for (const w of ship.weapons) w.def = { ...w.def, damage: 0, range: ship.role === 'frigate' ? 0 : w.def.range };
  }
  return sim;
};

describe('fighter fly-throughs', () => {
  it('covers the screen before the capital, respects manual control and releases a spent strike wing', () => {
    const sim = exercise({ reaper_capital: 1, reaper_destroyer: 1, reaper_oculus: 1 });
    const ship = sim.ships.find(s => s.classId === 'alliance_fighter')!;
    const fleet = sim.fleets.get(ship.fleetId)!;
    const [capital, escort, small] = ['reaper_capital', 'reaper_destroyer', 'reaper_oculus'].map(id => sim.ships.find(s => s.classId === id)!);
    fleet.focusTargetId = capital.id;
    for (const target of [small, escort, capital]) target.pos = v3(ship.pos.x, ship.pos.y, ship.pos.z + 3);
    expect(chooseTarget(sim, ship, fleet)).toBe(small.id);
    small.escaped = true;
    expect(chooseTarget(sim, ship, fleet)).toBe(escort.id);
    escort.escaped = true;
    expect(chooseTarget(sim, ship, fleet)).toBe(capital.id);
    ship.targetId = capital.id;
    for (const mount of ship.weapons) if (mount.def.antiCapital) mount.ammo = 0;
    expect(chooseTarget(sim, ship, fleet)).toBeUndefined();
    ship.forcedTargetId = capital.id;
    expect(chooseTarget(sim, ship, fleet)).toBe(capital.id);
    ship.command = { kind: 'helm', heading: v3(0, 1, 0), throttle: .2 };
    expect(movementGoal(sim, ship, fleet).speedFraction).toBe(.2);
  });

  it('crosses a capital at speed, banks in three dimensions and exits after releasing six torpedoes', () => {
    const sim = exercise({ reaper_capital: 1 });
    const target = sim.ships.find(s => s.classId === 'reaper_capital')!;
    const wing = sim.ships.filter(s => s.classId === 'alliance_fighter');
    let close = 0, slow = 0, speed = 0, aligned = 0, inside = 0;
    const data = wing.map(() => ({ near: false, left: false, min: Infinity, max: -Infinity }));
    while (sim.time < 145) {
      sim.step();
      wing.forEach((s, i) => {
        const d = distance(s.pos, target.pos);
        const pilot = data[i];
        if (d < 2.8) pilot.near = true;
        if (pilot.near && d > 4.4) pilot.left = true;
        if (d > 4.4) return;
        if (d < target.radiusKm) inside++;
        pilot.min = Math.min(pilot.min, s.pos.y - target.pos.y);
        pilot.max = Math.max(pilot.max, s.pos.y - target.pos.y);
        const fraction = length(s.vel) / s.maxSpeed;
        speed += fraction;
        aligned += dot(normalize(s.vel), s.heading);
        if (fraction < .24) slow++;
        close++;
      });
    }
    expect(sim.events.filter(e => e.type === 'weapon_fired' && e.weaponId === 'fighter_torpedo')).toHaveLength(6 * wing.length);
    expect(data.filter(d => d.left && d.max - d.min > 1).length).toBeGreaterThanOrEqual(6);
    expect(close).toBeGreaterThan(1000);
    expect(inside).toBe(0);
    expect(speed / close).toBeGreaterThan(.55);
    expect(slow / close).toBeLessThan(.05);
    expect(aligned / close).toBeGreaterThan(.86);
    expect(wing.every(s => s.targetId !== target.id)).toBe(true);
  });

  it('engages live opposing fighters while retaining forward flight through the merge', () => {
    const sim = exercise({ reaper_destroyer: 1, reaper_oculus: 8 });
    let close = 0, moving = 0;
    while (sim.time < 30) {
      sim.step();
      for (const s of sim.ships) {
        if (s.role !== 'fighter' || !s.targetId) continue;
        const t = sim.getShip(s.targetId);
        if (t?.role !== 'fighter' || distance(s.pos, t.pos) > 3) continue;
        close++;
        if (length(s.vel) > s.maxSpeed * .35) moving++;
      }
    }
    for (const side of ['A', 'B']) expect(sim.events.some(e => e.type === 'weapon_fired' &&
      sim.getShip(e.shipId)?.side === side && sim.getShip(e.shipId)?.role === 'fighter' && sim.getShip(e.targetId)?.role === 'fighter')).toBe(true);
    expect(close).toBeGreaterThan(200);
    expect(moving / close).toBeGreaterThan(.85);
  });
});
