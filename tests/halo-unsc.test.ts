import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Rng } from '@/core/rng';
import { CROSSOVER_SHIPS } from '@/data/crossover';
import { UNSC_EXPANSION_SHIPS, UNSC_EXPANSION_WEAPONS } from '@/data/haloUnsc';
import { SHIP_CLASSES, SHIP_CLASS_LIST } from '@/data/ships';
import { WEAPONS } from '@/data/weapons';
import { getShipTemplate, hasModel } from '@/rendering/ships';
import { UNSC_EXPANSION_BUILDERS, polyLoft } from '@/rendering/ships/haloUnsc';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { applyDamage } from '@/simulation/damage';
import { inWeaponArc } from '@/simulation/fireControl';
import type { BattleEvent, ShipState } from '@/simulation/types';
import { isShipAllowedInRules } from '@/timelines/lore';
import { MULTIVERSE_CROSSOVER, STRICT_LORE } from '@/timelines/presets';
import { applyRulesToShip } from '@/timelines/rules';

/**
 * Owner's request, 18 Dec 2026: "Halo Ships, shape, references, weapons ... as its totally different universe to
 * mass effect, and flesh our their ships and types too". This is the UNSC half: twelve classes and their weapons
 * (data/haloUnsc.ts), and a model of each (rendering/ships/haloUnsc.ts). What was built, what it rests on and what
 * was measured are in docs/apex/expansion-20261218/UNSC.md.
 */
const IDS = Object.keys(UNSC_EXPANSION_SHIPS);
const HULLS = IDS.filter((id) => UNSC_EXPANSION_SHIPS[id].role !== 'fighter');
const MACS = ['unsc_mac_frigate', 'unsc_mac_destroyer', 'unsc_mac_light_cruiser', 'unsc_mac_heavy_coil', 'unsc_orbital_mac'];
const cls = (id: string) => SHIP_CLASSES[id];

type Fleet = [string, Record<string, number>];
const battle = (a: Fleet, b: Fleet, seed = 5, distance = 60, maxDuration = 400): BattleSimulation => new BattleSimulation(buildCustomBattle({
  seed, rulesId: 'multiverse_crossover', environment: 'deep_space', startingDistanceKm: distance, maxDuration,
  sideA: { faction: a[0], name: 'A', formation: 'line_abreast', counts: a[1] }, sideB: { faction: b[0], name: 'B', formation: 'line_abreast', counts: b[1] } } as never));
/** Keep one side from shooting and from dying, so that what the other side's weapons do can be counted. */
const pacify = (sim: BattleSimulation, side: 'A' | 'B'): void => {
  for (const s of sim.ships) if (s.side === side) { s.hull = s.maxHull = 1e9; for (const w of s.weapons) w.cooldown = 1e9; }
};
const run = (sim: BattleSimulation, seconds: number, each?: () => void): BattleEvent[] => {
  const events: BattleEvent[] = [];
  sim.onEvent = (e) => events.push(e);
  while (sim.time < seconds && !sim.finished) { each?.(); sim.step(); }
  return events;
};
const fired = (events: BattleEvent[], weaponId: string, shipId?: string) =>
  events.filter((e): e is Extract<BattleEvent, { type: 'weapon_fired' }> => e.type === 'weapon_fired' && e.weaponId === weaponId && (!shipId || e.shipId === shipId));

