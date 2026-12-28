import { Rng } from '@/core/rng';
import { deathDuration, deathPlan, isStagedDeath } from './deathSequence';

/**
 * How a hull is destroyed on screen: what kind of ship it was and what killed it decide how it comes apart.
 *
 * A destroyed hull used to burst and fling its five merged meshes (all the plating, all the trim, all the windows)
 * each its own way: a kit of parts coming undone. Now a hull is torn into sections along ragged planes (hullDamage.ts
 * draws the same model once for each section, each keeping its own side of the tear), and the plan here says where
 * the tears are, how the sections part, what burns, and for how long.
 *
 *   fighter      burst at once, or lose control and corkscrew, burning, before it bursts
 *   frigate      its back broken at the blow, the two ends folding away from it; or gutted by fire from its drive
 *   cruiser      its magazines going one after another along the hull, then the keel parting in two or three
 *   dreadnought  the main gun's capacitors arcing along the keel, the drive core breaching, three sections
 *   carrier      the hangar deck cooking off down one flank, the hull splitting along its length
 *   any of them  killed and not blown apart: holed along the blow's path, dark, burning where it was opened, adrift
 *   Reaper       the staged death it had (lights failing, limbs curling), then the body parting, its core burnt out
 *
 * and, whatever the ship:
 *
 *   by a beam        cut through along the beam, cleanly, the edges white hot, the halves drifting slowly apart
 *   by a warhead     the middle of the hull gone (a ball of nothing, growing), the ends thrown clear
 *   by a blast       shattered: four sections and a cloud of plating
 *
 * Pure: no renderer. Places are in hull lengths in the hull's own frame, x across, y up, z along (the bow at +0.5).
 * The same ship and the same blow always give the same plan.
 */
export type V3 = readonly [number, number, number];
export type DeathCause = 'kinetic' | 'beam' | 'nuclear' | 'blast';
export type DestructionStyle = 'burst' | 'spiral' | 'backbreak' | 'gutted' | 'hulk' | 'magazine' | 'breach' | 'cookoff' | 'sliced' | 'vaporised' | 'shattered' | 'harvester';

/** What killed the hull, as far as the picture needs it: the kind of blow, where it fell and which way it was going. */
export interface FatalBlow {
  /** An internal warhead confirmed by the solver on the fatal strike. */
  internalKill?:boolean;
  cause: DeathCause;
  at?: V3;
  dir?: V3;
}

/** A plane through the hull: a section keeps what is on the side where `normal · p + offset > 0`. */
export interface Cut { normal: V3; offset: number }

export interface DestructionBurst {
  /** Seconds after the kill. */
  t: number;
  /** Where on the hull's axis, and which way out from it the burst breaks through (a direction, not a place). */
  along: number;
  across: number;
  up: number;
  /** Size of the fireball, in hull lengths. */
  scale: number;
  /** Width of the hole it leaves in the plating, in hull lengths; 0 for none. */
  wound: number;
  /** A discharge (capacitors, a drive core) and not burning: drawn in the ship's drive colour. */
  arc?: boolean;
}

export interface SectionPlan {
  /** The tears that bound it (none: the whole hull). */
  cuts: Cut[];
  /** How it moves off, in hull lengths a second, and turns, in radians a second, in the hull's frame at the break. */
  drift: V3;
  spin: V3;
  /** Seconds it drifts before its plating begins to go, and how long the going takes. */
  life: number;
  crumble: number;
  /** Seconds after the break at which it blows up (what was in it going off), or undefined. */
  cookoff?: number;
  /** Seconds after the break for which fires keep breaking out of it. */
  burning: number;
}

