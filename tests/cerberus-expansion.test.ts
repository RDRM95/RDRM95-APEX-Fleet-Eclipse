import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Rng } from '@/core/rng';
import { CERBERUS_EXPANSION_SHIPS, CERBERUS_EXPANSION_WEAPONS } from '@/data/cerberusExpansion';
import { SHIP_CLASSES } from '@/data/ships';
import { WEAPONS } from '@/data/weapons';
import { getShipTemplate, hasModel } from '@/rendering/ships';
import { buildCustomBattle, type CustomFleetInput } from '@/scenarios';
import { shipEngagementRange } from '@/simulation/ai';
import { BattleSimulation } from '@/simulation/battle';
import { baysOf } from '@/simulation/carrierBays';
import { applyDamage } from '@/simulation/damage';
import type { BattleEvent, ShipState } from '@/simulation/types';
import { isShipAllowedInRules } from '@/timelines/lore';
import { getPreset } from '@/timelines/presets';
import { applyRulesToWeapon } from '@/timelines/rules';

/**
 * Cerberus's navy fleshed out (18 Dec 2026). The owner: "your task is to flesh out Alliance and Cerberus Ships,
 * weapons variety, capabiltiy, guns and orbital placements".
 *
 * Five classes and six weapons, all the simulator's own (AU): a strike carrier, an electronic-warfare frigate, a
 * heavy cruiser, and two emplacements that do not move. What is held here: that they exist with figures that
 * stand in a sane relation to their neighbours and say honestly what they are; that strict lore leaves them out;
 * that each has a model of its length whose guns are where its hardpoints say; and that each weapon does what its
 * description claims, in a battle and not only on paper.
 */
const SHIPS = ['cerberus_nemesis', 'cerberus_atlas', 'cerberus_carrier', 'cerberus_defence_platform', 'cerberus_sentry_battery'] as const;
const GUNS = ['cerberus_thanix', 'cerberus_overload_torpedo', 'cerberus_turret_battery', 'cerberus_rapid_battery', 'cerberus_platform_gun', 'cerberus_station_torpedo'] as const;
const EMPLACEMENTS = ['cerberus_defence_platform', 'cerberus_sentry_battery'] as const;

type Counts = Record<string, number>;
const fleet = (faction: 'cerberus' | 'alliance', counts: Counts): CustomFleetInput => ({ faction, name: faction, formation: 'line_abreast', counts });
const battle = (cerberus: Counts, alliance: Counts, seed = 1, rulesId = 'canon_me3', extraB?: Counts) => buildCustomBattle({
  seed, rulesId, environment: 'deep_space', startingDistanceKm: 90, maxDuration: 900,
  sideA: fleet('alliance', alliance), sideB: fleet('cerberus', cerberus), ...(extraB ? { extraB: [fleet('cerberus', extraB)] } : {}),
});
type Fired = Extract<BattleEvent, { type: 'weapon_fired' }>;
type Impact = Extract<BattleEvent, { type: 'projectile_impact' }>;
/** Fight for up to `seconds`, calling `each` after every step. */
function fight(config: ReturnType<typeof battle>, seconds: number, each?: (sim: BattleSimulation) => void): BattleSimulation {
  const sim = new BattleSimulation(config);
  while (!sim.result && sim.time < seconds) { sim.step(); each?.(sim); }
  return sim;
}
const fired = (sim: BattleSimulation, weaponId: string): Fired[] => sim.events.filter((e): e is Fired => e.type === 'weapon_fired' && e.weaponId === weaponId);
const impacts = (sim: BattleSimulation, weaponId: string): Impact[] => sim.events.filter((e): e is Impact => e.type === 'projectile_impact' && e.weaponId === weaponId);
const finite = (sim: BattleSimulation): boolean => sim.ships.every(s => [s.pos.x, s.pos.y, s.pos.z, s.vel.x, s.vel.y, s.vel.z, s.heading.x, s.heading.y, s.heading.z, s.hull, s.barriers, s.armour, s.heat].every(Number.isFinite));
/** A hull standing still with its barriers up, for striking with one weapon. */
function target(classId: string): ShipState {
  return new BattleSimulation(battle({ cerberus_cruiser: 1 }, { [classId]: 1 })).ships.find(s => s.classId === classId)!;
}
const effective = (weaponId: string) => applyRulesToWeapon(WEAPONS[weaponId], 'cerberus', SHIP_CLASSES.cerberus_cruiser, getPreset('canon_me3'), WEAPONS);

