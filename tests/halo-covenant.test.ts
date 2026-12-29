import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { COVENANT_EXPANSION_SHIPS, COVENANT_EXPANSION_WEAPONS } from '@/data/haloCovenant';
import { SHIP_CLASSES } from '@/data/ships';
import { WEAPONS } from '@/data/weapons';
import { getShipTemplate, hasModel } from '@/rendering/ships';
import { COVENANT_EXPANSION_MOUNTS } from '@/rendering/ships/haloCovenant';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import type { BattleEvent, ShipState } from '@/simulation/types';
import { isShipAllowedInRules } from '@/timelines/lore';
import { MULTIVERSE_CROSSOVER, STRICT_LORE } from '@/timelines/presets';

/**
 * The Covenant crossover fleet, filled out (18 Dec 2026) with Halo's own classes: the Seraph fighter, the
 * SDV-class heavy corvette, the CRS-class light cruiser, the CPV-class heavy destroyer, the RCS-class armoured
 * cruiser, the ORS-class heavy cruiser, the Ruma-pattern light carrier and the CSO-class supercarrier.
 *
 * What is held here: that they exist under those names, at the lengths the owner's reference atlas gives, with
 * sane and honestly labelled figures; that they are kept to crossover rules; that each is drawn at its length in
 * the colours the fleet already wore, in the shape that makes it that class, with its weapons where its hardpoints
 * are; that each weapon does what its entry says; and that fleets of them fight.
 */
const HULLS = ['covenant_sdv', 'covenant_crs', 'covenant_cpv', 'covenant_rcs', 'covenant_ors', 'covenant_ruma', 'covenant_cso'] as const;
const FIGHTER = 'covenant_seraph';
const ALL = [FIGHTER, ...HULLS] as const;
const NEW_WEAPONS = ['covenant_pulse_laser', 'covenant_plasma_cannon', 'covenant_light_lance', 'covenant_cruiser_lance', 'covenant_super_lance', 'covenant_fighter_plasma', 'covenant_fighter_charge'] as const;
/** The atlas's catalogue entry, pattern name and published length for each class. */
const ATLAS: Record<string, [string, string, number]> = {
  covenant_seraph: ['HALO-074', 'Morsam-pattern', 31], covenant_sdv: ['HALO-058', 'Ceudar-pattern', 956], covenant_crs: ['HALO-053', 'Zanar-pattern', 300],
  covenant_cpv: ['HALO-056', 'Sinaris-pattern', 1664], covenant_rcs: ['HALO-045', 'Maugen-pattern', 2000], covenant_ors: ['HALO-044', 'Varric-pattern', 3000],
  covenant_ruma: ['HALO-050', 'Ruma-pattern', 3000], covenant_cso: ['HALO-055', 'Sh\'wada-pattern', 28960],
};

type Counts = Record<string, number>;
const battle = (a: Counts, fb: string, b: Counts, seed = 3, distance = 60, max = 900): BattleSimulation =>
  new BattleSimulation(buildCustomBattle({ seed, rulesId: 'multiverse_crossover', environment: 'deep_space', startingDistanceKm: distance, maxDuration: max,
    sideA: { faction: 'covenant', name: 'A', formation: 'line_abreast', counts: a }, sideB: { faction: fb, name: 'B', formation: 'line_abreast', counts: b } } as never));
const fought = (sim: BattleSimulation, max = 900): BattleSimulation => { while (!sim.finished && sim.time < max) sim.step(); return sim; };
const winner = (sim: BattleSimulation): string => { const end = [...sim.events].reverse().find((e) => e.type === 'battle_end'); return end && end.type === 'battle_end' ? end.winner : 'none'; };
const sound = (s: ShipState): boolean => [s.pos.x, s.pos.y, s.pos.z, s.vel.x, s.vel.y, s.vel.z, s.heading.x, s.heading.z, s.hull, s.barriers, s.heat].every(Number.isFinite);
const carries = (cls: string, weapon: string): number => SHIP_CLASSES[cls].hardpoints.filter((h) => h.weaponId === weapon).reduce((n, h) => n + h.count, 0);