export interface DestructionPlan {
  style: DestructionStyle;
  cause: DeathCause;
  /** From the kill to the break. */
  duration: number;
  /** A Reaper's staged death (lights fail, limbs curl, the hull lists). */
  staged: boolean;
  bursts: DestructionBurst[];
  /** What is left after the break. None: the hull is gone in its fireball. */
  sections: SectionPlan[];
  /** A ball inside which nothing is left: where, how wide it grows, when it starts (after the kill) and how fast. */
  burn?: { centre: V3; radius: number; start: number; seconds: number };
  /** The fireball at the break, as a share of the one a hull of this size used to end in. */
  flash: number;
  /** The drive core goes at the break: a flash that pulls the exposure down. */
  core: boolean;
  /** How hot the torn edges are at the break (0 to 1), and the seconds they take to cool. */
  edgeHeat: number;
  cooling: number;
  /** The light inside the hull at the break (seen through every opening), 0 and up. */
  inner: number;
  /** How the dying hull turns before the break, radians a second about its long (roll), cross (pitch) and upright (yaw) axes. */
  list: { roll: number; pitch: number; yaw: number };
  /** Loose plating thrown off at the break, as a multiple of the usual. */
  shards: number;
}

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const size = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3, otherwise: V3 = [0, 0, 1]): V3 => { const n = size(a); return n > 1e-6 ? scale(a, 1 / n) : otherwise; };

export const cutThrough = (normal: V3, point: V3): Cut => ({ normal, offset: -dot(normal, point) });
/** The same tear, kept from the other side. */
export const otherSide = (cut: Cut): Cut => ({ normal: scale(cut.normal, -1), offset: -cut.offset });
/** Whether a place (hull lengths) is on the kept side of every cut. */
export const keeps = (cuts: readonly Cut[], p: V3): boolean => cuts.every((c) => dot(c.normal, p) + c.offset > 0);

/** How readily a hull of this kind is thrown about: a frigate's ends fly, a dreadnought's sections part slowly. */
function heft(role: string): number {
  if (role === 'fighter') return 2;
  if (role === 'frigate') return 1;
  if (role === 'cruiser') return 0.6;
  return isStagedDeath(role) ? 0.13 : 0.32;
}

/** How long a section of a hull of this kind drifts before it crumbles: seconds, least and most. */
function wreckLife(role: string): [number, number] {
  if (role === 'frigate') return [5, 8];
  if (role === 'cruiser') return [8, 12];
  return isStagedDeath(role) ? [75, 110] : [14, 20];
}

/** A plane across the hull at `along`, leaning `tilt` radians from square. Its normal points to the bow. */
function crossCut(rng: Rng, along: number, tilt: number): Cut {
  const round = rng.range(0, Math.PI * 2);
  return cutThrough(unit([Math.sin(tilt) * Math.cos(round), Math.sin(tilt) * Math.sin(round), Math.cos(tilt)]), [0, 0, along]);
}

/**
 * Sections from tears across the hull, bow to stern: the first keeps what is ahead of the first tear, the last what
 * is astern of the last, each between keeps what lies between two.
 */
function sectionsBetween(cuts: Cut[]): Cut[][] {
  const out: Cut[][] = [];
  for (let i = 0; i <= cuts.length; i++) {
    const bounds: Cut[] = [];
    if (i > 0) bounds.push(otherSide(cuts[i - 1]));
    if (i < cuts.length) bounds.push(cuts[i]);
    out.push(bounds);
  }
  return out;
}

/** Roughly where a section's middle is on the hull's axis (its cuts are near enough square for this). */
function middleAlong(cuts: readonly Cut[]): number {
  let fore = 0.5, aft = -0.5;
  for (const c of cuts) {
    if (Math.abs(c.normal[2]) < 0.3) continue;
    const z = -c.offset / c.normal[2];
    if (c.normal[2] > 0) aft = Math.max(aft, z); else fore = Math.min(fore, z);
  }
  return (fore + aft) / 2;
}

/**
 * How a section moves off after the break. The blow fell at `at`, going `dir`: a section is pushed where the blow
 * found it, at its torn end, so it is turned about its own middle (the two ends of a broken back fold away from
 * the blow) as well as carried off; and the sections part along the tear.
 */
