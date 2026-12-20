import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { collectLimbs } from '@/rendering/breakup';
import { deathDuration, deathPlan } from '@/rendering/deathSequence';
import {
  DAMAGE_LEVELS, WOUNDS_AT_LEVEL, damageLevel, damageLook, destructionPlan, keeps, otherSide, sectionShape, woundWidth,
  type DeathCause, type DestructionStyle, type HullBox, type V3,
} from '@/rendering/destruction';
import { MAX_WOUNDS, addWound, coolWounds, copyHullDamage, createHullDamage, damageHull, isPlating, woundCount } from '@/rendering/hullDamage';
import { instantiateShip } from '@/rendering/ships';
import { MAX_WRECK_BODIES, Wrecks, type WreckFx } from '@/rendering/wrecks';

const ROLES = ['fighter', 'frigate', 'cruiser', 'dreadnought', 'carrier', 'reaper_destroyer', 'reaper_capital'] as const;
const CAUSES: DeathCause[] = ['kinetic', 'beam', 'nuclear', 'blast'];
const seeds = Array.from({ length: 60 }, (_, i) => `ship-${i}`);
/** A hull's box, in hull lengths: a tenth of its length across, a twelfth deep. */
const BOX: HullBox = { min: [-0.1, -0.06, -0.5], max: [0.1, 0.06, 0.5] };

function stylesOf(role: string, cause: DeathCause): Map<DestructionStyle, number> {
  const out = new Map<DestructionStyle, number>();
  for (const seed of seeds) { const s = destructionPlan(role, seed, { cause }).style; out.set(s, (out.get(s) ?? 0) + 1); }
  return out;
}

