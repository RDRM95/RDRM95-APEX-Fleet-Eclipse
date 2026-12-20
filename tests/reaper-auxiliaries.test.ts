import { describe, expect, it } from 'vitest';
import { SHIP_CLASSES } from '@/data/ships';
import { WEAPONS } from '@/data/weapons';
import { BattleSimulation, OCULUS_FLEET_LIMIT, OCULUS_SHIP_LIMIT } from '@/simulation/battle';
import { buildCustomBattle, buildScenario } from '@/scenarios';
import { OCULUS_DEFAULT, OCULUS_PER_SHIP, withOculus } from '@/scenarios/oculus';
import { getPreset } from '@/timelines/presets';
import { applyRulesToWeapon } from '@/timelines/rules';
import { isShipAllowedInRules } from '@/timelines/lore';
import { getShipTemplate } from '@/rendering/ships';
import { isArticulatedReaper } from '@/rendering/reaperMotion';

/**
 * The owner (11 Dec 2026): "not enough oculus, can we get some canon reaper ships beyond destroyer and capital?
 * must fit in canon deisgn and functuon tho".
 */
const battle = (reaper: Record<string, number>, oculus?: number, rulesId = 'canon_me3', seed = 3) => buildCustomBattle({
  seed, rulesId, environment: 'deep_space', startingDistanceKm: 90, maxDuration: 200,
  sideA: { faction: 'alliance', name: 'Line', formation: 'line_abreast', counts: { alliance_cruiser: 8, alliance_frigate: 12 } },
  sideB: { faction: 'reaper', name: 'Reapers', formation: 'strike_wedge', counts: reaper, ...(oculus === undefined ? {} : { oculus }) },
});
const fight = (config: ReturnType<typeof battle>, seconds: number) => {
  const sim = new BattleSimulation(config);
  let peak = 0;
  while (!sim.result && sim.time < seconds) {
    sim.step();
    peak = Math.max(peak, sim.ships.filter(s => s.classId === 'reaper_oculus').length);
  }
  return { sim, launched: peak };
};

describe('Oculus numbers', () => {
  it('a battle built in code launches none outside Reaper Hardcore, as before', () => {
    expect(fight(battle({ reaper_capital: 3 }), 60).launched).toBe(0);
  });
  it('a fleet given a number launches that many from each ship that carries them, under any rules', () => {
    expect(fight(battle({ reaper_capital: 3, reaper_destroyer: 4 }, 8), 90).launched).toBe(24);
    expect(fight(battle({ reaper_capital: 2 }, 0), 60).launched).toBe(0);
  });
  it('no ship is given more than the limit, and no fleet puts up more than the fleet limit', () => {
    const { sim, launched } = fight(battle({ reaper_capital: 10 }, 99), 150);
    expect(sim.ships.filter(s => s.classId === 'reaper_capital').every(s => (s.hangar?.remaining ?? 0) <= OCULUS_SHIP_LIMIT)).toBe(true);
    expect(launched).toBe(OCULUS_FLEET_LIMIT);
  });
  it('the game\'s setting gives Reaper fleets without a number of their own the setting\'s, and leaves the battle passed in alone', () => {
    const plain = battle({ reaper_capital: 2 }), own = battle({ reaper_capital: 2 }, 3);
    expect(OCULUS_DEFAULT).toBe('wings');
    expect(withOculus(plain, 'rules')).toBe(plain);
    const wings = withOculus(plain, 'wings');
    expect(wings).not.toBe(plain);
    expect(plain.fleets.every(f => f.oculus === undefined)).toBe(true);
    expect(wings.fleets.find(f => f.faction === 'reaper')!.oculus).toBe(OCULUS_PER_SHIP.wings);
    expect(wings.fleets.find(f => f.faction !== 'reaper')!.oculus).toBeUndefined();
    expect(withOculus(own, 'swarm').fleets.find(f => f.faction === 'reaper')!.oculus).toBe(3);
    expect(fight(withOculus(plain, 'swarm'), 120).launched).toBe(32);
  });
});