describe('the catalogue', () => {
  it('merges five regular classes, the Klendagon prototype and six expansion weapons', () => {
    expect(Object.keys(CERBERUS_EXPANSION_SHIPS).sort()).toEqual([...SHIPS, 'cerberus_klendagon'].sort());
    expect(Object.keys(CERBERUS_EXPANSION_WEAPONS).sort()).toEqual([...GUNS].sort());
    for (const id of SHIPS) { expect(SHIP_CLASSES[id]).toBe(CERBERUS_EXPANSION_SHIPS[id]); expect(SHIP_CLASSES[id].id).toBe(id); expect(SHIP_CLASSES[id].faction).toBe('cerberus'); }
    for (const id of GUNS) { expect(WEAPONS[id]).toBe(CERBERUS_EXPANSION_WEAPONS[id]); expect(WEAPONS[id].id).toBe(id); }
  });

  it('says of every class, figure and weapon that it is the simulator\'s own, and why', () => {
    for (const id of SHIPS) {
      const c = SHIP_CLASSES[id];
      expect(c.designProvenance.provenance, id).toBe('AU_MODIFIED');
      expect(c.designProvenance.note, id).toMatch(/not modelled from any picture/);
      expect(c.name, id).not.toMatch(/\bAU\b/);
      for (const key of ['lengthM', 'hull', 'armour', 'barriers', 'barrierRegen', 'maxSpeed', 'acceleration', 'turnRate', 'sensorRange'] as const) {
        expect(c[key].provenance, `${id} ${key}`).toBe('AU_MODIFIED');
        expect(c[key].note?.length ?? 0, `${id} ${key}`).toBeGreaterThan(10);
        expect(Number.isFinite(c[key].value) && c[key].value >= 0, `${id} ${key}`).toBe(true);
      }
      for (const h of c.hardpoints) expect(WEAPONS[h.weaponId], `${id} ${h.weaponId}`).toBeDefined();
      expect(c.description.length, id).toBeGreaterThan(80);
    }
    for (const id of GUNS) {
      expect(WEAPONS[id].provenance.provenance, id).toBe('AU_MODIFIED');
      expect(WEAPONS[id].name, id).not.toMatch(/\bAU\b/);
    }
    // What rests on memory of the setting, not on the owner's atlas, says so.
    for (const id of EMPLACEMENTS) expect(SHIP_CLASSES[id].designProvenance.note).toMatch(/from recollection; not checked against a source/);
    for (const id of ['cerberus_platform_gun', 'cerberus_thanix'] as const) expect(WEAPONS[id].provenance.note).toMatch(/rom recollection.*not checked against a source/);
  });

  it('strict lore leaves all five out, and other rules field them', () => {
    const strict = getPreset('strict_lore');
    for (const id of SHIPS) {
      expect(isShipAllowedInRules(SHIP_CLASSES[id], strict), id).toBe(false);
      expect(() => battle({ [id]: 1 }, { alliance_cruiser: 1 }, 1, 'strict_lore'), id).toThrow(/Strict Lore excludes/);
      expect(isShipAllowedInRules(SHIP_CLASSES[id], getPreset('canon_me3')), id).toBe(true);
    }
    // The canon Cerberus hulls are still strict lore's.
    for (const id of ['cerberus_cruiser', 'cerberus_frigate', 'cerberus_fighter']) expect(isShipAllowedInRules(SHIP_CLASSES[id], strict), id).toBe(true);
  });

  it('each class stands where it should among its neighbours', () => {
    const c = SHIP_CLASSES;
    const tough = (id: string): number => c[id].hull.value + c[id].barriers.value;
    // The Nemesis: a frigate, harder to hit and longer-sighted than the Cerberus frigate, easier than the Phantom.
    expect(c.cerberus_nemesis.role).toBe('frigate');
    expect(c.cerberus_nemesis.signature).toBeLessThan(c.cerberus_frigate.signature);
    expect(c.cerberus_nemesis.ecm).toBeGreaterThan(c.cerberus_frigate.ecm);
    expect(c.cerberus_nemesis.ecm).toBeLessThan(c.cerberus_phantom.ecm);
    expect(c.cerberus_nemesis.sensorRange.value).toBeGreaterThan(Math.max(c.cerberus_frigate.sensorRange.value, c.cerberus_cruiser.sensorRange.value));
    expect(c.cerberus_nemesis.pointValue).toBeGreaterThan(c.cerberus_frigate.pointValue);
    expect(c.cerberus_nemesis.pointValue).toBeLessThan(c.cerberus_cruiser.pointValue);
    // Its guns are weak: one frigate gun. Its tubes are the overload torpedo's.
    expect(c.cerberus_nemesis.hardpoints.filter(h => !WEAPONS[h.weaponId].antiSmall && WEAPONS[h.weaponId].kind === 'mass_accelerator').map(h => [h.weaponId, h.count])).toEqual([['cerberus_frigate_main', 1]]);
    expect(c.cerberus_nemesis.hardpoints.filter(h => h.weaponId === 'cerberus_overload_torpedo').reduce((n, h) => n + h.count, 0)).toBe(4);
    // The Atlas: between the cruiser and the dreadnought in everything, slower than the cruiser, with a Thanix cannon.
    expect(c.cerberus_atlas.role).toBe('cruiser');
    for (const key of ['lengthM', 'hull', 'armour', 'barriers'] as const) {
      expect(c.cerberus_atlas[key].value, key).toBeGreaterThan(c.cerberus_cruiser[key].value);
      expect(c.cerberus_atlas[key].value, key).toBeLessThan(c.cerberus_dreadnought[key].value);
    }
    expect(c.cerberus_atlas.maxSpeed.value).toBeLessThan(c.cerberus_cruiser.maxSpeed.value);
    expect(c.cerberus_atlas.maxSpeed.value).toBeGreaterThan(c.cerberus_dreadnought.maxSpeed.value);
    expect(c.cerberus_atlas.pointValue).toBeGreaterThan(c.cerberus_cruiser.pointValue * 2);
    expect(c.cerberus_atlas.pointValue).toBeLessThan(c.cerberus_dreadnought.pointValue);
    expect(c.cerberus_atlas.hardpoints.map(h => h.weaponId)).toEqual(expect.arrayContaining(['cerberus_thanix', 'cerberus_cruiser_main', 'cerberus_rapid_battery', 'gardian']));
    // The carrier: Cerberus's fighters at last have a ship. Smaller than the Alliance carrier in hull, wing and price.
    expect(c.cerberus_carrier.role).toBe('carrier');
    expect(c.cerberus_carrier.fighterComplement).toEqual({ classId: 'cerberus_fighter', count: 16 });
    expect(Object.values(c).filter(s => s.faction === 'cerberus' && s.fighterComplement).map(s => s.id)).toEqual(['cerberus_carrier']);
    expect(c.cerberus_carrier.fighterComplement!.count).toBeLessThan(c.alliance_carrier.fighterComplement!.count);
    expect(tough('cerberus_carrier')).toBeLessThan(tough('alliance_carrier'));
    expect(c.cerberus_carrier.pointValue).toBeLessThan(c.alliance_carrier.pointValue);
    expect(c.cerberus_carrier.pointValue).toBeGreaterThan(c.cerberus_cruiser.pointValue);
    // The emplacements: they cannot move, they can turn, and the gun platform is armoured beyond any cruiser.
    for (const id of EMPLACEMENTS) {
      expect(c[id].maxSpeed.value, id).toBe(0);
      expect(c[id].acceleration.value, id).toBe(0);
      expect(c[id].turnRate.value, id).toBeGreaterThan(0);
      expect(c[id].fighterComplement, id).toBeUndefined();
    }
    expect(c.cerberus_defence_platform.armour.value).toBeGreaterThan(c.cerberus_atlas.armour.value);
    expect(c.cerberus_sentry_battery.pointValue).toBeLessThan(c.cerberus_defence_platform.pointValue);
    // No ship here out-jams the Phantom, which the catalogue says is the hardest to hit.
    for (const id of SHIPS) expect(c[id].ecm, id).toBeLessThan(c.cerberus_phantom.ecm);
  });

  it('each weapon is what it is called, against the weapons it was set beside', () => {
    const w = WEAPONS, burst = (id: string): number => w[id].damage * (w[id].beamDuration ?? 1);
    // The Thanix cannon: its own family, heavier than the frigate's, and it reaches a cruiser's station.
    expect(w.cerberus_thanix.kind).toBe('thanix');
    expect(w.cerberus_thanix.damageType).toBe('thanix_stream');
    expect(burst('cerberus_thanix')).toBeGreaterThan(burst('alliance_thanix'));
    expect(burst('cerberus_thanix')).toBeLessThan(burst('alliance_thanix') * 2);
    expect(w.cerberus_thanix.cooldown).toBeGreaterThan(w.alliance_thanix.cooldown);
    // The overload torpedo: marked as one, guided, and its strike on a hull is a fraction of a disruptor torpedo's.
    expect(w.cerberus_overload_torpedo.signature).toBe('overload');
    expect(w.cerberus_overload_torpedo.kind).toBe('disruptor_torpedo');
    expect(w.cerberus_overload_torpedo.barrierOverload).toBeGreaterThan(1);
    expect(w.cerberus_overload_torpedo.damage).toBeLessThan(w.disruptor_torpedo.damage / 3);
    expect(w.cerberus_overload_torpedo.missileHp).toBeGreaterThan(w.disruptor_torpedo.missileHp!);
    // The sentry turret is for small craft; the rapid battery is for ships and is no capital-killer; both train widely.
    expect(w.cerberus_turret_battery.antiSmall).toBe(true);
    expect(w.cerberus_turret_battery.range).toBeGreaterThan(w.gardian.range);
    expect(w.cerberus_rapid_battery.antiSmall).toBe(false);
    expect(w.cerberus_rapid_battery.antiCapital).toBe(false);
    for (const id of ['cerberus_turret_battery', 'cerberus_rapid_battery']) expect(w[id].arc, id).toBeGreaterThanOrEqual(300);
    expect(w.cerberus_rapid_battery.cooldown).toBeLessThan(w.alliance_broadside.cooldown / 2);
    expect(w.cerberus_rapid_battery.damage).toBeLessThan(w.alliance_broadside.damage);
    // The platform gun: under a dreadnought's round, slower, and it out-reaches every gun of the canon navies.
    expect(w.cerberus_platform_gun.damage).toBeLessThan(w.alliance_dn_main.damage);
    expect(w.cerberus_platform_gun.cooldown).toBeGreaterThan(w.alliance_dn_main.cooldown);
    expect(w.cerberus_platform_gun.range).toBeGreaterThan(w.alliance_dn_main.range);
    // The station torpedo: more than twice a disruptor torpedo, further, tougher, and few.
    expect(w.cerberus_station_torpedo.damage).toBeGreaterThan(w.disruptor_torpedo.damage * 2);
    expect(w.cerberus_station_torpedo.range).toBeGreaterThan(w.disruptor_torpedo.range * 2);
    expect(w.cerberus_station_torpedo.magazine!).toBeLessThan(w.disruptor_torpedo.magazine!);
    for (const id of GUNS) for (const key of ['damage', 'cooldown', 'range', 'accuracy', 'heat'] as const) expect(w[id][key], `${id} ${key}`).toBeGreaterThan(0);
  });
});