describe('how a hull is destroyed: by what it was and what killed it', () => {
  it('each kind of ship dies its own way under gunfire, and more than one way', () => {
    // Before: every hull but a Reaper had the one death (bursts anywhere on it, then its five meshes flung apart).
    expect([...stylesOf('fighter', 'kinetic').keys()].sort()).toEqual(['burst', 'spiral']);
    expect([...stylesOf('frigate', 'kinetic').keys()].sort()).toEqual(['backbreak', 'gutted', 'hulk']);
    expect([...stylesOf('cruiser', 'kinetic').keys()].sort()).toEqual(['backbreak', 'hulk', 'magazine']);
    expect([...stylesOf('dreadnought', 'kinetic').keys()].sort()).toEqual(['breach', 'hulk', 'magazine']);
    expect([...stylesOf('carrier', 'kinetic').keys()].sort()).toEqual(['breach', 'cookoff', 'hulk']);
    // The commonest death of each is the one that is its own.
    const commonest = (role: string): DestructionStyle => [...stylesOf(role, 'kinetic')].sort((a, b) => b[1] - a[1])[0][0];
    expect(commonest('frigate')).toBe('backbreak');
    expect(commonest('cruiser')).toBe('magazine');
    expect(commonest('carrier')).toBe('cookoff');
  });

  it('a drive core going is kept for few deaths: under a third of dreadnoughts, a fifth of carriers, no smaller hull', () => {
    // The owner's reference atlas: "Reserve major reactor failure for selected deaths so the battlefield retains
    // scale and rhythm." It had been seven dreadnoughts in ten and three carriers in ten.
    const share = (role: string, style: DestructionStyle): number => (stylesOf(role, 'kinetic').get(style) ?? 0) / seeds.length;
    expect(share('dreadnought', 'breach')).toBeGreaterThan(0.15);
    expect(share('dreadnought', 'breach')).toBeLessThan(0.36);
    expect(share('carrier', 'breach')).toBeGreaterThan(0.08);
    expect(share('carrier', 'breach')).toBeLessThan(0.28);
    for (const role of ['frigate', 'cruiser']) expect(share(role, 'breach')).toBe(0);
    for (const role of ['frigate', 'cruiser', 'carrier', 'dreadnought']) {
      for (const seed of seeds) { const plan = destructionPlan(role, seed); expect(plan.core).toBe(plan.style === 'breach'); }
    }
    // What takes its place is the hull simply killed: the commonest end of a dreadnought now.
    expect(share('dreadnought', 'hulk')).toBeGreaterThan(share('dreadnought', 'breach'));
  });

  it('a hull killed and not blown apart stays whole, dark and burning, far longer than any section of a broken one', () => {
    for (const role of ['frigate', 'cruiser', 'carrier', 'dreadnought']) {
      const blow = { cause: 'kinetic' as const, at: [0.1, 0.02, 0.2] as const, dir: [-0.8, 0, -0.6] as const };
      const plans = seeds.map((s) => destructionPlan(role, s, blow));
      const hulk = plans.find((p) => p.style === 'hulk')!;
      expect(hulk.sections).toHaveLength(1);
      expect(hulk.sections[0].cuts).toEqual([]);
      expect(hulk.core).toBe(false);
      expect(hulk.burn).toBeUndefined();
      expect(hulk.flash).toBeLessThan(0.2);
      expect(hulk.sections[0].burning).toBeGreaterThanOrEqual(6);
      const longestOther = Math.max(...plans.filter((p) => p.style !== 'hulk').flatMap((p) => p.sections.map((x) => x.life)));
      expect(hulk.sections[0].life).toBeGreaterThan(longestOther * 0.95);
      // Its fires break out along the blow's own line through the hull, starting where it struck: here, going aft.
      expect(hulk.bursts.length).toBeGreaterThanOrEqual(3);
      expect(hulk.bursts[0].along).toBeCloseTo(0.2, 1);
      expect(hulk.bursts[hulk.bursts.length - 1].along).toBeLessThan(hulk.bursts[0].along - 0.05);
      for (const b of hulk.bursts) { expect(b.wound).toBeGreaterThan(0); expect(b.t).toBeLessThan(hulk.duration); }
    }
  });

  it('what killed it shows: a beam cuts, a warhead leaves nothing where it went off, a blast shatters', () => {
    for (const role of ['frigate', 'cruiser', 'dreadnought', 'carrier']) {
      expect([...stylesOf(role, 'beam').keys()]).toEqual(['sliced']);
      expect([...stylesOf(role, 'nuclear').keys()]).toEqual(['vaporised']);
      expect([...stylesOf(role, 'blast').keys()]).toEqual(['shattered']);
    }
    // A fighter caught by anything but gunfire has no time to lose control.
    for (const cause of ['beam', 'nuclear', 'blast'] as const) expect([...stylesOf('fighter', cause).keys()]).toEqual(['burst']);
    // A Reaper's death is its own whatever killed it.
    for (const cause of CAUSES) for (const role of ['reaper_capital', 'reaper_destroyer']) expect([...stylesOf(role, cause).keys()]).toEqual(['harvester']);
  });

  it('the same ship and the same blow always die the same way', () => {
    for (const role of ROLES) for (const cause of CAUSES) {
      const blow = { cause, at: [0.05, 0.02, 0.1] as V3, dir: [-1, 0, 0.2] as V3 };
      expect(destructionPlan(role, 'SSV Kilimanjaro', blow)).toEqual(destructionPlan(role, 'SSV Kilimanjaro', blow));
    }
  });

  it('the sections of a torn hull are the whole hull: every place on it is in one section and no more', () => {
    for (const role of ROLES) for (const cause of CAUSES) for (const seed of seeds.slice(0, 20)) {
      const plan = destructionPlan(role, seed, { cause });
      if (!plan.sections.length) continue;
      expect(plan.sections.length).toBeLessThanOrEqual(4);
      for (const section of plan.sections) expect(section.cuts.length).toBeLessThanOrEqual(2);
      for (let i = 0; i < 200; i++) {
        const p: V3 = [-0.1 + 0.2 * ((i * 37) % 11) / 10, -0.06 + 0.12 * ((i * 53) % 7) / 6, -0.5 + (i + 0.37) / 200];
        expect(plan.sections.filter((s) => keeps(s.cuts, p)).length).toBe(1);
      }
    }
  });

  it('sections part: none is left where it was, and a frigate’s ends are thrown harder than a dreadnought’s', () => {
    const speed = (role: string, cause: DeathCause): number => {
      let total = 0, n = 0;
      for (const seed of seeds) for (const s of destructionPlan(role, seed, { cause }).sections) { total += Math.hypot(...s.drift); n++; expect(Math.hypot(...s.drift)).toBeGreaterThan(0); }
      return total / n;
    };
    expect(speed('frigate', 'kinetic')).toBeGreaterThan(speed('dreadnought', 'kinetic') * 1.5);
    // A warhead throws the ends clear; a beam leaves the halves drifting.
    expect(speed('cruiser', 'nuclear')).toBeGreaterThan(speed('cruiser', 'beam') * 3);
  });

  it('a hull cut by a beam is cut along the beam', () => {
    for (const dir of [[-1, 0, 0], [0, -1, 0], [-0.7, -0.5, 0.5], [0.3, 0.9, -0.3]] as V3[]) {
      const plan = destructionPlan('cruiser', 'cut', { cause: 'beam', at: [0.04, 0.02, 0.1], dir });
      const n = Math.hypot(...dir), cut = plan.sections[0].cuts[plan.sections[0].cuts.length - 1];
      // The beam's line lies in the plane of the cut, and the cut passes through where the beam struck.
      const first = plan.sections.flatMap((s) => s.cuts).find((c) => Math.abs(c.normal[0] * 0.04 + c.normal[1] * 0.02 + c.normal[2] * 0.1 + c.offset) < 1e-9)!;
      expect(first).toBeDefined();
      expect(Math.abs(first.normal[0] * dir[0] + first.normal[1] * dir[1] + first.normal[2] * dir[2]) / n).toBeLessThan(1e-9);
      expect(cut).toBeDefined();
      // White hot, and slow to cool: hotter and longer than a hull broken by gunfire.
      const broken = destructionPlan('cruiser', 'cut', { cause: 'kinetic' });
      expect(plan.edgeHeat).toBe(1);
      expect(plan.cooling).toBeGreaterThan(broken.cooling);
    }
  });

  it('a warhead takes more of a small hull than of a large one, and takes it quickly', () => {
    const radius = (role: string): number => destructionPlan(role, 'v', { cause: 'nuclear' }).burn!.radius;
    expect(radius('frigate')).toBeGreaterThan(radius('cruiser'));
    expect(radius('cruiser')).toBeGreaterThan(radius('dreadnought'));
    for (const role of ['frigate', 'cruiser', 'dreadnought']) {
      const plan = destructionPlan(role, 'v', { cause: 'nuclear' });
      expect(plan.burn!.seconds).toBeLessThan(1);
      expect(plan.duration).toBeLessThanOrEqual(0.45);
    }
  });

  it('a dreadnought’s core breach: discharges and fires for as long as it always took to die, then three sections', () => {
    const plan = seeds.map((s) => destructionPlan('dreadnought', s)).find((p) => p.style === 'breach')!;
    expect(plan.duration).toBe(deathDuration('dreadnought'));
    expect(plan.core).toBe(true);
    expect(plan.sections.length).toBe(3);
    expect(plan.bursts.some((b) => b.arc)).toBe(true);
    expect(plan.bursts.some((b) => !b.arc && b.wound > 0)).toBe(true);
    for (const b of plan.bursts) expect(b.t).toBeLessThan(plan.duration);
    // The core goes as the hull parts, and what was round it does not outlast the bow and stern.
    expect(plan.burn!.start).toBeGreaterThan(plan.duration - 0.5);
    expect(plan.sections[1].life + plan.sections[1].crumble).toBeLessThan(Math.min(plan.sections[0].life, plan.sections[2].life));
  });

  it('a carrier splits along its length; everything else parts across it', () => {
    const lengthways = (role: string, style: DestructionStyle): boolean => {
      const plan = seeds.map((s) => destructionPlan(role, s)).find((p) => p.style === style)!;
      return plan.sections.every((s) => s.cuts.every((c) => Math.abs(c.normal[2]) < 0.3));
    };
    expect(lengthways('carrier', 'cookoff')).toBe(true);
    expect(lengthways('frigate', 'backbreak')).toBe(false);
    expect(lengthways('cruiser', 'magazine')).toBe(false);
  });

  it('a Reaper keeps its staged death, to the burst; its body is then torn in two and its core burnt out', () => {
    for (const role of ['reaper_capital', 'reaper_destroyer']) {
      const plan = destructionPlan(role, 'reaper-7'), staged = deathPlan(role, 'reaper-7');
      expect(plan.staged).toBe(true);
      expect(plan.duration).toBe(deathDuration(role));
      expect(plan.bursts.map((b) => [b.t, b.along, b.scale])).toEqual(staged.bursts.map((b) => [b.t, b.along, b.scale]));
      // Each burst now opens the armour; the armour is opened from above the spine, where it is.
      for (const b of plan.bursts) { expect(b.wound).toBeGreaterThan(0); expect(b.up).toBeGreaterThan(0); }
      expect(plan.sections.length).toBe(2);
      expect(plan.burn!.start).toBeGreaterThan(plan.duration * 0.8);
      // Sections of a Reaper drift for a long time.
      for (const s of plan.sections) expect(s.life).toBeGreaterThanOrEqual(16);
    }
  });

  it('a fighter out of control rolls for half a second to a second, and leaves nothing', () => {
    const spirals = seeds.map((s) => destructionPlan('fighter', s)).filter((p) => p.style === 'spiral');
    expect(spirals.length).toBeGreaterThan(10);
    for (const plan of spirals) {
      expect(plan.duration).toBeGreaterThanOrEqual(0.55);
      expect(plan.duration).toBeLessThanOrEqual(1.15);
      expect(Math.abs(plan.list.roll)).toBeGreaterThanOrEqual(6);
      expect(plan.sections.length).toBe(0);
    }
  });

  it('a section’s middle is on its own side of the tear', () => {
    const plan = seeds.map((s) => destructionPlan('cruiser', s)).find((p) => p.style === 'backbreak')!;
    const [bow, stern] = plan.sections.map((s) => sectionShape(BOX, s.cuts, 1));
    expect(bow.centre[2]).toBeGreaterThan(stern.centre[2]);
    expect(bow.share + stern.share).toBeCloseTo(1, 6);
    for (const [shape, section] of [[bow, plan.sections[0]], [stern, plan.sections[1]]] as const) {
      expect(keeps(section.cuts, shape.centre)).toBe(true);
      expect(shape.reach).toBeGreaterThan(0.1);
      expect(shape.reach).toBeLessThan(0.75);
    }
    // The other side of a cut keeps exactly what the cut leaves out.
    const cut = plan.sections[0].cuts[0];
    for (const p of [[0, 0, 0.4], [0, 0, -0.4], [0.05, 0.03, 0.02]] as V3[]) expect(keeps([cut], p)).toBe(!keeps([otherSide(cut)], p));
  });
});