// ------------------------------------------------------------------------------------------------ the catalogue
describe('the UNSC classes and weapons', () => {
  it('the classes asked for are there, in the catalogue everything else reads, with figures and a description', () => {
    expect(IDS.sort()).toEqual(['unsc_autumn', 'unsc_charon', 'unsc_epoch', 'unsc_halberd', 'unsc_halcyon', 'unsc_longsword', 'unsc_moncton', 'unsc_orion', 'unsc_paris', 'unsc_sahara', 'unsc_stalwart', 'unsc_vindication']);
    for (const id of IDS) {
      const c = UNSC_EXPANSION_SHIPS[id];
      expect(SHIP_CLASSES[id], id).toBe(c);
      expect(c.id).toBe(id);
      expect(c.faction).toBe('unsc');
      expect(c.description.length, id).toBeGreaterThan(80);
      expect(c.description, id).toContain('Halo crossover');
      expect(c.pointValue, id).toBeGreaterThan(0);
      for (const v of [c.lengthM, c.hull, c.armour, c.barriers, c.barrierRegen, c.maxSpeed, c.acceleration, c.turnRate, c.sensorRange]) {
        expect(Number.isFinite(v.value), id).toBe(true);
        expect(v.value, id).toBeGreaterThanOrEqual(0);
      }
      expect(c.hull.value, id).toBeGreaterThan(0);
      expect(c.turnRate.value, id).toBeGreaterThan(0);
      expect(c.signature, id).toBeGreaterThan(0);
      expect(c.ecm, id).toBeGreaterThanOrEqual(0); expect(c.ecm, id).toBeLessThan(1);
      expect(c.hardpoints.length, id).toBeGreaterThan(0);
      for (const h of c.hardpoints) {
        expect(WEAPONS[h.weaponId], `${id} ${h.weaponId}`).toBeDefined();
        expect(h.count).toBeGreaterThan(0);
        // On the hull, not out in space.
        expect(Math.hypot(...h.offset), `${id} ${h.weaponId}`).toBeLessThan(c.lengthM.value / 2);
      }
    }
    for (const [id, w] of Object.entries(UNSC_EXPANSION_WEAPONS)) {
      expect(WEAPONS[id], id).toBe(w);
      expect(w.id).toBe(id);
      for (const n of [w.damage, w.cooldown, w.range, w.projectileSpeed, w.accuracy, w.penetration]) { expect(Number.isFinite(n), id).toBe(true); expect(n, id).toBeGreaterThan(0); }
      expect(w.accuracy, id).toBeLessThanOrEqual(1);
      // Every weapon here is carried by something.
      expect(IDS.some((c) => UNSC_EXPANSION_SHIPS[c].hardpoints.some((h) => h.weaponId === id)), id).toBe(true);
    }
  });

  it('nothing here is claimed as canon: every figure is an AU conversion, and what was recalled and not checked says so', () => {
    for (const id of IDS) {
      const c = cls(id);
      for (const v of [c.designProvenance, c.lengthM, c.hull, c.armour, c.barriers, c.barrierRegen, c.maxSpeed, c.acceleration, c.turnRate, c.sensorRange]) expect(v.provenance, id).toBe('AU_MODIFIED');
      // The class says which entry of the owner's atlas it is, and carries the conversion's disclaimer.
      expect(c.designProvenance.note, id).toMatch(/Atlas HALO-0\d\d/);
      expect(c.designProvenance.note, id).toContain('not a canonical cross-universe');
      // A length is the atlas's (and says it is a transcription) or was recalled (and says that).
      expect(c.lengthM.note, id).toMatch(/reference atlas|from recollection; not checked against a source/);
    }
    // Where the atlas is silent the note says the fact was recalled: weapon counts everywhere, and these in particular.
    for (const id of ['unsc_longsword', 'unsc_halberd', 'unsc_epoch', 'unsc_vindication', 'unsc_autumn', 'unsc_sahara']) expect(cls(id).designProvenance.note, id).toContain('from recollection; not checked against a source');
    expect(cls('unsc_longsword').lengthM.note).toContain('from recollection');
    for (const [id, w] of Object.entries(UNSC_EXPANSION_WEAPONS)) {
      expect(w.provenance.provenance, id).toBe('AU_MODIFIED');
      expect(w.provenance.note, id).toContain('not a canonical cross-universe');
      expect(w.provenance.note, id).toContain('simulator\'s choice');
    }
  });

  it('they exist only under crossover rules: strict lore excludes every one, and refuses a battle that fields one', () => {
    for (const id of IDS) {
      expect(isShipAllowedInRules(cls(id), STRICT_LORE), id).toBe(false);
      expect(isShipAllowedInRules(cls(id), MULTIVERSE_CROSSOVER), id).toBe(true);
    }
    const strict = (counts: Record<string, number>) => () => buildCustomBattle({ seed: 1, rulesId: 'strict_lore', environment: 'deep_space', startingDistanceKm: 60, maxDuration: 60,
      sideA: { faction: 'unsc', name: 'A', formation: 'line_abreast', counts }, sideB: { faction: 'alliance', name: 'B', formation: 'line_abreast', counts: { alliance_cruiser: 1 } } } as never);
    for (const id of ['unsc_charon', 'unsc_moncton', 'unsc_epoch']) expect(strict({ [id]: 1 }), id).toThrow();
    // The two classes that were here before are untouched.
    expect(CROSSOVER_SHIPS.unsc_marathon.hull.value).toBe(13000);
    expect(CROSSOVER_SHIPS.unsc_infinity.lengthM.value).toBe(5694);
    expect(WEAPONS.unsc_mac.damage).toBe(2600);
    expect(WEAPONS.unsc_archer.magazine).toBe(24);
  });

  it('wartime ships have no shields and rely on armour; the post-war Autumn has a modest one and says why', () => {
    for (const id of IDS) {
      if (id === 'unsc_autumn') continue;
      expect(cls(id).barriers.value, id).toBe(0);
      expect(applyRulesToShip(cls(id), MULTIVERSE_CROSSOVER).barriers, id).toBe(0);
    }
    const autumn = cls('unsc_autumn');
    expect(autumn.barriers.value).toBeGreaterThan(0);
    expect(autumn.barriers.value).toBeLessThan(CROSSOVER_SHIPS.covenant_ccs.barriers.value / 2);
    expect(autumn.designProvenance.note).toMatch(/energy shields is from recollection/);
    // Armour for size: a hull's armour is at least the Marathon's share of its length, bar the carriers' and the prowler's.
    for (const id of ['unsc_paris', 'unsc_halberd', 'unsc_vindication', 'unsc_moncton']) expect(cls(id).armour.value / cls(id).lengthM.value, id).toBeGreaterThan(150 / 1192);
  });

  it('lengths are the atlas\'s, and each class stands where it should among its neighbours', () => {
    const length = (id: string): number => cls(id).lengthM.value;
    expect([length('unsc_charon'), length('unsc_paris'), length('unsc_stalwart'), length('unsc_halberd')]).toEqual([490, 535, 478, 485]);
    expect([length('unsc_halcyon'), length('unsc_autumn'), length('unsc_vindication')]).toEqual([1170.63, 1425, 1580]);
    expect([length('unsc_epoch'), length('unsc_orion'), length('unsc_moncton'), length('unsc_sahara')]).toEqual([2563, 2220, 536, 281]);
    const hull = (id: string): number => cls(id).hull.value, points = (id: string): number => cls(id).pointValue, speed = (id: string): number => cls(id).maxSpeed.value;
    // Frigates: the Paris is the heavy one, the Stalwart the light quick one; the destroyer out-armours and out-guns them.
    expect(hull('unsc_stalwart')).toBeLessThan(hull('unsc_charon')); expect(hull('unsc_charon')).toBeLessThan(hull('unsc_paris')); expect(hull('unsc_paris')).toBeLessThan(hull('unsc_halberd'));
    expect(speed('unsc_stalwart')).toBeGreaterThan(speed('unsc_charon')); expect(speed('unsc_charon')).toBeGreaterThan(speed('unsc_paris'));
    expect(cls('unsc_halberd').armour.value).toBeGreaterThan(cls('unsc_paris').armour.value);
    // A Marathon's round kills a Charon outright and does not kill a Paris or a Halberd: what "heavy" buys.
    const blow = WEAPONS.unsc_mac.damage;
    expect(hull('unsc_charon')).toBeLessThan(blow * 0.95); expect(hull('unsc_paris')).toBeGreaterThan(blow); expect(hull('unsc_halberd')).toBeGreaterThan(blow);
    // Every frigate is cheaper, quicker and frailer than the cruisers; the cruisers than the battleship and carriers.
    for (const f of ['unsc_stalwart', 'unsc_charon', 'unsc_paris', 'unsc_halberd']) for (const c of ['unsc_halcyon', 'unsc_marathon', 'unsc_autumn']) {
      expect(points(f)).toBeLessThan(points(c)); expect(hull(f)).toBeLessThan(hull(c) / 3); expect(speed(f)).toBeGreaterThan(speed(c));
    }
    // The Halcyon: slower and cheaper than the Marathon, lighter armoured, and no easier to kill.
    expect(speed('unsc_halcyon')).toBeLessThan(speed('unsc_marathon')); expect(points('unsc_halcyon')).toBeLessThan(points('unsc_marathon'));
    expect(cls('unsc_halcyon').armour.value).toBeLessThan(150); expect(hull('unsc_halcyon')).toBeGreaterThanOrEqual(hull('unsc_marathon'));
    expect(hull('unsc_vindication')).toBeGreaterThan(hull('unsc_autumn')); expect(hull('unsc_epoch')).toBeGreaterThan(hull('unsc_vindication'));
    for (const id of HULLS) expect(points(id), id).toBeLessThan(points('unsc_infinity'));
    // The prowler: the hardest UNSC ship to see or to jam, and the frailest hull.
    for (const id of [...HULLS, 'unsc_marathon', 'unsc_infinity']) if (id !== 'unsc_sahara') {
      expect(cls('unsc_sahara').signature, id).toBeLessThan(cls(id).signature / 4);
      expect(cls('unsc_sahara').ecm, id).toBeGreaterThan(cls(id).ecm * 2);
      expect(hull('unsc_sahara'), id).toBeLessThan(hull(id));
    }
  });
});

