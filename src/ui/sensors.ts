/**
 * The sensors view: the battle seen from far enough off that it is drawn as a plot and not as models, in the
 * manner of Homeworld 2's sensors manager. This file is its arithmetic, kept free of the browser and of the
 * renderer so that it can be tested by itself: what kind of mark a ship gets, at what camera distance the plot
 * takes over from the models, where the camera must stand for every fleet to be in the picture, how far apart the
 * range rings are and how they are labelled, and the movement disc of a move order.
 *
 * Nothing here knows how big a battle is. Every distance is a ratio of another: the plot fades in between
 * multiples of the distance from which one side's formation fills the frame, rings step by decades of whatever
 * the picture spans, marks are sized in pixels. A battle across a star system uses the same sums as one across
 * forty kilometres. All lengths passed to one call are in the same unit, whichever it is.
 */
import type { ShipRole } from '@/data/types';

export interface Point3 { x: number; y: number; z: number }

// ------------------------------------------------------------------ what a contact is drawn as

/** The marks of the plot. A ship's kind is told by its mark's shape; its side by its colour. */
export type ContactKind = 'fighter' | 'frigate' | 'cruiser' | 'capital' | 'carrier' | 'emplacement';
export const CONTACT_KINDS: readonly ContactKind[] = ['fighter', 'frigate', 'cruiser', 'capital', 'carrier', 'emplacement'];

/** Each mark's half-size in pixels at a 720-line picture, and its name in the key. */
export const CONTACT_MARKS: Record<ContactKind, { size: number; label: string }> = {
  fighter: { size: 1, label: 'Fighter' },
  frigate: { size: 3.4, label: 'Frigate' },
  cruiser: { size: 4.6, label: 'Cruiser' },
  capital: { size: 6.4, label: 'Capital' },
  carrier: { size: 6.2, label: 'Carrier' },
  emplacement: { size: 5.2, label: 'Emplacement' },
};

const KIND_OF_ROLE: Record<ShipRole, ContactKind> = {
  fighter: 'fighter', frigate: 'frigate', cruiser: 'cruiser', reaper_destroyer: 'cruiser',
  dreadnought: 'capital', reaper_capital: 'capital', carrier: 'carrier',
};

/**
 * The mark a ship gets. A hull that cannot move (no speed and no acceleration: an orbital emplacement, which has
 * one of the ordinary roles) is marked as an emplacement whatever its role; a Reaper destroyer stands with the
 * cruisers it is the weight of.
 */
export function contactKind(ship: { role: ShipRole; maxSpeed: number; acceleration: number }): ContactKind {
  if (ship.role !== 'fighter' && ship.maxSpeed <= 0 && ship.acceleration <= 0) return 'emplacement';
  return KIND_OF_ROLE[ship.role] ?? 'frigate';
}

/** The part of a 2D drawing context a mark is traced with, so that a test can stand in for the canvas. */
export interface PathSink {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  rect(x: number, y: number, w: number, h: number): void;
  closePath(): void;
}

/**
 * Add one mark to the current path, centred on (x, y) with half-size r. Many marks of one colour go into one path
 * and are filled together: the plot of two thousand ships is a dozen fills.
 *
 *   fighter      a speck
 *   frigate      a triangle
 *   cruiser      a diamond
 *   capital      a long hexagon
 *   carrier      two bars, one over the other (a flight deck and its hull)
 *   emplacement  a cross
 */
export function traceMark(path: PathSink, kind: ContactKind, x: number, y: number, r: number): void {
  switch (kind) {
    case 'fighter':
      path.rect(x - r, y - r, r * 2, r * 2);
      break;
    case 'frigate':
      path.moveTo(x, y - r); path.lineTo(x + r * 0.9, y + r * 0.8); path.lineTo(x - r * 0.9, y + r * 0.8); path.closePath();
      break;
    case 'cruiser':
      path.moveTo(x, y - r); path.lineTo(x + r, y); path.lineTo(x, y + r); path.lineTo(x - r, y); path.closePath();
      break;
    case 'capital':
      path.moveTo(x - r, y); path.lineTo(x - r * 0.5, y - r * 0.72); path.lineTo(x + r * 0.5, y - r * 0.72);
      path.lineTo(x + r, y); path.lineTo(x + r * 0.5, y + r * 0.72); path.lineTo(x - r * 0.5, y + r * 0.72); path.closePath();
      break;
    case 'carrier':
      path.rect(x - r, y - r * 0.78, r * 2, r * 0.62);
      path.rect(x - r, y + r * 0.16, r * 2, r * 0.62);
      break;
    case 'emplacement':
      path.rect(x - r, y - r * 0.3, r * 2, r * 0.6);
      path.rect(x - r * 0.3, y - r, r * 0.6, r * 0.7);
      path.rect(x - r * 0.3, y + r * 0.3, r * 0.6, r * 0.7);
      break;
  }
}