describe('the classes and their figures', () => {
  it('eight classes under Halo\'s own names, in the faction that had two', () => {
    expect(Object.keys(COVENANT_EXPANSION_SHIPS).sort()).toEqual([...ALL].sort());
    for (const id of ALL) {
      const c = SHIP_CLASSES[id];
      expect(c, id).toBe(COVENANT_EXPANSION_SHIPS[id]);
      expect(c.id).toBe(id);
      expect(c.faction).toBe('covenant');
      expect(c.description.length, id).toBeGreaterThan(80);
      expect(c.description.startsWith('Halo crossover.'), id).toBe(true);
      // The pattern name is in the description, as the task for this fleet asked.
      expect(c.description, id).toContain(ATLAS[id][1]);
    }
    const heading = (id: string): [string, string | undefined] => [SHIP_CLASSES[id].name, SHIP_CLASSES[id].shortName];
    expect(heading('covenant_seraph')).toEqual(['Seraph fighter', 'Seraph']);
    expect(heading('covenant_sdv')).toEqual(['SDV-class heavy corvette', 'SDV']);
    expect(heading('covenant_crs')).toEqual(['CRS-class light cruiser', 'CRS']);
    expect(heading('covenant_cpv')).toEqual(['CPV-class heavy destroyer', 'CPV']);
    expect(heading('covenant_rcs')).toEqual(['RCS-class armoured cruiser', 'RCS']);
    expect(heading('covenant_ors')).toEqual(['ORS-class heavy cruiser', 'ORS']);
    expect(heading('covenant_ruma')).toEqual(['Ruma-pattern light carrier', 'Ruma']);
    expect(heading('covenant_cso')).toEqual(['CSO-class supercarrier', 'CSO']);
    const role = (id: string): string => SHIP_CLASSES[id].role;
    expect(ALL.map(role)).toEqual(['fighter', 'frigate', 'frigate', 'frigate', 'cruiser', 'cruiser', 'carrier', 'carrier']);
    // No name made up for this project stands in for one of Halo's: the first attempt at this fleet had seven.
    const text = JSON.stringify([COVENANT_EXPANSION_SHIPS, COVENANT_EXPANSION_WEAPONS]);
    for (const invented of ['Votary', 'Thurifer', 'Lector', 'Cantor', 'Ostiary', 'Exarch', 'Cathedra', 'original design']) expect(text, invented).not.toContain(invented);
    // The two classes the faction had are as they were.
    expect(SHIP_CLASSES.covenant_ccs.pointValue).toBe(1600);
    expect(SHIP_CLASSES.covenant_cas.hull.value).toBe(84000);
  });

  it('each is at the length the atlas gives, cites its catalogue entry, and says what is from recollection', () => {
    for (const id of ALL) {
      const c = SHIP_CLASSES[id], [entry, , length] = ATLAS[id];
      expect(c.lengthM.value, id).toBe(length);
      expect(c.lengthM.note, id).toContain('reference atlas');
      expect(c.lengthM.note, id).toContain('secondary transcription');
      expect(c.designProvenance.provenance, id).toBe('AU_MODIFIED');
      expect(c.designProvenance.value, id).toContain('crossover representation of a ship class from another setting');
      expect(c.designProvenance.note, id).toContain(`Atlas ${entry}`);
      // Counts of weapons are nowhere in the atlas: every class says they were not checked against a source.
      expect(c.designProvenance.note, id).toContain('from recollection; not checked against a source');
      expect(c.designProvenance.note, id).toContain('not a canonical cross-universe');
    }
    // The one class the atlas has no picture of says that its hull is an adaptation, on the class and to the player.
    expect(SHIP_CLASSES.covenant_ruma.designProvenance.note).toContain('holds no picture');
    expect(SHIP_CLASSES.covenant_ruma.designProvenance.note).toContain('adaptation');
    expect(SHIP_CLASSES.covenant_ruma.description).toContain('adaptation');
    expect(SHIP_CLASSES.covenant_seraph.lengthM.note).toContain('twice');
  });

  it('every figure is finite and labelled as an AU estimate; every weapon is one the game has, on the hull', () => {
    for (const id of ALL) {
      const c = SHIP_CLASSES[id];
      for (const figure of [c.lengthM, c.hull, c.armour, c.barriers, c.barrierRegen, c.maxSpeed, c.acceleration, c.turnRate, c.sensorRange]) {
        expect(Number.isFinite(figure.value), id).toBe(true);
        expect(figure.value, id).toBeGreaterThan(0);
        expect(figure.provenance, id).toBe('AU_MODIFIED');
        expect(figure.note?.length ?? 0, id).toBeGreaterThan(20);
      }
      expect(c.pointValue, id).toBeGreaterThan(0);
      expect(c.signature, id).toBeGreaterThan(0);
      expect(c.ecm, id).toBeLessThan(0.5);
      expect(c.hardpoints.length, id).toBeGreaterThan(0);
      for (const mount of c.hardpoints) {
        expect(WEAPONS[mount.weaponId], `${id} ${mount.weaponId}`).toBeDefined();
        expect(mount.count, id).toBeGreaterThan(0);
        // On the hull: within half a length of its middle (a little more for the destroyer, whose blades put its middle below its keel).
        expect(Math.hypot(...mount.offset), `${id} ${mount.weaponId}`).toBeLessThan(c.lengthM.value * 0.55);
      }
    }
  });

  it('each carries the weapon families its catalogue entry lists, and no family it does not', () => {
    const fit = (id: string): Record<string, number> => ({
      torpedoes: carries(id, 'covenant_plasma_torpedo'), turrets: carries(id, 'covenant_plasma_cannon'), pulse: carries(id, 'covenant_pulse_laser'),
      projectors: SHIP_CLASSES[id].hardpoints.filter((h) => WEAPONS[h.weaponId].signature === 'energy_projector').reduce((n, h) => n + h.count, 0),
    });
    // HALO-058: pulse lasers and plasma guns.
    expect(fit('covenant_sdv')).toEqual({ torpedoes: 0, turrets: 2, pulse: 4, projectors: 0 });
    // HALO-053: plasma torpedoes (its pulse lasers are from recollection, and its note says so).
    expect(fit('covenant_crs')).toEqual({ torpedoes: 4, turrets: 0, pulse: 2, projectors: 0 });
    expect(SHIP_CLASSES.covenant_crs.designProvenance.note).toContain('pulse lasers');
    // HALO-056: all four.
    expect(fit('covenant_cpv')).toEqual({ torpedoes: 2, turrets: 4, pulse: 3, projectors: 1 });
    // HALO-045: pulse lasers, a projector and plasma guns.
    expect(fit('covenant_rcs')).toEqual({ torpedoes: 0, turrets: 4, pulse: 6, projectors: 1 });
    // HALO-044: all four.
    expect(fit('covenant_ors')).toEqual({ torpedoes: 4, turrets: 8, pulse: 8, projectors: 2 });
    // HALO-050: plasma torpedoes, pulse lasers and plasma guns.
    expect(fit('covenant_ruma')).toEqual({ torpedoes: 4, turrets: 4, pulse: 8, projectors: 0 });
    // HALO-055: plasma torpedoes, pulse lasers and a projector.
    expect(fit('covenant_cso')).toEqual({ torpedoes: 12, turrets: 0, pulse: 24, projectors: 2 });
    // Which projector: the destroyer the light one, the armoured cruiser the battlecruiser's, the heavy cruiser and the supercarrier their own.
    expect(carries('covenant_cpv', 'covenant_light_lance')).toBe(1);
    expect(carries('covenant_rcs', 'covenant_plasma_lance')).toBe(1);
    expect(carries('covenant_ors', 'covenant_cruiser_lance')).toBe(2);
    expect(carries('covenant_cso', 'covenant_super_lance')).toBe(2);
    expect(SHIP_CLASSES.covenant_seraph.hardpoints.map((h) => h.weaponId)).toEqual(['covenant_fighter_plasma', 'covenant_fighter_charge']);
  });

  it('the fleet keeps its relationship: shields greater than the hull under them, regenerating, over thin armour', () => {
    const ccs = SHIP_CLASSES.covenant_ccs;
    /** The UNSC warship nearest in length (not the orbital gun, and not the prowler, which is built to hide and has almost no armour). */
    const nearest = (length: number) => Object.values(SHIP_CLASSES).filter((c) => c.faction === 'unsc' && c.role !== 'fighter' && c.id !== 'unsc_moncton' && c.id !== 'unsc_sahara').sort((a, b) => Math.abs(a.lengthM.value - length) - Math.abs(b.lengthM.value - length))[0];
    for (const id of ALL) {
      const c = SHIP_CLASSES[id];
      expect(c.barriers.value, id).toBeGreaterThan(c.hull.value * 1.3);
      // A full shield comes back in ten minutes or less, as the battlecruiser's does in three.
      expect(c.barriers.value / c.barrierRegen.value, id).toBeLessThan(600);
    }
    // Thinner armour than the UNSC ship nearest in size. The armoured cruiser is the one exception to "thin", and it is still under a UNSC cruiser's.
    for (const id of HULLS) expect(SHIP_CLASSES[id].armour.value, id).toBeLessThan(nearest(SHIP_CLASSES[id].lengthM.value).armour.value);
    expect(SHIP_CLASSES.covenant_rcs.armour.value).toBeGreaterThan(ccs.armour.value);
    expect(SHIP_CLASSES.covenant_rcs.armour.value).toBeLessThan(SHIP_CLASSES.unsc_vindication.armour.value);
    expect(ccs.barriers.value).toBeGreaterThan(ccs.hull.value);
  });

  it('they are sized in order, from the light cruiser to the supercarrier, with the two classes the fleet had among them', () => {
    const order = ['covenant_crs', 'covenant_sdv', 'covenant_cpv', 'covenant_ccs', 'covenant_rcs', 'covenant_ors', 'covenant_cas', 'covenant_cso'].map((id) => SHIP_CLASSES[id]);
    for (let i = 1; i < order.length; i++) {
      const a = order[i - 1], b = order[i];
      expect(b.pointValue, b.id).toBeGreaterThan(a.pointValue);
      expect(b.hull.value + b.barriers.value, b.id).toBeGreaterThan(a.hull.value + a.barriers.value);
      expect(b.lengthM.value, b.id).toBeGreaterThan(a.lengthM.value);
      expect(b.maxSpeed.value, b.id).toBeLessThan(a.maxSpeed.value);
      expect(b.turnRate.value, b.id).toBeLessThan(a.turnRate.value);
    }
    // Nothing in either Halo crossover fleet is longer than the supercarrier: five times the next longest.
    for (const c of Object.values(SHIP_CLASSES)) if (c.id !== 'covenant_cso' && (c.faction === 'covenant' || c.faction === 'unsc')) expect(c.lengthM.value * 5, c.id).toBeLessThan(SHIP_CLASSES.covenant_cso.lengthM.value);
    // The Seraph: shielded, which no Mass Effect fighter of its size is to that degree, and no faster than one.
    const seraph = SHIP_CLASSES.covenant_seraph, trident = SHIP_CLASSES.alliance_fighter;
    expect(seraph.barriers.value).toBeGreaterThan(trident.barriers.value * 3);
    expect(seraph.maxSpeed.value).toBeLessThan(trident.maxSpeed.value);
    // The carriers: the light carrier between the battlecruiser and the heavy cruiser in price, and only the two carry Seraphs.
    const ruma = SHIP_CLASSES.covenant_ruma;
    expect(ruma.fighterComplement).toEqual({ classId: FIGHTER, count: 30 });
    expect(SHIP_CLASSES.covenant_cso.fighterComplement).toEqual({ classId: FIGHTER, count: 60 });
    expect(ruma.pointValue).toBeGreaterThan(SHIP_CLASSES.covenant_ccs.pointValue);
    expect(ruma.pointValue).toBeLessThan(SHIP_CLASSES.covenant_ors.pointValue);
    for (const id of ALL) if (id !== 'covenant_ruma' && id !== 'covenant_cso') expect(SHIP_CLASSES[id].fighterComplement, id).toBeUndefined();
  });

  it('crossover rules only: strict lore refuses every one of them, at the roster and at the battle', () => {
    for (const id of ALL) {
      expect(isShipAllowedInRules(SHIP_CLASSES[id], STRICT_LORE), id).toBe(false);
      expect(isShipAllowedInRules(SHIP_CLASSES[id], MULTIVERSE_CROSSOVER), id).toBe(true);
      const input = { seed: 1, environment: 'deep_space', startingDistanceKm: 60, sideA: { faction: 'covenant', name: 'A', formation: 'line_abreast', counts: { [id]: 1 } },
        sideB: { faction: 'alliance', name: 'B', formation: 'line_abreast', counts: { alliance_cruiser: 1 } } };
      expect(() => buildCustomBattle({ ...input, rulesId: 'strict_lore' } as never), id).toThrow(/Crossover fleets require an alternate timeline/);
      expect(() => buildCustomBattle({ ...input, rulesId: 'canon_me3' } as never), id).toThrow(/Crossover fleets require an alternate timeline/);
      expect(() => buildCustomBattle({ ...input, rulesId: 'multiverse_crossover' } as never), id).not.toThrow();
    }
  });
});

