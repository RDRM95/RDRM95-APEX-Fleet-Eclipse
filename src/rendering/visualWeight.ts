/**
 * How much of the picture a weapon effect or a distant craft may take. Main batteries should read first: a
 * dreadnought's slug and a Reaper's beam. Before this, every small-calibre round was drawn 45 m wide (a main slug is
 * 110 m), point-defence lasers were full-brightness lines flickering ten times a second, and a fighter at distance
 * was a 220 m glow as bright as a frigate's. Pure: no rendering objects, so it can be unit tested.
 */
import type { ShipRole, WeaponSignature } from '@/data/types';

/** Damage per round from which a round is drawn as a main-battery slug. */
export const MAIN_CALIBRE = 600;

/**
 * Damage per round from which a main-battery round is heavier than a dreadnought's slug, and the damage of the
 * heaviest round there is. Between them a round is drawn larger by the logarithm of its damage: the HADES gun's a
 * little, the Aegis gun's and the NOVA Array's plainly, the KRONOS Lance's most. Every main-battery round used to
 * be drawn the same from 600 damage to 520,000.
 */
export const HEAVY_CALIBRE = 2000;
export const HEAVIEST_CALIBRE = 520_000;

/** How far a round is from a dreadnought's slug (0) toward the heaviest round there is (1). */
export function heavyShare(calibre: number): number {
  return Math.min(1, Math.max(0, Math.log10(Math.max(1, calibre) / HEAVY_CALIBRE) / Math.log10(HEAVIEST_CALIBRE / HEAVY_CALIBRE)));
}

/** Width (render units, 1 = 100 m) and length factor of a tracer, by damage per round. */
export function tracerSize(calibre: number): { width: number; length: number } {
  if (calibre >= MAIN_CALIBRE) { const heavy = heavyShare(calibre); return { width: 1.1 + 0.7 * heavy, length: 1.3 + 0.8 * heavy }; }
  // A light round is a fine streak; it thickens and lengthens toward the main calibre without reaching it.
  const weight = Math.max(0, Math.min(1, calibre / MAIN_CALIBRE));
  // Sized so that main-battery rounds take about half the picture tracers cover; they took an eighth.
  return { width: 0.08 + 0.2 * weight, length: 0.22 + 0.3 * weight };
}

/** Damage per round under which a gun is a rapid-fire light cannon, drawn as a belt of tracer. */
export const BELT_CALIBRE = 20;
/** One round in this many of a light cannon's is a tracer. */
export const BELT_INTERVAL = 4;

/**
 * Whether a round is drawn at all. A fighter's cannon fires four rounds a second, and since fighters strafe the
 * hull they attack and stay over it, there are several hundred of those rounds in the air at once: drawn one for
 * one, they were up to a fifth of everything tracers cover. They are drawn as a belt of tracer ammunition is
 * loaded, one round in four. Every round still flies and hits in the simulation; `serial` is the round's id.
 */
export function tracerShown(calibre: number, serial: number): boolean {
  return calibre >= BELT_CALIBRE || serial % BELT_INTERVAL === 0;
}

/** Brightness of a point-defence laser line. GARDIAN lasers are infrared: a faint trace, not a searchlight. */
export const pointDefenceBrightness = (reaper: boolean): number => (reaper ? 0.45 : 0.28);

/** Brightness of the glow a craft is drawn as when it is too far away to be a model. */
export const farPointBrightness = (role: ShipRole): number => (role === 'fighter' ? 0.3 : 1);

/**
 * Size of an engine's glow sprite (render units). A hull's glow is a ninth of its length and never under 30 m, so
 * that a frigate's drives still show. That floor made a fighter's glow 30 m on a 36 m craft: a ball of light the
 * size of the fighter at each of its two engines. A fighter's glow is a fifth of its length, and never under 5 m.
 */
export function engineGlowSize(lengthUnits: number, role: ShipRole, reaper: boolean): number {
  if (role === 'fighter') return Math.max(0.05, lengthUnits * 0.2);
  return Math.max(0.3, lengthUnits * (reaper ? 0.12 : 0.11));
}

/**
 * Base size of the muzzle flash in render units. Its visible diameter contracts from 53% to 24% of this. Every gun
 * below main calibre flashed at 1.2: a 60 to 156 m burst of light at the nose of a 36 m fighter, four times a
 * second. Light guns now flash in proportion to their round, as their tracers are drawn.
 */