/** The plot's colours: ours and theirs, whatever the factions. Blue against orange is told apart by nearly every eye. */
export const SIDE_COLOURS = { friendly: '#62c6ff', hostile: '#ff7448' } as const;

/** How much larger the plot's marks and lettering are drawn in a taller picture: 1 at 720 lines, 1.5 at 1080 and over. */
export function plotScale(height: number): number {
  return Math.min(1.5, Math.max(1, height / 720));
}

// ------------------------------------------------------------------ the field and the zoom

export interface FieldShip {
  alive: boolean;
  escaped: boolean;
  role: ShipRole;
  side: string;
  fleetId: string;
  pos: Point3;
  lengthKm: number;
}

/** What the view needs to know of where the ships are. */
export interface Field {
  /** Hulls counted: the living, present ones, fighters aside (a fleet of nothing but fighters is counted whole). */
  count: number;
  /** The middle of them all, and how far the furthest is from it (its own length included). */
  centre: Point3;
  radius: number;
  /** The widest spread of either side about its own middle: what one side's formation spans. */
  sideRadius: number;
  /** The longest hull among them. */
  longestHull: number;
  /** The same hulls, for framing. */
  points: { x: number; y: number; z: number; r: number }[];
}

/**
 * Where the ships are, in one pass over them. Fighters are left out, or one stray fighter would set the frame;
 * a fleet that is all fighters (an Oculus swarm) is kept, or it would be left out of the picture.
 */
export function summariseField(ships: readonly FieldShip[]): Field {
  const hulled = new Set<string>();
  for (const s of ships) if (s.alive && !s.escaped && s.role !== 'fighter') hulled.add(s.fleetId);
  const points: Field['points'] = [];
  const sides = new Map<string, { x: number; y: number; z: number; n: number }>();
  const centre = { x: 0, y: 0, z: 0 };
  let longestHull = 0;
  for (const s of ships) {
    if (!s.alive || s.escaped || (s.role === 'fighter' && hulled.has(s.fleetId))) continue;
    points.push({ x: s.pos.x, y: s.pos.y, z: s.pos.z, r: s.lengthKm * 0.6 });
    centre.x += s.pos.x; centre.y += s.pos.y; centre.z += s.pos.z;
    longestHull = Math.max(longestHull, s.lengthKm);
    let side = sides.get(s.side);
    if (!side) { side = { x: 0, y: 0, z: 0, n: 0 }; sides.set(s.side, side); }
    side.x += s.pos.x; side.y += s.pos.y; side.z += s.pos.z; side.n++;
  }
  const count = points.length;
  if (!count) return { count, centre, radius: 0, sideRadius: 0, longestHull: 0, points };
  centre.x /= count; centre.y /= count; centre.z /= count;
  for (const side of sides.values()) { side.x /= side.n; side.y /= side.n; side.z /= side.n; }
  let radius = 0, sideRadius = 0, i = 0;
  for (const s of ships) {
    if (!s.alive || s.escaped || (s.role === 'fighter' && hulled.has(s.fleetId))) continue;
    const p = points[i++], side = sides.get(s.side)!;
    radius = Math.max(radius, Math.hypot(p.x - centre.x, p.y - centre.y, p.z - centre.z) + p.r);
    sideRadius = Math.max(sideRadius, Math.hypot(p.x - side.x, p.y - side.y, p.z - side.z) + p.r);
  }
  return { count, centre, radius, sideRadius, longestHull, points };
}

