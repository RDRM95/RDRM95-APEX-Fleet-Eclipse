import { describe, expect, it } from 'vitest';
import { add, distance, length, v3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { fighterController, movementGoal, wingLeader, wingStation } from '@/simulation/ai';
import { BattleSimulation } from '@/simulation/battle';
import { SimMirror, SnapshotEncoder } from '@/simulation/snapshot';

function exercise(counts: Record<string, number>, capital = false) {
  const battle = new BattleSimulation(buildCustomBattle({
    seed: 83, rulesId: 'canon_me3', environment: 'deep_space', startingDistanceKm: 40,
    sideA: { faction: 'alliance', name: 'Alliance', formation: 'fighter_screen', counts },
    sideB: capital ?
      { faction: 'reaper', name: 'Capital', formation: 'line_abreast', counts: { reaper_capital: 1 }, oculus: 0 } :
      { faction: 'geth', name: 'Geth', formation: 'fighter_screen', counts: { geth_frigate: 1, geth_fighter: 16 } },
  }));
  for (const ship of battle.ships) {
    ship.maxHull = ship.hull = 1e12;
    for (const mount of ship.weapons) mount.def = { ...mount.def, damage: 0 };
  }
  return battle;
}

describe('squadron assignment and flight', () => {
  it('preserves deck-specific flights and callsigns across interleaved launches and worker transfers', () => {
    const sim = exercise({ alliance_carrier: 2, alliance_fighter: 2 }, true);
    const worker = new SnapshotEncoder(sim);
    const client = new SimMirror(sim.config);
    while (sim.time < 8) {
      sim.step();
      if (sim.tick % 5 === 0) client.apply(structuredClone(worker.encode()));
    }
    const pilots = sim.ships.filter(ship => ship.carrierId);
    expect(pilots).toHaveLength(48);
    expect(new Set(pilots.map(s => s.squadron!.id)).size).toBe(12);
    for (const pilot of pilots) {
      const squad = pilot.squadron!;
      expect(squad.chain).toHaveLength(squad.seat);
      expect(squad.chain.every(id => sim.getShip(id)?.carrierId === pilot.carrierId)).toBe(true);
      expect(client.getShip(pilot.id)?.squadron).toEqual(squad);
      expect(pilot.weapons.find(w => w.def.id === 'fighter_torpedo')?.def.magazine).toBe(6);
    }
    const first = pilots[0], third = pilots.find(p => p.squadron?.id === first.id && p.squadron.seat === 3)!;
    first.rearming = true;
    expect(wingLeader(sim, third)?.squadron?.seat).toBe(2);
    first.rearming = false;
    expect(wingLeader(sim, third)).toBe(first);
  });

  it('separates pairs on fighter contacts while the Geth maintain a common approach and lattice', () => {
    const sim = exercise({ alliance_frigate: 1, alliance_fighter: 16 });
    const a = sim.ships.filter(s => s.classId === 'alliance_fighter');
    const g = sim.ships.filter(s => s.classId === 'geth_fighter');
    expect(new Set(a.map(s => s.squadron?.shape)).size).toBe(3);
    expect(new Set(g.map(s => s.squadron?.shape))).toEqual(new Set(['Lattice']));
    expect(new Set(g.map(s => fighterController(s).vertical)).size).toBe(1);
    expect(new Set(a.map(s => fighterController(s).ingressY)).size).toBe(4);
    g[0].pos = add(a[0].pos, v3(0, 0, 1));
    a[0].targetId = g[0].id;
    g[0].targetId = a[0].id;
    expect(wingStation(sim, a[3])?.leader).toBe(a[2]);
    expect(wingStation(sim, g[3])?.leader).toBe(g[0]);
    a[0].targetId = sim.ships.find(s => s.classId === 'geth_frigate')!.id;
    expect(wingStation(sim, a[3])?.leader).toBe(a[0]);
  });

  it('keeps flying with an empty sky, and respects an all-stop order', () => {
    const sim = exercise({ alliance_frigate: 1, alliance_interceptor: 4 }, true);
    const pilots = sim.ships.filter(s => s.classId === 'alliance_interceptor');
    let flying = 0, samples = 0;
    while (sim.time < 24 && !sim.finished) {
      sim.step();
      if (sim.time < 7) continue;
      for (const pilot of pilots) {
        ++samples;
        if (length(pilot.vel) > .35 * pilot.maxSpeed) ++flying;
      }
    }
    expect(samples).toBeGreaterThan(500);
    expect(flying / samples).toBeGreaterThan(.95);
    const pilot = pilots[0];
    pilot.command = { kind: 'helm', throttle: 0, heading: pilot.heading };
    pilot.vel = v3();
    expect(distance(movementGoal(sim, pilot, sim.fleets.get(pilot.fleetId)!).position, pilot.pos)).toBe(0);
  });

  it('returns after clearing a capital on an empty rack and spends real time at the bay', () => {
    const sim = exercise({ alliance_carrier: 1 }, true);
    while (sim.time < 3) sim.step();
    const pilot = sim.ships.find(s => s.classId === 'alliance_fighter')!;
    pilot.weapons.find(w => w.def.id === 'fighter_torpedo')!.ammo = 1;
    let spent = 0, turned = 0, reloaded = 0;
    while (sim.time < 90 && !sim.finished && !reloaded) {
      sim.step();
      if (!spent && pilot.stationTimer !== undefined) spent = sim.time;
      if (!turned && pilot.rearming) turned = sim.time;
      if (turned && !pilot.rearming) reloaded = sim.time;
    }
    expect(spent).toBeGreaterThan(0);
    expect(turned - spent).toBeCloseTo(5, 0);
    expect(reloaded - turned).toBeGreaterThanOrEqual(11.9);
    expect(pilot.weapons.find(w => w.def.id === 'fighter_torpedo')!.ammo).toBe(6);
  });
});