describe('the weapons, on paper', () => {
  it('seven weapons, each an AU estimate with the family of look and sound it belongs to', () => {
    expect(Object.keys(COVENANT_EXPANSION_WEAPONS).sort()).toEqual([...NEW_WEAPONS].sort());
    const family: Record<string, string> = { covenant_pulse_laser: 'pulse_laser', covenant_plasma_cannon: 'plasma_cannon', covenant_light_lance: 'energy_projector', covenant_cruiser_lance: 'energy_projector',
      covenant_super_lance: 'energy_projector', covenant_fighter_plasma: 'plasma_cannon', covenant_fighter_charge: 'plasma_torpedo' };
    for (const id of NEW_WEAPONS) {
      const w = WEAPONS[id];
      expect(w, id).toBe(COVENANT_EXPANSION_WEAPONS[id]);
      expect(w.id).toBe(id);
      expect(w.signature, id).toBe(family[id]);
      expect(w.provenance.provenance, id).toBe('AU_MODIFIED');
      expect(w.provenance.note, id).toContain('not a canonical cross-universe');
      // The atlas gives no conversion: each says its figures are the simulator's choice.
      expect(w.provenance.note, id).toContain('The simulator\'s choice.');
      for (const n of [w.damage, w.cooldown, w.range, w.accuracy, w.penetration, w.heat]) { expect(Number.isFinite(n), id).toBe(true); expect(n, id).toBeGreaterThan(0); }
    }
    // The existing weapons are as they were.
    expect(WEAPONS.covenant_plasma_lance.damage).toBe(1400);
    expect(WEAPONS.covenant_heavy_lance.damage).toBe(3600);
    expect(WEAPONS.covenant_plasma_torpedo.damage).toBe(1500);
    expect(WEAPONS.crossover_point_defence.damage).toBe(45);
  });

  it('the projector comes in five sizes, each heavier and longer-reaching than the one below', () => {
    const sizes = ['covenant_light_lance', 'covenant_plasma_lance', 'covenant_cruiser_lance', 'covenant_heavy_lance', 'covenant_super_lance'].map((id) => WEAPONS[id]);
    const perMinute = (w: typeof sizes[number]): number => w.damage * (w.beamDuration ?? 0) / w.cooldown * 60;
    for (let i = 1; i < sizes.length; i++) {
      expect(perMinute(sizes[i]), sizes[i].id).toBeGreaterThan(perMinute(sizes[i - 1]) * 1.4);
      expect(sizes[i].range, sizes[i].id).toBeGreaterThan(sizes[i - 1].range);
    }
    for (const w of sizes) { expect(w.kind).toBe('thanix'); expect(w.projectileSpeed).toBe(Infinity); expect(w.beamDuration).toBeGreaterThan(1); expect(w.arc).toBeLessThanOrEqual(20); }
  });

  it('the pulse laser is point defence, the turret a medium-range gun, the Seraph armed for both kinds of target', () => {
    const pulse = WEAPONS.covenant_pulse_laser, shared = WEAPONS.crossover_point_defence, turret = WEAPONS.covenant_plasma_cannon;
    expect(pulse.kind).toBe('gardian');
    expect(pulse.antiSmall).toBe(true);
    expect(pulse.arc).toBe(360);
    expect(pulse.burst).toEqual({ shots: 6, recovery: 2.2 });
    // Shorter bursts than the shared battery, and about the same over a minute: within a tenth of it.
    const overAMinute = (w: typeof pulse): number => w.damage * w.burst!.shots / (w.burst!.shots * w.cooldown + w.burst!.recovery) * 60;
    expect(pulse.burst!.shots).toBeLessThan(shared.burst!.shots);
    expect(Math.abs(overAMinute(pulse) / overAMinute(shared) - 1)).toBeLessThan(0.1);
    // The turret: an unguided bolt with a wide arc, shorter-ranged than a battlecruiser's projector.
    expect(turret.kind).toBe('mass_accelerator');
    expect(Number.isFinite(turret.projectileSpeed)).toBe(true);
    expect(turret.antiSmall).toBe(false);
    expect(turret.arc).toBeGreaterThan(180);
    expect(turret.range).toBeLessThan(WEAPONS.covenant_plasma_lance.range);
    expect(turret.range).toBeGreaterThan(WEAPONS.covenant_plasma_lance.range * 0.6);
    // Every hull has pulse lasers for its own defence.
    for (const id of HULLS) expect(carries(id, 'covenant_pulse_laser'), id).toBeGreaterThanOrEqual(2);
    // The Seraph: guns for small craft, two guided charges for hulls.
    const guns = WEAPONS.covenant_fighter_plasma, charge = WEAPONS.covenant_fighter_charge;
    expect(guns.antiSmall).toBe(true);
    expect(guns.name).toContain('Seraph');
    expect(charge.kind).toBe('missile');
    expect(charge.magazine).toBe(2);
    expect(charge.antiCapital).toBe(true);
    expect(charge.provenance.note).toContain('from recollection');
  });
});