/** The camera distances at which the picture changes character. All in the unit the field was given in. */
export interface ZoomStages {
  /** From here one side's formation fills the frame: the tactical view. Hulls are read as models. */
  tactical: number;
  /** The plot begins to show over the models. */
  plotFrom: number;
  /** The plot has taken over: the models are too small to read. */
  plotFull: number;
  /** The least distance the sensors key pulls back to: a little beyond the tactical view, however small the field. */
  sensors: number;
  /** As far as the wheel goes: three times what holds the whole field. */
  max: number;
}

/** How many of a formation's own radii off the camera stands to frame it (the battle's opening view uses the same). */
export const FRAMING_RADII = 2.6;

/**
 * The stages of the zoom for a field. `opening` is the distance the battle's own opening view stands at: the
 * tactical view is never taken to be closer than that, so the view a battle opens in is always all models.
 *
 * The plot fades in from just beyond the tactical view. It is whole by nine tenths of the way to the distance
 * that holds every ship (but never sooner than half as far again as where it began, so there is always a
 * stretch of the wheel to fade over, and never later than three times where it began, so that fleets a long way
 * apart do not leave a long stretch where the hulls are specks and there is no plot yet).
 */
export function zoomStages(field: { radius: number; sideRadius: number; longestHull: number }, fovY: number, aspect: number, opening = 0): ZoomStages {
  const tactical = Math.max(opening, Math.max(field.sideRadius, field.longestHull * 3) * FRAMING_RADII, 1e-6);
  // What holds the whole field, whichever way the camera looks: a sphere about it, inside the narrower of the two angles of view.
  const half = Math.min(fovY / 2, Math.atan(Math.tan(fovY / 2) * aspect));
  const whole = field.radius / Math.sin(Math.max(half, 1e-3));
  const plotFrom = tactical * 1.15;
  const plotFull = Math.max(plotFrom * 1.5, Math.min(whole * 0.9, plotFrom * 3));
  return { tactical, plotFrom, plotFull, sensors: tactical * 1.1, max: Math.max(whole, plotFull) * 3 };
}

/**
 * The stages while the sensors key holds the view. The key pulls back to the distance that holds every fleet
 * (`fit`), and the plot must be whole there; but where the fleets are close together that is hardly further than
 * the tactical view, where the wheel alone shows no plot. So under the key the fade is moved in: whole just
 * inside the fit, and beginning no later than two thirds of the way to it. Wheeling in from the key's view then
 * fades the plot out over the same kind of stretch as wheeling out fades it in.
 */
export function keyedStages(stages: ZoomStages, fit: number): ZoomStages {
  const plotFull = Math.min(stages.plotFull, fit * 0.97);
  return { ...stages, plotFull, plotFrom: Math.min(stages.plotFrom, plotFull / 1.5) };
}

const smooth = (t: number): number => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

/**
 * How much of the picture is plot at a camera distance: 0 (the battle as models) to 1 (the battle as a plot).
 * It follows the logarithm of the distance, as the wheel does, so each notch fades it by the same amount.
 */
export function plotBlend(distance: number, stages: Pick<ZoomStages, 'plotFrom' | 'plotFull'>): number {
  if (!(distance > 0) || !(stages.plotFull > stages.plotFrom) || !(stages.plotFrom > 0)) return 0;
  return smooth(Math.log(distance / stages.plotFrom) / Math.log(stages.plotFull / stages.plotFrom));
}

/** From this much plot on, the view is the sensors view: its key leaves it, its marks are what is clicked, a move shows its disc. */
export const SENSORS_ON = 0.5;

// ------------------------------------------------------------------ framing every fleet

/** The part of the picture that is clear of the interface, as fractions of its width and height taken from each edge. */
export interface SafeArea { left: number; right: number; top: number; bottom: number }

export interface FramingView {
  /** The orbit camera's angles, as the camera rig holds them: it stands off its focus toward (sin yaw cos pitch, sin pitch, cos yaw cos pitch). */
  yaw: number;
  pitch: number;
  /** Vertical angle of view in radians, and the picture's width over its height. */
  fovY: number;
  aspect: number;
  safe?: SafeArea;
  /** The level the camera's focus is put on. */
  planeY: number;
  /** Stand at least this far from the focus. */
  minDistance?: number;
}

const dot3 = (a: Point3, b: Point3): number => a.x * b.x + a.y * b.y + a.z * b.z;