describe('the models', () => {
  const size = (id: string): THREE.Vector3 => new THREE.Box3().setFromObject(getShipTemplate(id).group).getSize(new THREE.Vector3());
  /** The distance in metres from a point in a hull's frame to the nearest vertex of the meshes named. */
  const nearest = (id: string, at: readonly [number, number, number], names: string[]): number => {
    const p = new THREE.Vector3(...at), v = new THREE.Vector3();
    let best = Infinity;
    getShipTemplate(id).group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !names.includes(mesh.name)) return;
      const position = mesh.geometry.getAttribute('position');
      for (let i = 0; i < position.count; i++) best = Math.min(best, v.fromBufferAttribute(position, i).multiplyScalar(100).distanceTo(p));
    });
    return best;
  };

  it('each class has one, of its length, in five meshes, with its drives marked and no broken vertex', () => {
    for (const id of SHIPS) {
      expect(hasModel(id), id).toBe(true);
      const built = getShipTemplate(id), length = SHIP_CLASSES[id].lengthM.value / 100;
      expect(built.lengthUnits, id).toBeCloseTo(length, 6);
      expect(Math.abs(size(id).z - length) / length, id).toBeLessThan(0.005);
      const names: string[] = [];
      built.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) names.push(o.name); });
      expect(names.sort(), id).toEqual(['accent', 'engine', 'hull', 'hullDark', 'windows']);
      expect(built.engineNodes.length, id).toBeGreaterThan(0);
      // The exhausts are at the stern.
      for (const n of built.engineNodes) expect(n.z, id).toBeLessThan(-length * 0.45);
      built.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        for (const name of ['position', 'normal']) {
          const a = mesh.geometry.getAttribute(name).array as Float32Array;
          expect(a.every(Number.isFinite), `${id} ${o.name} ${name}`).toBe(true);
        }
      });
    }
  });

  it('every gun, tube and turret is drawn where its hardpoint says it is', () => {
    const fittings = ['hullDark', 'accent', 'windows'];
    for (const id of SHIPS) {
      for (const h of SHIP_CLASSES[id].hardpoints) {
        // One mount: its own geometry within a few metres. Several at one hardpoint: the hardpoint is the middle of the group.
        const within = h.count === 1 ? 8 : 30;
        expect(nearest(id, h.offset, fittings), `${id} ${h.weaponId} at ${h.offset.join(', ')}`).toBeLessThan(within);
        // And no hardpoint is outside the hull's own extent.
        const s = size(id);
        expect(Math.abs(h.offset[0]), `${id} ${h.weaponId} x`).toBeLessThanOrEqual(s.x * 50 + 1);
        expect(Math.abs(h.offset[2]), `${id} ${h.weaponId} z`).toBeLessThanOrEqual(s.z * 50 + 1);
      }
    }
    // A main gun fires from the fore end of what carries it.
    expect(SHIP_CLASSES.cerberus_defence_platform.hardpoints[0].offset[2]).toBeGreaterThan(150);
    expect(getShipTemplate('cerberus_atlas').muzzle!.z).toBeGreaterThan(3.3);
  });

  it('the carrier\'s hangar mouths are where the simulator launches its fighters, and they are lit', () => {
    const bays = baysOf('cerberus_carrier'), L = SHIP_CLASSES.cerberus_carrier.lengthM.value;
    expect(bays).toHaveLength(2);
    for (const bay of bays) expect(nearest('cerberus_carrier', [bay.at.x * L, bay.at.y * L, bay.at.z * L], ['windows'])).toBeLessThan(20);
  });

  it('each has its own outline: a flat carrier, a broad cruiser, a narrow frigate, and emplacements that are not ships', () => {
    const carrier = size('cerberus_carrier'), atlas = size('cerberus_atlas'), nemesis = size('cerberus_nemesis'), platform = size('cerberus_defence_platform'), battery = size('cerberus_sentry_battery');
    // The Atlas is broad for its length, where the cruiser of the line is a dart; the carrier is broader than it is deep.
    expect(atlas.x / atlas.z).toBeGreaterThan(0.3);
    expect(carrier.x / carrier.y).toBeGreaterThan(1.4);
    expect(nemesis.x / nemesis.z).toBeLessThan(0.35);
    // The platform is a gun in a cross of vanes: as tall as it is wide, and its foremost third is barrel and nothing else.
    expect(platform.x / platform.y).toBeCloseTo(1, 1);
    const barrel = new THREE.Box3(), v = new THREE.Vector3();
    getShipTemplate('cerberus_defence_platform').group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const position = mesh.geometry.getAttribute('position');
      for (let i = 0; i < position.count; i++) if (v.fromBufferAttribute(position, i).z > 3.2 / 6) barrel.expandByPoint(v);
    });
    expect(barrel.getSize(new THREE.Vector3()).x).toBeLessThan(platform.x / 3);
    // An emplacement has one small thruster where a ship has drives, and its glow is turned down.
    for (const id of EMPLACEMENTS) {
      expect(getShipTemplate(id).engineNodes, id).toHaveLength(1);
      expect(getShipTemplate(id).glowScales![0], id).toBeLessThan(0.6);
    }
    expect(battery.z).toBeLessThan(platform.z);
  });
});

