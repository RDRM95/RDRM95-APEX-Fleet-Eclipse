import { describe, expect, it } from 'vitest';
import { v3, dot, sub } from '@/core/vec3';
import { buildCustomBattle, buildScenario } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { chooseTarget, fleetDecision, movementGoal, shipDecision, shipEngagementRange } from '@/simulation/ai';
import { slotToWorld } from '@/simulation/formations';
import { CONVOY_GAP, convoyLine } from '@/simulation/reaperDoctrine';

function engagement(rulesId = 'canon_me3') {
  const sim = new BattleSimulation(buildCustomBattle({
    rulesId, seed: 490, environment: 'deep_space', startingDistanceKm: 25, maxDuration: 120,
    sideA: { faction: 'alliance', name: 'Defenders', formation: 'line_abreast',
      counts: { alliance_dreadnought: 1, alliance_cruiser: 1, alliance_frigate: 1, alliance_fighter: 1 } },
    sideB: { faction: 'reaper', name: 'Harvest', formation: 'strike_wedge',
      counts: { reaper_capital: 1, reaper_destroyer: 1, reaper_oculus: 1, reaper_processor: 1, reaper_transport: 1 } },
  }));
  for (const ship of sim.ships) ship.pos = v3(0, 0, ship.side === 'A' ? 1 : 0);
  const of = (id: string) => sim.ships.find(s => s.classId === id)!;
  const capital = of('reaper_capital'), escort = of('reaper_destroyer'), eye = of('reaper_oculus');
  const line = of('alliance_dreadnought'), cruiser = of('alliance_cruiser'), frigate = of('alliance_frigate');
  const fleet = sim.fleets.get(capital.fleetId)!;
  fleet.focusTargetId = line.id;
  return { sim, of, fleet, line, cruiser, frigate, capital, escort, eye };
}

describe('canon Reaper harvest roles', () => {
  for (const rules of ['canon_me3', 'strict_lore']) {
    it(rules + ' splits capital, escort and interception duties despite a shared fleet focus', () => {
      const { sim, fleet, line, capital, escort, eye, cruiser, frigate, of } = engagement(rules);
      expect(chooseTarget(sim, capital, fleet)).toBe(line.id);
      expect(chooseTarget(sim, escort, fleet)).toBe(cruiser.id);
      expect(chooseTarget(sim, eye, fleet)).toBe(of('alliance_fighter').id);
      frigate.targetId = capital.id;
      expect(chooseTarget(sim, escort, fleet)).toBe(frigate.id);
      capital.alive = false;
      expect(chooseTarget(sim, escort, fleet)).toBe(cruiser.id);
    });
  }
  it('takes reachable ships before distant preferences and respects fleet and individual orders', () => {
    const { sim, fleet, line, capital, escort, cruiser, frigate } = engagement();
    line.pos.z = shipEngagementRange(capital) * 1.5;
    expect(chooseTarget(sim, capital, fleet)).toBe(cruiser.id);
    line.pos.z = 1;
    sim.issueOrders(fleet.spec.id, { priority: 'capitals' });
    expect(chooseTarget(sim, escort, fleet)).toBe(line.id);
    sim.issueOrders(fleet.spec.id, { order: 'attack_target', targetId: frigate.id });
    expect(chooseTarget(sim, capital, fleet)).toBe(frigate.id);
    sim.orderShipsAttack([capital.id], cruiser.id);
    expect(chooseTarget(sim, capital, fleet)).toBe(cruiser.id);
  });
  it('keeps auxiliaries behind the line, preserving their slots and any steering override', () => {
    const { sim, fleet, of } = engagement();
    for (const id of ['reaper_transport', 'reaper_processor']) {
      const ship = of(id);
      shipDecision(sim, ship, fleet);
      expect(ship.targetId).toBeUndefined();
      const goal = movementGoal(sim, ship, fleet);
      const slot = slotToWorld(fleet.anchor, fleet.heading, ship.slot);
      expect(dot(sub(slot, goal.position), fleet.heading)).toBeCloseTo(CONVOY_GAP);
      ship.command = { kind: 'move', position: v3(1, 2, 3) };
      expect(movementGoal(sim, ship, fleet).position).toEqual(ship.command.position);
    }
  });
  it('a convoy tracks the escort line and stops advancing when the last escort is gone', () => {
    const { sim, fleet, capital, escort } = engagement();
    fleet.anchor = v3(3, 2, 0);
    fleet.heading = v3(0, 0, -1);
    capital.pos.z = -8;
    escort.pos.z = -12;
    expect(convoyLine(sim, fleet)).toEqual(v3(3, 2, -10));
    escort.escaped = true;
    capital.alive = false;
    expect(convoyLine(sim, fleet)).toBeUndefined();
  });
  it('advances a separate convoy already at its rear station with the escorts', () => {
    const sim = new BattleSimulation(buildScenario('reaper_harvest_convoy', 'canon_me3', 2));
    const fleet = [...sim.fleets.values()].find(f => f.spec.name === 'Harvest convoy')!;
    for (const hull of sim.ships) {
      if (hull.fleetId === fleet.spec.id) hull.pos = movementGoal(sim, hull, fleet).position;
      else if (hull.faction === 'reaper') hull.pos = slotToWorld(fleet.anchor, fleet.heading, v3(0, 0, 12));
    }
    const start = { ...fleet.anchor };
    fleetDecision(sim, fleet, 0.05);
    expect(dot(sub(fleet.anchor, start), fleet.heading)).toBeGreaterThan(0);
    expect(fleet.advanceSpeed).toBeGreaterThan(0);
  });
  it('keeps the AU target choices', () => {
    const { sim, fleet, line, escort, of } = engagement('prime_apex');
    expect(chooseTarget(sim, escort, fleet)).toBe(line.id);
    expect(chooseTarget(sim, of('reaper_transport'), fleet)).toBeDefined();
  });
});