describe('the models', () => {
  const box = (id: string): THREE.Box3 => new THREE.Box3().setFromObject(getShipTemplate(id).group);
  const size = (id: string): THREE.Vector3 => box(id).getSize(new THREE.Vector3());
  const meshes = (id: string): THREE.Mesh[] => getShipTemplate(id).group.children.filter((c): c is THREE.Mesh => (c as THREE.Mesh).isMesh);
  const triangles = (id: string): number => meshes(id).reduce((n, m) => n + (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3, 0);
  /** Every vertex of a model's meshes of the names given (all of them by default), in shares of its length. */
  const points = (id: string, names?: string[]): THREE.Vector3[] => {
    const L = getShipTemplate(id).lengthUnits, out: THREE.Vector3[] = [];
    for (const m of meshes(id)) {
      if (names && !names.includes(m.name)) continue;
      const p = m.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).divideScalar(L));
    }
    return out;
  };
  /** Signed volume of a triangle soup: positive when its faces wind outward. */
  const volume = (geometry: THREE.BufferGeometry): number => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry, p = g.getAttribute('position');
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    let v = 0;
    for (let i = 0; i < p.count; i += 3) v += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2))) / 6;
    return v;
  };
  /** The hull's extent across, above and below, between two stations (shares of length, +z the bow). */
  const slice = (id: string, from: number, to: number, names = ['hull']) => {
    let half = 0, inner = Infinity, top = -Infinity, bottom = Infinity;
    for (const v of points(id, names)) if (v.z >= from && v.z < to) { half = Math.max(half, Math.abs(v.x)); inner = Math.min(inner, Math.abs(v.x)); top = Math.max(top, v.y); bottom = Math.min(bottom, v.y); }
    return { half, inner, top, bottom };
  };
  const ratio = (id: string): [number, number] => { const s = size(id); return [s.x / s.z, s.y / s.z]; };

  it.each(HULLS)('%s: five meshes at its class length, sound geometry, drives at the stern, a muzzle on the hull', (id) => {
    expect(hasModel(id)).toBe(true);
    const ship = getShipTemplate(id), cls = SHIP_CLASSES[id], L = cls.lengthM.value / 100;
    expect(ship.lengthUnits).toBeCloseTo(L, 9);
    expect(size(id).z / L).toBeCloseTo(1, 4);
    expect(meshes(id).map((m) => m.name).sort()).toEqual(['accent', 'engine', 'hull', 'hullDark', 'windows']);
    for (const m of meshes(id)) {
      for (const key of ['position', 'normal']) expect(Array.from(m.geometry.getAttribute(key).array).every(Number.isFinite), `${id} ${m.name} ${key}`).toBe(true);
      expect(m.geometry.getAttribute('position').count, `${id} ${m.name}`).toBeLessThan(20000);
      // Faces outward on the whole: a mesh turned inside out has a negative volume.
      expect(volume(m.geometry), `${id} ${m.name}`).toBeGreaterThan(0);
    }
    // Measured 4,700 to 10,400 triangles: of the order of the hulls the faction had (7,500 and 9,000).
    expect(triangles(id)).toBeGreaterThan(2500);
    expect(triangles(id)).toBeLessThan(13000);
    expect(ship.engineNodes.length).toBeGreaterThanOrEqual(3);
    const around = box(id).clone().expandByScalar(L * 0.005);
    for (const node of ship.engineNodes) { expect(around.containsPoint(node), id).toBe(true); expect(node.z, id).toBeLessThan(-L * 0.3); }
    expect(around.containsPoint(ship.muzzle!)).toBe(true);
    expect(ship.muzzle!.z).toBeGreaterThan(0);
    expect(ship.glowScales).toHaveLength(ship.engineNodes.length);
  });

  it.each(HULLS)('%s: every weapon it has is drawn, where its hardpoint is', (id) => {
    getShipTemplate(id);
    const drawn = COVENANT_EXPANSION_MOUNTS[id], cls = SHIP_CLASSES[id], L = cls.lengthM.value;
    const key = (m: { weaponId: string; at?: number[]; offset?: number[]; facing: number; count: number }): string => `${m.weaponId} ${(m.at ?? m.offset)!.join(',')} ${m.facing} ${m.count}`;
    // The class's hardpoints are exactly the features the model draws: same weapon, same place to the metre, same bearing, same number.
    expect(cls.hardpoints.map(key).sort()).toEqual(drawn.map(key).sort());
    const all = points(id), lit = points(id, ['engine', 'windows']), around = new THREE.Box3().setFromPoints(all).expandByScalar(0.005);
    for (const mount of cls.hardpoints) {
      const at = new THREE.Vector3(...mount.offset).divideScalar(L);
      expect(around.containsPoint(at), key(mount)).toBe(true);
      // Something is drawn there: geometry within a fiftieth of the length, and something lit (a lens, a breech, a port).
      const nearest = (of: THREE.Vector3[]): number => of.reduce((d, v) => Math.min(d, v.distanceTo(at)), Infinity);
      expect(nearest(all), key(mount)).toBeLessThan(0.02);
      expect(nearest(lit), key(mount)).toBeLessThan(0.03);
      // Side batteries are on the side they fire to; the projectors look forward.
      if (mount.facing !== 0) expect(Math.sign(mount.offset[0]), key(mount)).toBe(Math.sign(mount.facing));
      if (WEAPONS[mount.weaponId].kind === 'thanix') expect(mount.facing).toBe(0);
    }
    // Port and starboard carry the same.
    const side = (sign: number): string[] => cls.hardpoints.filter((h) => Math.sign(h.offset[0]) === sign).map((h) => `${h.weaponId} ${Math.abs(h.offset[0])},${h.offset[1]},${h.offset[2]} ${Math.abs(h.facing)} ${h.count}`).sort();
    expect(side(1)).toEqual(side(-1));
  });

  it('the heavy corvette is two hulls: a whale-back over a flat hoop twice its breadth', () => {
    const id = 'covenant_sdv', mid = points(id, ['hull']).filter((v) => v.z > -0.18 && v.z < -0.02);
    // Amidships there is hull on the centre line (the upper hull) and far out to each side (the hoop's arms), and none between.
    expect(mid.some((v) => Math.abs(v.x) < 0.1)).toBe(true);
    expect(mid.some((v) => v.x > 0.16)).toBe(true);
    expect(mid.some((v) => v.x < -0.16)).toBe(true);
    expect(mid.some((v) => Math.abs(v.x) > 0.112 && Math.abs(v.x) < 0.138)).toBe(false);
    // The arms are below the upper hull, and thin; the hoop closes at bow and stern.
    const arms = mid.filter((v) => Math.abs(v.x) > 0.14), upper = mid.filter((v) => Math.abs(v.x) < 0.1);
    expect(Math.max(...arms.map((v) => v.y))).toBeLessThan(Math.min(...upper.map((v) => v.y)) + 0.012);
    expect(Math.max(...arms.map((v) => v.y)) - Math.min(...arms.map((v) => v.y))).toBeLessThan(0.03);
    expect(slice(id, 0.46, 0.5).inner).toBeLessThan(0.02);
    expect(slice(id, -0.5, -0.46).inner).toBeLessThan(0.02);
    expect(ratio(id)[0]).toBeGreaterThan(0.4);
    expect(ratio(id)[0]).toBeLessThan(0.48);
    // Teeth along the hoop's inner edge, on both sides.
    const teeth = points(id, ['accent']).filter((v) => v.z < 0.26 && v.z > -0.28 && Math.abs(v.x) > 0.08);
    expect(teeth.filter((v) => v.x > 0).length).toBeGreaterThan(50);
    expect(teeth.filter((v) => v.x < 0).length).toBeGreaterThan(50);
  });

  it('the heavy destroyer is taller than it is broad: spires over its stern, blades under it, a shield of a fore body that slopes down to the bow', () => {
    const id = 'covenant_cpv', [w, h] = ratio(id);
    expect(h).toBeGreaterThan(0.65);
    expect(h).toBeGreaterThan(w);
    const stern = slice(id, -0.5, -0.25), fore = slice(id, 0.1, 0.45), neck = slice(id, -0.24, -0.16, ['hull', 'hullDark']);
    // Spires above and blades below, both aft; the blades reach twice as far as the spires.
    expect(stern.top).toBeGreaterThan(fore.top + 0.15);
    expect(stern.bottom).toBeLessThan(fore.bottom - 0.15);
    const axis = (neck.top + neck.bottom) / 2;
    expect(axis - stern.bottom).toBeGreaterThan((stern.top - axis) * 1.5);
    // A thin neck between a broad fore body and the stern.
    expect(neck.half).toBeLessThan(0.06);
    expect(fore.half).toBeGreaterThan(0.15);
    // The deck slopes: its after end is higher than its bow.
    expect(slice(id, -0.14, -0.06).top).toBeGreaterThan(slice(id, 0.42, 0.5).top + 0.1);
    // The spires are a pair and the blades are a pair: nothing of either on the centre line high up or low down.
    const aft = points(id, ['hull']).filter((v) => v.z < -0.2);
    expect(aft.filter((v) => v.y > stern.top - 0.1).every((v) => Math.abs(v.x) > 0.02)).toBe(true);
    expect(aft.filter((v) => v.y < stern.bottom + 0.2).every((v) => Math.abs(v.x) > 0.02)).toBe(true);
  });

  it('the light cruiser is a bulbous head on a neck and a broad body of three lobes, half as broad as it is long', () => {
    const id = 'covenant_crs';
    expect(ratio(id)[0]).toBeGreaterThan(0.44);
    expect(ratio(id)[0]).toBeLessThan(0.56);
    const head = slice(id, 0.3, 0.45), neck = slice(id, 0.18, 0.22), body = slice(id, -0.3, -0.1);
    expect(head.half).toBeGreaterThan(neck.half * 1.5);
    expect(body.half).toBeGreaterThan(head.half * 2.4);
    // Three prongs hang under the head and nowhere else.
    const under = points(id, ['hullDark']).filter((v) => v.y < slice(id, 0.3, 0.45).bottom - 0.02);
    expect(under.length).toBeGreaterThan(30);
    expect(under.every((v) => v.z > 0.25)).toBe(true);
    // The pods run further aft than the centre hull.
    const aft = points(id, ['hull']).filter((v) => v.z < -0.47);
    expect(aft.length).toBeGreaterThan(0);
    expect(aft.every((v) => Math.abs(v.x) > 0.08)).toBe(true);
  });

  it('the armoured cruiser is long and slim: head, a long thin neck, a lens, a waist, a stern of three lobes', () => {
    const id = 'covenant_rcs';
    expect(ratio(id)[0]).toBeGreaterThan(0.26);
    expect(ratio(id)[0]).toBeLessThan(0.34);
    const head = slice(id, 0.34, 0.46), neck = slice(id, 0.15, 0.25), lens = slice(id, -0.1, 0.0), waist = slice(id, -0.235, -0.228), stern = slice(id, -0.4, -0.32);
    expect(neck.half).toBeLessThan(head.half * 0.6);
    expect(lens.half).toBeGreaterThan(0.14);
    expect(waist.half).toBeLessThan(lens.half * 0.5);
    expect(stern.half).toBeGreaterThan(waist.half * 1.6);
    expect(stern.half).toBeLessThan(lens.half);
    // Slimmer than the battlecruiser it is kin to.
    expect(ratio(id)[0]).toBeLessThan(ratio('covenant_ccs')[0] * 0.75);
  });

  it('the heavy cruiser carries a long paddle of a prow forward over a low, broad after body that ends in a point', () => {
    const id = 'covenant_ors';
    const prow = slice(id, 0.2, 0.45), neck = slice(id, 0.06, 0.12, ['hull']), body = slice(id, -0.22, -0.08), tail = slice(id, -0.5, -0.47);
    expect(prow.half).toBeLessThan(0.08);
    expect(prow.half).toBeGreaterThan(0.06);
    expect(body.half).toBeGreaterThan(0.17);
    expect(tail.half).toBeLessThan(0.04);
    // The boom rides above the after body: over the citadel there is hull higher than anything at the shoulders.
    const boomTop = Math.max(...points(id, ['hull']).filter((v) => v.z > -0.05 && v.z < 0.1 && Math.abs(v.x) < 0.03).map((v) => v.y));
    const shoulderTop = Math.max(...points(id, ['hull']).filter((v) => v.z > -0.2 && v.z < -0.05 && Math.abs(v.x) > 0.1).map((v) => v.y));
    expect(boomTop).toBeGreaterThan(shoulderTop + 0.03);
    // An arm curls forward beside the neck on each side, clear of it.
    expect(neck.half).toBeGreaterThan(0.09);
    expect(points(id, ['hull']).filter((v) => v.z > 0.06 && v.z < 0.1).some((v) => Math.abs(v.x) > 0.045 && Math.abs(v.x) < 0.085)).toBe(false);
  });

  it('the light carrier (an adaptation) has the carriers\' head and one broad body cut away astern between two prongs', () => {
    const id = 'covenant_ruma';
    const head = slice(id, 0.25, 0.46), body = slice(id, -0.35, -0.25), stern = slice(id, -0.5, -0.45);
    expect(head.half).toBeLessThan(0.1);
    expect(body.half).toBeGreaterThan(0.16);
    expect(stern.inner).toBeGreaterThan(0.08);
    // A hood over a jaw: the head is deeper than the body behind it.
    expect(head.top - head.bottom).toBeGreaterThan((body.top - body.bottom) * 1.2);
    // Lit hangar mouths down both flanks.
    const mouths = points(id, ['windows']).filter((v) => v.z < -0.05 && v.z > -0.38 && Math.abs(v.x) > 0.1);
    expect(mouths.filter((v) => v.x > 0).length).toBeGreaterThan(40);
    expect(mouths.filter((v) => v.x < 0).length).toBeGreaterThan(40);
  });

  it('the supercarrier is the assault carrier\'s shape at five times the length: a deep head, a hollow, a spine, wings about a citadel', () => {
    const id = 'covenant_cso';
    expect(SHIP_CLASSES[id].lengthM.value).toBeGreaterThan(SHIP_CLASSES.covenant_cas.lengthM.value * 5);
    const head = slice(id, 0.22, 0.44), neck = slice(id, 0.09, 0.14), wings = slice(id, -0.15, -0.05), stern = slice(id, -0.5, -0.44);
    // The head is the deepest part of the ship, and round in plan.
    expect(head.top - head.bottom).toBeGreaterThan(0.14);
    expect(head.top - head.bottom).toBeGreaterThan((wings.top - wings.bottom) * 1.3);
    expect(head.half).toBeGreaterThan(0.07);
    expect(neck.half).toBeLessThan(0.065);
    expect(wings.half).toBeGreaterThan(0.18);
    expect(stern.half).toBeLessThan(0.06);
    // The hollow behind the head: on the centre line there, the jaw's point and the spine over it, and open space between them.
    const heights = points(id, ['hull']).filter((v) => v.z > 0.085 && v.z < 0.155 && Math.abs(v.x) < 0.012).map((v) => v.y).sort((a, b) => a - b);
    let gap = 0;
    for (let i = 1; i < heights.length; i++) gap = Math.max(gap, heights[i] - heights[i - 1]);
    expect(gap).toBeGreaterThan(0.025);
    // A line of lights round the seam between hood and jaw, both sides.
    const seam = points(id, ['windows']).filter((v) => v.z > 0.18);
    expect(seam.filter((v) => v.x > 0.03).length).toBeGreaterThan(100);
    expect(seam.filter((v) => v.x < -0.03).length).toBeGreaterThan(100);
  });

  it('no two of them could be taken for each other, or for the two hulls the fleet had, by their proportions alone', () => {
    const fleet = [...HULLS, 'covenant_ccs', 'covenant_cas'];
    for (let i = 0; i < fleet.length; i++) for (let j = 0; j < i; j++) {
      const a = ratio(fleet[i]), b = ratio(fleet[j]);
      expect(Math.hypot(a[0] - b[0], a[1] - b[1]), `${fleet[i]} and ${fleet[j]}`).toBeGreaterThan(0.015);
    }
  });

  it('they wear the colours the battlecruiser and the assault carrier wear, and carry no armour plating', () => {
    const material = (id: string, mesh: string): THREE.Material => (getShipTemplate(id).group.getObjectByName(mesh) as THREE.Mesh).material as THREE.Material;
    for (const id of ALL) for (const mesh of ['hull', 'hullDark', 'accent', 'engine']) expect(material(id, mesh), `${id} ${mesh}`).toBe(material('covenant_ccs', mesh));
    for (const id of HULLS) expect(material(id, 'windows'), id).toBe(material('covenant_cas', 'windows'));
    // Indigo: more blue than red, more red than green.
    const hull = (material('covenant_sdv', 'hull') as THREE.MeshStandardMaterial).color;
    expect(hull.b).toBeGreaterThan(hull.r);
    expect(hull.r).toBeGreaterThan(hull.g);
    // The registry lays plates on other navies' hulls as a mesh of their own; a Covenant shell stays smooth.
    for (const id of HULLS) expect(getShipTemplate(id).group.children.map((c) => c.name).sort(), id).toEqual(['accent', 'engine', 'hull', 'hullDark', 'windows']);
    expect(getShipTemplate(FIGHTER).glowColor).toBe(getShipTemplate('covenant_ccs').glowColor);
  });

  it('the Seraph is held to what every piloted fighter is, and is a flat teardrop flown blunt end first', () => {
    const ship = getShipTemplate(FIGHTER), s = size(FIGHTER), L = ship.lengthUnits;
    // Drawn, like every fighter, at twice its class's length.
    expect(L * 100).toBeCloseTo(SHIP_CLASSES[FIGHTER].lengthM.value * 2, 6);
    for (const m of meshes(FIGHTER)) expect(volume(m.geometry), m.name).toBeGreaterThan(0);
    // No lit canopy: nothing is lit but its drive and its guns.
    expect(meshes(FIGHTER).map((m) => m.name).sort()).toEqual(['accent', 'engine', 'hull', 'hullDark']);
    expect(triangles(FIGHTER)).toBeGreaterThan(180);
    expect(triangles(FIGHTER)).toBeLessThanOrEqual(520);
    expect(s.z).toBeGreaterThan(L * 0.98);
    expect(s.z).toBeLessThan(L * 1.04);
    expect(s.x / s.z).toBeGreaterThan(0.45);
    expect(s.x / s.z).toBeLessThan(0.85);
    expect(s.y / s.z).toBeLessThan(0.42);
    expect(ship.engineNodes).toHaveLength(1);
    for (const node of ship.engineNodes) expect(node.z).toBeLessThan(-L * 0.48);
    expect(ship.muzzle?.z).toBeCloseTo(L / 2, 6);
    // A teardrop: broadest forward of amidships, still broad near the nose, drawn to a point astern; flat.
    const widest = slice(FIGHTER, 0, 0.3).half, nose = slice(FIGHTER, 0.4, 0.46).half, tail = slice(FIGHTER, -0.5, -0.4).half;
    expect(widest).toBeGreaterThan(0.24);
    expect(nose).toBeGreaterThan(widest * 0.6);
    expect(tail).toBeLessThan(widest * 0.35);
    expect(s.y / s.z).toBeLessThan(0.2);
    // Its weapons are where its hardpoints say.
    const key = (m: { weaponId: string; at?: number[]; offset?: number[]; facing: number; count: number }): string => `${m.weaponId} ${(m.at ?? m.offset)!.join(',')} ${m.facing} ${m.count}`;
    expect(SHIP_CLASSES[FIGHTER].hardpoints.map(key)).toEqual(COVENANT_EXPANSION_MOUNTS[FIGHTER].map(key));
    // Its own silhouette among the fighters.
    for (const other of ['alliance_fighter', 'turian_fighter', 'salarian_fighter', 'cerberus_fighter', 'geth_fighter', 'quarian_fighter', 'asari_fighter', 'unsc_longsword']) {
      const o = size(other);
      expect(Math.hypot(s.x / s.z - o.x / o.z, s.y / s.z - o.y / o.z), other).toBeGreaterThan(0.02);
    }
  });
});

