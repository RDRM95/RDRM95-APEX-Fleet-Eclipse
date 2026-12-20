import { expect, it } from 'vitest';
import { buildCustomBattle } from '@/scenarios';
import { movementGoal, wingLeader, wingStation, WING_SPACING } from '@/simulation/ai';
import { BattleSimulation } from '@/simulation/battle';

function situation() {
  const sim = new BattleSimulation(buildCustomBattle({
    rulesId: 'prime_apex', seed: 42, environment: 'deep_space', startingDistanceKm: 24,
    sideA: { faction: 'alliance', name: 'Alliance', formation: 'line_abreast', counts: { alliance_fighter: 4 } },
    sideB: { faction: 'reaper', name: 'Reapers', formation: 'strike_wedge', counts: { reaper_destroyer: 1 } },
  }));
  return { sim, pilots: sim.ships.filter(s => s.role === 'fighter'), target: sim.ships.find(s => s.side === 'B')! };
}

it('looks up wing members in order even when a pilot is replaced, lost or rearming within a tick', () => {
  const { sim, pilots } = situation();
  const [first, second, third, fourth] = pilots;
  const byId = new Map(pilots.map(p => [p.id, p]));
  const reads: string[] = [];
  sim.getShip = id => { reads.push(id); return byId.get(id); };
  expect(wingLeader(sim, fourth)).toBe(first);
  const replacement = { ...first, pos: { x: 7, y: 8, z: 9 }, heading: { x: 0, y: 0, z: 1 } };
  byId.set(first.id, replacement);
  expect(wingLeader(sim, replacement)).toBe(replacement);
  expect(wingStation(sim, second)).toEqual({
    leader: replacement,
    station: { x: 7 + WING_SPACING, y: 8, z: 9 - WING_SPACING * 0.8 },
  });
  replacement.rearming = true;
  second.escaped = true;
  third.alive = false;
  reads.length = 0;
  expect(wingLeader(sim, fourth)).toBe(fourth);
  expect(reads).toEqual(pilots.map(p => p.id));
  byId.delete(fourth.id);
  expect(wingLeader(sim, fourth)).toBeUndefined();
  replacement.rearming = false;
  expect(wingLeader(sim, fourth)).toBe(replacement);
});

it('recomputes a fighter attack waypoint immediately on expenditure, reload and refit', () => {
  const { sim, pilots: [ship], target } = situation();
  const fleet = sim.fleets.get(ship.fleetId)!;
  ship.targetId = target.id;
  ship.pos = { x: 0, y: 0, z: 0 };
  ship.heading = { x: 0, y: 0, z: 1 };
  ship.slot = { x: 5, y: 0, z: 0 };
  target.pos = { x: 0, y: 0, z: 100 };
  target.vel = { x: 0, y: 0, z: 0 };
  const torpedo = ship.weapons.find(w => w.def.kind === 'disruptor_torpedo')!;
  const goal = () => movementGoal(sim, ship, fleet).position.x;
  torpedo.ammo = 1;
  expect(goal()).toBe(torpedo.def.range * 0.16);
  torpedo.ammo = 0;
  expect(goal()).toBe(ship.weapons[0].def.range * 0.16);
  torpedo.ammo = 1;
  torpedo.def = { ...torpedo.def, range: 12 };
  expect(goal()).toBe(12 * 0.16);
});