describe('the overload torpedo', () => {
  const overload = effective('cerberus_overload_torpedo'), disruptor = effective('disruptor_torpedo');

  it('takes fifteen times its strike off a barrier that is up, and leaves the hull alone', () => {
    const ship = target('alliance_cruiser'), hull = ship.hull, barriers = ship.barriers;
    const out = applyDamage(ship, overload.damage, overload, new Rng(1), 1);
    expect(out.barrierDamage).toBeCloseTo(overload.damage * overload.barrierOverload!, 6);
    expect(barriers - ship.barriers).toBeCloseTo(900, 6);
    expect(ship.hull).toBe(hull);
    expect(out.hullDamage).toBe(0);
    // A second brings an Alliance cruiser's barriers down.
    const second = applyDamage(ship, overload.damage, overload, new Rng(1), 2);
    expect(ship.barriers).toBe(0);
    expect(second.barriersCollapsed).toBe(true);
    // A disruptor torpedo does the opposite: most of it passes the barrier and strikes the hull.
    const other = target('alliance_cruiser'), struck = applyDamage(other, disruptor.damage, disruptor, new Rng(1), 1);
    expect(struck.hullDamage).toBeGreaterThan(struck.barrierDamage * 2);
    expect(struck.barrierDamage).toBeLessThan(out.barrierDamage / 10);
  });

  it('does little to a hull whose barriers are down: a tenth of what a disruptor torpedo does to a cruiser', () => {
    const bare = (classId: string): ShipState => { const ship = target(classId); ship.barriers = 0; return ship; };
    const onCruiser = applyDamage(bare('alliance_cruiser'), overload.damage, overload, new Rng(1), 1).hullDamage;
    expect(onCruiser).toBeGreaterThan(0);
    expect(onCruiser).toBeLessThan(25);
    expect(onCruiser).toBeLessThan(applyDamage(bare('alliance_cruiser'), disruptor.damage, disruptor, new Rng(1), 1).hullDamage / 10);
    // A dreadnought's plate turns all of it but the floor.
    expect(applyDamage(bare('alliance_dreadnought'), overload.damage, overload, new Rng(1), 1).hullDamage).toBeLessThan(10);
  });

  // Four Nemesis against two dreadnoughts, for a minute and a half: long enough for all four salvoes.
  const raid = fight(battle({ cerberus_nemesis: 4 }, { alliance_dreadnought: 2 }, 2), 90);

  it('a Nemesis fires its four tubes together, then not again for eighteen seconds, and four salvoes are all it has', () => {
    const byShip = new Map<string, Fired[]>();
    for (const shot of fired(raid, 'cerberus_overload_torpedo')) byShip.set(shot.shipId, [...(byShip.get(shot.shipId) ?? []), shot]);
    expect(byShip.size).toBe(4);
    let spent = 0;
    for (const [ship, shots] of byShip) {
      const salvoes: Fired[][] = [];
      for (const shot of shots) { const last = salvoes[salvoes.length - 1]; if (last && shot.t - last[0].t < 3) last.push(shot); else salvoes.push([shot]); }
      expect(salvoes.length, ship).toBeLessThanOrEqual(4);
      for (const salvo of salvoes) {
        // One torpedo from each of the four tubes, within a second and a half.
        expect(salvo, ship).toHaveLength(4);
        expect(new Set(salvo.map(shot => shot.weaponIndex)).size, ship).toBe(4);
        expect(salvo[3].t - salvo[0].t, ship).toBeLessThan(1.5);
      }
      for (let i = 1; i < salvoes.length; i++) expect(salvoes[i][0].t - salvoes[i - 1][0].t, ship).toBeGreaterThanOrEqual(17.5);
      if (shots.length === 16) spent++;
    }
    // A ship that lived fired all sixteen, and had no more: the battle ran twenty seconds past its last salvo.
    expect(spent).toBeGreaterThan(0);
    for (const ship of raid.ships) if (ship.classId === 'cerberus_nemesis' && byShip.get(ship.id)!.length === 16) for (const w of ship.weapons) if (w.def.id === 'cerberus_overload_torpedo') expect(w.ammo).toBe(0);
  });

  it('in a battle it strips barriers and barely marks hulls', () => {
    // Keep the free-fire raid above for salvo cadence. In that fight the
    // frigates concentrate on one already bare target. Give each pair its
    // own dreadnought here so both fresh barriers take the overloads.
    const strike = new BattleSimulation(battle({ cerberus_nemesis: 4 }, { alliance_dreadnought: 2 }, 2));
    const pairs = strike.ships.filter(s => s.side === 'B');
    const targets = strike.ships.filter(s => s.side === 'A');
    targets.forEach((target, i) => strike.orderShipsAttack(pairs.slice(i * 2, i * 2 + 2).map(s => s.id), target.id));
    while (!strike.finished && strike.time < 90) strike.step();
    const hits = impacts(strike, 'cerberus_overload_torpedo'), launched = fired(strike, 'cerberus_overload_torpedo');
    for (const target of targets) expect(hits.some(e => e.targetId === target.id && e.barrierDamage > 0)).toBe(true);
    const barrier = hits.reduce((n, e) => n + e.barrierDamage, 0), hull = hits.reduce((n, e) => n + e.hullDamage, 0);
    // Half of what was fired, or more, got through two dreadnoughts' lasers.
    expect(hits.length).toBeGreaterThanOrEqual(launched.length / 2);
    // Between them they took more than a dreadnought's whole barrier, and less than a twentieth of that off the hulls.
    expect(barrier).toBeGreaterThan(SHIP_CLASSES.alliance_dreadnought.barriers.value);
    expect(hull).toBeLessThan(barrier / 20);
    expect(strike.events.some(e => e.type === 'barriers_down' && e.shipId.includes('alliance_dreadnought'))).toBe(true);
    for (const e of hits) {
      // A torpedo that meets a barrier which can take all of it leaves the hull alone and takes 900 points off the barrier.
      if (e.hullDamage === 0) expect(e.barrierDamage).toBeCloseTo(900, 3);
      // One that meets a bare dreadnought does it nine points of damage: the floor that no armour stops.
      expect(e.hullDamage).toBeLessThanOrEqual(WEAPONS.cerberus_overload_torpedo.damage * 0.15 + 1e-6);
    }
  });

  it('a squadron with three Nemesis beats six Alliance cruisers; four Nemesis alone lose to ten frigates', () => {
    for (const seed of [1, 3]) expect(fight(battle({ cerberus_cruiser: 4, cerberus_nemesis: 3 }, { alliance_cruiser: 6 }, seed), 400).result?.winner, `seed ${seed}`).toBe('B');
    expect(fight(battle({ cerberus_nemesis: 4 }, { alliance_frigate: 10 }, 2), 400).result?.winner).toBe('A');
  }, 60000);
});