function partingMotion(rng: Rng, cuts: readonly Cut[], at: V3, dir: V3, k: number, part: number, turn: number): { drift: V3; spin: V3 } {
  const middle: V3 = cuts.length && cuts.every((c) => Math.abs(c.normal[2]) < 0.3)
    // Split along its length: the halves' middles are either side of the tear.
    ? scale(cuts[0].normal, 0.06)
    : [0, 0, middleAlong(cuts)];
  const away = unit(add(middle, at, -1), [0, 0, 1]);
  // Out along the tear (away from the other sections), and a little the way the blow was going.
  let drift = add(scale(away, part * k * rng.range(0.7, 1.3)), dir, part * k * 0.45);
  drift = add(drift, [rng.gaussian(0, 1), rng.gaussian(0, 1), rng.gaussian(0, 1)], part * k * 0.18);
  // The push at the torn end turns it about its middle.
  const lever = add(at, middle, -1);
  let spin = scale(unit(cross(lever, dir), unit([rng.gaussian(0, 1), rng.gaussian(0, 1), 0], [1, 0, 0])), turn * k * rng.range(0.6, 1.4));
  spin = add(spin, [rng.gaussian(0, 1), rng.gaussian(0, 1), rng.gaussian(0, 1)], turn * k * 0.25);
  return { drift, spin };
}

/** A direction out from the hull's axis, as (across, up), of length one. */
function outward(rng: Rng, lean?: V3): [number, number] {
  if (lean && Math.hypot(lean[0], lean[1]) > 0.2) { const n = Math.hypot(lean[0], lean[1]); return [lean[0] / n, lean[1] / n]; }
  const a = rng.range(0, Math.PI * 2);
  return [Math.cos(a), Math.sin(a)];
}

export function destructionStyle(role: string, cause: DeathCause, rng: Rng): DestructionStyle {
  if (isStagedDeath(role)) return 'harvester';
  if (role === 'fighter') return cause === 'kinetic' && rng.chance(0.45) ? 'spiral' : 'burst';
  if (cause === 'nuclear') return 'vaporised';
  if (cause === 'beam') return 'sliced';
  if (cause === 'blast') return 'shattered';
  // A drive core going is the largest thing a battle shows, and is kept for few deaths: a battlefield where every
  // capital ship ends in one has no scale left. Many hulls are simply killed, and stay, dark, as wrecks.
  const roll = rng.next();
  if (role === 'frigate') return roll < 0.54 ? 'backbreak' : roll < 0.86 ? 'gutted' : 'hulk';
  if (role === 'cruiser') return roll < 0.48 ? 'magazine' : roll < 0.76 ? 'backbreak' : 'hulk';
  if (role === 'carrier') return roll < 0.5 ? 'cookoff' : roll < 0.82 ? 'hulk' : 'breach';
  return roll < 0.4 ? 'hulk' : roll < 0.72 ? 'magazine' : 'breach';
}