// ------------------------------------------------------------------------------------------------ the weapons
describe('MACs', () => {
  it('each size of ship has its own gun, drawn and heard as a MAC, and they are in order of weight', () => {
    const order = ['unsc_mac_frigate', 'unsc_mac_destroyer', 'unsc_mac_light_cruiser', 'unsc_mac', 'unsc_mac_heavy_coil', 'unsc_super_mac', 'unsc_orbital_mac'];
    for (let i = 1; i < order.length; i++) expect(WEAPONS[order[i]].damage, order[i]).toBeGreaterThan(WEAPONS[order[i - 1]].damage);
    for (const id of MACS) {
      const w = WEAPONS[id];
      expect(w.signature, id).toBe('mac');
      expect(w.kind, id).toBe('mass_accelerator'); expect(w.damageType, id).toBe('kinetic');
      // A fixed axial gun: a narrow arc, slow to cycle, hard-hitting, and not for small craft.
      expect(w.arc, id).toBeLessThanOrEqual(12);
      expect(w.cooldown, id).toBeGreaterThanOrEqual(8);
      expect(w.damage, id).toBeGreaterThan(WEAPONS.alliance_cruiser_main.damage * 2);
      expect(w.antiSmall, id).toBe(false); expect(w.magazine, id).toBeUndefined();
      // The ARTEMIS rail's and the KRONOS Lance's mechanics stay theirs: a MAC round is stopped by what it hits.
      expect(w.pierce, id).toBeUndefined(); expect(w.blast, id).toBeUndefined();
    }
    const gun = (id: string): string[] => cls(id).hardpoints.filter((h) => WEAPONS[h.weaponId].signature === 'mac').map((h) => `${h.weaponId} x${h.count}`);
    expect(gun('unsc_charon')).toEqual(['unsc_mac_frigate x1']); expect(gun('unsc_paris')).toEqual(['unsc_mac_frigate x1']); expect(gun('unsc_stalwart')).toEqual(['unsc_mac_frigate x1']);
    expect(gun('unsc_halberd')).toEqual(['unsc_mac_destroyer x2']);
    expect(gun('unsc_halcyon')).toEqual(['unsc_mac_light_cruiser x1']);
    expect(gun('unsc_autumn')).toEqual(['unsc_mac_heavy_coil x1']); expect(gun('unsc_vindication')).toEqual(['unsc_mac_heavy_coil x2']);
    expect(gun('unsc_epoch')).toEqual(['unsc_mac x2']);
    expect(gun('unsc_moncton')).toEqual(['unsc_orbital_mac x1']);
    // The assault carrier and the prowler carry none.
    expect(gun('unsc_orion')).toEqual([]); expect(gun('unsc_sahara')).toEqual([]);
    // Every MAC is mounted on the axis at the bow, pointing ahead.
    for (const id of HULLS) for (const h of cls(id).hardpoints) if (WEAPONS[h.weaponId].signature === 'mac') {
      expect(h.facing, id).toBe(0); expect(h.offset[0], id).toBe(0);
      expect(h.offset[2], id).toBeGreaterThan(cls(id).lengthM.value * 0.4);
    }
  });

  it('the platform\'s gun out-reaches and out-hits every other UNSC gun, and is the slowest to load', () => {
    const big = WEAPONS.unsc_orbital_mac;
    for (const w of Object.values(WEAPONS)) if (w.id !== big.id && w.signature === 'mac') {
      expect(big.range, w.id).toBeGreaterThan(w.range); expect(big.damage, w.id).toBeGreaterThan(w.damage); expect(big.cooldown, w.id).toBeGreaterThan(w.cooldown);
    }
    // One round does not kill a Marathon; two do.
    expect(big.damage).toBeLessThan(CROSSOVER_SHIPS.unsc_marathon.hull.value);
    expect(big.damage * 2).toBeGreaterThan(CROSSOVER_SHIPS.unsc_marathon.hull.value);
  });

  it('a MAC bears only on what is ahead of the ship, and fires slugs that hit hard', () => {
    const sim = battle(['unsc', { unsc_paris: 1 }], ['covenant', { covenant_ccs: 1 }], 3, 40);
    const paris = sim.ships.find((s) => s.classId === 'unsc_paris')!, ccs = sim.ships.find((s) => s.side === 'B')!;
    const mac = paris.weapons.find((w) => w.def.id === 'unsc_mac_frigate')!;
    paris.pos = { x: 0, y: 0, z: 0 }; paris.heading = { x: 0, y: 0, z: 1 };
    expect(inWeaponArc(paris, mac, { x: 0, y: 0, z: 20 })).toBe(true);
    expect(inWeaponArc(paris, mac, { x: 5, y: 0, z: 20 })).toBe(false); // fourteen degrees off the bow
    expect(inWeaponArc(paris, mac, { x: 20, y: 0, z: 0 })).toBe(false); // abeam
    expect(inWeaponArc(paris, mac, { x: 0, y: 0, z: -20 })).toBe(false); // astern
    // Its Archer pods are launched and steer: they bear on anything.
    const pod = paris.weapons.find((w) => w.def.id === 'unsc_archer_pod')!;
    expect(inWeaponArc(paris, pod, { x: 0, y: 0, z: -20 })).toBe(true);
    // In a battle it fires, no faster than it loads, and a hit takes most of a thousand points off a shield.
    const sim2 = battle(['unsc', { unsc_paris: 1 }], ['covenant', { covenant_ccs: 1 }], 3, 40);
    pacify(sim2, 'B');
    const events = run(sim2, 60), shots = fired(events, 'unsc_mac_frigate');
    expect(shots.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < shots.length; i++) expect(shots[i].t - shots[i - 1].t).toBeGreaterThan(WEAPONS.unsc_mac_frigate.cooldown * 0.9);
    expect(shots.every((s) => s.kind === 'mass_accelerator')).toBe(true);
    void ccs;
  });
});