describe('damage shown on a hull that is still fighting', () => {
  it('five levels, each with more wounds, more scorching and more fire than the last', () => {
    expect([1, 0.86, 0.84, 0.61, 0.59, 0.36, 0.34, 0.16, 0.14, 0].map(damageLevel)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
    expect(DAMAGE_LEVELS.length).toBe(4);
    expect([...WOUNDS_AT_LEVEL]).toEqual([0, 1, 3, 5, 7]);
    expect(Math.max(...WOUNDS_AT_LEVEL)).toBeLessThanOrEqual(MAX_WOUNDS);
    let last = damageLook(1, 0, 0);
    expect(last).toMatchObject({ level: 0, wounds: 0, char: 0, inner: 0, lights: 1, drive: 1, venting: 0 });
    for (const hull of [0.8, 0.5, 0.3, 0.1]) {
      const look = damageLook(hull, 0, 0);
      expect(look.wounds).toBeGreaterThan(last.wounds);
      expect(look.char).toBeGreaterThan(last.char);
      expect(look.venting).toBeGreaterThanOrEqual(last.venting);
      last = look;
    }
    // Scorching follows the hull's strength itself, not its level: it never jumps.
    expect(damageLook(0.61, 0, 0).char).toBeCloseTo(damageLook(0.59, 0, 0).char, 1);
  });

  it('lights and drive hold until the hull is under 35 %, then falter, and no two ships falter together', () => {
    for (let t = 0; t < 20; t += 0.37) {
      expect(damageLook(0.5, t, 1).lights).toBe(1);
      expect(damageLook(0.5, t, 1).drive).toBe(1);
    }
    const sample = (hull: number, phase: number): { lights: number[]; drive: number[] } => {
      const lights: number[] = [], drive: number[] = [];
      for (let t = 0; t < 30; t += 0.05) { const l = damageLook(hull, t, phase); lights.push(l.lights); drive.push(l.drive); }
      return { lights, drive };
    };
    const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;
    const hurt = sample(0.3, 1), failing = sample(0.1, 1), other = sample(0.1, 4);
    expect(Math.min(...hurt.lights)).toBeLessThan(1);
    expect(mean(failing.lights)).toBeLessThan(mean(hurt.lights));
    expect(mean(failing.drive)).toBeLessThan(mean(hurt.drive));
    // Never dark: a hull that is still fighting still shows.
    expect(Math.min(...failing.lights)).toBeGreaterThan(0.1);
    expect(Math.min(...failing.drive)).toBeGreaterThan(0.2);
    expect(failing.lights.some((v, i) => v !== other.lights[i])).toBe(true);
  });

  it('a wound is as wide as the blow was heavy, between a fortieth and an eighth of the hull', () => {
    expect(woundWidth(0, 1000)).toBeCloseTo(0.012, 6);
    expect(woundWidth(10, 1000)).toBeCloseTo(0.032, 3);
    expect(woundWidth(250, 1000)).toBeCloseTo(0.112, 3);
    expect(woundWidth(5000, 1000)).toBe(0.13);
    let last = 0;
    for (const d of [1, 5, 20, 80, 300, 900]) { const w = woundWidth(d, 1000); expect(w).toBeGreaterThan(last); last = w; }
  });

  it('two rounds through one hole are one larger hole; with every place taken the smallest gives way to a larger', () => {
    const damage = createHullDamage(5);
    expect(addWound(damage, new THREE.Vector3(0, 0.2, 1), 0.2)).toBe(0);
    expect(addWound(damage, new THREE.Vector3(0.05, 0.2, 1), 0.2)).toBe(0);
    expect(woundCount(damage)).toBe(1);
    expect(damage.uniforms.uWounds.value[0].w).toBeCloseTo(Math.hypot(0.2, 0.2), 6);
    for (let i = 1; i < MAX_WOUNDS; i++) addWound(damage, new THREE.Vector3(0, 0, -5 + i * 0.5), 0.1 + i * 0.01);
    expect(woundCount(damage)).toBe(MAX_WOUNDS);
    // Smaller than every wound there: not kept.
    expect(addWound(damage, new THREE.Vector3(1, 1, 1), 0.05)).toBe(-1);
    // Larger than the smallest: takes its place.
    const slot = addWound(damage, new THREE.Vector3(1, 1, 1), 0.3);
    expect(slot).toBe(1);
    expect(damage.uniforms.uWounds.value[slot].w).toBe(0.3);
    expect(woundCount(damage)).toBe(MAX_WOUNDS);
  });

  it('a wound is drawn out along the way the blow was going: a furrow, kept through merging and copied to a wreck', () => {
    const damage = createHullDamage(5), ways = damage.uniforms.uWoundWay.value;
    // No direction: a plain round hole.
    addWound(damage, new THREE.Vector3(0, 0, -2), 0.2);
    expect(ways[0].w).toBe(0);
    // A blow going down and aft: the direction is kept as a unit vector, the reach as given.
    const slot = addWound(damage, new THREE.Vector3(0, 0.2, 1), 0.2, 1, new THREE.Vector3(0, -3, -4), 0.5);
    expect(slot).toBe(1);
    expect([ways[1].x, ways[1].y, ways[1].z].map((v) => +v.toFixed(3))).toEqual([0, -0.6, -0.8]);
    expect(ways[1].w).toBe(0.5);
    // A second round through the same hole with a shorter furrow does not shorten it; a longer one replaces it.
    addWound(damage, new THREE.Vector3(0.02, 0.2, 1), 0.1, 1, new THREE.Vector3(1, 0, 0), 0.3);
    expect(ways[1].w).toBe(0.5);
    addWound(damage, new THREE.Vector3(0.02, 0.2, 1), 0.1, 1, new THREE.Vector3(1, 0, 0), 0.9);
    expect([ways[1].x, ways[1].w]).toEqual([1, 0.9]);
    // A furrow is not the ship: it cannot run more than one and a half times the widest wound allowed.
    const long = addWound(damage, new THREE.Vector3(0, 0, 2), 0.2, 1, new THREE.Vector3(0, 0, 1), 50);
    expect(ways[long].w).toBeCloseTo(damage.maxWound * 1.5, 6);
    const wreck = createHullDamage(5);
    copyHullDamage(damage, wreck);
    expect(wreck.uniforms.uWoundWay.value[1].toArray()).toEqual(ways[1].toArray());
    expect(wreck.uniforms.uWoundWay.value[1]).not.toBe(ways[1]);
    // A place taken over by a plain wound loses the furrow that was there.
    const fresh = createHullDamage(5);
    addWound(fresh, new THREE.Vector3(0, 0, 0), 0.1, 1, new THREE.Vector3(0, 1, 0), 0.4);
    fresh.uniforms.uWounds.value[0].w = 0;
    addWound(fresh, new THREE.Vector3(3, 0, 0), 0.1);
    expect(fresh.uniforms.uWoundWay.value[0].w).toBe(0);
  });

  it('wounds cool to the glow of whatever still burns behind them, and no further', () => {
    const damage = createHullDamage(5);
    addWound(damage, new THREE.Vector3(0, 0, 0), 0.2, 1);
    for (let i = 0; i < 60; i++) coolWounds(damage, 0.1, 0.16);
    expect(damage.uniforms.uWoundHeat.value[0]).toBeGreaterThanOrEqual(0.16);
    expect(damage.uniforms.uWoundHeat.value[0]).toBeLessThan(0.2);
    for (let i = 0; i < 100; i++) coolWounds(damage, 0.1, 0);
    expect(damage.uniforms.uWoundHeat.value[0]).toBeLessThan(0.17);
  });
});

describe('a hull drawn with damage', () => {
  it('gets its own copy of each material of its plating, all sharing one damage; lights that are not plating are left', () => {
    const built = instantiateShip('alliance_cruiser');
    const before = new Set<THREE.Material>();
    built.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) before.add(m.material as THREE.Material); });
    const damage = createHullDamage(built.lengthUnits);
    const copies = damageHull(built.group, damage);
    expect(copies.size).toBe([...before].filter(isPlating).length);
    expect(damage.materials.length).toBe(copies.size);
    built.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const material = mesh.material as THREE.Material;
      if (!isPlating(material)) { expect(before.has(material)).toBe(true); return; }
      // Not the fleet's material; drawn from both sides to cover fins and thin lips.
      expect(before.has(material)).toBe(false);
      expect(material.side).toBe(THREE.DoubleSide);
      expect(material.customProgramCacheKey()).toMatch(/^hull-damage-3(\|plating-1)?$/);
    });
    // Two programs for every damaged hull in the fleet, whatever their number: plated armour, and the rest.
    expect(new Set(damage.materials.map((m) => m.customProgramCacheKey())).size).toBeLessThanOrEqual(2);
    // The geometry is the class's own: nothing is copied to open a hull.
    const template = instantiateShip('alliance_cruiser');
    const geometries = (g: THREE.Object3D): THREE.BufferGeometry[] => { const out: THREE.BufferGeometry[] = []; g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) out.push(m.geometry); }); return out; };
    expect(geometries(built.group)).toEqual(geometries(template.group));
  });

  it('a section starts with the ship’s wounds, scorching and fire, and with no tears of its own', () => {
    const a = createHullDamage(5), b = createHullDamage(5);
    addWound(a, new THREE.Vector3(0, 0.2, 1), 0.3, 0.8);
    a.uniforms.uChar.value = 0.4; a.uniforms.uInner.value = 1.2; a.uniforms.uBurn.value.set(0, 0, -1, 0.7); a.uniforms.uCutA.value.set(0, 0, 1, 0.5);
    copyHullDamage(a, b);
    expect(woundCount(b)).toBe(1);
    expect(b.uniforms.uWoundHeat.value[0]).toBe(0.8);
    expect(b.uniforms.uChar.value).toBe(0.4);
    expect(b.uniforms.uInner.value).toBe(1.2);
    expect(b.uniforms.uBurn.value.w).toBe(0.7);
    expect(b.uniforms.uCutA.value.lengthSq()).toBe(0);
    // Its own wounds from here on.
    addWound(b, new THREE.Vector3(0, 0, -2), 0.2);
    expect(woundCount(a)).toBe(1);
  });

  it('a Reaper’s limbs come away whole and its body stays to be torn', () => {
    for (const [classId, limbs] of [['reaper_capital', 6], ['reaper_destroyer', 4]] as const) {
      const built = instantiateShip(classId);
      const materials = new Map<THREE.Mesh, THREE.Material>();
      built.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) materials.set(m, m.material as THREE.Material); });
      const pieces = collectLimbs(built.group);
      expect(pieces.filter((p) => p.userData.reaperRig === 'shoulder').length).toBe(limbs);
      expect(pieces.some((p) => p.name === 'carapace')).toBe(false);
      // Materials are left as they were: the wreck gives each piece its own.
      for (const [mesh, material] of materials) expect(mesh.material).toBe(material);
    }
  });
});