export function destructionPlan(role: string, seed: string, blow: FatalBlow = { cause: 'kinetic' }): DestructionPlan {
  const rng = new Rng('wreck:' + seed);
  const cause = blow.cause;
  const style = destructionStyle(role, cause, rng);
  const k = heft(role);
  const [lifeLeast, lifeMost] = wreckLife(role);
  const life = (): number => rng.range(lifeLeast, lifeMost);
  const capital = role === 'dreadnought' || role === 'carrier';
  // Where the blow fell and which way it was going: as told, or (a hull that simply failed) somewhere amidships, from abeam.
  const at: V3 = blow.at ? [clamp(blow.at[0], -0.2, 0.2), clamp(blow.at[1], -0.2, 0.2), clamp(blow.at[2], -0.42, 0.42)] : [0, 0, rng.range(-0.15, 0.18)];
  const side = outward(rng, blow.at);
  const dir: V3 = blow.dir ? unit(blow.dir) : unit([-side[0], -side[1], rng.range(-0.3, 0.3)]);
  const plan: DestructionPlan = {
    style, cause, duration: deathDuration(role), staged: false, bursts: [], sections: [],
    flash: 1, core: false, edgeHeat: 0.75, cooling: 5, inner: 0.6,
    list: { roll: rng.range(-0.05, 0.05), pitch: 0.05, yaw: 0 }, shards: 1,
  };
  const section = (cuts: Cut[], part: number, turn: number, more: Partial<SectionPlan> = {}): SectionPlan =>
    ({ cuts, ...partingMotion(rng, cuts, at, dir, k, part, turn), life: life(), crumble: isStagedDeath(role) ? 8 : capital ? 5 : 2.6, burning: 0, ...more });
  /** Fires breaking out along the hull, from `from` to `to`, quickening, each leaving a hole. */
  const chain = (count: number, from: number, to: number, span: number, wound: number, lean?: [number, number]): void => {
    for (let i = 0; i < count; i++) {
      const x = 1 - i / count;
      const out = lean && rng.chance(0.75) ? lean : outward(rng);
      plan.bursts.push({ t: span * 0.94 * (1 - x * x), along: from + (to - from) * (i / Math.max(1, count - 1)) + rng.range(-0.03, 0.03),
        across: out[0], up: out[1], scale: rng.range(0.28, 0.5), wound: wound * rng.range(0.75, 1.3) });
    }
  };

  switch (style) {
    case 'burst':
      // Nothing of a fighter outlasts its fireball; nor of anything else that ends this way.
      plan.duration = Math.min(plan.duration, 0.15); plan.shards = 1.4;
      break;

    case 'spiral':
      // Control gone and the drive still burning: it rolls, yaws off its line, trails fire, and then goes.
      plan.duration = rng.range(0.55, 1.15);
      plan.list = { roll: (rng.chance(0.5) ? 1 : -1) * rng.range(6, 13), pitch: rng.range(-0.9, 0.9), yaw: rng.range(-1.6, 1.6) };
      plan.inner = 1.2; plan.flash = 0.9;
      plan.bursts.push({ t: 0, along: at[2], across: side[0], up: side[1], scale: 0.5, wound: 0.16 });
      break;

    case 'backbreak': {
      // One blow through the keel. The hull parts where it fell and the two ends fold away from it.
      plan.duration = Math.min(plan.duration, role === 'cruiser' ? 0.5 : 0.15);
      const cut = crossCut(rng, clamp(at[2], -0.16, 0.2), rng.range(0.12, 0.5));
      const [bow, stern] = sectionsBetween([cut]);
      plan.sections = [section(bow, 0.05, 0.42), section(stern, 0.05, 0.42, rng.chance(0.55) ? { cookoff: rng.range(0.7, 2.6) } : { burning: rng.range(1.5, 3.5) })];
      plan.bursts.push({ t: 0, along: at[2], across: side[0], up: side[1], scale: 0.6, wound: 0.1 });
      if (role === 'cruiser') chain(3, at[2], at[2] + rng.range(-0.2, 0.2), plan.duration, 0.06);
      plan.flash = 0.45; plan.edgeHeat = 0.85; plan.inner = 0.9; plan.shards = 1.2;
      break;
    }

    case 'gutted': {
      // Fire from the drive spaces takes the stern from inside; what is left is one dark hull, turning over.
      plan.duration = 0.15;
      const centre: V3 = [0, 0, rng.range(-0.3, -0.16)];
      plan.burn = { centre, radius: rng.range(0.24, 0.34), start: 0, seconds: rng.range(1.4, 2.2) };
      plan.sections = [{ cuts: [], drift: scale(dir, 0.02 * k), spin: [rng.gaussian(0, 0.12), rng.gaussian(0, 0.12), rng.gaussian(0, 0.2)], life: life() * 0.8, crumble: 3, burning: rng.range(2, 4) }];
      plan.bursts.push({ t: 0, along: at[2], across: side[0], up: side[1], scale: 0.5, wound: 0.09 });
      plan.flash = 0.3; plan.inner = 1.5; plan.cooling = 7;
      break;
    }

    case 'hulk': {
      // Killed, not blown apart. The blow went in and fire took the spaces along its path one after another; the
      // lights went out; and the hull is left whole and dark, listing, burning where it was opened, for a long time.
      plan.duration = Math.min(plan.duration, capital ? 1.8 : role === 'cruiser' ? 1 : 0.5);
      const n = capital ? 5 : role === 'cruiser' ? 4 : 3;
      for (let i = 0; i < n; i++) {
        // Along the blow's own line through the hull, from where it struck.
        const along = clamp(at[2] + dir[2] * 0.1 * i + rng.range(-0.035, 0.035), -0.42, 0.42);
        const out = i === 0 || rng.chance(0.6) ? side : outward(rng);
        plan.bursts.push({ t: plan.duration * 0.9 * (i / n), along, across: out[0], up: out[1], scale: rng.range(0.2, 0.34), wound: (capital ? 0.045 : 0.07) * rng.range(0.8, 1.3) });
      }
      plan.sections = [{ cuts: [], drift: scale(dir, 0.012 * k), spin: [rng.gaussian(0, 0.05), rng.gaussian(0, 0.05), rng.gaussian(0, 0.09)],
        life: life() * 1.7, crumble: capital ? 7 : 4, burning: rng.range(6, 11) }];
      plan.flash = 0.16; plan.edgeHeat = 0.7; plan.cooling = 10; plan.inner = 1.1; plan.shards = 0.8;
      plan.list = { roll: (rng.chance(0.5) ? 1 : -1) * rng.range(0.03, 0.08), pitch: rng.range(0.01, 0.04), yaw: rng.range(-0.02, 0.02) };
      break;
    }

    case 'magazine': {
      // The magazines go one after another, away from the blow; then the keel parts at the worst of them.
      const to = at[2] > 0 ? at[2] - rng.range(0.3, 0.5) : at[2] + rng.range(0.3, 0.5);
      chain(capital ? 7 : 5, at[2], clamp(to, -0.4, 0.4), plan.duration, capital ? 0.05 : 0.07);
      const three = capital || rng.chance(0.5);
      const first = crossCut(rng, three ? rng.range(0.06, 0.2) : clamp((at[2] + to) / 2, -0.15, 0.15), rng.range(0.1, 0.4));
      const cuts = three ? [first, crossCut(rng, rng.range(-0.26, -0.1), rng.range(0.1, 0.4))] : [first];
      const parts = sectionsBetween(cuts);
      plan.sections = parts.map((c, i) => section(c, 0.045, 0.3,
        // The middle is where the magazines were: it does not last.
        three && i === 1 ? { cookoff: rng.range(0.35, 1.1) } : i === parts.length - 1 ? { burning: rng.range(2, 5) } : {}));
      plan.flash = 0.6; plan.edgeHeat = 0.8; plan.inner = 1.3; plan.shards = 1.5;
      break;
    }

    case 'breach': {
      // The main gun's capacitors let go along the keel, the lights fail, and the drive core breaches: the middle
      // of the ship is gone and the bow and stern are left to drift.
      const core: V3 = [0, 0, rng.range(-0.24, -0.12)];
      const n = 7;
      for (let i = 0; i < n; i++) {
        const out = outward(rng);
        // Discharges along the keel first; fire breaking out towards the core as it fails.
        const arc = i % 2 === 0;
        plan.bursts.push({ t: plan.duration * 0.92 * Math.sqrt(i / n), along: arc ? rng.range(-0.1, 0.42) : core[2] + rng.range(-0.14, 0.14),
          across: arc ? rng.range(-0.3, 0.3) : out[0], up: arc ? -1 : out[1], scale: rng.range(0.3, 0.5), wound: arc ? 0.035 : 0.06, arc });
      }
      plan.burn = { centre: core, radius: rng.range(0.17, 0.23), start: plan.duration - 0.12, seconds: 1.3 };
      const cuts = [crossCut(rng, core[2] + rng.range(0.14, 0.2), rng.range(0.1, 0.35)), crossCut(rng, core[2] - rng.range(0.1, 0.15), rng.range(0.1, 0.35))];
      plan.sections = sectionsBetween(cuts).map((c, i) => section(c, 0.05, 0.22, i === 1 ? { life: rng.range(3, 5), crumble: 3 } : i === 2 ? { burning: rng.range(2, 5) } : {}));
      // The breach is where the hull parts from, whatever blow began it.
      plan.sections.forEach((s, i) => { if (i !== 1) s.drift = add(s.drift, [0, 0, i === 0 ? 1 : -1], 0.03 * k); });
      plan.core = true; plan.flash = 0.5; plan.edgeHeat = 1; plan.cooling = 8; plan.inner = 1.8; plan.shards = 2;
      plan.list = { roll: rng.range(-0.06, 0.06), pitch: rng.range(0.02, 0.06), yaw: rng.range(-0.02, 0.02) };
      break;
    }

    case 'cookoff': {
      // Fuel and ordnance on the hangar deck, going down one flank from the blow: the flank opens and the hull
      // splits along its length.
      const flank: [number, number] = [side[0] >= 0 ? 1 : -1, rng.range(-0.25, 0.25)];
      chain(8, clamp(at[2], -0.3, 0.3), at[2] > 0 ? -0.36 : 0.36, plan.duration, 0.055, flank);
      const lean = unit([flank[0], rng.range(-0.3, 0.3), rng.range(-0.22, 0.22)]);
      const split = cutThrough(lean, [flank[0] * 0.015, 0, 0]);
      // The half with the hangar goes on burning; the other is thrown clear, rolling.
      plan.sections = [section([split], 0.035, 0.2, { burning: rng.range(4, 7), cookoff: rng.chance(0.4) ? rng.range(2.5, 5) : undefined }), section([otherSide(split)], 0.035, 0.2)];
      plan.sections.forEach((s, i) => { s.spin = add(s.spin, [0, 0, (i === 0 ? 1 : -1) * flank[0]], 0.16 * k); });
      plan.flash = 0.55; plan.edgeHeat = 0.8; plan.inner = 1.6; plan.shards = 1.8; plan.cooling = 6;
      plan.list = { roll: flank[0] * rng.range(0.05, 0.1), pitch: 0.02, yaw: 0 };
      break;
    }

    case 'sliced': {
      // A beam went through the hull and on. The cut holds the beam's own line, and lies as nearly across the hull
      // as it can: the beam took the short way through. A capital hull is cut twice, where the beam was walked along it.
      plan.duration = Math.min(plan.duration, capital ? 1.1 : 0.4);
      const lengthways: V3 = [0, 0, 1];
      const normal = unit(add(lengthways, dir, -dot(lengthways, dir)), unit(cross(dir, [0, 1, 0]), [1, 0, 0]));
      const first = cutThrough(normal, at);
      const cuts = [first];
      if (capital || role === 'cruiser' && rng.chance(0.4)) {
        const second = cutThrough(unit(add(normal, [rng.gaussian(0, 0.16), rng.gaussian(0, 0.16), 0])), add(at, normal, (at[2] > 0 ? -1 : 1) * rng.range(0.16, 0.26)));
        // Bow to stern.
        if (at[2] > 0) cuts.push(second); else cuts.unshift(second);
      }
      const parts = sectionsBetween(cuts);
      plan.sections = parts.map((c, i) => section(c, 0.022, 0.1, i === parts.length - 1 && rng.chance(0.45) ? { cookoff: rng.range(1.5, 4) } : { burning: i === 0 ? 0 : rng.range(1, 3) }));
      // Where the beam went in and where it came out.
      plan.bursts.push({ t: 0, along: at[2], across: -dir[0], up: -dir[1], scale: 0.4, wound: 0.07 }, { t: plan.duration * 0.5, along: at[2], across: dir[0], up: dir[1], scale: 0.35, wound: 0.06 });
      plan.flash = 0.25; plan.edgeHeat = 1; plan.cooling = 9; plan.inner = 1.1; plan.shards = 0.6;
      break;
    }

    case 'vaporised': {
      // A warhead inside the hull. Its middle is not broken: it is gone, and the ends are thrown clear, burning.
      plan.duration = Math.min(plan.duration, 0.45);
      const centre: V3 = [at[0] * 0.3, at[1] * 0.3, at[2]];
      plan.burn = { centre, radius: role === 'frigate' ? rng.range(0.42, 0.55) : role === 'cruiser' ? rng.range(0.34, 0.42) : rng.range(0.24, 0.32), start: 0, seconds: rng.range(0.5, 0.8) };
      const cut = crossCut(rng, centre[2], rng.range(0.05, 0.3));
      plan.sections = sectionsBetween([cut]).map((c) => section(c, 0.12, 0.7, { life: life() * 0.7 }));
      plan.flash = 0.35; plan.edgeHeat = 1; plan.cooling = 6; plan.inner = 2.2; plan.shards = 2.2;
      break;
    }

    case 'shattered': {
      // The first tear leaves a recognisable end of the ship. A second,
      // oblique crack forks from it through the longer end only. The lighter
      // fragments peel away from one another as the intact end lists.
      plan.duration = Math.min(plan.duration, 0.3);
      const z = (rng.chance(.5) ? 1 : -1) * rng.range(.04, .17);
      const across = crossCut(rng, z, rng.range(.32, .74));
      const intact = z > 0 ? across : otherSide(across);
      const cleft = otherSide(intact);
      const angle = rng.range(0, Math.PI * 2);
      const fork = cutThrough(unit([Math.cos(angle), Math.sin(angle), rng.range(-.21, .21)]),
        [side[0]*.012, side[1]*.012, z]);
      plan.sections = [
        section([intact], .068, .39, { life: life()*.82, burning: rng.range(1.1, 2.7) }),
        section([cleft, fork], .095, .75, { life: life()*.61 }),
        section([cleft, otherSide(fork)], .11, .88, { life: life()*.5 }),
      ];
      for (const s of plan.sections) {
        s.drift = add(s.drift, dir, .08*k);
        if (s.cuts[1]) s.drift = add(s.drift, s.cuts[1].normal, .038*k);
      }
      plan.flash = 0.7; plan.edgeHeat = 0.7; plan.inner = 0.8; plan.shards = 3;
      break;
    }

    case 'harvester': {
      // A Reaper's staged death, as it was: bursts from the hood aft along the spine, quickening; each now opens the
      // armour. Then the body parts across the spine and what powered it burns out of the middle.
      const staged = deathPlan(role, seed);
      // A beam hit, ordinary breakup or exterior nuke alone cannot
      // justify the whole-body flash of an internal catastrophe.
      plan.core = cause==='nuclear' && blow.internalKill===true;
      plan.staged = true;
      plan.bursts = staged.bursts.map((b) => { const out = outward(rng); return { ...b, across: out[0], up: Math.abs(out[1]) * 0.6 + 0.4, wound: role === 'reaper_capital' ? 0.035 : 0.05 }; });
      const core: V3 = cause === 'nuclear' && blow.at ? [at[0] * 0.3, at[1] * 0.3, clamp(at[2], -0.4, 0.05)] : [0, 0, rng.range(-0.2, -0.08)];
      plan.burn = { centre: core, radius: plan.core ? rng.range(0.1, 0.14) : rng.range(0.035, 0.055), start: plan.duration * 0.82, seconds: 1.8 };
      // By a beam, the body parts along the beam; otherwise across the spine at the core.
      const lengthways: V3 = [0, 0, 1];
      const cut = cause === 'beam' && blow.dir
        ? cutThrough(unit(add(lengthways, dir, -dot(lengthways, dir)), [1, 0, 0]), [at[0], at[1], clamp(at[2], -0.38, 0.02)])
        : crossCut(rng, core[2] + rng.range(-0.04, 0.04), rng.range(0.15, 0.5));
      plan.sections = sectionsBetween([cut]).map((c, i) => section(c, 0.04, 0.24, i === 1 ? { burning: rng.range(3, 6) } : {}));
      plan.flash = plan.core ? .85 : .41;
      plan.edgeHeat = plan.core ? 1 : .51;
      plan.cooling = plan.core ? 10 : 5;
      plan.inner = plan.core ? 1.65 : .37;
      plan.shards = 1.6;
      plan.list = { roll: 0, pitch: 0, yaw: 0 };
      break;
    }
  }
  plan.bursts.sort((a, b) => a.t - b.t);
  return plan;
}