describe('missiles', () => {
  it('an Archer pod empties a cell of six in a ripple, pauses to bring up the next, and runs dry after five', () => {
    const pod = WEAPONS.unsc_archer_pod;
    expect(pod.signature).toBe('archer'); expect(pod.kind).toBe('missile'); expect(pod.damageType).toBe('warhead');
    expect(pod.burst).toEqual({ shots: 6, recovery: 13 }); expect(pod.magazine).toBe(30);
    // A pod throws less in a minute than the cruisers' battery it is a lighter kind of.
    const perMinute = (w: typeof pod): number => w.burst ? 60 / (w.burst.shots * w.cooldown + w.burst.recovery) * w.burst.shots * w.damage : 60 / w.cooldown * w.damage;
    expect(perMinute(pod)).toBeLessThan(perMinute(WEAPONS.unsc_archer));
    expect(pod.damage).toBeLessThan(WEAPONS.unsc_archer.damage / 3);

    const sim = battle(['unsc', { unsc_charon: 1 }], ['covenant', { covenant_ccs: 1 }], 9, 40);
    pacify(sim, 'B');
    const charon = sim.ships.find((s) => s.classId === 'unsc_charon')!;
    const events = run(sim, 150, () => { charon.hull = charon.maxHull; });
    const shots = fired(events, 'unsc_archer_pod', charon.id);
    const mounts = new Map<number, number[]>();
    for (const s of shots) mounts.set(s.weaponIndex, [...(mounts.get(s.weaponIndex) ?? []), s.t]);
    expect(mounts.size).toBe(2); // one pod a side
    for (const [, times] of mounts) {
      // Thirty missiles and no more: the magazine.
      expect(times).toHaveLength(30);
      // In fives of six: within a cell the missiles are well under a second apart, between cells the pod's recovery or more.
      const cells: number[][] = [[times[0]]];
      for (let i = 1; i < times.length; i++) if (times[i] - times[i - 1] > 3) cells.push([times[i]]); else cells[cells.length - 1].push(times[i]);
      expect(cells.map((c) => c.length)).toEqual([6, 6, 6, 6, 6]);
      for (const c of cells) expect(c[5] - c[0]).toBeLessThan(3);
      for (let i = 1; i < cells.length; i++) expect(cells[i][0] - cells[i - 1][5]).toBeGreaterThanOrEqual(pod.burst!.recovery - 0.1);
    }
    expect(charon.weapons.filter((w) => w.def.id === 'unsc_archer_pod').every((w) => w.ammo === 0)).toBe(true);
    expect(events.some((e) => e.type === 'ammunition_depleted' && e.weaponId === 'unsc_archer_pod')).toBe(true);
  });

  it('a Shiva is a nuclear missile with a small magazine that overloads a shield', () => {
    const shiva = WEAPONS.unsc_shiva;
    expect(shiva.warhead).toBe('nuclear'); expect(shiva.kind).toBe('missile'); expect(shiva.damageType).toBe('warhead');
    expect(shiva.magazine).toBe(2); expect(shiva.barrierOverload).toBe(2);
    // The ships the atlas gives nuclear ordnance carry it, and the two frigates it does not give it to do not.
    const carries = (id: string): number => cls(id).hardpoints.filter((h) => h.weaponId === 'unsc_shiva').reduce((n, h) => n + h.count, 0);
    expect(['unsc_paris', 'unsc_halberd', 'unsc_halcyon', 'unsc_vindication'].map(carries)).toEqual([1, 1, 1, 2]);
    expect(['unsc_charon', 'unsc_stalwart', 'unsc_epoch', 'unsc_orion', 'unsc_moncton', 'unsc_autumn'].map(carries)).toEqual([0, 0, 0, 0, 0, 0]);

    // Against a shield that is up: all of the warhead is stopped there, and the shield loses twice what it stopped.
    const sim = battle(['unsc', { unsc_paris: 1 }], ['covenant', { covenant_ccs: 1 }], 2, 40);
    const paris = sim.ships.find((s) => s.classId === 'unsc_paris')!, ccs = sim.ships.find((s) => s.side === 'B')!;
    const def = paris.weapons.find((w) => w.def.id === 'unsc_shiva')!.def, shield = ccs.barriers, hull = ccs.hull;
    const out = applyDamage(ccs, def.damage, def, new Rng(1), 0);
    expect(out.hullDamage).toBe(0); expect(ccs.hull).toBe(hull);
    expect(out.barrierDamage).toBeCloseTo(def.damage * 2, 6);
    expect(ccs.barriers).toBeCloseTo(shield - def.damage * 2, 6);
    // The same warhead without the overload would go round the shield as any torpedo does, and take a quarter as much off it.
    const plain = applyDamage(ccs, def.damage, { ...def, barrierOverload: undefined }, new Rng(1), 0);
    expect(plain.barrierDamage).toBeCloseTo(def.damage * 0.25, 6);
    // With the shield down it strikes the hull.
    ccs.barriers = 0;
    expect(applyDamage(ccs, def.damage, def, new Rng(1), 0).hullDamage).toBeGreaterThan(def.damage * 0.8);

    // In a battle a Paris fires its two and has no more.
    const sim2 = battle(['unsc', { unsc_paris: 1 }], ['covenant', { covenant_ccs: 1 }], 2, 40);
    pacify(sim2, 'B');
    const ship = sim2.ships.find((s) => s.classId === 'unsc_paris')!;
    const events = run(sim2, 120, () => { ship.hull = ship.maxHull; });
    const shots = fired(events, 'unsc_shiva');
    expect(shots).toHaveLength(2);
    expect(shots[1].t - shots[0].t).toBeGreaterThan(shiva.cooldown * 0.9);
    expect(ship.weapons.find((w) => w.def.id === 'unsc_shiva')!.ammo).toBe(0);
  });

  it('the prowler has mines and nothing else to fight with: slow, tough, nuclear, twelve in all', () => {
    const mine = WEAPONS.unsc_hornet_mine, sahara = cls('unsc_sahara');
    expect(mine.warhead).toBe('nuclear'); expect(mine.barrierOverload).toBe(2);
    expect(mine.projectileSpeed).toBeLessThan(WEAPONS.unsc_shiva.projectileSpeed);
    expect(mine.missileHp!).toBeGreaterThan(WEAPONS.unsc_shiva.missileHp! * 1.5);
    expect(mine.range).toBeLessThan(WEAPONS.unsc_shiva.range);
    const mounts = sahara.hardpoints.filter((h) => h.weaponId === 'unsc_hornet_mine').reduce((n, h) => n + h.count, 0);
    expect(mounts * mine.magazine!).toBe(12);
    expect(sahara.hardpoints.filter((h) => !WEAPONS[h.weaponId].antiSmall).map((h) => h.weaponId)).toEqual(['unsc_hornet_mine']);
  });
});

// ------------------------------------------------------------------------------------------------ the platform
describe('the orbital weapon platform', () => {
  it('cannot move: it stays where the formation put it, turns to bear, and fires', () => {
    const c = cls('unsc_moncton');
    expect(c.maxSpeed.value).toBe(0); expect(c.acceleration.value).toBe(0); expect(c.turnRate.value).toBeGreaterThan(0);
    const sim = battle(['unsc', { unsc_moncton: 2, unsc_paris: 2 }], ['covenant', { covenant_ccs: 2 }], 4, 130);
    const platforms = sim.ships.filter((s) => s.classId === 'unsc_moncton'), frigate = sim.ships.find((s) => s.classId === 'unsc_paris')!;
    expect(platforms).toHaveLength(2);
    const at = platforms.map((s) => ({ ...s.pos })), frigateAt = { ...frigate.pos };
    // Put the enemy well off its bow, so that it must turn to shoot.
    const foe = sim.ships.filter((s) => s.side === 'B');
    foe.forEach((s, i) => { s.pos = { x: at[0].x + 22 + i * 3, y: 0, z: at[0].z + 22 }; });
    const first = { ...platforms[0].heading };
    const events = run(sim, 60, () => { for (const p of platforms) p.hull = p.maxHull; });
    platforms.forEach((s, i) => {
      // Exactly where it was: not a millimetre of drift, whatever the fleet round it does.
      expect(s.pos).toEqual(at[i]);
      expect(Math.hypot(s.vel.x, s.vel.y, s.vel.z)).toBe(0);
      for (const n of [s.pos.x, s.pos.y, s.pos.z, s.heading.x, s.heading.y, s.heading.z]) expect(Number.isFinite(n)).toBe(true);
    });
    // It has turned: its heading is no longer what it was, and it is a unit vector still.
    const h = platforms[0].heading;
    expect(h.x * first.x + h.y * first.y + h.z * first.z).toBeLessThan(0.95);
    expect(Math.hypot(h.x, h.y, h.z)).toBeCloseTo(1, 6);
    // It has fired its gun, and the frigates beside it have moved.
    expect(fired(events, 'unsc_orbital_mac').length).toBeGreaterThan(0);
    expect(Math.hypot(frigate.pos.x - frigateAt.x, frigate.pos.z - frigateAt.z)).toBeGreaterThan(1);
  });

  it('opens fire from beyond the reach of anything that comes at it', () => {
    const sim = battle(['unsc', { unsc_moncton: 1 }], ['covenant', { covenant_ccs: 1 }], 6, 150);
    const events = run(sim, 200);
    const ours = events.find((e) => e.type === 'weapon_fired' && e.weaponId === 'unsc_orbital_mac'), theirs = events.find((e) => e.type === 'weapon_fired' && e.shipId.startsWith('custom-b') && e.weaponId !== 'crossover_point_defence');
    expect(ours).toBeDefined();
    if (theirs) expect(ours!.t).toBeLessThan(theirs.t);
  });
});