export function muzzleFlashSize(calibre: number, gunneryView: boolean): number {
  if (calibre >= MAIN_CALIBRE) return (gunneryView ? 1.8 : 3.6) * (1 + 0.6 * heavyShare(calibre));
  const weight = Math.max(0, Math.min(1, calibre / MAIN_CALIBRE));
  return (0.14 + 0.7 * weight) * (gunneryView ? 0.625 : 1);
}

/** Damage from which a hit is drawn at full size and throws sparks. */
export const HEAVY_HIT = 100;

/**
 * Size of a hit's flash (render units). The rule had a floor that made a fighter's 6-damage round flash as a 43
 * to 100 m burst; hits under HEAVY_HIT are now scaled down toward a third. Heavier hits are as they were.
 */
export function impactSize(damage: number): number {
  const size = Math.min(8, 0.4 + Math.sqrt(damage) * 0.09);
  return damage >= HEAVY_HIT ? size : size * (0.35 + 0.65 * damage / HEAVY_HIT);
}

/** Sparks thrown by a hit on a hull. Light rounds throw none: they threw two each, at four rounds a second. */
export function impactSparks(hullDamage: number): number {
  return hullDamage < HEAVY_HIT * 0.4 ? 0 : Math.min(10, 2 + Math.floor(hullDamage / 120));
}

/** Hull length (render units) under which a craft is small: fighters and drones. */
export const SMALL_CRAFT_LENGTH = 0.6;

/**
 * Size of the explosion when a hull dies (render units). Hulls: six tenths of their length, never under 150 m, as
 * before. That floor gave a 36 m fighter a frigate's death: a 330 m flash, four clouds of smoke lasting up to eight
 * seconds and four pieces of wreckage for twenty. A small craft's explosion is its own size.
 */
export function explosionSize(lengthUnits: number): number {
  return lengthUnits < SMALL_CRAFT_LENGTH ? Math.max(0.45, lengthUnits * 1.3) : Math.max(1.5, lengthUnits * 0.6);
}

/** Smoke clouds left by an explosion of the given size. */
export function explosionSmoke(size: number): number {
  return size > 4 ? 10 : size < 1 ? 1 : 4;
}

/** The colour of an ordinary slug in flight: amber, as tracer burns. */
export const TRACER_AMBER = 0xffd080;

/** The colour of a piercing round, and how many times longer than another round of its weight its streak is drawn. */
export const TRACER_RAIL = 0x9dffd6;
export const RAIL_STREAK = 5;

/**
 * The colour a round is drawn in. A round with a blast is thrown several times faster than any other slug, fast
 * enough that what trails it is not burning tracer but ionised gas: it is drawn from blue to violet with its speed
 * (kilometres a second on the catalogue's scale), the KRONOS Lance at the violet end. Every other round is amber.
 */
export function tracerColour(weapon?: { blast?: unknown; pierce?: unknown; projectileSpeed?: number }): number {
  // A piercing round (the ARTEMIS long rail) is its own colour, a green-white no other round has.
  if (weapon?.pierce) return TRACER_RAIL;
  if (!weapon?.blast) return TRACER_AMBER;
  const fast = Math.min(1, Math.max(0, ((weapon.projectileSpeed ?? 0) / 0.4 - 100) / 50));
  const mix = (a: number, b: number) => Math.round(a + (b - a) * fast);
  // From 0x8fb8ff (a hundred kilometres a second) to 0xc79bff (a hundred and fifty).
  return (mix(0x8f, 0xc7) << 16) | (mix(0xb8, 0x9b) << 8) | 0xff;
}

// Weapon signatures: another navy's guns are not drawn as Mass Effect's (see WeaponSignature in data/types.ts).
//
// Where these looks come from. The owner's reference atlas says only that Covenant plasma weapons and energy
// projectors keep their different firing presentation, that not every plasma shot is to be the same orange laser,
// and that a shield hit is the selected game's and not a Mass Effect barrier's (HALO_VISUAL_AND_TECH_GUIDANCE.md);
// of its 223 Halo pictures three show a weapon or a shield at work (HALOIMG-182 and -183: a Covenant hull's shield
// lit in pale blue-green patches where fire meets it; HALOIMG-206: an assault carrier's projector as a thin
// white-blue line from a glow under its belly). Everything else here (the colours, shapes and timings of the MAC
// round, the Archer, the plasma torpedo, the projector, the pulse laser and the plasma cannon) is from recollection
// of the games and has not been checked against a source. The Javelin's ripple is the atlas's SYS-008; the overload
// torpedo is this simulator's own weapon and so is its look.
// ---------------------------------------------------------------------------------------------------------------