describe('wrecks', () => {
  const quiet = (): WreckFx & { blasts: number; embers: number; shards: number; fires: number } => {
    const fx = { blasts: 0, embers: 0, shards: 0, fires: 0, ember: () => { fx.embers++; }, shard: () => { fx.shards++; }, fireball: () => { fx.fires++; }, blast: () => { fx.blasts++; }, busy: () => 0 };
    return fx;
  };
  const boxOf = (group: THREE.Object3D): HullBox => { const b = new THREE.Box3().setFromObject(group); return { min: [b.min.x, b.min.y, b.min.z], max: [b.max.x, b.max.y, b.max.z] }; };
  const tear = (wrecks: Wrecks, classId: string, plan = destructionPlan('cruiser', 'w', { cause: 'beam', at: [0, 0, 0.05], dir: [-1, 0, 0] }), at = new THREE.Vector3(40, 5, -20)): { group: THREE.Group; sections: number } => {
    const built = instantiateShip(classId), scene = new THREE.Scene();
    scene.add(built.group);
    built.group.position.copy(at);
    built.group.quaternion.setFromEuler(new THREE.Euler(0.2, 1.1, -0.3));
    const box = boxOf(instantiateShip(classId).group), damage = createHullDamage(built.lengthUnits);
    damageHull(built.group, damage);
    return { group: built.group, sections: wrecks.breakUp(built.group, damage, plan, built.lengthUnits, box, new THREE.Vector3(), false, classId) };
  };

  it('a torn hull is its own model once for each section, each where the ship was and none sharing its damage', () => {
    const wrecks = new Wrecks(quiet());
    const { group, sections } = tear(wrecks, 'alliance_cruiser');
    expect(sections).toBe(2);
    expect(wrecks.count).toBe(2);
    expect(wrecks.group.children.length).toBe(2);
    // The first is the ship's own model, moved under the wreck; the hull has not jumped.
    expect(group.parent!.parent).toBe(wrecks.group);
    const drawn: THREE.Vector3[] = [], materials = new Set<THREE.Material>(), geometries: THREE.BufferGeometry[][] = [];
    for (const root of wrecks.group.children) {
      root.updateMatrixWorld(true);
      const model = root.children[0], list: THREE.BufferGeometry[] = [];
      drawn.push(new THREE.Vector3().setFromMatrixPosition(model.matrixWorld));
      model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && isPlating(m.material as THREE.Material)) { expect(materials.has(m.material as THREE.Material)).toBe(false); list.push(m.geometry); } });
      for (const g of new Set(list)) void g;
      model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && isPlating(m.material as THREE.Material)) materials.add(m.material as THREE.Material); });
      geometries.push(list);
    }
    for (const at of drawn) expect(at.distanceTo(new THREE.Vector3(40, 5, -20))).toBeLessThan(1e-4);
    expect(geometries[0]).toEqual(geometries[1]);
  });

  it('sections part, cool, crumble and are gone, and everything made for them is let go', () => {
    const fx = quiet(), wrecks = new Wrecks(fx);
    tear(wrecks, 'alliance_cruiser');
    const roots = [...wrecks.group.children];
    const heat = (): number => Math.max(...roots.map((r) => { let h = 0; r.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) h = Math.max(h, 1); }); return h; }));
    expect(heat()).toBe(1);
    for (let i = 0; i < 30; i++) wrecks.update(1 / 30);
    expect(roots[0].position.distanceTo(roots[1].position)).toBeGreaterThan(0.01);
    expect(fx.embers).toBeGreaterThan(0);
    // A cruiser's sections drift for 8 to 12 s and take 2.6 s to go: all gone inside 16 s (one may blow up sooner).
    let seconds = 1;
    while (wrecks.count && seconds < 30) { wrecks.update(1 / 20); seconds += 1 / 20; }
    expect(wrecks.count).toBe(0);
    expect(seconds).toBeLessThan(16);
    expect(wrecks.group.children.length).toBe(0);
    expect(wrecks.stats.crumbled).toBe(2);
    expect(fx.shards).toBeGreaterThan(0);
  });

  it('a section with something in it blows up when its time comes, and does not outlast that', () => {
    const fx = quiet(), wrecks = new Wrecks(fx);
    const plan = seeds.map((s) => destructionPlan('cruiser', s)).find((p) => p.style === 'magazine' && p.sections.length === 3)!;
    const at = plan.sections[1].cookoff!;
    expect(at).toBeGreaterThan(0.3);
    tear(wrecks, 'alliance_cruiser', plan);
    for (let t = 0; t < at - 0.05; t += 1 / 30) wrecks.update(1 / 30);
    expect(fx.blasts).toBe(0);
    expect(wrecks.count).toBe(3);
    for (let t = 0; t < 1.2; t += 1 / 30) wrecks.update(1 / 30);
    expect(fx.blasts).toBe(1);
    expect(wrecks.count).toBe(2);
  });

  it('never more than forty bodies for long: past that the oldest goes early', () => {
    const wrecks = new Wrecks(quiet());
    for (let i = 0; i < 26; i++) tear(wrecks, 'alliance_frigate', destructionPlan('frigate', 'f' + i, { cause: 'beam' }), new THREE.Vector3(i * 10, 0, 0));
    expect(wrecks.count).toBeGreaterThan(MAX_WRECK_BODIES);
    // The newest are whole; the surplus is gone inside a second and a half, where a frigate's sections drift for 5 to 8.
    for (let i = 0; i < 45; i++) wrecks.update(1 / 30);
    expect(wrecks.count).toBeLessThanOrEqual(MAX_WRECK_BODIES);
    wrecks.clear();
    expect(wrecks.count).toBe(0);
    expect(wrecks.group.children.length).toBe(0);
  });

  it('a plan that leaves nothing tears nothing', () => {
    const wrecks = new Wrecks(quiet());
    const { group, sections } = tear(wrecks, 'alliance_fighter', destructionPlan('fighter', 'x', { cause: 'blast' }));
    expect(sections).toBe(0);
    expect(wrecks.count).toBe(0);
    expect(group.parent).not.toBe(wrecks.group);
  });
});