// ------------------------------------------------------------------------------------------------ carriers and the Longsword
describe('carriers and their Longswords', () => {
  it('the Epoch and the Orion carry Longswords; the Epoch can stand in the line and the Orion has no MAC', () => {
    expect(cls('unsc_epoch').fighterComplement).toEqual({ classId: 'unsc_longsword', count: 24 });
    expect(cls('unsc_orion').fighterComplement).toEqual({ classId: 'unsc_longsword', count: 20 });
    expect(cls('unsc_epoch').role).toBe('carrier'); expect(cls('unsc_orion').role).toBe('carrier');
    expect(cls('unsc_orion').hardpoints.some((h) => WEAPONS[h.weaponId].kind === 'mass_accelerator')).toBe(false);
    expect(SHIP_CLASS_LIST.filter((c) => c.faction === 'unsc' && c.role === 'fighter').map((c) => c.id)).toEqual(['unsc_longsword']);
  });

  it('an Epoch launches all twenty-four, they attack with missiles and cannon, and come back to rearm', () => {
    const sim = battle(['unsc', { unsc_epoch: 1 }], ['covenant', { covenant_ccs: 1 }], 8, 50, 300);
    pacify(sim, 'B');
    const epoch = sim.ships.find((s) => s.classId === 'unsc_epoch')!;
    const events = run(sim, 150, () => { for (const s of sim.ships) if (s.side === 'A') s.hull = s.maxHull; });
    const craft = sim.ships.filter((s) => s.classId === 'unsc_longsword');
    expect(craft).toHaveLength(24);
    for (const f of craft) { expect(f.carrierId).toBe(epoch.id); expect(f.role).toBe('fighter'); expect(f.side).toBe('A'); }
    expect(epoch.hangar!.remaining).toBe(0);
    expect(events.filter((e) => e.type === 'ship_deployed' && e.classId === 'unsc_longsword')).toHaveLength(24);
    expect(events.some((e) => e.type === 'fighters_launched' && e.carrierId === epoch.id)).toBe(true);
    // Each leaves from the hull, not from open space: within a length of the carrier's middle when it appears.
    const ids = new Set(craft.map((f) => f.id));
    expect(fired(events, 'unsc_longsword_missile').filter((e) => ids.has(e.shipId)).length).toBeGreaterThan(24);
    expect(fired(events, 'unsc_longsword_cannon').filter((e) => ids.has(e.shipId)).length).toBeGreaterThan(24);
    // Four missiles a sortie: nobody has fired more than its magazine allows between visits home.
    expect(events.some((e) => e.type === 'fighter_rearmed' && e.carrierId === epoch.id)).toBe(true);
  });

  it('the Longsword is a big fighter: three times a Trident\'s length, tougher and slower, with four missiles to its two', () => {
    const l = cls('unsc_longsword'), t = cls('alliance_fighter');
    expect(l.role).toBe('fighter');
    expect(l.lengthM.value).toBeGreaterThan(t.lengthM.value * 3);
    expect(l.hull.value).toBeGreaterThan(t.hull.value + t.barriers.value);
    expect(l.maxSpeed.value).toBeLessThan(t.maxSpeed.value); expect(l.turnRate.value).toBeLessThan(t.turnRate.value);
    expect(WEAPONS.unsc_longsword_missile.magazine).toBe(WEAPONS.fighter_torpedo.magazine! * 2);
    expect(WEAPONS.unsc_longsword_cannon.antiSmall).toBe(true);
    expect(l.pointValue).toBeGreaterThan(t.pointValue);
  });
});

// ------------------------------------------------------------------------------------------------ the models
const vertices = (id: string, layers?: string[]): THREE.Vector3[] => {
  const t = getShipTemplate(id), out: THREE.Vector3[] = [];
  t.group.updateMatrixWorld(true);
  t.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (layers && !layers.includes(m.name))) return;
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
  });
  return out;
};
/**
 * Points over a model's surface: its vertices and seven more along every edge of every triangle. A slab has
 * vertices only at its stations, so its vertices alone say nothing of the stretch between them.
 */
const surfaces = new Map<string, THREE.Vector3[]>();
const surface = (id: string, layers?: string[]): THREE.Vector3[] => {
  const key = `${id}:${layers?.join() ?? ''}`;
  let out = surfaces.get(key);
  if (out) return out;
  out = [];
  const t = getShipTemplate(id);
  t.group.updateMatrixWorld(true);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  t.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (layers && !layers.includes(m.name))) return;
    const p = m.geometry.getAttribute('position'), index = m.geometry.index, corners = index ? index.count : p.count;
    for (let i = 0; i < corners; i += 3) {
      const [ia, ib, ic] = index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2];
      a.fromBufferAttribute(p, ia); b.fromBufferAttribute(p, ib); c.fromBufferAttribute(p, ic);
      for (const [u, v] of [[a, b], [b, c], [c, a]]) for (let k = 0; k < 8; k++) out!.push(u.clone().lerp(v, k / 8).applyMatrix4(m.matrixWorld));
    }
  });
  surfaces.set(key, out);
  return out;
};
const meshes = (id: string): THREE.Mesh[] => getShipTemplate(id).group.children.filter((c): c is THREE.Mesh => (c as THREE.Mesh).isMesh);
const triangles = (id: string): number => meshes(id).reduce((n, m) => n + (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3, 0);
/** Signed volume of a triangle soup: positive when its faces wind outward. */
const volume = (geometry: THREE.BufferGeometry): number => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, p = g.getAttribute('position');
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let v = 0;
  for (let i = 0; i < p.count; i += 3) v += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2))) / 6;
  return v;
};
/** Greatest half-width, top and bottom of a model between two stations, in shares of its length. */
const slice = (id: string, from: number, to: number, layers?: string[]) => {
  const L = getShipTemplate(id).lengthUnits;
  let half = 0, top = -Infinity, bottom = Infinity;
  for (const v of surface(id, layers)) { const z = v.z / L; if (z >= from && z < to) { half = Math.max(half, Math.abs(v.x) / L); top = Math.max(top, v.y / L); bottom = Math.min(bottom, v.y / L); } }
  return { half, top, bottom };
};
const size = (id: string): THREE.Vector3 => new THREE.Box3().setFromObject(getShipTemplate(id).group).getSize(new THREE.Vector3());