/** The camera's own axes for a pair of orbit angles: the way it looks, its right and its up. */
export function orbitAxes(yaw: number, pitch: number): { forward: Point3; right: Point3; up: Point3 } {
  const cp = Math.cos(pitch), forward = { x: -Math.sin(yaw) * cp, y: -Math.sin(pitch), z: -Math.cos(yaw) * cp };
  // right = forward × world up, as the renderer's camera has it; straight down, the yaw alone decides it.
  let right = { x: -forward.z, y: 0, z: forward.x };
  const len = Math.hypot(right.x, right.z);
  right = len > 1e-9 ? { x: right.x / len, y: 0, z: right.z / len } : { x: -Math.cos(yaw), y: 0, z: Math.sin(yaw) };
  const up = { x: right.y * forward.z - right.z * forward.y, y: right.z * forward.x - right.x * forward.z, z: right.x * forward.y - right.y * forward.x };
  return { forward, right, up };
}

/**
 * Where the orbit camera must put its focus, and how far off it must stand, for every point to be in the clear
 * part of the picture when seen from the given angles. Exact for a perspective camera: each point gives four
 * straight-line limits on where the eye may be (one for each edge of the clear area), and the eye is put as close
 * as they all allow, then centred in what room is left. The focus is where the line of sight meets the plane.
 */
export function frameContacts(points: readonly { x: number; y: number; z: number; r?: number }[], view: FramingView): { focus: Point3; distance: number } {
  const { forward, right, up } = orbitAxes(view.yaw, view.pitch);
  const safe = view.safe ?? { left: 0, right: 0, top: 0, bottom: 0 };
  const ty = Math.tan(view.fovY / 2), tx = ty * view.aspect;
  // The clear area's edges as slopes from the line of sight: to the left and down are negative.
  const l = (safe.left * 2 - 1) * tx, r = (1 - safe.right * 2) * tx, b = (safe.bottom * 2 - 1) * ty, t = (1 - safe.top * 2) * ty;
  if (!points.length || !(r > l) || !(t > b)) return { focus: { x: 0, y: view.planeY, z: 0 }, distance: Math.max(view.minDistance ?? 1, 1e-6) };
  // With the eye at (ea, eb, ec) along (right, up, forward), a point at (a, b, c) is inside the right edge when
  // a − ea ≤ r (c − ec), that is ea − r ec ≥ a − r c: the largest of those over the points is the limit.
  let aR = -Infinity, aL = Infinity, bT = -Infinity, bB = Infinity, depth = 0;
  for (const p of points) {
    const a = dot3(p, right), bb = dot3(p, up), c = dot3(p, forward), pad = p.r ?? 0;
    aR = Math.max(aR, a + pad - r * (c - pad)); aL = Math.min(aL, a - pad - l * (c - pad));
    bT = Math.max(bT, bb + pad - t * (c - pad)); bB = Math.min(bB, bb - pad - b * (c - pad));
    depth += c / points.length;
  }
  // Both side limits met at once: ec = (aL − aR) / (r − l); the same up and down. The further back of the two holds all four.
  let ec = Math.min((aL - aR) / (r - l), (bB - bT) / (t - b));
  let eye = { x: 0, y: 0, z: 0 }, distance = 0;
  for (let pass = 0; pass < 3; pass++) {
    // Centred in the room the limits leave at this depth.
    const ea = ((aR + r * ec) + (aL + l * ec)) / 2, eb = ((bT + t * ec) + (bB + b * ec)) / 2;
    eye = { x: right.x * ea + up.x * eb + forward.x * ec, y: right.y * ea + up.y * eb + forward.y * ec, z: right.z * ea + up.z * eb + forward.z * ec };
    // The focus is on the plane where the camera looks down at it; looking level, at the points' mean depth.
    distance = Math.abs(forward.y) > 0.05 ? (view.planeY - eye.y) / forward.y : depth - ec;
    if (!(distance > 0)) distance = Math.max(depth - ec, 1e-6);
    const short = (view.minDistance ?? 0) - distance;
    if (short <= 1e-9) break;
    ec -= short;
  }
  return { focus: { x: eye.x + forward.x * distance, y: eye.y + forward.y * distance, z: eye.z + forward.z * distance }, distance };
}

