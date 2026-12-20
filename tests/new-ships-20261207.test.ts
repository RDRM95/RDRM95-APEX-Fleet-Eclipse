import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { hullSection } from './helpers/hullSection';
import { SHIP_CLASSES, SHIP_CLASS_LIST } from '@/data/ships';
import { WEAPONS } from '@/data/weapons';
import { buildFighter } from '@/rendering/ships/fighterKit';
import { ALLIANCE_FIGHTER } from '@/rendering/ships/alliance';
import { GETH_FIGHTER } from '@/rendering/ships/geth';
import { getShipTemplate, hasModel } from '@/rendering/ships';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { MULTIVERSE_CROSSOVER, STRICT_LORE } from '@/timelines/presets';
import { isShipAllowedInRules } from '@/timelines/lore';

/**
 * Owner's request, 7 Dec 2026: "add more ships ... special au ships ... fighters should be correct to mass effect
 * style, although i do love the fighter jet look, maybe mass effect them up a bit".
 *
 * Four classes: the Agincourt rail ship (tested with its gun in artemis-rail.test.ts), a turian assault carrier,
 * a Cerberus stealth raider, and the frigate the asari did not have. And the fighters' Mass Effect fittings.
 */
const bounds = (id: string): { size: THREE.Vector3; box: THREE.Box3 } => {
  const box = new THREE.Box3().setFromObject(getShipTemplate(id).group);
  return { box, size: box.getSize(new THREE.Vector3()) };
};
const meshes = (id: string): string[] => (getShipTemplate(id).group.children.filter((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh[]).map((m) => m.name).sort();

describe('the new classes', () => {
  const added = ['alliance_agincourt', 'turian_praetor', 'cerberus_phantom', 'asari_frigate'];

  it('each has a class, a model of its own length, weapons that exist and a description', () => {
    for (const id of added) {
      const c = SHIP_CLASSES[id];
      expect(c, id).toBeDefined();
      expect(hasModel(id), id).toBe(true);
      expect(c.description.length, id).toBeGreaterThan(40);
      for (const h of c.hardpoints) expect(WEAPONS[h.weaponId], `${id} ${h.weaponId}`).toBeDefined();
      // The model is as long as the class says (a hundred metres to the unit), and has the five meshes every hull has.
      expect(bounds(id).size.z, id).toBeCloseTo(c.lengthM.value / 100, 1);
      expect(meshes(id), id).toEqual(expect.arrayContaining(['accent', 'engine', 'hull', 'hullDark', 'windows']));
      expect(getShipTemplate(id).engineNodes.length, id).toBeGreaterThan(0);
    }
  });

  it('the three AU ships are AU and kept out of strict lore; the asari frigate is a canon kind of ship', () => {
    for (const id of ['alliance_agincourt', 'turian_praetor', 'cerberus_phantom']) {
      expect(SHIP_CLASSES[id].designProvenance.provenance, id).toBe('AU_MODIFIED');
      expect(isShipAllowedInRules(SHIP_CLASSES[id], STRICT_LORE), id).toBe(false);
      expect(isShipAllowedInRules(SHIP_CLASSES[id], MULTIVERSE_CROSSOVER), id).toBe(true);
    }
    expect(SHIP_CLASSES.asari_frigate.designProvenance.provenance).toBe('CANON_INFERRED');
    expect(isShipAllowedInRules(SHIP_CLASSES.asari_frigate, STRICT_LORE)).toBe(true);
  });

  it('the asari have a frigate: the smallest and fastest of their warships, better shielded than armoured', () => {
    const frigate = SHIP_CLASSES.asari_frigate, cruiser = SHIP_CLASSES.asari_cruiser;
    expect(SHIP_CLASS_LIST.filter((c) => c.faction === 'asari' && c.role === 'frigate').map((c) => c.id)).toEqual(['asari_frigate']);
    expect(frigate.lengthM.value).toBeLessThan(cruiser.lengthM.value);
    expect(frigate.maxSpeed.value).toBeGreaterThan(cruiser.maxSpeed.value);
    expect(frigate.barriers.value).toBeGreaterThan(frigate.hull.value);
    // It is of the asari line: a lens of a hull, broader than it is deep.
    const { size } = bounds('asari_frigate');
    expect(size.x).toBeGreaterThan(size.y * 0.9);
  });

  it('the Praetor is a carrier that stands in the line: twice an Alliance carrier’s wing, a dreadnought’s protection, flight decks either side', () => {
    const praetor = SHIP_CLASSES.turian_praetor, carrier = SHIP_CLASSES.alliance_carrier, line = SHIP_CLASSES.turian_dreadnought;
    expect(praetor.role).toBe('carrier');
    expect(praetor.fighterComplement).toEqual({ classId: 'turian_fighter', count: carrier.fighterComplement!.count * 2 });
    expect(praetor.hull.value).toBeGreaterThan(line.hull.value);
    expect(praetor.armour.value).toBeGreaterThan(line.armour.value);
    // Broader for its length than the dreadnought of its line: the flight decks stand out from the beam.
    const own = getShipTemplate('turian_praetor'), dn = getShipTemplate('turian_dreadnought');
    // The dreadnought now carries swept shoulder plates. Cut the actual
    // forward decks ahead of their roots and check both sides separately.
    for (const station of [0.12, 0.15]) {
      const carrier = hullSection(own, station, 'hull');
      const lineShip = hullSection(dn, station, 'hull');
      for (const side of ['port', 'starboard'] as const) {
        expect(carrier[side]).toBeGreaterThan(0.10);
        expect(carrier[side]).toBeGreaterThan(2 * lineShip[side]);
      }
    }
    // The two launch mouths are outboard of the central beam.
    const openings = new THREE.Box3().setFromObject(own.group.getObjectByName('windows')!);
    expect(openings.max.z).toBeGreaterThan(0.17 * own.lengthUnits);
    expect(openings.min.x).toBeLessThan(-0.11 * own.lengthUnits);
    expect(openings.max.x).toBeGreaterThan(0.11 * own.lengthUnits);
  });

  it('the Phantom is hard to hit and hits hard for its size: the strongest countermeasures of any, three times a frigate’s tubes, a frigate’s hull', () => {
    const phantom = SHIP_CLASSES.cerberus_phantom, frigate = SHIP_CLASSES.cerberus_frigate;
    for (const c of SHIP_CLASS_LIST) if (c.id !== phantom.id) expect(phantom.ecm, c.id).toBeGreaterThan(c.ecm);
    const tubes = (c: typeof phantom): number => c.hardpoints.filter((h) => h.weaponId === 'disruptor_torpedo').reduce((n, h) => n + h.count, 0);
    expect(tubes(phantom)).toBe(tubes(frigate) * 3);
    expect(phantom.hull.value).toBeLessThan(SHIP_CLASSES.cerberus_cruiser.hull.value / 2);
    // A flat wedge: far broader than it is deep, in its own dark plating.
    const { size } = bounds('cerberus_phantom');
    expect(size.x / size.y).toBeGreaterThan(3);
    const hull = getShipTemplate('cerberus_phantom').group.getObjectByName('hull') as THREE.Mesh;
    const colour = (hull.material as THREE.MeshStandardMaterial).color, pale = (getShipTemplate('cerberus_frigate').group.getObjectByName('hull') as THREE.Mesh).material as THREE.MeshStandardMaterial;
    expect(colour.r + colour.g + colour.b).toBeLessThan((pale.color.r + pale.color.g + pale.color.b) / 4);
  });

  it('the Agincourt is mostly gun: its rails stand out ahead of the hull for a third of its length', () => {
    const t = getShipTemplate('alliance_agincourt'), L = t.lengthUnits;
    // The foremost fifth of the ship is rail and nothing else: nothing wider than a twentieth of the length.
    let ahead = 0, widest = 0;
    t.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const p = m.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) if (p.getZ(i) > L * 0.3) { ahead++; widest = Math.max(widest, Math.abs(p.getX(i))); }
    });
    expect(ahead).toBeGreaterThan(200);
    expect(widest).toBeLessThan(L * 0.05);
  });

  it('each fights: a battle with all four in it runs to an end, the same every time', () => {
    const run = (): string => {
      const sim = new BattleSimulation(buildCustomBattle({ seed: 3, rulesId: 'multiverse_crossover', environment: 'deep_space', startingDistanceKm: 50, maxDuration: 200,
        sideA: { faction: 'alliance', name: 'A', formation: 'line_abreast', counts: { alliance_agincourt: 1, alliance_cruiser: 2 } },
        sideB: { faction: 'cerberus', name: 'B', formation: 'line_abreast', counts: { cerberus_phantom: 3, cerberus_cruiser: 2 } } } as never));
      while (!sim.finished && sim.time < 200) sim.step();
      return sim.ships.map((s) => `${s.classId}:${s.alive ? s.hull.toFixed(1) : 'x'}`).join(' ');
    };
    const first = run();
    expect(first).toContain('cerberus_phantom');
    expect(run()).toBe(first);
    const carriers = new BattleSimulation(buildCustomBattle({ seed: 3, rulesId: 'multiverse_crossover', environment: 'deep_space', startingDistanceKm: 50, maxDuration: 120,
      sideA: { faction: 'turian', name: 'A', formation: 'line_abreast', counts: { turian_praetor: 1 } },
      sideB: { faction: 'asari', name: 'B', formation: 'line_abreast', counts: { asari_frigate: 4, asari_cruiser: 1 } } } as never));
    for (let i = 0; i < 600; i++) carriers.step();
    // The carrier's wing is in the battle.
    expect(carriers.ships.filter((s) => s.classId === 'turian_fighter').length).toBe(48);
    expect(carriers.ships.filter((s) => s.classId === 'asari_frigate').length).toBe(4);
  });
});