describe('the Atlas', () => {
  it('fires its Thanix cannon from the gun line, where a cruiser fights, and its spinal gun with it', () => {
    // A cruiser's station is three quarters of its spinal gun's range from its target: the cannon must reach it.
    const station = WEAPONS.cerberus_cruiser_main.range * 0.76;
    expect(WEAPONS.cerberus_thanix.range).toBeGreaterThan(station);
    let hot = 0, steps = 0;
    const sim = fight(battle({ cerberus_atlas: 2 }, { alliance_cruiser: 4 }, 1), 400, (s) => { for (const ship of s.ships) if (ship.classId === 'cerberus_atlas' && ship.alive) { steps++; if (ship.overheated) hot++; } });
    expect(fired(sim, 'cerberus_thanix').length).toBeGreaterThan(8);
    expect(fired(sim, 'cerberus_cruiser_main').length).toBeGreaterThan(20);
    expect(fired(sim, 'cerberus_thanix')[0].t).toBeLessThan(40);
    // It is not silenced by its own heat: with broadside casemates fitted it was too hot to fire for nearly half of a close action.
    expect(hot / steps).toBeLessThan(0.2);
    // Two of them beat four Alliance cruisers.
    expect(sim.result?.winner).toBe('B');
    expect(finite(sim)).toBe(true);
  }, 60000);

  it('its Thanix cannon is drawn firing from under the bow, not from the spinal gun\'s muzzle', () => {
    // The view fires a forward Thanix cannon of 30 degrees or less from the model's one muzzle, which is the spinal gun's.
    expect(WEAPONS.cerberus_thanix.arc).toBeGreaterThan(30);
    const thanix = SHIP_CLASSES.cerberus_atlas.hardpoints.find(h => h.weaponId === 'cerberus_thanix')!, spinal = SHIP_CLASSES.cerberus_atlas.hardpoints.find(h => h.weaponId === 'cerberus_cruiser_main')!;
    expect(thanix.offset[1]).toBeLessThan(spinal.offset[1] - 30);
  });
});