describe('the weapons, fired', () => {
  it('a pulse laser fires in bursts of six and rests between them; it shoots missiles down', () => {
    // An assault carrier's missiles and its Longswords come in on two corvettes for as long as the fight lasts.
    const sim = battle({ covenant_sdv: 2 }, 'unsc', { unsc_orion: 1 }, 5);
    const shots = new Map<string, number[]>(), mine = new Set(sim.ships.filter((s) => s.side === 'A').map((s) => s.id));
    let shotDown = 0;
    sim.onEvent = (e: BattleEvent) => {
      if (e.type === 'weapon_fired' && e.weaponId === 'covenant_pulse_laser') { const k = `${e.shipId}:${e.weaponIndex}`; shots.set(k, [...(shots.get(k) ?? []), e.t]); }
      if (e.type === 'missile_intercepted' && mine.has(e.interceptorId)) shotDown++;
    };
    fought(sim, 120);
    expect(shotDown).toBeGreaterThan(3);
    const runs: number[] = [], rests: number[] = [];
    for (const times of shots.values()) {
      let run = 1;
      for (let i = 1; i < times.length; i++) {
        const gap = times[i] - times[i - 1];
        // Within a burst the mount fires every 0.4 s or so. A gap of 2 s or more ends a run: after a full six it is
        // the mount's rest, which is what is held to its length; after fewer it is a lull with nothing to shoot at.
        if (gap < 2) run++; else { if (run === 6) rests.push(gap); runs.push(run); run = 1; }
        expect(gap).toBeGreaterThan(0.3);
      }
      runs.push(run);
    }
    expect(runs.length).toBeGreaterThan(4);
    expect(Math.max(...runs)).toBe(6);
    expect(rests.length).toBeGreaterThan(2);
    for (const rest of rests) expect(rest).toBeGreaterThanOrEqual(2.2 - 1e-6);
  });

  it('a plasma cannon throws unguided bolts, and a bolt that strikes a shielded hull is partly stopped and partly through', () => {
    const sim = battle({ covenant_rcs: 2 }, 'covenant', { covenant_ccs: 1 }, 2);
    let bolts = 0, both = 0, strikes = 0;
    const seen = new Set<number>();
    sim.onEvent = (e: BattleEvent) => {
      if (e.type !== 'projectile_impact' || e.weaponId !== 'covenant_plasma_cannon') return;
      strikes++;
      if (e.barrierDamage > 0 && e.hullDamage > 0) { both++; expect(e.barrierDamage).toBeLessThan(e.damage * 0.5); }
    };
    for (let i = 0; i < 400 && !sim.finished; i++) {
      sim.step();
      for (const p of sim.projectiles) if (p.weapon.id === 'covenant_plasma_cannon' && !seen.has(p.id)) {
        seen.add(p.id); bolts++;
        // Unguided: it flies straight at the speed its entry gives (compressed with the battlespace), and it is not a missile.
        expect(Math.hypot(p.vel.x, p.vel.y, p.vel.z)).toBeCloseTo(p.weapon.projectileSpeed, 6);
      }
    }
    expect(sim.missiles.every((m) => m.weapon.id !== 'covenant_plasma_cannon')).toBe(true);
    expect(bolts).toBeGreaterThan(20);
    expect(strikes).toBeGreaterThan(8);
    expect(both).toBeGreaterThan(4);
  });

  it('each size of projector burns for the time its entry gives, and the supercarrier\'s is the heaviest thing the fleet fires', () => {
    const sim = battle({ covenant_cso: 1, covenant_ors: 1, covenant_cpv: 1 }, 'imperium', { imperium_lunar: 1 }, 4, 70);
    const burning = new Map<string, number>(), longest = new Map<string, number>(), fired = new Set<string>();
    sim.onEvent = (e: BattleEvent) => { if (e.type === 'weapon_fired') fired.add(e.weaponId); };
    const dt = (() => { const t = sim.time; sim.step(); return sim.time - t; })();
    for (let i = 0; i < 1500 && !sim.finished; i++) {
      sim.step();
      for (const s of sim.ships) for (const w of s.weapons) {
        if (w.def.kind !== 'thanix' || s.side !== 'A') continue;
        const k = `${s.id}:${w.index}`;
        if (w.beamRemaining > 0) burning.set(k, (burning.get(k) ?? 0) + dt);
        else if (burning.get(k)) { longest.set(w.def.id, Math.max(longest.get(w.def.id) ?? 0, burning.get(k)!)); burning.set(k, 0); }
      }
    }
    for (const id of ['covenant_light_lance', 'covenant_cruiser_lance', 'covenant_super_lance']) {
      expect(fired.has(id), id).toBe(true);
      // To within two ticks of the entry's burn (a burn that lost its target is cut short, so the longest is taken).
      expect(Math.abs((longest.get(id) ?? 0) - WEAPONS[id].beamDuration!), id).toBeLessThan(dt * 2 + 1e-6);
    }
    const lunar = sim.ships.find((s) => s.classId === 'imperium_lunar')!;
    expect(lunar.stats.damageTaken).toBeGreaterThan(0);
    for (const w of Object.values(WEAPONS)) if (w.id.startsWith('covenant_') && w.id !== 'covenant_super_lance') expect(WEAPONS.covenant_super_lance.damage * WEAPONS.covenant_super_lance.beamDuration!, w.id).toBeGreaterThan(w.damage * (w.beamDuration ?? 1));
  });

  it('a plasma torpedo from the light cruiser is a guided missile that a ship with point defence can shoot down', () => {
    const sim = battle({ covenant_crs: 2 }, 'unsc', { unsc_paris: 2 }, 3);
    let launched = 0, down = 0;
    const mine = new Set(sim.ships.filter((s) => s.classId === 'covenant_crs').map((s) => s.id));
    sim.onEvent = (e: BattleEvent) => {
      if (e.type === 'weapon_fired' && e.weaponId === 'covenant_plasma_torpedo' && mine.has(e.shipId)) launched++;
      if (e.type === 'missile_intercepted') down++;
    };
    fought(sim, 200);
    expect(launched).toBeGreaterThan(6);
    expect(down).toBeGreaterThan(0);
  });

  it('the supercarrier launches its sixty Seraphs; a Seraph has two charges a sortie and its guns', () => {
    // Against a hull that lasts long enough for the wing to reach it.
    const sim = battle({ covenant_cso: 1 }, 'imperium', { imperium_lunar: 1 }, 4, 45);
    // Isolate the wing. Atlas squadron approaches are staggered and the CSO
    // otherwise kills the test cruiser before the second pass.
    for (const ship of sim.ships) for (const w of ship.weapons) w.cooldown = 390;
    const carrier = sim.ships.find((s) => s.classId === 'covenant_cso')!;
    let launched = 0, depleted = 0;
    const charges = new Map<string, number>(), rearmed = new Set<string>(), fired = new Set<string>();
    sim.onEvent = (e: BattleEvent) => {
      if (e.type === 'fighters_launched' && e.carrierId === carrier.id) launched++;
      if (e.type === 'weapon_fired' && e.weaponId === 'covenant_fighter_charge' && !rearmed.has(e.shipId)) charges.set(e.shipId, (charges.get(e.shipId) ?? 0) + 1);
      if (e.type === 'weapon_fired' && sim.getShip(e.shipId)?.classId === FIGHTER) fired.add(e.weaponId);
      if (e.type === 'fighter_rearmed') rearmed.add(e.shipId);
      if (e.type === 'ammunition_depleted' && e.weaponId === 'covenant_fighter_charge') depleted++;
    };
    while (!sim.finished && sim.time < 360) sim.step();
    const craft = sim.ships.filter((s) => s.classId === FIGHTER);
    expect(craft).toHaveLength(60);
    expect(launched).toBeGreaterThan(0);
    for (const f of craft) { expect(f.carrierId).toBe(carrier.id); expect(f.side).toBe('A'); expect(f.role).toBe('fighter'); }
    // Before it has been back to rearm, no Seraph fires more charges than its magazine holds.
    expect(charges.size).toBeGreaterThan(10);
    for (const n of charges.values()) expect(n).toBeLessThanOrEqual(2);
    expect(depleted).toBeGreaterThan(5);
    expect(fired.has('covenant_fighter_charge')).toBe(true);
    // The charges are missiles on their way, or have struck: the cruiser has been hurt by the wing.
    expect(craft.reduce((n, f) => n + f.stats.damageDealt, 0)).toBeGreaterThan(1000);
    // Its guns are for small craft: against two carriers' wings they fire, and they kill.
    const dogfight = battle({ covenant_ruma: 1 }, 'turian', { turian_praetor: 2 }, 4, 90);
    let bursts = 0;
    dogfight.onEvent = (e: BattleEvent) => { if (e.type === 'weapon_fired' && e.weaponId === 'covenant_fighter_plasma') bursts++; };
    while (!dogfight.finished && dogfight.time < 120) dogfight.step();
    expect(dogfight.ships.filter((s) => s.classId === FIGHTER)).toHaveLength(30);
    expect(bursts).toBeGreaterThan(50);
    expect(dogfight.ships.filter((s) => s.classId === FIGHTER).reduce((n, f) => n + f.stats.kills, 0)).toBeGreaterThan(0);
  });
});