/** The colours one signature is drawn in (sRGB). */
export interface SignatureLook {
  /** What it is known by at a glance: a round's sheath, a bolt's body, a beam's edge. */
  colour: number;
  /** Its hottest part. */
  core: number;
  /** What it leaves behind it: a wake, a trail, a fading glow. */
  trail: number;
}

export const SIGNATURE_LOOKS: Record<WeaponSignature, SignatureLook> = {
  // A slug white-hot from the coils, sheathed in orange, with a long faint wake.
  mac: { colour: 0xff8a2a, core: 0xfff4dc, trail: 0xff6a1c },
  // A small bright motor and a thin pale trail.
  archer: { colour: 0xfff4dc, core: 0xffffff, trail: 0xc4cfdf },
  // Red to magenta round a white-hot heart.
  plasma_torpedo: { colour: 0xff2f7a, core: 0xfff0f6, trail: 0xc81e62 },
  // White at the core, violet-blue at the edge.
  energy_projector: { colour: 0xb060ff, core: 0xffffff, trail: 0x5238f0 },
  // Blue-white, toward violet: a GARDIAN laser's trace is blue-green.
  pulse_laser: { colour: 0xc4b0ff, core: 0xf6f2ff, trail: 0x9c8cff },
  // Blue with a little violet in it: deeper and more saturated than the pale blue of a round that carries a
  // blast, and bluer than the projector's edge, so that the same navy's two kinds of fire are not one colour.
  plasma_cannon: { colour: 0x5a50ff, core: 0xdcd8ff, trail: 0x3c30d8 },
  // The Alliance's own disruptor torpedo, as every other is drawn; what trails its launch is cold gas.
  javelin: { colour: 0x9fd0ff, core: 0xe8f4ff, trail: 0xb4c2d0 },
  // Electrical: a blue-white core in a cyan glow, and arcs.
  overload: { colour: 0x40e8ff, core: 0xf0fcff, trail: 0xb4f4ff },
};

/** The colours Mass Effect's own weapons are drawn in, for measuring a signature's distance from them. */
export const MASS_EFFECT_WEAPON_COLOURS = {
  slug: TRACER_AMBER, rail: TRACER_RAIL, lance: 0x8fb8ff, heavyLance: 0xc79bff, torpedo: 0x9fd0ff,
  thanix: 0x4fa0ff, reaperBeam: 0xff1738, collectorBeam: 0xffb21e, gardian: 0x80f2ff, barrier: 0x79bbff,
} as const;