describe('the turrets', () => {
  it('a rapid battery round does more to a frigate than to a cruiser, and next to nothing to a dreadnought', () => {
    const rapid = effective('cerberus_rapid_battery');
    const on = (classId: string): number => { const ship = target(classId); ship.barriers = 0; return applyDamage(ship, rapid.damage, rapid, new Rng(1), 1).hullDamage; };
    expect(on('alliance_frigate')).toBeGreaterThan(on('alliance_cruiser') * 2.5);
    expect(on('alliance_cruiser')).toBeGreaterThan(on('alliance_dreadnought'));
    expect(on('alliance_dreadnought')).toBeLessThan(rapid.damage * 0.16);
  });

  it('sentry turrets fire at fighters and nothing else, in clips of eight', () => {
    // Keep the defending wing on deck. The squadrons can intercept one
    // another well outside the carrier's nine-kilometre sentry envelope.
    const sim = new BattleSimulation(battle({ cerberus_carrier: 1, cerberus_cruiser: 1 }, { alliance_carrier: 1 }, 1));
    sim.issueOrders('custom-b', { fightersDeployed: false });
    while (!sim.finished && sim.time < 120) sim.step();
    expect(sim.ships.some(s => s.classId === 'cerberus_fighter')).toBe(false);
    const shots = fired(sim, 'cerberus_turret_battery');
    expect(shots.length).toBeGreaterThan(40);
    for (const shot of shots) expect(sim.ships.find(s => s.id === shot.targetId)?.role, shot.targetId).toBe('fighter');
    // No mount fires a ninth round within two and a half seconds of its eighth.
    const byMount = new Map<string, number[]>();
    for (const shot of shots) byMount.set(`${shot.shipId}:${shot.weaponIndex}`, [...(byMount.get(`${shot.shipId}:${shot.weaponIndex}`) ?? []), shot.t]);
    const recovery = WEAPONS.cerberus_turret_battery.burst!.recovery;
    let clips = 0;
    for (const times of byMount.values()) {
      for (let i = 8; i < times.length; i++) expect(times[i] - times[i - 8]).toBeGreaterThanOrEqual(recovery - 0.051);
      for (let i = 7; i < times.length; i++) if (times[i] - times[i - 7] < 7 * 0.4 + 0.5) clips++;
    }
    // At least one whole clip of eight was fired without a pause.
    expect(clips).toBeGreaterThan(0);
    // Verify a sentry impact on a fighter's fatal tick. An unrelated
    // fighter loss elsewhere in the battle would be insufficient.
    const killed = impacts(sim, 'cerberus_turret_battery').some(e => {
      const target = sim.getShip(e.targetId);
      return target?.classId === 'alliance_fighter' && !target.alive && target.destroyedAt === e.t && e.hullDamage > 0;
    });
    expect(killed).toBe(true);
  }, 60000);
});