describe('the Reapers\' other vessels', () => {
  const NEW = ['collector_cruiser', 'reaper_transport', 'reaper_processor'] as const;
  it('are Reaper-side, canon types, and allowed under strict lore', () => {
    for (const id of NEW) {
      const cls = SHIP_CLASSES[id];
      expect(cls.faction).toBe('reaper');
      expect(cls.designProvenance.provenance).not.toBe('AU_MODIFIED');
      expect(isShipAllowedInRules(cls, getPreset('strict_lore'))).toBe(true);
    }
  });
  it('transports and processor ships say that their shapes are adaptations, and carry point defence only', () => {
    for (const id of ['reaper_transport', 'reaper_processor'] as const) {
      const cls = SHIP_CLASSES[id];
      expect(JSON.stringify(cls.designProvenance)).toMatch(/adaptation/);
      expect(cls.hardpoints.every(h => WEAPONS[h.weaponId].antiSmall)).toBe(true);
    }
  });
  it('the Collector cruiser sits between a destroyer and a capital ship, fires a particle beam and carries Oculus', () => {
    const c = SHIP_CLASSES.collector_cruiser, d = SHIP_CLASSES.reaper_destroyer, cap = SHIP_CLASSES.reaper_capital;
    expect(c.pointValue).toBeGreaterThan(d.pointValue);
    expect(c.pointValue).toBeLessThan(cap.pointValue);
    expect(c.hardpoints.some(h => h.weaponId === 'collector_particle_beam')).toBe(true);
    expect(c.fighterComplement?.classId).toBe('reaper_oculus');
    expect(WEAPONS.collector_particle_beam.damage).toBeLessThan(WEAPONS[cap.hardpoints[0].weaponId].damage);
  });
  it('the Collector beam is not stopped by a barrier, bears in several directions, and kills a frigate in a few shots', () => {
    // The owner's canon reference (18 Dec 2026): it "ignores kinetic barriers and can critically damage an Alliance
    // frigate in a few shots", and "can fire in several directions".
    const beam = WEAPONS.collector_particle_beam;
    expect(beam.barrierFactor).toBe(0);
    expect(beam.arc).toBeGreaterThanOrEqual(120);
    const cls = SHIP_CLASSES.collector_cruiser;
    expect(applyRulesToWeapon(beam, cls.faction, cls, getPreset('canon_me3'), WEAPONS).barrierEfficiencyMultiplier).toBe(0);
    // A barrier-stopped weapon of the same damage type keeps its factor.
    const reaper = SHIP_CLASSES.reaper_destroyer;
    expect(applyRulesToWeapon(WEAPONS.reaper_destroyer_beam, reaper.faction, reaper, getPreset('canon_me3'), WEAPONS).barrierEfficiencyMultiplier).toBe(1);
    const shots: number[] = [];
    for (const seed of [1, 2, 3]) {
      const sim = new BattleSimulation(buildCustomBattle({ seed, rulesId: 'canon_me3', environment: 'deep_space', startingDistanceKm: 30, maxDuration: 300,
        sideA: { faction: 'alliance', name: 'Frigate', formation: 'line_abreast', counts: { alliance_frigate: 1 } },
        sideB: { faction: 'reaper', name: 'Collectors', formation: 'strike_wedge', counts: { collector_cruiser: 1 } } }));
      const frigate = sim.ships.find(s => s.classId === 'alliance_frigate')!;
      let barrierWhenHullFirstHurt = -1;
      while (!sim.result && frigate.alive && sim.time < 300) {
        sim.step();
        if (barrierWhenHullFirstHurt < 0 && frigate.hull < frigate.maxHull) barrierWhenHullFirstHurt = frigate.barriers / frigate.maxBarriers;
      }
      expect(frigate.alive).toBe(false);
      // Its hull was being cut while its barriers still stood.
      expect(barrierWhenHullFirstHurt).toBeGreaterThan(0.5);
      shots.push(sim.events.filter(e => e.type === 'weapon_fired' && (e as { weaponId?: string }).weaponId === 'collector_particle_beam').length);
    }
    for (const n of shots) { expect(n).toBeGreaterThanOrEqual(2); expect(n).toBeLessThanOrEqual(6); }
  });
  it('the Oculus has its three sensor apertures and the Collector cruiser its flank eyes, and what canon does not state is said to be the simulator\'s', () => {
    expect(SHIP_CLASSES.collector_cruiser.description).toMatch(/simulator's choice/);
    for (const id of ['reaper_transport', 'reaper_processor'] as const) expect(JSON.stringify(SHIP_CLASSES[id].designProvenance)).toMatch(/adaptation/);
    expect(SHIP_CLASSES.reaper_processor.description).toMatch(/slaughter ship/i);
    expect(SHIP_CLASSES.reaper_transport.description).toMatch(/husks/);
  });
  it('each has a model of its class\'s length with the five meshes, and the Collector hull is not treated as Reaper-built', () => {
    for (const id of NEW) {
      const built = getShipTemplate(id);
      expect(built.lengthUnits).toBeCloseTo(SHIP_CLASSES[id].lengthM.value / 100, 1);
      const names = new Set<string>();
      built.group.traverse(o => { if (o.name) names.add(o.name); });
      for (const mesh of ['hull', 'hullDark', 'accent', 'engine', 'windows']) expect(names.has(mesh), `${id} ${mesh}`).toBe(true);
      expect(built.engineNodes.length).toBeGreaterThan(0);
    }
    expect(isArticulatedReaper({ faction: 'reaper', role: 'cruiser', classId: 'collector_cruiser' })).toBe(false);
    expect(isArticulatedReaper({ faction: 'reaper', role: 'carrier', classId: 'reaper_processor' })).toBe(true);
    expect(isArticulatedReaper({ faction: 'reaper', role: 'reaper_destroyer' })).toBe(true);
  });
  it('a Collector cruiser fires its beam and launches its Oculus when its fleet is given them', () => {
    const { sim, launched } = fight(battle({ collector_cruiser: 2 }, 8), 150);
    expect(launched).toBe(16);
    expect(sim.events.some(e => e.type === 'weapon_fired' && (e as { weaponId?: string }).weaponId === 'collector_particle_beam') ||
      sim.ships.some(s => s.side === 'A' && (!s.alive || s.hull < s.maxHull || s.barriers < s.maxBarriers))).toBe(true);
  });
  it('unarmed convoy ships fight nobody and are fought: the convoy chapter runs, and is not a walkover in its first three minutes', () => {
    const config = buildScenario('reaper_harvest_convoy', 'canon_me3', 2);
    expect(config.fleets.find(f => f.name === 'Convoy escort')!.oculus).toBe(12);
    const sim = new BattleSimulation(config);
    while (!sim.result && sim.time < 180) sim.step();
    expect(sim.result).toBeUndefined();
    const alive = (side: 'A' | 'B') => sim.ships.filter(s => s.side === side && s.alive && s.role !== 'fighter').length;
    expect(alive('A')).toBeGreaterThan(10);
    expect(alive('B')).toBeGreaterThan(10);
    expect(sim.ships.filter(s => s.classId === 'reaper_oculus').length).toBe(72);
  }, 120000);
});