function clamp(v: number, least: number, most: number): number { return Math.min(most, Math.max(least, v)); }

/** A hull's extent in its own frame, in render units. */
export interface HullBox { min: V3; max: V3 }

/**
 * Where a section's middle is and how far it reaches from it, read from the hull's extent: the middle of what the
 * cuts leave of the box. `share` is how much of the box that is; a section with none of it is not drawn.
 */
export function sectionShape(box: HullBox, cuts: readonly Cut[], length: number): { centre: V3; reach: number; share: number } {
  const NX = 5, NY = 5, NZ = 25;
  let n = 0, sx = 0, sy = 0, sz = 0;
  const kept: V3[] = [];
  for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) for (let m = 0; m < NZ; m++) {
    const p: V3 = [box.min[0] + (box.max[0] - box.min[0]) * (i + 0.5) / NX, box.min[1] + (box.max[1] - box.min[1]) * (j + 0.5) / NY, box.min[2] + (box.max[2] - box.min[2]) * (m + 0.5) / NZ];
    if (!keeps(cuts, scale(p, 1 / length))) continue;
    n++; sx += p[0]; sy += p[1]; sz += p[2]; kept.push(p);
  }
  if (!n) return { centre: [0, 0, 0], reach: 0, share: 0 };
  const centre: V3 = [sx / n, sy / n, sz / n];
  let reach = 0;
  for (const p of kept) reach = Math.max(reach, size(add(p, centre, -1)));
  return { centre, reach, share: n / (NX * NY * NZ) };
}