/** sRGB hex to CIE L*a*b* (D65). */
function lab(hex: number): [number, number, number] {
  const lin = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const x = (0.4124564 * lin[0] + 0.3575761 * lin[1] + 0.1804375 * lin[2]) / 0.95047;
  const y = 0.2126729 * lin[0] + 0.7151522 * lin[1] + 0.072175 * lin[2];
  const z = (0.0193339 * lin[0] + 0.119192 * lin[1] + 0.9503041 * lin[2]) / 1.08883;
  const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/**
 * How far apart two colours are to the eye: the CIE 1976 difference (ΔE*ab). About 2 is the least that can be told
 * apart side by side; from about 20 two colours are plainly different ones.
 */
export function colourDistance(a: number, b: number): number {
  const p = lab(a), q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

const share = (x: number): number => Math.min(1, Math.max(0, x));

/** Damage a round from which a MAC is the heavy kind (the Infinity's, a station's): a bigger discharge and its own sound. */
export const MAC_HEAVY = 8000;

/**
 * A MAC round as it is drawn (render units, 1 = 100 m): a short thick bar, a sheath round it, a wake behind it and
 * a glow about its nose. A Mass Effect main slug is drawn 11 m across and two kilometres long, a streak; a
 * cruiser's MAC round is 40 m across and under 400 m long, a thing with weight that crosses the range. From a
 * frigate's coil (800 a round) to a station's (12,000) it grows by the logarithm of its damage.
 */
export function macRound(calibre: number): { core: { width: number; length: number }; sheath: { width: number; length: number }; wake: { width: number; length: number }; glow: number } {
  const heavy = share(Math.log10(Math.max(1, calibre) / 800) / Math.log10(15));
  const width = 0.3 + 0.3 * heavy;
  return { core: { width, length: width * 9 }, sheath: { width: width * 2.1, length: width * 13 }, wake: { width: width * 0.5, length: 26 + 30 * heavy }, glow: width * 7 };
}

/** The size (render units) of a bolt of plasma from a turret, by its damage: 50 m for a light one, 140 m for the heaviest. */
export function plasmaBoltSize(calibre: number): number {
  return 0.5 + 0.9 * share(Math.sqrt(Math.max(0, calibre) / 900));
}

/**
 * A plasma torpedo's size (render units): it swells over its first two and a half seconds of flight from a little
 * over half its full size, and it pulses, a sixth either way, nine times in six seconds or so. `age` is seconds
 * since launch, `clock` any running clock in seconds, `serial` the torpedo's id (so that no two pulse together).
 */
export function plasmaTorpedoSize(calibre: number, age: number, clock: number, serial: number): number {
  const full = 0.9 + 0.5 * share(Math.max(0, calibre) / 1500);
  const swell = 0.55 + 0.45 * share(Math.max(0, age) / 2.5);
  return full * swell * (1 + 0.16 * Math.sin(clock * 9 + serial * 1.7));
}

/** Seconds a missile has flown, from what is left of the life the simulation launched it with. */
export function missileAge(ttl: number | undefined, weapon: { range?: number; projectileSpeed?: number } | undefined): number {
  if (ttl === undefined || !weapon?.range || !weapon.projectileSpeed) return 10;
  return Math.max(0, (weapon.range * 2.5) / weapon.projectileSpeed + 4 - ttl);
}

/** How long before it fires a weapon is seen (and heard) to charge, in seconds of its reload. */
export const CHARGE_LEAD: Partial<Record<WeaponSignature, number>> = { mac: 0.8, energy_projector: 1.1 };

/**
 * How far a charging weapon has charged, 0 to 1: nothing until `lead` seconds of its reload are left, full as it
 * comes ready. A weapon that is ready and has not fired (it does not bear, or its fleet holds its fire) lets the
 * charge go over the next second and a half: `cooldown` runs on below zero while a gun waits.
 */
export function chargeShare(cooldown: number, lead: number): number {
  if (!(lead > 0) || !(cooldown <= lead)) return 0;
  return cooldown > 0 ? 1 - cooldown / lead : Math.max(0, 1 + cooldown / 1.5);
}

/** The radius (render units) of an energy projector's white core at full width: 15 m, where a Thanix stream's is under 5. */
export const PROJECTOR_CORE = 0.15;

/** How heavy a projector's beam is drawn for its damage a second: a cruiser's (1,400) is 1, an assault carrier's (3,600) a third more. */
export function projectorWeight(damage: number): number {
  return 0.75 + 0.6 * share(Math.log10(Math.max(1, damage) / 600) / Math.log10(12));
}

/**
 * The width of an energy projector's beam through its firing, as a share of its full width. For its first seventh
 * of a second it is a thin pilot line while the glow at the emitter is at its brightest; it then opens past full
 * width and settles; it holds, shaking a little as an organ pipe does; and in its last fifteenth of a second it is
 * cut off, not faded. `age` is seconds since it began, `left` seconds of it remaining, `clock` a running clock.
 * The simulation's beam does its damage evenly over the whole of this: the shape is presentation only.
 */
export function projectorProfile(age: number, left: number, clock: number): number {
  if (!(age >= 0) || !(left > 0)) return 0;
  let width: number;
  if (age < 0.14) width = 0.12 + 0.1 * (age / 0.14);
  else if (age < 0.26) { const t = (age - 0.14) / 0.12; width = 0.22 + 0.96 * t * t * (3 - 2 * t); }
  else width = 1 + 0.18 * Math.max(0, 1 - (age - 0.26) / 0.2);
  if (age >= 0.26) width *= 1 + 0.06 * Math.sin(clock * 81.7) + 0.03 * Math.sin(clock * 194.8);
  return width * share(left / 0.066);
}

/** Whether a pulse laser that fires as a held beam is lit at this instant: fourteen pulses a second, lit for four tenths of each. */
export function pulseLit(clock: number, serial: number): boolean {
  const phase = clock * 14 + serial * 0.37;
  return phase - Math.floor(phase) < 0.4;
}

/**
 * How a struck ship's defensive field answers a hit. A Mass Effect kinetic barrier is drawn as a faceted shell
 * about the whole hull; another setting's energy shield is not one, and is drawn as a pale patch of light that
 * spreads from the hit and fades (the atlas's HALOIMG-182 and -183 show a Covenant hull's shield lit this way).
 */
export function shieldStyle(faction: string): 'kinetic' | 'energy' {
  return faction === 'covenant' || faction === 'unsc' ? 'energy' : 'kinetic';
}
