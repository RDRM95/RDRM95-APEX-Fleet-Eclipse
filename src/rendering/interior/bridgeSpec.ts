import type { FactionId, MassEffectFactionId } from '../../data/types';

/**
 * What a warship's bridge is, before any of it is built: its measures, its fittings and its colours. Pure data
 * and choices, so it can be tested without a renderer.
 *
 * The bridge is a ship's, not an aircraft's, and it is a combat information centre: the commanding officer stands
 * on an upper deck at a command console, looking down into a pit. In the pit a holographic tactical plot stands
 * over its projector, the helm sits under the windows with its displays hanging in the air before it, and
 * watch stations run along either bow. Empty stations line the upper deck's walls. The room is dark and
 * lit by its instruments. The windows are one sweep of glass round the bow with no bar across it (the owner, 7 Dec
 * 2026: "no bars on the window, looks sloppy, something better, like a cool tactical display"), and the glass
 * across the bow carries a tactical display of its own. The fleets share a control layout so the player
 * can move between ships without relearning the controls. Their windows, frames, fittings and consoles vary.
 *
 * Everything is in metres in the seat's own frame: the eye at the origin, x to starboard, y up, the bow at −z.
 */
export type BridgeTier = 'compact' | 'standard' | 'flag';

export interface BridgePalette {
  /** Wall and frame paint, the deck, and the darker fittings (chairs, consoles): linear-light RGB, 0 to 1. */
  wall: readonly [number, number, number];
  deck: readonly [number, number, number];
  fitting: readonly [number, number, number];
  /** The stripe a navy paints on its rail and consoles. */
  stripe: readonly [number, number, number];
  /** The room's strip lights, the haptic interface (what the crew work at), and the plot. Hex colours. */
  light: number;
  haptic: number;
  plot: number;
  /** The room's strip lights at action stations when the hull is failing. */
  alert: number;
}

type Architecture = 'spar' | 'blade' | 'crescent' | 'lattice' | 'duct' | 'lens' | 'split' | 'vault';
interface BridgeFrame {
  style: Architecture;
  /** Number of repeated elements on each side of the command gantry. */
  modules: number;
  /** Width of the forward window as a tangent from the observer. */
  aperture: number;
}

export interface BridgeSpec {
  frame: BridgeFrame;
  tier: BridgeTier;
  faction: string;
  /** Painted over the windows. */
  navy: string;
  /** Half the room's width at the commanding officer's deck. */
  halfWidth: number;
  /** Half the width of the windows across the bow, and how far ahead of the eye they stand. */
  noseHalfWidth: number;
  nose: number;
  /** Where the room's straight sides end and the windows of either bow begin (ahead of the eye). */
  shoulder: number;
  /** The wall behind the eye. */
  aft: number;
  /** The upper deck the eye stands on, and the floor of the pit ahead of it (heights from the eye). */
  dais: number;
  deck: number;
  ceiling: number;
  /** How far ahead of the eye the upper deck ends and the pit begins. */
  front: number;
  /** Where the walls begin to lean in, and how far they have leaned by the ceiling. */
  knee: number;
  cant: number;
  /** The windows: their sill and their head. Nothing divides them. */
  sill: number;
  brow: number;
  /** Whether the room's frames are arched. */
  arched: boolean;
  /** Crew stations down each side of the upper deck, officers' stations along each bow in the pit, and seats at the helm. */
  stations: number;
  bowStations: number;
  helms: 1 | 2;
  /** Whether anyone is aboard: a geth bridge has stations and neither chairs nor crew. */
  seated: boolean;
  /** The radius of the tactical plot standing over its projector in the pit. */
  plotRadius: number;
  palette: BridgePalette;
}

const lin = (hex: number): readonly [number, number, number] => {
  const c = (v: number): number => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return [c((hex >> 16) & 255), c((hex >> 8) & 255), c(hex & 255)];
};

/** Each navy's bridge. The Alliance's is the pattern: dark blue-grey plating, cold white strip lights, amber
 * haptics, a blue plot. The rooms are dark on purpose: they are lit by what the crew work at. */