/**
 * Where the orbit camera's focus goes when it zooms by `ratio` (new distance over old) about a point of the
 * plane, so that the point stays under the pointer: wheel in over a fleet and the camera closes on that fleet.
 */
export function zoomAbout(focus: Point3, point: Point3, ratio: number): Point3 {
  return { x: point.x + (focus.x - point.x) * ratio, y: point.y + (focus.y - point.y) * ratio, z: point.z + (focus.z - point.z) * ratio };
}

// ------------------------------------------------------------------ projection

/**
 * Project a point with a camera's two matrices (each sixteen numbers, by columns, as the renderer holds them)
 * into a picture of the given size. Returns false for a point behind the camera. Written out so that the plot
 * can place two thousand ships without making an object for each.
 */
export function projectInto(viewMatrix: ArrayLike<number>, projection: ArrayLike<number>, x: number, y: number, z: number, width: number, height: number, out: { x: number; y: number; depth: number }): boolean {
  const v = viewMatrix, p = projection;
  const cx = v[0] * x + v[4] * y + v[8] * z + v[12], cy = v[1] * x + v[5] * y + v[9] * z + v[13], cz = v[2] * x + v[6] * y + v[10] * z + v[14];
  const w = p[3] * cx + p[7] * cy + p[11] * cz + p[15];
  if (!(w > 1e-9)) return false;
  out.x = ((p[0] * cx + p[4] * cy + p[8] * cz + p[12]) / w * 0.5 + 0.5) * width;
  out.y = (-(p[1] * cx + p[5] * cy + p[9] * cz + p[13]) / w * 0.5 + 0.5) * height;
  out.depth = -cz;
  return true;
}

// ------------------------------------------------------------------ the reference plane

/** The smallest of 1, 2, 5 times a power of ten that is not less than a value. */
export function niceStep(value: number): number {
  if (!(value > 0) || !Number.isFinite(value)) return 1;
  const decade = Math.pow(10, Math.floor(Math.log10(value)));
  for (const m of [1, 2, 5, 10]) if (m * decade >= value * (1 - 1e-12)) return m * decade;
  return 10 * decade;
}

/** The step below a 1-2-5 step. */
export function finerStep(step: number): number {
  const decade = Math.pow(10, Math.floor(Math.log10(step) + 1e-9)), m = Math.round(step / decade);
  return m >= 5 ? 2 * decade : m >= 2 ? decade : decade / 2;
}

/**
 * The range rings for a scale of the picture. `pixelsPerKm` is how many pixels a kilometre spans at the middle of
 * the picture; rings are wanted no closer together than `spacing` pixels there. Returns the step of the rings that
 * are drawn firmly and labelled, the finer step between them, and how strongly the finer rings show (0 to 1): they
 * fade out as the view pulls back and they crowd, and by the time they are gone the next step up has taken over,
 * so no ring appears or vanishes at a stroke.
 */
export function ringLadder(pixelsPerKm: number, spacing = 64): { major: number; minor: number; minorAlpha: number } {
  if (!(pixelsPerKm > 0) || !Number.isFinite(pixelsPerKm)) return { major: 1, minor: 0.5, minorAlpha: 0 };
  const major = niceStep(spacing / pixelsPerKm), minor = finerStep(major);
  // The finer rings are between 0.4 and 1 of the wanted spacing apart: gone at half of it, firm as they reach it.
  return { major, minor, minorAlpha: smooth((minor * pixelsPerKm / spacing - 0.5) / 0.5) };
}

const trim = (n: number, digits: number): string => String(+n.toFixed(digits));

/**
 * A distance in words, from metres to astronomical units, so that the rings can be labelled at any scale:
 * "400 m", "25 km", "12,000 km", "1.5 M km", "0.4 AU".
 */
export function formatRange(km: number): string {
  const a = Math.abs(km);
  if (a < 1e-9) return '0 km';
  if (a < 1) return `${trim(km * 1000, 0)} m`;
  if (a < 10) return `${trim(km, 1)} km`;
  if (a < 1e6) return `${Math.round(km).toLocaleString('en-GB')} km`;
  if (a < 1.5e7) return `${trim(km / 1e6, 1)} M km`;
  return `${trim(km / 1.495978707e8, a < 1.5e8 ? 2 : 1)} AU`;
}