/**
 * What shows on a hull that has been hurt and is still fighting: how many wounds it carries, how scorched it is,
 * how much burns inside, and what its lights and drive are doing. `hull` is what is left of it, 1 to 0.
 *
 *   level 0  above 85 %   unmarked
 *   level 1  85 to 60 %   a wound; the plating scorched round it
 *   level 2  60 to 35 %   three; fires inside, seen through them
 *   level 3  35 to 15 %   five; lights failing along the hull, the drive faltering
 *   level 4  below 15 %   seven; burning, half its lights out, the drive stuttering
 */
export const DAMAGE_LEVELS = [0.85, 0.6, 0.35, 0.15] as const;
export function damageLevel(hull: number): 0 | 1 | 2 | 3 | 4 {
  let level = 0;
  for (const at of DAMAGE_LEVELS) if (hull < at) level++;
  return level as 0 | 1 | 2 | 3 | 4;
}
export const WOUNDS_AT_LEVEL = [0, 1, 3, 5, 7] as const;

export interface DamageLook { level: 0 | 1 | 2 | 3 | 4; wounds: number; char: number; inner: number; lights: number; drive: number; venting: number }

/**
 * The look of a hull at `hull` of its strength, at `time` (seconds; lights and drive flicker). `phase` is the
 * ship's own, so no two flicker together.
 */