describe('the carrier', () => {
  it('launches its sixteen fighters, by its bays, and they fight', () => {
    const sim = fight(battle({ cerberus_carrier: 1 }, { alliance_cruiser: 2 }, 1), 60);
    const carrier = sim.ships.find(s => s.classId === 'cerberus_carrier')!;
    const fighters = sim.ships.filter(s => s.classId === 'cerberus_fighter');
    expect(fighters).toHaveLength(16);
    for (const f of fighters) expect(f.carrierId).toBe(carrier.id);
    expect(carrier.hangar?.remaining).toBe(0);
    expect(sim.events.filter(e => e.type === 'ship_deployed' && e.classId === 'cerberus_fighter')).toHaveLength(16);
    expect(fired(sim, 'fighter_torpedo').length + fired(sim, 'fighter_gun').length).toBeGreaterThan(0);
    expect(finite(sim)).toBe(true);
  });

  it('the first fighters appear at a hangar mouth, not ahead of the bow', () => {
    const sim = new BattleSimulation(battle({ cerberus_carrier: 1 }, { alliance_cruiser: 2 }, 1));
    while (!sim.ships.some(s => s.classId === 'cerberus_fighter') && sim.time < 30) sim.step();
    const carrier = sim.ships.find(s => s.classId === 'cerberus_carrier')!, first = sim.ships.filter(s => s.classId === 'cerberus_fighter');
    expect(first.length).toBeGreaterThan(0);
    for (const f of first) {
      const gap = Math.hypot(f.pos.x - carrier.pos.x, f.pos.y - carrier.pos.y, f.pos.z - carrier.pos.z);
      // Within a third of the hull's length of its centre: the bays are a little ahead of amidships, low on each flank.
      expect(gap).toBeLessThan(carrier.lengthKm * 0.34);
      expect(f.pos.y).toBeLessThan(carrier.pos.y);
    }
  });
});