type Builder = Exclude<MassEffectFactionId, 'reaper'>;
const NAVIES: Record<Builder, { navy: string; arched: boolean; seated: boolean; palette: BridgePalette }> = {
  alliance: { navy: 'SYSTEMS ALLIANCE NAVY', arched: false, seated: true,
    palette: { wall: lin(0x4c5d75), deck: lin(0x202c3b), fitting: lin(0x172234), stripe: lin(0x469ed2), light: 0xc4eaff, haptic: 0xffbe66, plot: 0x69d8ff, alert: 0xff3a2a } },
  turian: { navy: 'TURIAN HIERARCHY', arched: false, seated: true,
    palette: { wall: lin(0x5a6369), deck: lin(0x282e33), fitting: lin(0x191d21), stripe: lin(0x9a2a2a), light: 0xd4f2ff, haptic: 0x7fe0ff, plot: 0x9fe8ff, alert: 0xff4030 } },
  asari: { navy: 'ASARI REPUBLICS', arched: true, seated: true,
    palette: { wall: lin(0x69658a), deck: lin(0x2d2a40), fitting: lin(0x1e1c2e), stripe: lin(0x7a4fd0), light: 0xdcd0ff, haptic: 0xc08cff, plot: 0xb9a8ff, alert: 0xff4a6a } },
  salarian: { navy: 'SALARIAN UNION', arched: true, seated: true,
    palette: { wall: lin(0x566a5e), deck: lin(0x27322c), fitting: lin(0x19211c), stripe: lin(0x3f9a5a), light: 0xd4ffe0, haptic: 0x7fffa8, plot: 0x9fe08c, alert: 0xff5a3a } },
  quarian: { navy: 'MIGRANT FLEET', arched: false, seated: true,
    palette: { wall: lin(0x62594e), deck: lin(0x2e2923), fitting: lin(0x1f1c19), stripe: lin(0x7a4fb0), light: 0xffe2b8, haptic: 0xc9a6ff, plot: 0xd9b8ff, alert: 0xff4a2a } },
  geth: { navy: 'GETH CONSENSUS', arched: false, seated: false,
    palette: { wall: lin(0x3a424b), deck: lin(0x1c2126), fitting: lin(0x121518), stripe: lin(0x3fa0a0), light: 0xa8ffe8, haptic: 0x8fffd0, plot: 0x8fffd0, alert: 0xff6a4a } },
  cerberus: { navy: 'CERBERUS', arched: false, seated: true,
    palette: { wall: lin(0x9a9a94), deck: lin(0x222326), fitting: lin(0x141518), stripe: lin(0xe07a1a), light: 0xfff0d8, haptic: 0xffb14a, plot: 0xffc46a, alert: 0xff3020 } },
};

// A refit keeps its parent navy's deck plating and control layout. The forward
// section is a separate design even for fleets with a common equipment supplier.
interface Refit extends BridgeFrame {
  builder: Builder;
  registry?: string;
  colours?: readonly [stripe: number, instruments: number, plot: number];
}

const REFITS: Record<Exclude<FactionId, 'reaper'>, Refit> = {
  alliance:         { builder: 'alliance', style: 'spar', modules: 3, aperture: 0.56 },
  turian:           { builder: 'turian', style: 'blade', modules: 4, aperture: 0.545 },
  asari:            { builder: 'asari', style: 'crescent', modules: 2, aperture: 0.567 },
  salarian:         { builder: 'salarian', style: 'lattice', modules: 6, aperture: 0.552 },
  quarian:          { builder: 'quarian', style: 'duct', modules: 3, aperture: 0.542 },
  geth:             { builder: 'geth', style: 'lens', modules: 3, aperture: 0.55 },
  cerberus:         { builder: 'cerberus', style: 'split', modules: 2, aperture: 0.558 },
  unsc:             { builder: 'alliance', style: 'spar', modules: 5, aperture: 0.548, registry: 'UNSC', colours: [0x708179, 0x8fcbff, 0x91ffc4] },
  covenant:         { builder: 'asari', style: 'crescent', modules: 3, aperture: 0.548, registry: 'COVENANT', colours: [0x9344c8, 0xf594ff, 0x83eeff] },
  imperium:         { builder: 'quarian', style: 'vault', modules: 4, aperture: 0.54, registry: 'IMPERIUM', colours: [0xd9ba7a, 0xffb45c, 0xffe5bc] },
  chaos:            { builder: 'turian', style: 'vault', modules: 5, aperture: 0.559, registry: 'CHAOS', colours: [0xc45247, 0xff9177, 0xff6235] },
  skynet:           { builder: 'geth', style: 'lens', modules: 5, aperture: 0.562, registry: 'SKYNET', colours: [0xd05446, 0xff7f69, 0xfca491] },
  galactic_empire:  { builder: 'turian', style: 'lattice', modules: 8, aperture: 0.555, registry: 'GALACTIC EMPIRE', colours: [0x5f7088, 0xff9182, 0xceebff] },
  super_earth:      { builder: 'alliance', style: 'blade', modules: 3, aperture: 0.556, registry: 'SUPER EARTH', colours: [0xffd85f, 0xffd966, 0x92ceff] },
  starfleet:        { builder: 'cerberus', style: 'crescent', modules: 1, aperture: 0.562, registry: 'STARFLEET', colours: [0x9c79e3, 0xffcb7a, 0xb39ffd] },
  sangheili:        { builder: 'asari', style: 'blade', modules: 5, aperture: 0.549, registry: 'SANGHEILI', colours: [0x6c77d8, 0xb5aaff, 0x7fecff] },
  prothean:         { builder: 'salarian', style: 'vault', modules: 3, aperture: 0.556, registry: 'PROTHEAN EMPIRE', colours: [0x96ac48, 0xf9c571, 0xcaff75] },
  past_cycle:       { builder: 'salarian', style: 'lens', modules: 4, aperture: 0.548, registry: 'PAST CYCLE', colours: [0x78cbb4, 0xe0ffde, 0x6ee0c8] },
  player_civ:       { builder: 'alliance', style: 'split', modules: 3, aperture: 0.547, registry: 'CHARTER FLEET', colours: [0x91c6ee, 0xc5edff, 0x74baff] },
  axiom_guard:      { builder: 'geth', style: 'crescent', modules: 2, aperture: 0.552, registry: 'AXIOM GUARD', colours: [0xa8dfea, 0xeafff6, 0x74e3ef] },
  exile_hegemony:   { builder: 'asari', style: 'lattice', modules: 4, aperture: 0.556, registry: 'EXILE HEGEMONY', colours: [0x987adb, 0xbeafed, 0xc3b2ff] },
  terminus_compact: { builder: 'quarian', style: 'duct', modules: 2, aperture: 0.551, registry: 'TERMINUS COMPACT', colours: [0xe3ad63, 0xffb36b, 0xf5dbab] },
};