export function damageLook(hull: number, time: number, phase: number): DamageLook {
  const level = damageLevel(hull);
  const hurt = Math.min(1, Math.max(0, (DAMAGE_LEVELS[0] - hull) / DAMAGE_LEVELS[0]));
  // Lights: steady to level 2, then sections of them dropping out and coming back, then mostly out.
  const flicker = 0.5 + 0.5 * Math.sin(time * 17 + phase * 5) * Math.sin(time * 6.3 + phase * 2);
  const lights = level < 3 ? 1 : level === 3 ? 0.55 + 0.45 * (flicker > 0.35 ? 1 : 0.2) : 0.18 + 0.5 * (flicker > 0.6 ? 1 : 0);
  const stutter = 0.5 + 0.5 * Math.sin(time * 29 + phase * 3) * Math.sin(time * 4.7 + phase);
  const drive = level < 3 ? 1 : level === 3 ? 0.75 + 0.25 * stutter : stutter > 0.45 ? 0.8 : 0.25;
  return {
    level, wounds: WOUNDS_AT_LEVEL[level],
    char: 0.62 * hurt,
    // Fires inside from level 2: they breathe.
    inner: level < 2 ? 0 : (0.25 + 0.5 * (level - 1) / 3) * (0.75 + 0.25 * Math.sin(time * 3.1 + phase)),
    lights, drive,
    // Wounds venting (bursts a second, over the whole hull).
    venting: level < 2 ? 0 : 0.4 * (level - 1),
  };
}

/**
 * How wide a wound a blow leaves, in hull lengths: by how much of the hull's strength it took. A blow that took a
 * hundredth of it leaves a hole a fortieth of the hull's length across; one that took a quarter, about a ninth.
 */
export function woundWidth(hullDamage: number, maxHull: number): number {
  const share = Math.min(1, Math.max(0, hullDamage) / Math.max(1, maxHull));
  return Math.min(0.13, 0.012 + 0.2 * Math.sqrt(share));
}
/** A blow that takes less than this share of the hull's strength marks nothing. */
export const WOUND_THRESHOLD = 0.004;
