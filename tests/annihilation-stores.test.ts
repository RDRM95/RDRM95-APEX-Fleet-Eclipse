import { describe, expect, it } from 'vitest';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { carriesCapitalRounds } from '@/simulation/fireControl';
import { resolveQuickBattle } from '@/simulation/quickBattle';
import { deploymentAmmo } from '@/simulation/reaperHardcore';
import { SimWorkerCore, transferables } from '@/simulation/simWorkerCore';
import { SimMirror, SnapshotEncoder } from '@/simulation/snapshot';
import { exportRuleSet, importRuleSet } from '@/timelines/schema';
import { flightReadout } from '@/ui/screens/cockpitGlass';

const encounter = (rulesId = 'reaper_hardcore') => buildCustomBattle({
  seed: 3, rulesId, environment: 'deep_space', startingDistanceKm: 110, maxDuration: 130,
  sideA: { faction: 'alliance', name: 'A', formation: 'line_abreast',
    counts: { alliance_valkyrie: 1, alliance_frigate: 1, alliance_carrier: 1 } },
  // Processors have only point defence, so the encounter outlasts the old inventory.
  sideB: { faction: 'reaper', name: 'B', formation: 'line_abreast', counts: { reaper_processor: 16 } },
});

describe('Annihilation supplies', () => {
  it('preserves the rule in a saved duplicate and keeps standard targeting and cooldowns', () => {
    const config = encounter();
    const saved = importRuleSet(exportRuleSet({ ...config.rules, id: 'custom_test', category: 'custom' }));
    expect(saved.rules?.special.reaperHardcore).toBe(true);
    const sim = new BattleSimulation({ ...config, rules: saved.rules! });
    const valkyrie = sim.ships.find(s => s.classId === 'alliance_valkyrie')!;
    const nova = valkyrie.weapons.find(w => w.def.id === 'valkyrie_nova')!;
    expect(nova.ammo).toBeUndefined();
    expect(nova.def.magazine).toBe(8);
    expect(nova.cooldown).toBeGreaterThan(0);
    expect(carriesCapitalRounds(valkyrie)).toBe(true);
    expect(flightReadout(sim.ships.find(s => s.role === 'frigate')!).stores?.unlimited).toBe(true);
  });

  it('matches the worker through a full battle past ordinary stock limits', () => {
    const config = encounter();
    const sim = new BattleSimulation(config);
    const mirror = new SimMirror(config);
    mirror.apply(structuredClone(new SnapshotEncoder(sim).encode()));
    const worker = new SimWorkerCore();
    worker.handle({ type: 'start', config: structuredClone(config) });
    sim.run();
    const reply = worker.handle({ type: 'advance', ticks: sim.tick })!;
    mirror.apply(structuredClone(reply, { transfer: transferables(reply) }).snapshot);
    expect(mirror.result).toEqual(sim.result);
    expect(mirror.events.some(e => e.type === 'ammunition_depleted')).toBe(false);
    expect(mirror.events.filter(e => e.type === 'weapon_fired' && e.weaponId === 'nuclear_battery').length).toBeGreaterThan(24);
    expect(mirror.ships.some(s => s.carrierId)).toBe(true);
    for (const ship of mirror.ships) for (const w of ship.weapons) {
      if (w.def.magazine !== undefined) expect(w.ammo).toBeUndefined();
    }
  });

  it('preserves finite campaign results and accounts for supplies in quick estimates', () => {
    const config = encounter();
    const campaign = { ...config, scenarioId: 'campaign' };
    const sim = new BattleSimulation(campaign);
    sim.run();
    expect(sim.events.filter(e => e.type === 'weapon_fired' && e.weaponId === 'nuclear_battery')).toHaveLength(24);
    expect(sim.events.some(e => e.type === 'ammunition_depleted')).toBe(true);
    expect(resolveQuickBattle(config).power.A).toBeGreaterThan(resolveQuickBattle(campaign).power.A);
  });

  it('keeps finite inventories on other timelines, in persistent theatres and for story items', () => {
    const config = encounter();
    for (const battle of [encounter('canon_me3'), encounter('prime_apex'), encounter('reaper_escalation'),
      { ...config, scenarioId: 'apex-earth' }, { ...config, openEnded: true }]) {
      const sim = new BattleSimulation(battle);
      const nova = sim.ships.flatMap(s => s.weapons).find(w => w.def.id === 'valkyrie_nova')!;
      expect(nova.ammo).toBe(8);
    }
    expect(deploymentAmmo(config, { id: 'klendagon_rift', magazine: 3 })).toBe(3);
    expect(deploymentAmmo(config, { id: 'single_use', magazine: 1 })).toBe(1);
  });
});