/** A bearing on the plane in degrees, 0 to 360: 000 is along +z (the way fleets are laid out to advance), 090 is +x, as the helm reads it. */
export function bearingOf(dx: number, dz: number): number {
  return ((Math.atan2(dx, dz) * 180) / Math.PI + 360) % 360;
}

/** A bearing as three figures. */
export function formatBearing(degrees: number): string {
  return String(Math.round(degrees) % 360).padStart(3, '0');
}

/**
 * What the battle's surroundings are called on the plot: the world it is fought over, and any structure in the
 * scene (by the name its model carries there).
 */
export function landmarkNames(environment: string): { body?: string; structure?: { name: string; object: string } } {
  switch (environment) {
    case 'earth_orbit': return { body: 'EARTH' };
    case 'palaven_orbit': return { body: 'PALAVEN' };
    case 'thessia_orbit': return { body: 'THESSIA' };
    case 'rannoch_orbit': return { body: 'RANNOCH' };
    case 'surkesh_orbit': return { body: 'SUR’KESH' };
    case 'citadel': return { structure: { name: 'THE CITADEL', object: 'citadel' } };
    case 'relay': return { body: 'PLUTO', structure: { name: 'CHARON RELAY', object: 'charon-mass-relay' } };
    default: return {};
  }
}

// ------------------------------------------------------------------ the movement disc

/**
 * A move order being laid in the sensors view, as Homeworld lays one: a disc on the level of the ships about
 * their middle, the destination following the pointer on the disc, and with Shift held the destination raised or
 * lowered off the disc on a stalk.
 */
export interface MoveDisc {
  /** The middle of the ships being moved: the disc's centre and its level. */
  centre: Point3;
  /** The destination on the disc. */
  foot: Point3;
  /** How far the destination is above (or, negative, below) the disc. */
  lift: number;
}

/** Where the ships are being sent: the foot of the stalk, raised by the lift. */
export function moveDestination(disc: MoveDisc): Point3 {
  return { x: disc.foot.x, y: disc.foot.y + disc.lift, z: disc.foot.z };
}

/**
 * The lift for a pointer that has moved `pixels` up the screen (negative: down) since Shift was pressed, at a
 * place where one pixel spans `unitsPerPixel`. Moving the pointer up raises the destination by what that much
 * screen spans there, so the stalk's top stays under the pointer when seen level and near it when seen from above.
 */
export function liftFromDrag(pixels: number, unitsPerPixel: number): number {
  return pixels * unitsPerPixel;
}

/** What a move order reads as: how far, on what bearing, and how far above or below the ships' level. */
export function moveReadout(disc: MoveDisc, kmPerUnit: number): string {
  const dx = disc.foot.x - disc.centre.x, dz = disc.foot.z - disc.centre.z;
  const run = `MOVE ${formatRange(Math.hypot(dx, dz) * kmPerUnit)} · BRG ${formatBearing(bearingOf(dx, dz))}`;
  if (Math.abs(disc.lift) * kmPerUnit < 0.05) return `${run} · SHIFT: HEIGHT`;
  return `${run} · ${disc.lift > 0 ? 'UP' : 'DOWN'} ${formatRange(Math.abs(disc.lift) * kmPerUnit)}`;
}

// ------------------------------------------------------------------ a fleet's strength

/**
 * What is left of each fleet, 0 to 1: the hull and barriers its living, present ships still have, of what all the
 * ships it has brought to the field came with. One pass over every ship, the dead included.
 */
export function fleetStrengths(ships: readonly { fleetId: string; alive: boolean; escaped: boolean; hull: number; maxHull: number; barriers: number; maxBarriers: number }[]): Map<string, number> {
  const sums = new Map<string, { have: number; had: number }>();
  for (const s of ships) {
    let sum = sums.get(s.fleetId);
    if (!sum) { sum = { have: 0, had: 0 }; sums.set(s.fleetId, sum); }
    sum.had += s.maxHull + s.maxBarriers;
    if (s.alive && !s.escaped) sum.have += Math.max(0, s.hull) + Math.max(0, s.barriers);
  }
  const out = new Map<string, number>();
  for (const [id, sum] of sums) out.set(id, sum.had > 0 ? Math.min(1, sum.have / sum.had) : 0);
  return out;
}