describe('fleets of them fight', () => {
  it('a battle with every new class in it runs to an end without a number going bad, the same every time', () => {
    const run = (): { text: string; sim: BattleSimulation } => {
      const sim = battle({ covenant_cso: 1, covenant_ruma: 1, covenant_ors: 1, covenant_rcs: 1, covenant_cpv: 2, covenant_sdv: 2, covenant_crs: 3 }, 'unsc',
        { unsc_infinity: 3, unsc_vindication: 3, unsc_autumn: 4, unsc_epoch: 2, unsc_halberd: 6, unsc_paris: 6, unsc_moncton: 3 }, 7, 90);
      let bad = 0;
      for (let i = 0; !sim.finished && sim.time < 900; i++) { sim.step(); if (i % 20 === 0) for (const s of sim.ships) if (!sound(s)) bad++; }
      for (const s of sim.ships) if (!sound(s)) bad++;
      expect(bad).toBe(0);
      return { sim, text: sim.ships.map((s) => `${s.classId}:${s.alive ? s.hull.toFixed(2) : 'x'}`).join(' ') + ` ${winner(sim)} ${sim.time.toFixed(2)}` };
    };
    const first = run();
    expect(first.sim.finished).toBe(true);
    expect(['A', 'B']).toContain(winner(first.sim));
    for (const id of ALL) expect(first.sim.ships.some((s) => s.classId === id), id).toBe(true);
    // Both sides took losses: neither fleet was a spectator.
    for (const side of ['A', 'B']) expect(first.sim.ships.some((s) => s.side === side && s.role !== 'fighter' && !s.alive), side).toBe(true);
    expect(run().text).toBe(first.text);
  });

  /*
   * Sizing, as measured (docs/apex/expansion-20261218/COVENANT.md has every battle). These pin the measured
   * relationships loosely, over four seeds each, so that a change which makes a class a walkover or useless shows.
   */
  const seeds = [1, 2, 3, 4];
  const wins = (a: Counts, fb: string, b: Counts, distance = 60, max = 900): number => seeds.filter((seed) => winner(fought(battle(a, fb, b, seed, distance, max), max)) === 'A').length;

  it('the heavy corvette: one beats two light frigates; a pair loses to three light destroyers', () => {
    expect(wins({ covenant_sdv: 1 }, 'unsc', { unsc_charon: 2 })).toBeGreaterThanOrEqual(3);
    expect(wins({ covenant_sdv: 2 }, 'unsc', { unsc_halberd: 3 })).toBeLessThanOrEqual(1);
  });

  it('the light cruiser is a torpedo boat: four sink a battlecruiser, and four lose to three corvettes whose guns cannot be shot down', () => {
    expect(wins({ covenant_crs: 4 }, 'covenant', { covenant_ccs: 1 })).toBeGreaterThanOrEqual(3);
    expect(wins({ covenant_crs: 4 }, 'covenant', { covenant_sdv: 3 })).toBeLessThanOrEqual(1);
    // Against frigates with point defence, three of them lose to four frigates of the same price.
    expect(wins({ covenant_crs: 3 }, 'unsc', { unsc_halberd: 2, unsc_paris: 1, unsc_charon: 1 })).toBeLessThanOrEqual(1);
  });

  it('the heavy destroyer: one loses to a battlecruiser, a pair beats it, and one beats a UNSC cruiser of its price', () => {
    expect(wins({ covenant_cpv: 1 }, 'covenant', { covenant_ccs: 1 })).toBeLessThanOrEqual(1);
    expect(wins({ covenant_cpv: 2 }, 'covenant', { covenant_ccs: 1 })).toBeGreaterThanOrEqual(3);
    expect(wins({ covenant_cpv: 1 }, 'unsc', { unsc_autumn: 1 })).toBeGreaterThanOrEqual(3);
  });

  it('the cruisers: the armoured cruiser beats a battlecruiser; the heavy cruiser beats one and is a match for two; two heavy cruisers beat three armoured', () => {
    expect(wins({ covenant_rcs: 1 }, 'covenant', { covenant_ccs: 1 })).toBeGreaterThanOrEqual(3);
    expect(wins({ covenant_ors: 1 }, 'covenant', { covenant_ccs: 1 })).toBe(4);
    const against = wins({ covenant_ors: 1 }, 'covenant', { covenant_ccs: 2 });
    expect(against).toBeGreaterThanOrEqual(1);
    expect(wins({ covenant_rcs: 3 }, 'covenant', { covenant_ors: 2 })).toBeLessThanOrEqual(1);
  });

  it('the light carrier: it launches its thirty, beats a battlecruiser with them, and loses to an armoured cruiser', () => {
    const sim = battle({ covenant_ruma: 1 }, 'covenant', { covenant_ccs: 1 }, 2, 70);
    for (let i = 0; i < 400; i++) sim.step();
    const carrier = sim.ships.find((s) => s.classId === 'covenant_ruma')!, craft = sim.ships.filter((s) => s.classId === FIGHTER);
    expect(craft).toHaveLength(30);
    for (const f of craft) expect(f.carrierId).toBe(carrier.id);
    expect(wins({ covenant_ruma: 1 }, 'covenant', { covenant_ccs: 1 })).toBeGreaterThanOrEqual(3);
    expect(wins({ covenant_ruma: 1 }, 'covenant', { covenant_rcs: 1 })).toBeLessThanOrEqual(1);
  });

  it('the supercarrier: it beats three assault carriers, and five Infinity-class ships beat it', () => {
    expect(wins({ covenant_cso: 1 }, 'covenant', { covenant_cas: 3 }, 80, 1200)).toBe(4);
    for (const seed of seeds) {
      const sim = fought(battle({ covenant_cso: 1 }, 'unsc', { unsc_infinity: 5 }, seed, 80, 1200), 1200);
      expect(winner(sim), `seed ${seed}`).toBe('B');
      // Not for nothing: it takes at least one of the five with it.
      expect(sim.ships.filter((s) => s.classId === 'unsc_infinity' && !s.alive).length, `seed ${seed}`).toBeGreaterThanOrEqual(1);
    }
  });
});