describe('hull plating', () => {
  it('every warship’s armour and structure are plated; a Reaper’s carapace is not', async () => {
    const { platingOf, PLATING_PAINTED, PLATING_BARE, PLATING_KEY } = await import('@/rendering/plating');
    const { getShipTemplate } = await import('@/rendering/ships');
    const named = (classId: string, name: string): THREE.Material | undefined => {
      let found: THREE.Material | undefined;
      getShipTemplate(classId).group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && o.name === name) found = m.material as THREE.Material; });
      return found;
    };
    for (const classId of ['alliance_dreadnought', 'alliance_cruiser', 'alliance_frigate', 'turian_cruiser', 'asari_dreadnought', 'geth_cruiser', 'quarian_liveship', 'cerberus_cruiser']) {
      expect(platingOf(named(classId, 'hull')!)).toEqual(PLATING_PAINTED);
      const dark = named(classId, 'hullDark');
      if (dark) expect(platingOf(dark)).toEqual(PLATING_BARE);
      expect(named(classId, 'hull')!.customProgramCacheKey()).toBe(PLATING_KEY);
      // Lights and drives are not plating.
      for (const name of ['engine', 'windows']) { const m = named(classId, name); if (m) expect(platingOf(m)).toBeUndefined(); }
    }
    for (const classId of ['reaper_capital', 'reaper_destroyer', 'harbinger']) {
      getShipTemplate(classId).group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) expect(platingOf(m.material as THREE.Material)).toBeUndefined(); });
    }
  });

  it('plating is in the shader, costs no geometry, and a hull keeps it when it is drawn with damage', async () => {
    const { applyPlating, withPlating, platingOf, PLATING_PAINTED, PLATING_KEY } = await import('@/rendering/plating');
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    applyPlating(shader, PLATING_PAINTED);
    expect(shader.uniforms.uPlating.value).toEqual(new THREE.Vector3(PLATING_PAINTED.seam, PLATING_PAINTED.tone, PLATING_PAINTED.rough));
    expect(shader.vertexShader).toContain('vPlatePos = transformed');
    expect(shader.fragmentShader).toContain('plFade');
    // Where plates are smaller than a pixel or two nothing is drawn: a distant fleet does not shimmer.
    expect(shader.fragmentShader).toContain('fwidth');
    // An unlit material has no roughness to vary: it is left alone.
    const basic = { uniforms: {}, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader };
    applyPlating(basic, PLATING_PAINTED);
    expect(basic.fragmentShader).toBe(THREE.ShaderLib.basic.fragmentShader);
    // Given once; a copy of the material knows it was plated, and the damage shader puts the plating back.
    const material = withPlating(new THREE.MeshStandardMaterial(), PLATING_PAINTED);
    const hook = material.onBeforeCompile;
    expect(withPlating(material, { seam: 1, tone: 1, rough: 1 }).onBeforeCompile).toBe(hook);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material), group = new THREE.Group().add(mesh);
    const damage = createHullDamage(5);
    damageHull(group, damage);
    const own = mesh.material as THREE.Material;
    expect(own).not.toBe(material);
    expect(platingOf(own)).toEqual(PLATING_PAINTED);
    expect(own.customProgramCacheKey()).toContain(PLATING_KEY);
    const compiled = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    own.onBeforeCompile(compiled as unknown as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer);
    expect(compiled.fragmentShader).toContain('plFade');
    expect(compiled.fragmentShader).toContain('uWounds');
    expect(compiled.fragmentShader).toContain('uWoundWay');
    expect(compiled.uniforms.uWoundWay).toBe(damage.uniforms.uWoundWay);
    expect(compiled.uniforms.uWounds).toBe(damage.uniforms.uWounds);
    // A material with no plating is drawn with damage alone, under its own program.
    const plain = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    damageHull(new THREE.Group().add(plain), damage);
    expect((plain.material as THREE.Material).customProgramCacheKey()).not.toContain(PLATING_KEY);
  });
});
