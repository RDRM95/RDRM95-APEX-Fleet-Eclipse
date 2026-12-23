import { describe, expect, it } from 'vitest';
import { distance, v3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { movementGoal } from '@/simulation/ai';
import { BattleSimulation } from '@/simulation/battle';
import { assignSlots, slotToWorld, type SlotShip } from '@/simulation/formations';
import { SlotClearance } from '@/simulation/slotClearance';
import { SnapshotEncoder, SimMirror } from '@/simulation/snapshot';
import { FORMATION_LABELS, type FormationType } from '@/simulation/types';

const group = (count: number, role: SlotShip['role'], lengthKm: number): SlotShip[] =>
  Array.from({ length: count }, (_, i) => ({ id: role + i, role, lengthKm }));

describe('formation commands', () => {
  it('puts the pincer tips ahead on both sides and steps the echelon across three axes', () => {
    const ships = group(6, 'dreadnought', 1);
    const p = [...assignSlots(ships, 'pincer').values()].sort((a, b) => a.x - b.x);
    expect(p[0].z).toBeGreaterThan(p[2].z);
    expect(p.at(-1)!.z).toEqual(p[0].z);
    const steps = [...assignSlots(ships, 'echelon').values()].sort((a, b) => a.x - b.x);
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i].y).toBeGreaterThan(steps[i - 1].y);
      expect(steps[i].z).toBeLessThan(steps[i - 1].z);
    }
  });

  it('places the carrier inside a three-dimensional shell with the fighters forward', () => {
    const ships = [...group(2, 'dreadnought', 1), ...group(1, 'carrier', 1.2), ...group(8, 'cruiser', .5), ...group(8, 'fighter', .018)];
    const points = assignSlots(ships, 'carrier_shell');
    expect(points.get('carrier0')).toEqual(v3());
    const escorts = ships.filter(s => s.role === 'cruiser').map(s => points.get(s.id)!);
    for (const axis of ['x','y','z'] as const) {
      expect(escorts.some(p => p[axis] < 0)).toBe(true);
      expect(escorts.some(p => p[axis] > 0)).toBe(true);
    }
    expect(points.get('fighter0')!.z).toBeGreaterThan(Math.max(...escorts.map(s=>s.z)));
  });

  it('reserves a displaced position, including the minimum radius of a fighter', () => {
    const grid = new SlotClearance(10);
    grid.reserve(v3(), 10);
    const fighter = grid.place(v3(), .02);
    const next = grid.place(fighter, .02);
    expect(distance(fighter, v3())).toBeGreaterThanOrEqual(1.1 * 10.02);
    expect(distance(next, fighter)).toBeGreaterThanOrEqual(.044);
    expect(distance(next, v3())).toBeGreaterThanOrEqual(1.1 * 10.02);
  });

  it('keeps every compact roster clear across two fleets sharing an arrival point', () => {
    for (const formation of Object.keys(FORMATION_LABELS) as FormationType[]) {
      const wing = { name: 'Close', faction: 'alliance' as const, formation, spacing: 'close' as const,
        counts: { alliance_dreadnought: 8, alliance_cruiser: 12, alliance_frigate: 16, alliance_fighter: 24 } };
      const config = buildCustomBattle({ seed: 19, rulesId:'prime_apex', environment:'deep_space', startingDistanceKm: 120,
        sideA: wing, extraA: [wing], sideB: { name:'Test', faction:'reaper', formation:'strike_wedge', counts:{reaper_destroyer:1} } });
      config.fleets[2].position = { ...config.fleets[0].position };
      const sim = new BattleSimulation(config);
      let clearance = Infinity;
      for (const [i, a] of sim.ships.entries()) for (let j=0; j<i; j++) {
        const b = sim.ships[j];
        clearance = Math.min(clearance, distance(a.pos,b.pos) - 1.1 * (a.radiusKm+b.radiusKm));
      }
      expect(clearance, formation).toBeGreaterThanOrEqual(-1e-9);
    }
  });

  it('persists spacing through setup, live orders and the simulation mirror without teleporting ships', () => {
    const sim = new BattleSimulation(buildCustomBattle({ seed: 3, rulesId:'prime_apex', environment:'deep_space', startingDistanceKm: 120,
      sideA: { name:'Line', faction:'alliance', formation:'line_abreast', spacing:'wide',
        counts:{alliance_dreadnought: 3, alliance_fighter: 4, alliance_defence_platform: 1} },
      sideB: { name:'Targets', faction:'reaper', formation:'strike_wedge', counts:{reaper_destroyer:1} } }));
    const fleet = sim.fleets.get('custom-a')!;
    const mirror = new SimMirror(sim.config), encoder = new SnapshotEncoder(sim);
    mirror.apply(structuredClone(encoder.encode()));
    expect(fleet.orders.spacing).toBe('wide');
    const positions = sim.ships.map(s=>({...s.pos})), outer = sim.ships[1].slot.x;
    const post = sim.ships.find(s=>!s.maxSpeed)!;
    const slot = { ...post.slot };
    sim.issueOrders('custom-a',{ spacing:'close', order:'hold_formation' });
    expect(sim.ships[1].slot.x).toBeLessThan(outer);
    sim.issueOrders('custom-a',{formation:'echelon'});
    expect(post.slot).toEqual(slot);
    expect(sim.ships.map(s=>s.pos)).toEqual(positions);
    mirror.apply(structuredClone(encoder.encode()));
    expect(mirror.fleets.get('custom-a')!.orders).toMatchObject({ formation:'echelon', spacing:'close' });
    const fighter = sim.ships.find(s=>s.role==='fighter')!;
    fighter.targetId = sim.ships.find(s=>s.side==='B')!.id;
    expect(movementGoal(sim,fighter,fleet).position).toEqual(slotToWorld(fleet.anchor, fleet.heading, fighter.slot));
  });
});