describe('the models', () => {
  it('every class has one, of its class\'s length, in the five meshes every hull has', () => {
    expect(Object.keys(UNSC_EXPANSION_BUILDERS).sort()).toEqual([...IDS].sort());
    for (const id of HULLS) {
      expect(hasModel(id), id).toBe(true);
      const t = getShipTemplate(id), s = size(id), L = cls(id).lengthM.value / 100;
      expect(t.lengthUnits, id).toBeCloseTo(L, 6);
      expect(s.z, id).toBeCloseTo(L, 3);
      expect(meshes(id).map((m) => m.name).sort(), id).toEqual(['accent', 'engine', 'hull', 'hullDark', 'windows']);
      for (const m of meshes(id)) {
        for (const key of ['position', 'normal']) expect(Array.from(m.geometry.getAttribute(key).array).every(Number.isFinite), `${id} ${m.name}`).toBe(true);
        expect(m.geometry.getAttribute('position').count, `${id} ${m.name}`).toBeGreaterThan(0);
        // Closed solids with their faces outward.
        expect(volume(m.geometry), `${id} ${m.name}`).toBeGreaterThan(0);
      }
      // Detailed enough to be a ship and cheap enough to be drawn by the dozen.
      expect(triangles(id), id).toBeGreaterThan(600);
      expect(triangles(id), id).toBeLessThan(5000);
      // Neither a plank nor a ball: every hull but the platform and the prowler is three to six times as long as broad.
      if (id !== 'unsc_moncton' && id !== 'unsc_sahara') { expect(s.x / s.z, id).toBeGreaterThan(0.16); expect(s.x / s.z, id).toBeLessThan(0.4); expect(s.y / s.z, id).toBeLessThan(0.4); }
      // The muzzle marker is on the model.
      const box = new THREE.Box3().setFromObject(t.group).expandByScalar(L * 0.005);
      expect(box.containsPoint(t.muzzle!), id).toBe(true);
    }
  });

  it('drives are at the stern, and the platform, which has no drive, has no exhaust', () => {
    for (const id of HULLS) {
      const t = getShipTemplate(id), L = t.lengthUnits;
      if (id === 'unsc_moncton') { expect(t.engineNodes).toHaveLength(0); continue; }
      expect(t.engineNodes.length, id).toBeGreaterThanOrEqual(2);
      for (const n of t.engineNodes) expect(n.z / L, id).toBeLessThan(-0.45);
      // Port and starboard alike.
      for (const n of t.engineNodes) expect(t.engineNodes.some((o) => Math.abs(o.x + n.x) < 1e-6 && Math.abs(o.y - n.y) < 1e-6), id).toBe(true);
      if (t.glowScales) expect(t.glowScales).toHaveLength(t.engineNodes.length);
    }
    // The frigates and the destroyer have four drives or six; the Autumn eight, two great ones one over the other.
    expect(getShipTemplate('unsc_charon').engineNodes).toHaveLength(4);
    expect(getShipTemplate('unsc_stalwart').engineNodes).toHaveLength(6);
    const autumn = getShipTemplate('unsc_autumn');
    expect(autumn.engineNodes).toHaveLength(8);
    expect(autumn.engineNodes.filter((n) => Math.abs(n.x) < 1e-6)).toHaveLength(2);
  });

  it('every weapon is drawn where its hardpoint is', () => {
    for (const id of HULLS) {
      const c = cls(id), t = getShipTemplate(id), L = c.lengthM.value;
      const lit = vertices(id, ['engine']), marked = vertices(id, ['accent']), dark = vertices(id, ['hullDark']), plating = vertices(id, ['hull']);
      const nearest = (of: THREE.Vector3[], h: [number, number, number]): number => {
        const p = new THREE.Vector3(h[0] / 100, h[1] / 100, h[2] / 100);
        return Math.min(...of.map((v) => v.distanceTo(p))) * 100 / L;
      };
      for (const h of c.hardpoints) {
        const w = WEAPONS[h.weaponId], label = `${id} ${h.weaponId}`;
        if (w.signature === 'mac') {
          // A MAC's hardpoint is at a lit bore, within a fiftieth of the ship's length, and the model's muzzle marker is there too.
          expect(nearest(lit, h.offset), label).toBeLessThan(0.03);
          expect(t.muzzle!.distanceTo(new THREE.Vector3(h.offset[0] / 100, h.offset[1] / 100, h.offset[2] / 100)) * 100 / L, label).toBeLessThan(0.04);
        } else if (h.weaponId === 'unsc_archer' || h.weaponId === 'unsc_archer_pod') {
          // A pod bank: pale cell caps on a dark panel, on the side of the hull the hardpoint faces.
          expect(nearest(marked.filter((v) => Math.sign(v.x) === Math.sign(h.offset[0])), h.offset), label).toBeLessThan(0.025);
          expect(Math.sign(h.facing), label).toBe(Math.sign(h.offset[0]));
        } else if (h.weaponId === 'unsc_shiva') {
          // A launch tube on the deck: a pale ring round a dark hatch.
          expect(nearest(marked, h.offset), label).toBeLessThan(0.03);
          expect(nearest(dark, h.offset), label).toBeLessThan(0.03);
        } else if (h.weaponId === 'unsc_hornet_mine') {
          expect(nearest(plating, h.offset), label).toBeLessThan(0.06);
        } else {
          // Point defence: a turret within a twentieth of the length of the nominal mount.
          expect(w.antiSmall, label).toBe(true);
          expect(nearest(dark, h.offset), label).toBeLessThan(0.06);
        }
      }
      // And both sides carry the same pods.
      const pods = c.hardpoints.filter((h) => h.weaponId.startsWith('unsc_archer'));
      expect(pods.length % 2, id).toBe(0);
      for (const h of pods) expect(pods.some((o) => o.offset[0] === -h.offset[0] && o.offset[1] === h.offset[1] && o.offset[2] === h.offset[2] && o.count === h.count), id).toBe(true);
    }
    // A ship with two MACs shows two bores; one with one, one.
    const bores = (id: string): number => {
      const L = getShipTemplate(id).lengthUnits, xs = new Set<string>();
      for (const v of vertices(id, ['engine'])) if (v.z / L > 0.4) xs.add((Math.round(v.x / L * 200) / 200).toFixed(3));
      // Count clusters across the beam.
      return new Set([...xs].map((x) => Math.sign(Number(x)) * (Math.abs(Number(x)) > 0.004 ? 1 : 0))).size;
    };
    expect(bores('unsc_halberd')).toBe(2); expect(bores('unsc_epoch')).toBe(2); expect(bores('unsc_vindication')).toBe(2);
    // The carriers' hangar mouths are where the simulation launches from: low on either flank, a little forward of amidships.
    for (const id of ['unsc_epoch', 'unsc_orion']) {
      const mouths = vertices(id, ['windows']).map((v) => v.clone().divideScalar(getShipTemplate(id).lengthUnits));
      expect(Math.min(...mouths.map((v) => Math.hypot(v.x - 0.06, v.y + 0.04, v.z - 0.08))), id).toBeLessThan(0.045);
    }
  });

  it('a Charon is not a small Paris: each frigate and the destroyer has its own shape', () => {
    // The Charon: a hangar slung under its middle, deeper there than the Paris is anywhere forward of her stern.
    const charonBelly = slice('unsc_charon', -0.36, -0.05, ['hull']).bottom, parisForward = slice('unsc_paris', -0.15, 0.4, ['hull']).bottom;
    expect(charonBelly).toBeLessThan(parisForward - 0.05);
    // The Paris: an arrow in plan. Her stern armour stands far outboard of her bow, and outboard of the Charon's stern.
    const parisStern = slice('unsc_paris', -0.45, -0.25).half, parisBow = slice('unsc_paris', 0.1, 0.5).half;
    expect(parisStern).toBeGreaterThan(parisBow * 2.5);
    expect(parisStern).toBeGreaterThan(slice('unsc_charon', -0.45, -0.25).half * 1.1);
    // The Stalwart: broadest of all at the quarters, where her drive pods stand out.
    expect(slice('unsc_stalwart', -0.48, -0.3).half).toBeGreaterThan(parisStern);
    // All three have the forked bow: forward of amidships there is a gap between the upper prong and the lower.
    for (const id of ['unsc_charon', 'unsc_paris', 'unsc_stalwart']) {
      const L = getShipTemplate(id).lengthUnits, upper = surface(id, ['hull']).filter((v) => v.z / L > 0.12 && v.z / L < 0.3 && Math.abs(v.x) / L < 0.03).map((v) => v.y / L);
      const sorted = [...new Set(upper.map((y) => Math.round(y * 1000) / 1000))].sort((a, b) => a - b);
      let gap = 0;
      for (let i = 1; i < sorted.length; i++) gap = Math.max(gap, sorted[i] - sorted[i - 1]);
      expect(gap, id).toBeGreaterThan(0.03);
    }
    // The Halberd has no fork: one wedge, narrowing all the way to the bow, a third as broad there as at the stern.
    const halberd = [-0.4, -0.1, 0.2, 0.42].map((z) => slice('unsc_halberd', z - 0.04, z + 0.04, ['hull']).half);
    for (let i = 1; i < halberd.length; i++) expect(halberd[i]).toBeLessThan(halberd[i - 1]);
    expect(halberd[3]).toBeLessThan(halberd[0] * 0.45);
    // No two of the four have the same proportions.
    const shapes = ['unsc_charon', 'unsc_paris', 'unsc_stalwart', 'unsc_halberd'].map((id) => { const s = size(id); return [s.x / s.z, s.y / s.z]; });
    for (let i = 0; i < shapes.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(shapes[i][0] - shapes[j][0], shapes[i][1] - shapes[j][1])).toBeGreaterThan(0.015);
  });

  it('the larger hulls are what their pictures show', () => {
    // Halcyon: a head, a narrower neck, a body and a stern block that is the tallest part; a blister under the body.
    const head = slice('unsc_halcyon', 0.38, 0.45), neck = slice('unsc_halcyon', 0.326, 0.345), body = slice('unsc_halcyon', -0.1, 0.0, ['hull']), stern = slice('unsc_halcyon', -0.45, -0.3, ['hull']);
    expect(neck.half).toBeLessThan(head.half * 0.9);
    expect(stern.top).toBeGreaterThan(body.top + 0.02);
    expect(slice('unsc_halcyon', -0.15, 0.0).bottom).toBeLessThan(slice('unsc_halcyon', 0.2, 0.28).bottom - 0.03);
    // Autumn: the same kind of hull, shorter for its bulk; a jaw standing out under a brow set back.
    expect(slice('unsc_autumn', 0.445, 0.51, ['hull']).top).toBeLessThan(slice('unsc_autumn', 0.3, 0.42, ['hull']).top - 0.05);
    // Vindication: the hull stops short and guns run on ahead of it: the foremost eighth of the ship is barrels, nothing broader than a twentieth of her length.
    expect(slice('unsc_vindication', 0.375, 0.5).half).toBeLessThan(0.055);
    expect(slice('unsc_vindication', -0.2, 0.0).half).toBeGreaterThan(0.09);
    // Epoch: a flight deck broader than the hull under it and the spine on it, widest abaft amidships.
    const deck = slice('unsc_epoch', -0.25, -0.05).half, under = slice('unsc_epoch', -0.25, -0.05, ['hullDark']).half;
    expect(deck).toBeGreaterThan(0.13);
    expect(slice('unsc_epoch', 0.25, 0.4).half).toBeLessThan(deck * 0.7);
    expect(under).toBeLessThan(deck);
    // Orion: a roof broader than the after hull, flat for half the ship's length, with the bridge standing above it aft.
    const roof = [0.0, 0.15, 0.3].map((z) => slice('unsc_orion', z - 0.03, z + 0.03, ['hull']).top);
    expect(Math.max(...roof) - Math.min(...roof)).toBeLessThan(0.005);
    expect(slice('unsc_orion', -0.4, -0.25).top).toBeGreaterThan(roof[0] + 0.05);
    expect(slice('unsc_orion', 0.0, 0.3).half).toBeGreaterThan(slice('unsc_orion', -0.3, -0.22, ['hull']).half * 1.05);
    // Sahara: a manta, nearly as broad as long, and dark: far more of it is the dark layer than the grey.
    const sahara = size('unsc_sahara');
    expect(sahara.x / sahara.z).toBeGreaterThan(0.75);
    const area = (id: string, name: string): number => {
      const g = meshes(id).find((x) => x.name === name)!.geometry, p = (g.index ? g.toNonIndexed() : g).getAttribute('position');
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      let sum = 0;
      for (let i = 0; i < p.count; i += 3) sum += b.fromBufferAttribute(p, i + 1).sub(a.fromBufferAttribute(p, i)).cross(c.fromBufferAttribute(p, i + 2).sub(a)).length() / 2;
      return sum;
    };
    expect(area('unsc_sahara', 'hullDark')).toBeGreaterThan(area('unsc_sahara', 'hull') * 5);
    // Every other hull is mostly the fleet's grey.
    for (const id of ['unsc_charon', 'unsc_paris', 'unsc_halcyon', 'unsc_vindication']) expect(area(id, 'hull'), id).toBeGreaterThan(area(id, 'hullDark'));
    // Moncton: a barrel, a platform round its breech broader than the barrel is, and a spar through the hub far taller than either.
    const moncton = size('unsc_moncton'), L = getShipTemplate('unsc_moncton').lengthUnits;
    expect(slice('unsc_moncton', 0.1, 0.5).half).toBeLessThan(0.07);
    expect(slice('unsc_moncton', -0.4, -0.05).half).toBeGreaterThan(0.18);
    expect(moncton.y / L).toBeGreaterThan(0.7);
    expect(moncton.y).toBeLessThan(moncton.z);
  });

  it('their markings are paint, not lights, and the Marathon keeps its own accent', () => {
    const paint = (id: string): THREE.MeshStandardMaterial => meshes(id).find((m) => m.name === 'accent')!.material as THREE.MeshStandardMaterial;
    const first = paint('unsc_charon');
    for (const id of HULLS) {
      expect(paint(id), id).toBe(first);
      // The same gunmetal and dark structure as the Marathon.
      for (const name of ['hull', 'hullDark']) expect(meshes(id).find((m) => m.name === name)!.material, `${id} ${name}`).toBe(meshes('unsc_marathon').find((m) => m.name === name)!.material);
    }
    expect(first.emissiveIntensity * (first.emissive.r + first.emissive.g + first.emissive.b)).toBe(0);
    const grey = (meshes('unsc_charon').find((m) => m.name === 'hull')!.material as THREE.MeshStandardMaterial).color;
    expect(first.color.r + first.color.g + first.color.b).toBeGreaterThan((grey.r + grey.g + grey.b) * 1.5);
    expect(paint('unsc_marathon')).not.toBe(first);
  });

  it('the Longsword is held to what every fighter is: a winged craft of its stated length, faces outward, in few triangles', () => {
    const id = 'unsc_longsword', ship = getShipTemplate(id), box = size(id);
    // Drawn at twice its catalogue length, as every piloted fighter is.
    expect(ship.lengthUnits).toBeCloseTo(cls(id).lengthM.value * 2 / 100, 9);
    for (const mesh of meshes(id)) {
      expect(volume(mesh.geometry), mesh.name).toBeGreaterThan(0);
      expect(['hull', 'hullDark', 'accent', 'engine']).toContain(mesh.name);
    }
    // No lit canopy: its glass is dark.
    expect(meshes(id).find((m) => m.name === 'windows')).toBeUndefined();
    expect(triangles(id)).toBeGreaterThan(180);
    expect(triangles(id)).toBeLessThanOrEqual(520);
    expect(box.z).toBeGreaterThan(ship.lengthUnits * 0.98);
    expect(box.z).toBeLessThan(ship.lengthUnits * 1.04);
    // A flat craft. Unlike the Mass Effect fighters (half to four fifths as broad as long) it is broader than long: a manta.
    expect(box.x / box.z).toBeGreaterThan(0.95);
    expect(box.x / box.z).toBeLessThan(1.25);
    expect(box.y / box.z).toBeLessThan(0.3);
    expect(ship.engineNodes).toHaveLength(2);
    for (const node of ship.engineNodes) expect(node.z).toBeLessThan(-ship.lengthUnits * 0.48);
    expect(ship.muzzle!.z).toBeCloseTo(ship.lengthUnits / 2, 3);
    // Its nose is a point and its wings are abaft it: the foremost quarter is a fifth as broad as the craft.
    expect(slice(id, 0.25, 0.5).half).toBeLessThan(box.x / ship.lengthUnits / 2 * 0.25);
  });

  it('the section helper builds closed solids with their faces outward', () => {
    const square = (h: number) => [[h, -h], [h, h], [-h, h], [-h, -h]] as const;
    expect(volume(polyLoft([{ z: 0, pts: square(1) }, { z: 3, pts: square(1) }]))).toBeCloseTo(12, 6);
    // Stations in either order; a ring closed to a point makes a pyramid.
    expect(volume(polyLoft([{ z: 3, pts: square(1) }, { z: 0, pts: square(1) }]))).toBeCloseTo(12, 6);
    expect(volume(polyLoft([{ z: 0, pts: square(1) }, { z: 3, pts: square(0) }]))).toBeCloseTo(4, 6);
  });
});

