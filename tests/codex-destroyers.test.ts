import { describe, expect, it } from 'vitest';
import { SHIP_CLASSES } from '@/data/ships';
import { WEAPONS } from '@/data/weapons';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { CODEX_DESTROYER_TIMELINES, PRESETS, getPreset } from '@/timelines/presets';
import { CODEX_DESTROYER, applyRulesToShip, applyRulesToWeapon, codexDestroyers } from '@/timelines/rules';
import { exportRuleSet, importRuleSet } from '@/timelines/schema';

/**
 * The owner's canon reference (18 Dec 2026), Codex: "one cruiser or many fighters can kill one [destroyer] if they
 * reach range first"; the wiki's editors: a destroyer "destroys cruisers in seconds". Asked whether to rebalance:
 * "allow for both strict low and my aus , you decide best".
 */
const destroyer = SHIP_CLASSES.reaper_destroyer, beam = WEAPONS.reaper_destroyer_beam;
const duel = (rulesId: string, allies: Record<string, number>, seed: number) => {
  const sim = new BattleSimulation(buildCustomBattle({ seed, rulesId, environment: 'deep_space', startingDistanceKm: 80, maxDuration: 500,
    sideA: { faction: 'alliance', name: 'Allies', formation: 'line_abreast', counts: allies },
    sideB: { faction: 'reaper', name: 'Destroyer', formation: 'strike_wedge', counts: { reaper_destroyer: 1 } } }));
  while (!sim.result && sim.time < 505) sim.step();
  let reaperFirst = -1, firstLoss = -1;
  for (const e of sim.events) {
    const ship = 'shipId' in e ? sim.getShip((e as { shipId: string }).shipId) : undefined;
    if (e.type === 'weapon_fired' && reaperFirst < 0 && ship?.side === 'B') reaperFirst = e.t;
    if (e.type === 'ship_destroyed' && firstLoss < 0 && ship?.side === 'A' && ship.role !== 'fighter') firstLoss = e.t;
  }
  return { winner: sim.result?.winner, killSeconds: firstLoss >= 0 && reaperFirst >= 0 ? firstLoss - reaperFirst : undefined };
};

describe('the Codex\'s Reaper destroyer', () => {
  it('is Strict Lore\'s always, the humanity-side timelines\' by choice, and not the balanced canon rules\'', () => {
    expect(codexDestroyers(getPreset('strict_lore'))).toBe(true);
    expect(codexDestroyers(getPreset('canon_me3'))).toBe(false);
    for (const id of ['prime_apex', 'prepared_galaxy', 'humanity_ascendant', 'cerberus_ascendant', 'iron_dawn']) expect(codexDestroyers(getPreset(id)), id).toBe(true);
    for (const id of ['reaper_escalation', 'reaper_hardcore', 'multiverse_crossover']) expect(codexDestroyers(getPreset(id)), id).toBe(false);
    expect(CODEX_DESTROYER_TIMELINES.length).toBe(PRESETS.filter(p => p.special.codexDestroyers).length);
    // Strict Lore cannot be talked out of it.
    const strict = getPreset('strict_lore');
    strict.special.codexDestroyers = false;
    expect(codexDestroyers(strict)).toBe(true);
  });

  it('is the catalogue\'s destroyer made fragile and deadly, and nothing else is touched', () => {
    const canon = getPreset('canon_me3'), strict = getPreset('strict_lore');
    const tuned = applyRulesToShip(destroyer, canon), codex = applyRulesToShip(destroyer, strict);
    expect(tuned.barriers).toBe(destroyer.barriers.value);
    expect(codex.barriers).toBeCloseTo(destroyer.barriers.value * CODEX_DESTROYER.barriers, 6);
    expect(codex.hull).toBeCloseTo(destroyer.hull.value * CODEX_DESTROYER.hull, 6);
    expect(codex.armour).toBeCloseTo(destroyer.armour.value * CODEX_DESTROYER.armour, 6);
    expect(codex.barrierRegen).toBeCloseTo(destroyer.barrierRegen.value * CODEX_DESTROYER.barrierRegen, 6);
    expect(applyRulesToWeapon(beam, 'reaper', destroyer, strict, WEAPONS).damage).toBeCloseTo(beam.damage * CODEX_DESTROYER.beamDamage, 6);
    expect(applyRulesToWeapon(beam, 'reaper', destroyer, canon, WEAPONS).damage).toBe(beam.damage);
    // Its barriers are weaker than a capital ship's by far (Codex), and a capital ship is as it was.
    const capital = SHIP_CLASSES.reaper_capital;
    expect(applyRulesToShip(capital, strict)).toEqual(applyRulesToShip(capital, canon));
    expect(codex.barriers).toBeLessThan(capital.barriers.value / 20);
    const cb = WEAPONS[capital.hardpoints[0].weaponId];
    expect(applyRulesToWeapon(cb, 'reaper', capital, strict, WEAPONS).damage).toBe(cb.damage);
  });

  it('a timeline\'s choice survives export and import, and one that never made it comes back without it', () => {
    const chosen = importRuleSet(exportRuleSet(getPreset('prime_apex')));
    expect(chosen.rules?.special.codexDestroyers).toBe(true);
    const plain = importRuleSet(exportRuleSet(getPreset('canon_me3')));
    expect(plain.rules?.special.codexDestroyers).toBeUndefined();
  });

  it('under Strict Lore one cruiser can kill it, it kills a cruiser in seconds, and a carrier\'s fighters kill it', () => {
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
    const duels = seeds.map(seed => duel('strict_lore', { alliance_cruiser: 1 }, seed));
    const cruiserWins = duels.filter(d => d.winner === 'A').length;
    // Measured 3 of 8. Neither is a certainty: that is the Codex's "if they reach range first".
    expect(cruiserWins).toBeGreaterThanOrEqual(2);
    expect(cruiserWins).toBeLessThanOrEqual(6);
    // Measured 12 s from its first shot in every duel it won (72 to 124 s with the tuned destroyer).
    for (const d of duels) if (d.winner === 'B') expect(d.killSeconds!).toBeLessThan(40);
    // "Many fighters": a carrier's wing. Measured 4 of 4 (1 of 4 with the tuned destroyer).
    expect([1, 2, 3, 4].filter(seed => duel('strict_lore', { alliance_carrier: 1 }, seed).winner === 'A').length).toBeGreaterThanOrEqual(3);
    // It still kills frigates: three of them lose more often than not. Measured 2 wins of 8.
    expect(seeds.filter(seed => duel('strict_lore', { alliance_frigate: 3 }, seed).winner === 'A').length).toBeLessThanOrEqual(4);
  }, 240000);

  it('under the balanced canon rules the tuned destroyer is unchanged: one cruiser does not kill it', () => {
    expect([1, 2, 3, 4].filter(seed => duel('canon_me3', { alliance_cruiser: 1 }, seed).winner === 'A').length).toBe(0);
  }, 120000);
});