describe('the fighters, made more Mass Effect’s', () => {
  const span = (g: THREE.Object3D, mesh: string): THREE.Box3 => new THREE.Box3().setFromObject(g.getObjectByName(mesh)!);

  it('the Alliance fighter keeps its jet’s outline and carries long guns ahead of its nose, a dark belly and a flank flash', () => {
    const plain = buildFighter({ ...ALLIANCE_FIGHTER, guns: undefined, belly: undefined, flash: undefined, nozzles: undefined }), fitted = buildFighter(ALLIANCE_FIGHTER);
    const L = ALLIANCE_FIGHTER.length;
    // The same wings, fins and fuselage: as broad and as tall as it was.
    const a = new THREE.Box3().setFromObject(plain.group).getSize(new THREE.Vector3()), b = new THREE.Box3().setFromObject(fitted.group).getSize(new THREE.Vector3());
    expect(b.x).toBeCloseTo(a.x, 6);
    expect(b.y).toBeCloseTo(a.y, 2);
    // The guns stand out ahead of the nose: the dark mesh reaches past the pale one, where it did not.
    expect(span(fitted.group, 'hullDark').max.z).toBeGreaterThan(span(fitted.group, 'hull').max.z + 0.05 * L);
    expect(span(plain.group, 'hullDark').max.z).toBeLessThan(span(plain.group, 'hull').max.z);
    // A dark belly: dark plating lower than any pale plating amidships.
    expect(span(fitted.group, 'hullDark').min.y).toBeLessThan(span(plain.group, 'hullDark').min.y - 0.005 * L);
    // More of the navy's colour than the wing stripes alone.
    const count = (g: THREE.Object3D): number => (g.getObjectByName('accent') as THREE.Mesh).geometry.getAttribute('position').count;
    expect(count(fitted.group)).toBeGreaterThan(count(plain.group));
  });

  it('every organic navy’s fighter has some of the fittings; the geth’s, which no pilot flies, has none', () => {
    for (const id of ['alliance_fighter', 'turian_fighter', 'cerberus_fighter', 'salarian_fighter', 'quarian_fighter']) expect(hasModel(id), id).toBe(true);
    expect(GETH_FIGHTER.guns ?? GETH_FIGHTER.belly ?? GETH_FIGHTER.flash ?? GETH_FIGHTER.nozzles).toBeUndefined();
    // A fighter is still a fighter's size: the fittings are not allowed to make it longer than its class.
    for (const id of ['alliance_fighter', 'turian_fighter', 'cerberus_fighter', 'salarian_fighter', 'quarian_fighter']) {
      expect(new THREE.Box3().setFromObject(getShipTemplate(id).group).getSize(new THREE.Vector3()).z, id).toBeLessThan(getShipTemplate(id).lengthUnits * 1.25);
    }
  });
});