const hasRefit = (faction: string): faction is keyof typeof REFITS => Object.hasOwn(REFITS, faction);

/** Equipment a faction's stations descend from. Variants inherit from the
 * named parent navy. Unknown fleets retain the Alliance layout. */
export function bridgeNavy(faction: string): Builder {
  if (hasRefit(faction)) return REFITS[faction].builder;
  const names = Object.keys(NAVIES) as Builder[];
  return names.find((navy) => faction.startsWith(navy)) ?? 'alliance';
}

/** A frigate's bridge is close and narrow; a dreadnought's is a flag bridge. */
export function bridgeTier(role: string): BridgeTier {
  if (role === 'frigate') return 'compact';
  return role === 'dreadnought' || role === 'reaper_capital' ? 'flag' : 'standard';
}

const SCALE: Record<BridgeTier, number> = { compact: 0.82, standard: 1, flag: 1.22 };

/** How deep the beam over the windows is. */
export const HEADER_DEPTH = 0.34;

export function bridgeSpec(role: string, faction: string): BridgeSpec {
  const tier = bridgeTier(role), k = SCALE[tier];
  const frame = REFITS[hasRefit(faction) ? faction : bridgeNavy(faction)];
  const navy = NAVIES[frame.builder];
  // A small bridge is narrower more than it is shorter: the pit still needs its length.
  const nose = 5.0 * (0.62 + 0.38 * k);
  // The windows keep their place in the picture whatever the room's size: they are measured by the way to them.
  // The ceiling stands where the beam over the windows is just inside the top of the picture.
  const sill = -0.345 * nose, ceiling = 0.508 * nose;
  return {
    tier, faction, frame, navy: frame.registry ?? navy.navy,
    halfWidth: 4.0 * k, noseHalfWidth: frame.aperture * nose * (0.87 + 0.13 * k), nose, shoulder: 1.9 * k, aft: 2.6 * k,
    // Heights are a crew's, whatever the size of the room: the eye is 1.7 m above its deck on every bridge, and
    // the pit is deep enough that an officer standing in it is head and shoulders against the windows.
    dais: -1.7, deck: sill - 1.3, ceiling,
    front: 1.45 + 0.45 * k, knee: 0.3 * nose, cant: 0.85 * k,
    sill, brow: ceiling - HEADER_DEPTH,
    arched: navy.arched,
    stations: tier === 'compact' ? 1 : tier === 'standard' ? 2 : 3,
    bowStations: tier === 'compact' ? 1 : 2,
    helms: 2,
    seated: navy.seated,
    plotRadius: 0.62 + 0.3 * k,
    palette: frame.colours ? {
      ...navy.palette, stripe: lin(frame.colours[0]), haptic: frame.colours[1], plot: frame.colours[2],
    } : navy.palette,
  };
}

/**
 * How much of the picture is window when looking straight ahead, as shares of the picture's height: where the
 * sill and the bar across the head of the windows fall, 0 at the bottom and 1 at the top. `fov` is the whole
 * vertical field of view in degrees.
 */
export function windowBand(spec: BridgeSpec, fov: number): { sill: number; brow: number } {
  const half = Math.tan((fov * Math.PI) / 360);
  const at = (y: number): number => 0.5 + (y / spec.nose) / half / 2;
  return { sill: at(spec.sill), brow: at(spec.brow) };
}