describe('the emplacements', () => {
  it('do not move, turn to bear, and fight: a platform\'s gun opens beyond a dreadnought\'s range', () => {
    const config = battle({ cerberus_defence_platform: 2, cerberus_sentry_battery: 2 }, { alliance_dreadnought: 1, alliance_cruiser: 2, alliance_frigate: 4 }, 3);
    const start = new Map<string, { x: number; y: number; z: number; hx: number; hz: number }>();
    let turned = 0, firstShotRange = Infinity;
    const sim = fight(config, 150, (s) => {
      for (const ship of s.ships) {
        if (!(EMPLACEMENTS as readonly string[]).includes(ship.classId)) continue;
        const at = start.get(ship.id);
        if (!at) { start.set(ship.id, { x: ship.pos.x, y: ship.pos.y, z: ship.pos.z, hx: ship.heading.x, hz: ship.heading.z }); continue; }
        if (!ship.alive) continue;
        // Not one metre.
        expect(Math.hypot(ship.pos.x - at.x, ship.pos.y - at.y, ship.pos.z - at.z)).toBeLessThan(1e-9);
        expect(Math.hypot(ship.vel.x, ship.vel.y, ship.vel.z)).toBe(0);
        turned = Math.max(turned, Math.abs(Math.atan2(ship.heading.x * at.hz - ship.heading.z * at.hx, ship.heading.x * at.hx + ship.heading.z * at.hz)));
      }
      if (firstShotRange === Infinity) {
        const shot = fired(s, 'cerberus_platform_gun')[0];
        if (shot) { const a = s.ships.find(x => x.id === shot.shipId)!, b = s.ships.find(x => x.id === shot.targetId)!; firstShotRange = Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y, a.pos.z - b.pos.z); }
      }
    });
    expect(start.size).toBe(4);
    expect(turned).toBeGreaterThan(0.02);
    // Its first round was fired from further than a dreadnought's main gun reaches (ranges are stored scaled: compare like with like).
    const reach = (id: string): number => Math.max(...sim.ships.find(s => s.classId === id)!.weapons.map(w => w.def.range));
    expect(firstShotRange).toBeGreaterThan(reach('alliance_dreadnought'));
    expect(firstShotRange).toBeLessThanOrEqual(reach('cerberus_defence_platform') * 1.01);
    expect(impacts(sim, 'cerberus_platform_gun').length).toBeGreaterThan(3);
    expect(fired(sim, 'cerberus_station_torpedo').length).toBeGreaterThan(0);
    expect(finite(sim)).toBe(true);
  }, 60000);

  it('a battery has three heavy torpedoes to a cell and no more, and one of them is a frigate\'s death or near it', () => {
    const sim = fight(battle({ cerberus_sentry_battery: 1 }, { alliance_cruiser: 3 }, 1), 200);
    const shots = fired(sim, 'cerberus_station_torpedo');
    expect(shots.length).toBeLessThanOrEqual(12);
    const perCell = new Map<number, number>();
    for (const shot of shots) perCell.set(shot.weaponIndex, (perCell.get(shot.weaponIndex) ?? 0) + 1);
    for (const n of perCell.values()) expect(n).toBeLessThanOrEqual(3);
    const torpedo = effective('cerberus_station_torpedo'), frigate = target('alliance_frigate');
    const out = applyDamage(frigate, torpedo.damage, torpedo, new Rng(1), 1);
    expect(out.hullDamage).toBeGreaterThan(frigate.maxHull * 0.7);
  });

  it('their engagement range is their main weapon\'s, and an emplacement out of torpedoes still has guns', () => {
    const sim = new BattleSimulation(battle({ cerberus_defence_platform: 1, cerberus_sentry_battery: 1 }, { alliance_cruiser: 1 }));
    const platform = sim.ships.find(s => s.classId === 'cerberus_defence_platform')!, battery = sim.ships.find(s => s.classId === 'cerberus_sentry_battery')!;
    expect(shipEngagementRange(platform)).toBe(platform.weapons.find(w => w.def.id === 'cerberus_platform_gun')!.def.range);
    expect(shipEngagementRange(battery)).toBe(battery.weapons.find(w => w.def.id === 'cerberus_station_torpedo')!.def.range);
    for (const w of battery.weapons) if (w.ammo !== undefined) w.ammo = 0;
    expect(shipEngagementRange(battery)).toBe(battery.weapons.find(w => w.def.id === 'cerberus_rapid_battery')!.def.range);
  });

  it('four platforms beat a dreadnought and a cruiser; six batteries lose to a dreadnought and two cruisers, which out-range them', () => {
    expect(fight(battle({ cerberus_defence_platform: 4 }, { alliance_dreadnought: 1, alliance_cruiser: 1 }, 2), 400).result?.winner).toBe('B');
    expect(fight(battle({ cerberus_sentry_battery: 6 }, { alliance_dreadnought: 1, alliance_cruiser: 2 }, 2), 600).result?.winner).toBe('A');
  }, 60000);
});

describe('all of it together', () => {
  it('the assault on the outer defences runs to an end without a number going wrong', () => {
    // The chapter suggested to the lead, at two thirds of its strength.
    const config = battle({ cerberus_defence_platform: 3, cerberus_sentry_battery: 4 }, { alliance_dreadnought: 2, alliance_cruiser: 7, alliance_frigate: 10, alliance_carrier: 1 }, 4, 'canon_me3',
      { cerberus_carrier: 1, cerberus_atlas: 1, cerberus_cruiser: 2, cerberus_nemesis: 2, cerberus_frigate: 3 });
    let checked = 0;
    const sim = fight(config, 600, (s) => { if (s.tick % 100 === 0) { expect(finite(s)).toBe(true); checked++; } });
    expect(checked).toBeGreaterThan(10);
    expect(sim.result).toBeDefined();
    expect(finite(sim)).toBe(true);
    // Every new weapon was fired in it.
    for (const id of GUNS) expect(fired(sim, id).length, id).toBeGreaterThan(0);
    expect(sim.ships.filter(s => s.classId === 'cerberus_fighter')).toHaveLength(16);
    // The same seed gives the same battle.
    const again = fight(config, 600);
    expect(again.time).toBe(sim.time);
    expect(again.result?.winner).toBe(sim.result?.winner);
    expect(again.events.length).toBe(sim.events.length);
  }, 120000);
});
