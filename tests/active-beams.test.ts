import { describe, expect, it } from 'vitest';
import { ActiveBeamIndex } from '@/rendering/battleView';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { SimMirror, SnapshotEncoder } from '@/simulation/snapshot';

function battle() {
  const sim = new BattleSimulation(buildCustomBattle({
    seed: 42, rulesId: 'strict_lore', environment: 'deep_space', startingDistanceKm: 24, maxDuration: 60,
    sideA: { faction: 'alliance', name: 'A', formation: 'line_abreast', counts: { alliance_cruiser: 1 } },
    sideB: { faction: 'reaper', name: 'B', formation: 'strike_wedge', counts: { reaper_destroyer: 3 } },
  }));
  for (const ship of sim.ships) for (const w of ship.weapons) {
    if (w.def.kind !== 'reaper_beam') continue;
    w.beamRemaining = 1;
    w.beamStart = { ...ship.pos };
    w.beamEnd = { ...sim.ships[0].pos };
  }
  return sim;
}

describe('active beam index', () => {
  it('skips repeated mount scans, preserves source order and expires beams on the next tick', () => {
    const sim = battle(), index = new ActiveBeamIndex();
    const [a, b, c] = sim.ships.filter(s => s.role === 'reaper_destroyer');
    const weapons = a.weapons;
    let scans = 0;
    Object.defineProperty(a, 'weapons', { get: () => { scans++; return weapons; } });
    const expected = [a, b, c].flatMap(s => s.weapons.filter(w => w.beamRemaining > 0));
    scans = 0;
    for (let frame = 0; frame < 6; frame++) index.refresh(sim.ships, sim.tick);
    expect(scans).toBe(1);
    expect(index.mounts).toEqual(expected);
    expect(index.firstReaper).toBe(a);
    a.alive = false;
    for (const w of b.weapons) w.beamEnd = undefined;
    for (const w of c.weapons) w.beamRemaining = 0;
    index.refresh(sim.ships, sim.tick + 1);
    expect(index.mounts).toHaveLength(0);
    expect(index.ships).toHaveLength(0);
    expect(index.firstReaper).toBe(b);
  });

  it('retains live references across same-tick command snapshots and clears them on rebind', () => {
    const sim = battle(), index = new ActiveBeamIndex();
    const encoder = new SnapshotEncoder(sim), mirror = new SimMirror(sim.config);
    mirror.apply(structuredClone(encoder.encode()));
    index.refresh(mirror.ships, mirror.tick);
    const first = index.ships[0], mount = index.mounts[0];
    sim.orderShips([first.id], { kind: 'hold' });
    mirror.apply(structuredClone(encoder.encode()));
    index.refresh(mirror.ships, mirror.tick);
    expect(index.ships[0]).toBe(first);
    expect(first.command?.kind).toBe('hold');
    expect(index.mounts[0]).toBe(mount);
    expect(first.weapons).toContain(mount);
    index.clear();
    expect(index.firstReaper).toBeUndefined();
    expect(index.mounts).toHaveLength(0);
    index.refresh(sim.ships, sim.tick);
    expect(index.ships[0]).not.toBe(first);
    expect(index.mounts[0]).not.toBe(mount);
  });
});
