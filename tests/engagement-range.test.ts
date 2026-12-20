import { describe, expect, it } from 'vitest';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { BATTLESPACE_SCALE } from '@/simulation/constants';
import type { BattleConfig } from '@/simulation/types';
import { engagementMultiplier } from '@/simulation/engagementRange';
import { WEAPONS } from '@/data/weapons';
import { MoltenStreams } from '@/rendering/moltenStream';
import { Vector3 } from 'three';

function duel(engagementRange?: BattleConfig['engagementRange']) {
  return new BattleSimulation(buildCustomBattle({
    seed: 67, engagementRange, rulesId: 'canon_me3', environment: 'deep_space', startingDistanceKm: 105,
    sideA: { name: 'A', faction: 'alliance', counts: { alliance_dreadnought: 1 }, formation: 'line_abreast' },
    sideB: { name: 'B', faction: 'reaper', counts: { reaper_capital: 1 }, formation: 'line_abreast', oculus: 0 },
  }));
}

describe('main battery range', () => {
  it.each([['standard',1], ['extended',1.25], ['deep',1.5]] as const)('%s scales opposing main batteries once and leaves velocity intact', (mode, factor) => {
    const source = duel(), sim = duel(mode);
    expect(sim.config.engagementRange).toBe(mode);
    for (const [i, id] of ['alliance_dn_main', 'reaper_capital_beam'].entries()) {
      const gun = (b: BattleSimulation) => b.ships[i].weapons.find(w => w.def.id === id)!.def;
      expect(gun(sim).range).toBeCloseTo(gun(source).range * factor);
      expect(gun(sim).projectileSpeed).toBe(gun(source).projectileSpeed);
      expect(sim.ships[i].pos).toEqual(source.ships[i].pos);
    }
    expect(WEAPONS.alliance_dn_main.range).toBe(74);
    expect(source.ships[0].weapons.find(w => w.def.id === 'alliance_dn_main')!.def.range).toBeCloseTo(74 * BATTLESPACE_SCALE);
  });
  it('keeps escort and point-defence envelopes independent', () => {
    for (const def of Object.values(WEAPONS)) {
      expect(engagementMultiplier('deep', 'fighter', def)).toBe(1);
      if (['gardian', 'missile', 'disruptor_torpedo'].includes(def.kind))
        expect(engagementMultiplier('deep', 'dreadnought', def)).toBe(1);
    }
  });
});

it('submits 2048 detached and attached stream segments in one mesh with independent contact flags', () => {
  const batch = new MoltenStreams();
  const from = new Vector3(1,2,3), to = new Vector3(-4,0,5);
  batch.begin(2048, 5);
  for (let i = 0; i < 2048; i++) batch.add(from, to, .9, i % 2 === 0, i % 4 < 2);
  batch.end();
  const g = batch.mesh.geometry;
  expect(g.instanceCount).toBe(2048);
  expect(g.index!.count / 3).toBe(6);
  const flags = g.getAttribute('tipFlags');
  expect([0,1,2,3].map(i => flags.getW(i))).toEqual([1,3,0,2]);
  batch.begin(1,6);
  batch.add(from,from,1,false,false);
  batch.end();
  expect(batch.mesh.visible).toBe(false);
  batch.dispose();
});