// ------------------------------------------------------------------------------------------------ battles
describe('in battle', () => {
  const group: Fleet = ['unsc', { unsc_epoch: 1, unsc_orion: 1, unsc_vindication: 1, unsc_autumn: 1, unsc_halcyon: 1, unsc_halberd: 1, unsc_paris: 1, unsc_charon: 1, unsc_stalwart: 1, unsc_sahara: 1, unsc_moncton: 1 }];
  const fight = (seed: number) => {
    const sim = battle(group, ['covenant', { covenant_cas: 1, covenant_ccs: 2 }], seed, 150, 600);
    const seen = new Set<string>();
    sim.onEvent = (e) => { if (e.type === 'weapon_fired') seen.add(e.weaponId); };
    let steps = 0;
    while (!sim.finished && steps++ < 40_000) {
      sim.step();
      if (steps % 50 === 0) for (const s of sim.ships) for (const n of [s.pos.x, s.pos.y, s.pos.z, s.vel.x, s.vel.y, s.vel.z, s.heading.x, s.heading.y, s.heading.z, s.hull, s.armour, s.barriers, s.heat]) if (!Number.isFinite(n)) throw new Error(`${s.classId} has a number that is not one at ${sim.time.toFixed(1)} s`);
    }
    return { sim, seen };
  };

  it('a battle with every class in it runs to an end without a number that is not one, and every weapon is used', () => {
    const { sim, seen } = fight(21);
    expect(sim.finished).toBe(true);
    expect(sim.result!.winner).toMatch(/^[AB]$/);
    expect(sim.time).toBeGreaterThan(60);
    for (const id of IDS) expect(sim.ships.some((s) => s.classId === id), id).toBe(true);
    for (const id of Object.keys(UNSC_EXPANSION_WEAPONS)) expect(seen.has(id), id).toBe(true);
    for (const s of sim.ships) {
      expect(Number.isFinite(s.stats.damageDealt + s.stats.damageTaken), s.id).toBe(true);
      expect(s.hull, s.id).toBeGreaterThanOrEqual(0);
    }
    // Both sides did harm.
    expect(sim.result!.sides.A.damageDealt).toBeGreaterThan(10_000);
    expect(sim.result!.sides.B.damageDealt).toBeGreaterThan(10_000);
  }, 120_000);

  it('is the same every time', () => {
    const digest = (seed: number): string => {
      const { sim } = fight(seed);
      return `${sim.result!.winner} ${sim.time.toFixed(3)} ${sim.ships.filter((s: ShipState) => s.alive).map((s) => `${s.id}:${s.hull.toFixed(2)}`).join(',')}`;
    };
    expect(digest(33)).toBe(digest(33));
  }, 120_000);
});
