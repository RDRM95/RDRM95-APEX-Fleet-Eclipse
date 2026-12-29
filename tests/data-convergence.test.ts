import { describe, expect, it } from 'vitest';
import { createCampaign } from '@/campaign/engine';
import { CONVERGENCE_SHIPS, CONVERGENCE_WEAPONS } from '@/data/convergence';
import { FACTIONS } from '@/data/factions';
import { SHIP_CLASSES } from '@/data/ships';
import { CONVERGENCE_FACTION_IDS, isCrossoverFaction, MASS_EFFECT_FACTION_IDS } from '@/data/types';
import { WEAPONS } from '@/data/weapons';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { ShipNameGenerator } from '@/simulation/shipNames';
import { getPreset } from '@/timelines/presets';
import { isShipAllowedInRules } from '@/timelines/lore';
import { convergencePreset, FACTION_DEFAULTS } from '@/ui/screens/custom';
import { deploymentSummary, type FleetSetup } from '@/ui/screens/fleetSize';

const setup: FleetSetup = {
  seed: 42, rulesId: 'strict_lore', environment: 'deep_space', location: 'dark_space',
  theatreLayout: 'three_dimensional', startingDistanceKm: 100, rosterMode: 'mass_effect',
  sideA: { name: 'Survey', formation: 'line_abreast', faction: 'alliance', counts: { alliance_cruiser: 1 } },
  sideB: { name: 'Patrol', formation: 'strike_wedge', faction: 'reaper', counts: { reaper_capital: 1 }, oculus: 16 },
  reinforcementFaction: 'reaper', reinforcementTime: 40, reinforcementCounts: { reaper_destroyer: 17 },
};

describe('Convergence AU fleet builder', () => {
  it('adds four playable fleets with original AU estimates and independent doctrines', () => {
    const dimensions = {
      galactic_empire: [1850, 710, 320], super_earth: [930, 380, 185],
      starfleet: [760, 435, 192], sangheili: [1830, 720, 280],
    };
    const roster = Object.values(CONVERGENCE_SHIPS);
    expect(roster).toHaveLength(12);
    expect(new Set(CONVERGENCE_FACTION_IDS.map(id => FACTIONS[id].doctrine.decisionInterval)).size).toBe(4);
    const used = new Set<string>();
    for (const id of CONVERGENCE_FACTION_IDS) {
      expect(isCrossoverFaction(id)).toBe(true);
      expect(FACTIONS[id].sandboxOnly).toBe(true);
      const classes = roster.filter(c => c.faction === id);
      expect(classes.map(c => c.role)).toEqual(['dreadnought', 'cruiser', 'frigate']);
      expect(classes.map(c => c.lengthM.value)).toEqual(dimensions[id]);
      for (const c of classes) {
        expect(SHIP_CLASSES[c.id]).toBe(c);
        expect(c.designProvenance.provenance).toBe('AU_MODIFIED');
        expect(c.lengthM.note).toContain('Convergence simulation estimate');
        expect(isShipAllowedInRules(c, getPreset('strict_lore'))).toBe(false);
        expect(isShipAllowedInRules(c, getPreset('multiverse_crossover'))).toBe(true);
        for (const h of c.hardpoints) {
          expect(WEAPONS[h.weaponId].provenance.provenance).toBe('AU_MODIFIED');
          expect(Math.hypot(...h.offset)).toBeLessThan(c.lengthM.value / 2);
          used.add(h.weaponId);
        }
      }
    }
    for (const id of Object.keys(CONVERGENCE_WEAPONS)) expect(used.has(id)).toBe(true);
    const campaign = createCampaign({ seed: 42, rules: getPreset('prime_apex'), worldState: {} });
    expect(Object.keys(campaign.factions).sort()).toEqual([...MASS_EFFECT_FACTION_IDS].sort());
  });

  it('loads the four fleets together, clears old waves and preserves the player’s map and seed', () => {
    const practice = convergencePreset(setup);
    expect(practice).toMatchObject({ seed: 42, location: 'dark_space', rosterMode: 'multiverse', rulesId: 'multiverse_crossover' });
    expect(deploymentSummary(practice)).toEqual({ starting: 78, total: 78, later: 0, classes: 14 });
    const sim = new BattleSimulation(buildCustomBattle(practice));
    const allies = sim.ships.filter(s => s.side === 'A');
    expect(allies).toHaveLength(50);
    expect(new Set(allies.map(s => s.faction))).toEqual(new Set(CONVERGENCE_FACTION_IDS));
    expect(new Set(allies.map(s => s.classId)).size).toBe(12);
    expect(new Set(allies.map(s => s.name)).size).toBe(50);
    sim.step();
    expect(sim.ships).toHaveLength(78);
    practice.sideA.counts.empire_meridian = 99;
    expect(FACTION_DEFAULTS.galactic_empire.counts.empire_meridian).toBe(1);
    expect(setup.reinforcementTime).toBe(40);
  });

  it.each(CONVERGENCE_FACTION_IDS)('deploys %s individually and excludes it from canon battles', faction => {
    const practice = convergencePreset(setup, faction);
    expect(practice.extraA).toEqual([]);
    for (const rulesId of ['strict_lore', 'canon_me3']) {
      expect(() => buildCustomBattle({ ...practice, rulesId })).toThrow(/Crossover fleets/);
    }
    const sim = new BattleSimulation(buildCustomBattle({ ...practice, startingDistanceKm: 18 }));
    expect(sim.ships.filter(s => s.side === 'A').every(s => s.faction === faction)).toBe(true);
    for (let i = 0; i < 300 && !sim.finished; i++) sim.step();
    const active = sim.ships.filter(s => s.side === 'A' && s.stats.damageDealt > 0);
    expect(new Set(active.map(s => s.classId))).toEqual(new Set(Object.keys(FACTION_DEFAULTS[faction].counts)));
  });

  it('generates distinct, repeatable names for large mixed fleets', () => {
    const sample = () => {
      const names = new ShipNameGenerator();
      return CONVERGENCE_FACTION_IDS.flatMap(faction =>
        Array.from({ length: 512 }, () => names.assign({ faction, role: 'cruiser' })));
    };
    const result = sample();
    expect(new Set(result).size).toBe(2048);
    expect(result).toEqual(sample());
    expect(result.every(name => !/\d/.test(name))).toBe(true);
  });
});