describe('every navy has every size (the plan of 7 Dec, approved)', () => {
  it('the asari have a fighter, in the line of their hulls, and the Destiny Ascension carries a wing of it', () => {
    const fighter = SHIP_CLASSES.asari_fighter;
    expect(fighter.role).toBe('fighter');
    expect(fighter.designProvenance.provenance).toBe('CANON_INFERRED');
    expect(hasModel('asari_fighter')).toBe(true);
    // Better shielded than armoured, as asari ships are.
    expect(fighter.barriers.value).toBeGreaterThan(fighter.hull.value);
    expect(SHIP_CLASSES.destiny_ascension.fighterComplement).toEqual({ classId: 'asari_fighter', count: 12 });
    // Swept hard back: its wing tips are well aft of its wing roots, and it carries no guns ahead of its nose.
    const t = getShipTemplate('asari_fighter'), hull = new THREE.Box3().setFromObject(t.group.getObjectByName('hull')!), dark = new THREE.Box3().setFromObject(t.group.getObjectByName('hullDark')!);
    expect(dark.max.z).toBeLessThan(hull.max.z);
    expect(bounds('asari_fighter').size.x / bounds('asari_fighter').size.z).toBeGreaterThan(0.6);
  });

  it('the quarians have a frigate: a converted freighter, slower and tougher than a purpose-built one, under a half ring', () => {
    const frigate = SHIP_CLASSES.quarian_frigate, alliance = SHIP_CLASSES.alliance_frigate;
    expect(frigate.role).toBe('frigate');
    expect(hasModel('quarian_frigate')).toBe(true);
    expect(isShipAllowedInRules(frigate, STRICT_LORE)).toBe(true);
    expect(frigate.maxSpeed.value).toBeLessThan(alliance.maxSpeed.value);
    expect(frigate.hull.value).toBeGreaterThan(alliance.hull.value);
    expect(bounds('quarian_frigate').size.z).toBeCloseTo(frigate.lengthM.value / 100, 1);
    // The half ring stands over its back: the model is much taller above its centre line than below it.
    const { box } = bounds('quarian_frigate');
    expect(box.max.y).toBeGreaterThan(-box.min.y * 1.6);
    // Every organic navy now has a fighter and a frigate.
    for (const faction of ['alliance', 'turian', 'asari', 'salarian', 'quarian', 'cerberus']) {
      for (const role of ['fighter', 'frigate']) expect(SHIP_CLASS_LIST.some((c) => c.faction === faction && c.role === role), `${faction} ${role}`).toBe(true);
    }
  });
});
