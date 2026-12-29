import { displayGun, reloadLabel } from '../sight';
import { displayScale } from '@/simulation/constants';
import type { ShipState } from '@/simulation/types';

/**
 * The bridge's instruments: what they show (read from the ship's own state; pure, so it can be tested) and how
 * they are painted (onto one canvas that every screen on the bridge takes its picture from).
 *
 * Nothing here decides anything. The instruments read the battle; they do not change it.
 */
export interface PlotContact {
  /** Place on the plot, −1 to 1: x to starboard, y ahead, by the ship's own heading. */
  x: number;
  y: number;
  /** Above (positive) or below the ship's level, as a share of the plot's range. */
  lift: number;
  friend: boolean;
  /** 0 a fighter, 1 an escort, 2 a capital ship. */
  weight: 0 | 1 | 2;
  target: boolean;
}

export interface GunLine { name: string; /** 0 just fired, 1 ready. */ ready: number; firing: boolean; rounds?: number }

export interface InstrumentData {
  name: string;
  /** Kilometres a second, on the catalogue's scale. */
  speed: number;
  hull: number;
  /** Undefined for a hull that carries no barrier. */
  barrier: number | undefined;
  thrust: number;
  heat: number;
  armour: number;
  sensors: number;
  engines: number;
  /** Compass bearing of the bow, 0 to 360, and its climb in degrees. */
  bearing: number;
  climb: number;
  guns: GunLine[];
  sight?: GunLine & { state: string };
  target?: { name: string; range: number; closing: number; hull: number; barrier: number | undefined };
  contacts: PlotContact[];
  /** Kilometres from the centre of the plot to its edge. */
  plotRange: number;
  friends: number;
  hostiles: number;
  /** What the room's lights are doing: all well, barriers down or hull hurt, hull failing. */
  condition: 'steady' | 'action' | 'critical';
}

/** The plot's ranges, in kilometres: the smallest that holds the target, or the middle one with no target. */
export const PLOT_RANGES = [10, 25, 50, 100, 250, 500] as const;
/** Contacts drawn at most; beyond it the plot takes every nth, so a fleet of thousands is still a fleet on it. */
export const PLOT_CONTACTS = 220;

const share = (now: number, full: number): number => (full > 0 ? Math.min(1, Math.max(0, now / full)) : 0);
const weightOf = (role: string): 0 | 1 | 2 => (role === 'fighter' ? 0 : role === 'frigate' || role === 'reaper_destroyer' ? 1 : 2);

export function conditionOf(ship: Pick<ShipState, 'hull' | 'maxHull' | 'barriers' | 'maxBarriers'>): InstrumentData['condition'] {
  const hull = share(ship.hull, ship.maxHull);
  if (hull < 0.35) return 'critical';
  return hull < 0.75 || (ship.maxBarriers > 0 && ship.barriers <= 0) ? 'action' : 'steady';
}

export function readInstruments(ship: ShipState, target: ShipState | undefined, ships: readonly ShipState[]): InstrumentData {
  const scale = displayScale(ship);
  const km = (units: number) => units / scale;
  const speed = km(Math.hypot(ship.vel.x, ship.vel.y, ship.vel.z));
  // The plot is level with the battle and turned to the bow: ahead is up the plot.
  const flat = Math.hypot(ship.heading.x, ship.heading.z);
  const fx = flat > 1e-6 ? ship.heading.x / flat : 0, fz = flat > 1e-6 ? ship.heading.z / flat : 1;
  const rx = fz, rz = -fx; // level right of a hull pointing (fx, fz)
  const range = target ? Math.hypot(target.pos.x - ship.pos.x, target.pos.y - ship.pos.y, target.pos.z - ship.pos.z) : 0;
  const plotRange = target ? PLOT_RANGES.find((r) => r >= km(range) * 1.15) ?? PLOT_RANGES[PLOT_RANGES.length - 1] : PLOT_RANGES[2];
  const reach = plotRange * scale;
  const contacts: PlotContact[] = [];
  let friends = 0, hostiles = 0, inside = 0;
  for (const other of ships) {
    if (other === ship || !other.alive || other.escaped) continue;
    const dx = other.pos.x - ship.pos.x, dz = other.pos.z - ship.pos.z;
    const x = (dx * rx + dz * rz) / reach, y = (dx * fx + dz * fz) / reach;
    if (x * x + y * y > 1) continue;
    inside++;
    if (other.side === ship.side) friends++; else hostiles++;
  }
  // Every nth contact when there are more than the plot draws; the target is always drawn.
  const every = Math.max(1, Math.ceil(inside / PLOT_CONTACTS));
  let n = 0;
  for (const other of ships) {
    if (other === ship || !other.alive || other.escaped) continue;
    const dx = other.pos.x - ship.pos.x, dz = other.pos.z - ship.pos.z;
    const x = (dx * rx + dz * rz) / reach, y = (dx * fx + dz * fz) / reach;
    if (x * x + y * y > 1) continue;
    const isTarget = other === target;
    if (n++ % every !== 0 && !isTarget) continue;
    contacts.push({ x, y, lift: (other.pos.y - ship.pos.y) / reach, friend: other.side === ship.side, weight: weightOf(other.role), target: isTarget });
  }
  // The guns that matter, main battery first: not point defence.
  const mount = displayGun(ship);
  const sight = mount ? { name:mount.def.name, firing:mount.beamRemaining>0, state:reloadLabel(mount, ship),
    ready:mount.def.cooldown>0 ? 1-Math.min(1,Math.max(0,mount.cooldown)/mount.def.cooldown) : 1 } : undefined;
  const guns: GunLine[] = ship.weapons.filter((w) => !w.def.antiSmall)
    .sort((a, b) => b.def.damage - a.def.damage).slice(0, 5)
    .map((w) => ({ name: w.def.name, firing: w.beamRemaining > 0, rounds: w.ammo,
      ready: w.def.cooldown > 0 ? 1 - Math.min(1, Math.max(0, w.cooldown) / w.def.cooldown) : 1 }));
  let closing = 0;
  if (target && range > 1e-6) {
    const ux = (target.pos.x - ship.pos.x) / range, uy = (target.pos.y - ship.pos.y) / range, uz = (target.pos.z - ship.pos.z) / range;
    closing = km((ship.vel.x - target.vel.x) * ux + (ship.vel.y - target.vel.y) * uy + (ship.vel.z - target.vel.z) * uz);
  }
  return {
    name: ship.name, speed,
    hull: share(ship.hull, ship.maxHull),
    barrier: ship.maxBarriers > 0 ? share(ship.barriers, ship.maxBarriers) : undefined,
    heat: share(ship.heat, ship.heatCapacity),
    armour: share(ship.armour, ship.maxArmour),
    sensors: share(ship.subsystems.sensors, 1),
    engines: share(ship.subsystems.engines, 1),
    thrust: Math.min(1, Math.max(0, ship.engineThrust ?? 0.5)),
    bearing: ((Math.atan2(ship.heading.x, ship.heading.z) * 180) / Math.PI + 360) % 360,
    climb: (Math.asin(Math.min(1, Math.max(-1, ship.heading.y))) * 180) / Math.PI,
    guns,
    sight,
    target: target ? { name: target.name, range: km(range), closing, hull: share(target.hull, target.maxHull),
      barrier: target.maxBarriers > 0 ? share(target.barriers, target.maxBarriers) : undefined } : undefined,
    contacts, plotRange, friends, hostiles,
    condition: conditionOf(ship),
  };
}

// ----------------------------------------------------------------------------------------------- the canvas

/** Where each screen's picture is on the canvas, in pixels: x, y, width, height. */
export const ATLAS_SIZE = 1024;
export const SCREENS = {
  plot: [0, 0, 512, 512],
  helm: [512, 0, 512, 256],
  status: [512, 256, 256, 256],
  target: [768, 256, 256, 256],
  guns: [0, 512, 256, 256],
  sensors: [256, 512, 256, 256],
  power: [512, 512, 256, 256],
  comms: [768, 512, 256, 256],
  plate: [0, 768, 768, 128],
  keys: [768, 768, 256, 192],
  /** Soft spill on the metal around recessed light guides and station identifiers. */
  spill: [768, 960, 128, 64],
  deck: [896, 960, 128, 64],
  /** A band of figures that runs round the plot, the light its projector throws up under it, and the lock on the door. */
  band: [0, 896, 512, 128],
  beam: [512, 896, 128, 128],
  lock: [640, 896, 128, 128],
} as const satisfies Record<string, readonly [number, number, number, number]>;
export type ScreenName = keyof typeof SCREENS;

/** A screen's corner texture coordinates: u0, v0 (bottom left), u1, v1 (top right). */
export function screenUv(name: ScreenName): [number, number, number, number] {
  const [x, y, w, h] = SCREENS[name], inset = 1.5;
  return [(x + inset) / ATLAS_SIZE, 1 - (y + h - inset) / ATLAS_SIZE, (x + w - inset) / ATLAS_SIZE, 1 - (y + inset) / ATLAS_SIZE];
}

export interface InstrumentInk { haptic: string; plot: string; light: string; alert: string; navy: string }

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
export const inkOf = (palette: { haptic: number; plot: number; light: number; alert: number }, navy: string): InstrumentInk =>
  ({ haptic: hex(palette.haptic), plot: hex(palette.plot), light: hex(palette.light), alert: hex(palette.alert), navy });

const FONT = '"IBM Plex Mono", "Share Tech Mono", "DejaVu Sans Mono", Consolas, monospace';
const pct = (v: number): string => `${Math.round(v * 100)}%`;

function bar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, value: number, colour: string, cells = 12): void {
  const gap = 2, cell = (w - gap * (cells - 1)) / cells;
  for (let i = 0; i < cells; i++) {
    ctx.globalAlpha = i < Math.round(value * cells) ? 1 : 0.16;
    ctx.fillStyle = colour;
    ctx.fillRect(x + i * (cell + gap), y, cell, h);
  }
  ctx.globalAlpha = 1;
}

/** A display's ground and header: dark glass washed with its own colour, a filled header with a cut corner, brackets at the corners. */
function frame(ctx: CanvasRenderingContext2D, [x, y, w, h]: readonly [number, number, number, number], title: string, colour: string): void {
  ctx.fillStyle = '#061323';
  ctx.fillRect(x, y, w, h);
  const wash = ctx.createLinearGradient(0, y, 0, y + h);
  wash.addColorStop(0, colour); wash.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.globalAlpha = 0.11;
  ctx.fillStyle = wash;
  ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
  // The header, its far corner cut.
  ctx.globalAlpha = 0.29;
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.moveTo(x + 6, y + 6); ctx.lineTo(x + w - 22, y + 6); ctx.lineTo(x + w - 6, y + 22); ctx.lineTo(x + w - 6, y + 36); ctx.lineTo(x + 6, y + 36); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 0.7;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x + 6, y + 6); ctx.lineTo(x + w - 22, y + 6); ctx.lineTo(x + w - 6, y + 22); ctx.lineTo(x + w - 6, y + h - 6); ctx.lineTo(x + 6, y + h - 6); ctx.closePath(); ctx.stroke();
  // Brackets at the lower corners, and a fine rule of ticks down the left edge.
  ctx.globalAlpha = 1;
  ctx.fillStyle = colour;
  ctx.fillRect(x + 6, y + h - 10, 26, 4); ctx.fillRect(x + w - 32, y + h - 10, 26, 4);
  ctx.globalAlpha = 0.45;
  for (let ty = y + 48; ty < y + h - 16; ty += 12) ctx.fillRect(x + 8, ty, 4, 1);
  ctx.globalAlpha = 1;
  ctx.font = `bold 15px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#eff9ff';
  ctx.fillText(title, x + 16, y + 27, w - 38);
  ctx.fillStyle = colour;
}

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/**
 * Paint every screen. `seconds` is the wall clock, for the things that move by themselves (the plot's sweep, the door's lock). Called a few times a second, not every frame.
 */
export function paintInstruments(ctx: CanvasRenderingContext2D, d: InstrumentData, ink: InstrumentInk, seconds: number): void {
  const warn = d.condition === 'critical' ? ink.alert : ink.haptic;
  ctx.clearRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);

  // --- The plot: black outside its disc, so a screen that shows it additively shows only the disc.
  {
    const [x, y, w] = SCREENS.plot, cx = x + w / 2, cy = y + w / 2, r = w / 2 - 14;
    ctx.fillStyle = '#000';
    ctx.fillRect(x, y, w, w);
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    glow.addColorStop(0, 'rgba(60, 130, 200, 0.30)');
    glow.addColorStop(0.8, 'rgba(30, 80, 140, 0.14)');
    glow.addColorStop(1, 'rgba(60, 130, 200, 0.30)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = ink.plot;
    ctx.lineWidth = 2;
    for (const ring of [1, 2 / 3, 1 / 3]) { ctx.globalAlpha = ring === 1 ? 1 : 0.5; ctx.lineWidth = ring === 1 ? 4 : 2; ctx.beginPath(); ctx.arc(cx, cy, r * ring, 0, Math.PI * 2); ctx.stroke(); }
    ctx.globalAlpha = 0.3;
    ctx.beginPath(); ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r); ctx.stroke();
    // Local reference spokes and perimeter divisions stay fixed under the sweep.
    for (let tick = 0; tick < 96; tick++) {
      const angle = tick * Math.PI / 48, ux = Math.sin(angle), uy = -Math.cos(angle);
      const outer = r - 5, inner = outer - (tick % 8 === 0 ? 16 : tick % 2 === 0 ? 9 : 5);
      ctx.globalAlpha = tick % 8 === 0 ? 0.94 : 0.54;
      ctx.beginPath(); ctx.moveTo(cx + inner * ux, cy + inner * uy); ctx.lineTo(cx + outer * ux, cy + outer * uy); ctx.stroke();
    }
    // The sweep.
    const a = seconds * 0.9;
    ctx.fillStyle = ink.plot;
    for (let i = 0; i < 8; i++) {
      ctx.globalAlpha = 0.13 * (1 - i / 8);
      const theta = a - Math.PI / 2 - i * 0.052;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r - 5, theta - 0.053, theta); ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 0.7;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(a) * r, cy - Math.cos(a) * r); ctx.stroke();
    ctx.globalAlpha = 1;
    for (const c of d.contacts) {
      const px = cx + c.x * r, py = cy - c.y * r, s = c.weight === 2 ? 6 : c.weight === 1 ? 4 : 2;
      ctx.fillStyle = c.friend ? ink.plot : '#ff4a3a';
      if (c.weight === 0) ctx.fillRect(px - 1, py - 1, 3, 3);
      else if (c.friend) { ctx.beginPath(); ctx.moveTo(px, py - s); ctx.lineTo(px + s, py + s); ctx.lineTo(px - s, py + s); ctx.closePath(); ctx.fill(); }
      else { ctx.beginPath(); ctx.moveTo(px, py - s); ctx.lineTo(px + s, py); ctx.lineTo(px, py + s); ctx.lineTo(px - s, py); ctx.closePath(); ctx.fill(); }
      if (c.target) { ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 2; ctx.strokeRect(px - 11, py - 11, 22, 22); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(px, py); ctx.globalAlpha = 0.45; ctx.stroke(); ctx.globalAlpha = 1; }
    }
    // The ship itself, bow up.
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(cx, cy - 11); ctx.lineTo(cx + 7, cy + 8); ctx.lineTo(cx - 7, cy + 8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = ink.plot;
    ctx.font = `bold 18px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${d.plotRange} KM`, cx, cy - r + 41);
    ctx.fillText(`${d.friends} · ${d.hostiles}`, cx, cy + r - 27);
  }

  // --- The helm: bearing tape, climb, speed and thrust.
  {
    const s = SCREENS.helm, [x, y, w] = s;
    frame(ctx, s, 'HELM', ink.haptic);
    ctx.fillStyle = ink.haptic;
    ctx.font = `bold 44px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(`${d.speed.toFixed(2)}`, x + 22, y + 96);
    ctx.font = `16px ${FONT}`;
    ctx.fillText('KM/S', x + 150, y + 96);
    ctx.fillText(`BRG ${(Math.round(d.bearing) % 360).toString().padStart(3, '0')}   CLIMB ${d.climb >= 0 ? '+' : '−'}${Math.abs(d.climb).toFixed(0).padStart(2, '0')}`, x + 22, y + 128);
    ctx.fillText('THRUST', x + 22, y + 166);
    bar(ctx, x + 100, y + 152, w - 130, 16, d.thrust, ink.haptic, 24);
    // Vertical attitude indicator reads the vessel's actual climb angle.
    const ax = x + w - 96, ay = y + 91;
    ctx.strokeStyle = ink.plot; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(ax, ay, 45, 0, 2 * Math.PI); ctx.stroke();
    ctx.save();
    ctx.clip();
    const horizon = ay + Math.min(42, Math.max(-42, d.climb * 0.85));
    ctx.fillStyle = ink.plot; ctx.globalAlpha = 0.28;
    ctx.fillRect(ax - 46, ay - 46, 92, horizon - ay + 46);
    ctx.globalAlpha = 0.92; ctx.fillRect(ax - 45, horizon, 90, 2);
    ctx.fillStyle = ink.haptic;
    ctx.fillRect(ax - 30, ay - 2, 21, 4); ctx.fillRect(ax + 9, ay - 2, 21, 4);
    ctx.fillRect(ax - 2, ay - 2, 4, 4);
    ctx.restore();
    // Bearing tape: a tick every ten degrees, sliding with the bow.
    ctx.save();
    ctx.beginPath(); ctx.rect(x + 22, y + 186, w - 44, 52); ctx.clip();
    ctx.strokeStyle = ink.haptic; ctx.lineWidth = 2; ctx.textAlign = 'center'; ctx.font = `14px ${FONT}`;
    const mid = x + w / 2, perDeg = 4.2;
    for (let deg = -70; deg <= 70; deg += 1) {
      const mark = Math.round(d.bearing) + deg;
      if (mark % 10 !== 0) continue;
      const px = mid + (mark - d.bearing) * perDeg, tall = mark % 30 === 0;
      ctx.beginPath(); ctx.moveTo(px, y + 186); ctx.lineTo(px, y + (tall ? 206 : 198)); ctx.stroke();
      if (tall) ctx.fillText(`${((mark % 360) + 360) % 360}`.padStart(3, '0'), px, y + 226);
    }
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(mid, y + 184); ctx.lineTo(mid + 7, y + 174); ctx.lineTo(mid - 7, y + 174); ctx.closePath(); ctx.fill();
  }

  // --- Ship status.
  {
    const s = SCREENS.status, [x, y, w] = s;
    frame(ctx, s, clip(d.name.toUpperCase(), 24), warn);
    ctx.font = `bold 18px ${FONT}`;
    ctx.textAlign = 'left';
    const row = (label: string, value: number | undefined, at: number, colour: string): void => {
      ctx.fillStyle = ink.light;
      ctx.fillText(label, x + 16, y + at);
      ctx.fillStyle = colour;
      ctx.textAlign = 'right';
      ctx.fillText(value === undefined ? 'NONE' : pct(value), x + w - 16, y + at);
      ctx.textAlign = 'left';
      bar(ctx, x + 16, y + at + 8, w - 32, 14, value ?? 0, colour);
    };
    row('HULL', d.hull, 66, d.hull < 0.35 ? ink.alert : ink.haptic);
    row('BARRIER', d.barrier, 122, d.barrier !== undefined && d.barrier <= 0 ? ink.alert : ink.plot);
    row('DRIVE', d.thrust, 178, ink.haptic);
    ctx.fillStyle = d.condition === 'steady' ? ink.haptic : ink.alert;
    ctx.font = `bold 15px ${FONT}`;
    ctx.fillText(d.condition === 'steady' ? 'CONDITION STEADY' : d.condition === 'action' ? 'ACTION STATIONS' : 'HULL FAILING', x + 16, y + 236);
  }

  // --- The target.
  {
    const s = SCREENS.target, [x, y, w] = s;
    frame(ctx, s, 'TARGET', ink.haptic);
    ctx.textAlign = 'left';
    if (!d.target) {
      // Keep the starboard display useful while a new contact is acquired.
      ctx.font = `bold 18px ${FONT}`;
      ctx.fillStyle = ink.light; ctx.fillText('NO TARGET', x + 16, y + 68);
      ctx.fillStyle = ink.plot; ctx.font = `16px ${FONT}`;
      ctx.fillText('ALLIED',x+16,y+112);
      ctx.fillStyle = ink.alert; ctx.fillText('HOSTILE',x+134,y+112);
      ctx.font = `bold 30px ${FONT}`;
      ctx.fillText(String(d.hostiles),x+134,y+151,102);
      ctx.fillStyle = ink.plot; ctx.fillText(String(d.friends),x+16,y+151,102);
      ctx.fillStyle = ink.light; ctx.font = `15px ${FONT}`;
      ctx.fillText('WITHIN ' + d.plotRange + ' KM',x+16,y+190);
      ctx.fillText('SENSORS',x+16,y+222);
      bar(ctx,x+105,y+211,w-123,11,d.sensors,ink.plot,9);
    }
    else {
      ctx.fillStyle = '#ffe08a';
      ctx.font = `bold 16px ${FONT}`;
      ctx.fillText(clip(d.target.name.toUpperCase(), 22), x + 16, y + 62);
      ctx.fillStyle = ink.haptic;
      ctx.font = `bold 34px ${FONT}`;
      ctx.fillText(d.target.range >= 100 ? d.target.range.toFixed(0) : d.target.range.toFixed(1), x + 16, y + 108);
      ctx.font = `15px ${FONT}`;
      ctx.fillText('KM', x + 132, y + 108);
      ctx.fillText(`${d.target.closing >= 0 ? 'CLOSING' : 'OPENING'} ${Math.abs(d.target.closing).toFixed(2)}`, x + 16, y + 136);
      ctx.fillText('BARRIER', x + 16, y + 168);
      bar(ctx, x + 16, y + 176, w - 32, 12, d.target.barrier ?? 0, ink.plot);
      ctx.fillStyle = ink.haptic;
      ctx.fillText('HULL', x + 16, y + 212);
      bar(ctx, x + 16, y + 220, w - 32, 12, d.target.hull, '#ff6a4a');
    }
  }

  // --- The guns.
  {
    const s = SCREENS.guns, [x, y, w] = s;
    frame(ctx, s, 'BATTERIES', ink.haptic);
    ctx.textAlign = 'left';
    ctx.font = `13px ${FONT}`;
    d.guns.forEach((g, i) => {
      const at = y + 58 + i * 40, colour = g.firing ? '#ffffff' : g.ready >= 1 ? ink.plot : ink.haptic;
      ctx.fillStyle = colour;
      ctx.fillText(clip(g.name.toUpperCase(), 20), x + 16, at, w - 96);
      ctx.textAlign = 'right';
      ctx.fillText(g.firing ? 'FIRING' : g.rounds === 0 ? 'EMPTY' : g.ready >= 1 ? 'CHARGED' : pct(g.ready), x + w - 16, at);
      ctx.textAlign = 'left';
      bar(ctx, x + 16, at + 6, w - 32 - (g.rounds === undefined ? 0 : 44), 10, g.ready, colour, 16);
      if (g.rounds !== undefined) { ctx.textAlign = 'right'; ctx.fillText(`×${g.rounds}`, x + w - 16, at + 16); ctx.textAlign = 'left'; }
    });
    if (!d.guns.length) { ctx.fillStyle = ink.haptic; ctx.globalAlpha = 0.6; ctx.fillText('NO BATTERY', x + 16, y + 120); ctx.globalAlpha = 1; }
  }

  // --- Side stations. A front elevation through the same contacts as the
  // tactical plot makes a high or low approach visible without a second scan.
  {
    const s = SCREENS.sensors, [x, y, w, h] = s;
    frame(ctx, s, 'CONTACT ELEVATION', ink.plot);
    const mid = x + w / 2, level = y + 127;
    ctx.fillStyle = ink.plot;
    for (let i = -2; i <= 2; i++) {
      ctx.globalAlpha = i === 0 ? 0.58 : 0.25;
      ctx.fillRect(mid + i * 51, level - 72, 1, 144);
      ctx.fillRect(mid - 102, level + i * 36, 204, 1);
    }
    ctx.globalAlpha = 1;
    for (const c of d.contacts) {
      const px = mid + c.x * 100, py = level - Math.max(-1, Math.min(1, c.lift)) * 70;
      const radius = 1 + c.weight;
      ctx.fillStyle = c.friend ? ink.plot : '#ff705f';
      ctx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
      if (c.target) {
        ctx.strokeStyle = '#ffbe66'; ctx.lineWidth = 2;
        ctx.strokeRect(px - 7, py - 7, 14, 14);
      }
    }
    ctx.fillStyle = ink.light; ctx.font = `bold 14px ${FONT}`; ctx.textAlign = 'left';
    ctx.fillText(`CONTACTS ${d.friends + d.hostiles}`, x + 16, y + h - 23, 140);
    ctx.fillStyle = ink.plot; ctx.textAlign = 'right';
    ctx.fillText(`±${d.plotRange} KM`, x + w - 15, y + h - 23);
  }
  {
    const s = SCREENS.power, [x, y, w] = s;
    frame(ctx, s, 'SYSTEMS', ink.haptic);
    const systems: [string, number][] = [
      ['DRIVE CORE', d.engines], ['KINETIC BARRIERS', d.barrier ?? 0],
      ['ARMOUR', d.armour], ['SENSORS', d.sensors], ['THERMAL LOAD', d.heat],
    ];
    systems.forEach(([label, value], i) => {
      const colour = i === 4 ? value > 0.85 ? ink.alert : ink.haptic : value < 0.35 ? ink.alert : ink.plot;
      ctx.fillStyle = ink.light; ctx.font = `bold 14px ${FONT}`; ctx.textAlign = 'left';
      ctx.fillText(label, x + 16, y + 58 + i * 38);
      ctx.fillStyle = colour; ctx.textAlign = 'right';
      ctx.fillText(i === 1 && d.barrier === undefined ? 'NONE' : pct(value), x + w - 16, y + 58 + i * 38);
      bar(ctx, x + 16, y + 64 + i * 38, w - 32, 10, value, colour, 20);
    });
  }
  {
    const s = SCREENS.comms, [x, y] = s;
    frame(ctx, s, 'SIGNALS', ink.haptic);
    ctx.font = `bold 13px ${FONT}`; ctx.textAlign = 'left';
    const lines = [`FLEET NET     ${d.friends} LINKED`, `HOSTILE       ${d.hostiles} TRACKED`, `PLOT RANGE    ${d.plotRange} KM`,
      d.target ? `ENGAGING      ${clip(d.target.name.toUpperCase(), 12)}` : 'ENGAGING      —',
      d.condition === 'steady' ? 'DAMAGE CTRL   STANDING BY' : 'DAMAGE CTRL   WORKING', `BRG ${(Math.round(d.bearing) % 360).toString().padStart(3, '0')} SPD ${d.speed.toFixed(2)}`];
    lines.forEach((text, i) => { ctx.fillStyle = i === 4 && d.condition !== 'steady' ? ink.alert : ink.haptic; ctx.globalAlpha = 0.95 - 0.06 * i; ctx.fillText(text, x + 16, y + 62 + i * 30, 222); });
    ctx.globalAlpha = 1;
  }

  // --- The plate over the windows, and the haptic keys.
  {
    const [x, y, w, h] = SCREENS.plate;
    ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = ink.light; ctx.textAlign = 'center';
    ctx.font = `bold 44px ${FONT}`; ctx.fillText(clip(d.name.toUpperCase(), 34), x + w / 2, y + 58, w - 36);
    ctx.fillStyle = ink.plot; ctx.globalAlpha = 0.95; ctx.font = `bold 22px ${FONT}`; ctx.fillText(ink.navy, x + w / 2, y + 96); ctx.globalAlpha = 1;
  }
  {
    const [x, y, w, h] = SCREENS.keys;
    ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, h);
    // The inner arc shows drive demand. Six staggered touch zones and
    // two columns of selectors surround it, grouped by their illumination.
    const cx = x + 73, cy = y + 87;
    for (let j = 0; j < 4; j++) {
      ctx.strokeStyle = ink.haptic; ctx.globalAlpha = 0.58;
      ctx.lineWidth = j % 2 ? 3 : 5;
      ctx.beginPath(); ctx.arc(cx, cy, 57, j * Math.PI / 2, (j + 0.84) * Math.PI / 2); ctx.stroke();
    }
    ctx.lineWidth = 7; ctx.globalAlpha = 0.85; ctx.strokeStyle = ink.plot;
    ctx.beginPath(); ctx.arc(cx, cy, 43, -Math.PI / 2, Math.PI * (2 * d.thrust - 0.5)); ctx.stroke();
    ctx.textAlign = 'center'; ctx.fillStyle = ink.light; ctx.font = 'bold 19px ' + FONT;
    ctx.fillText(pct(d.thrust), cx, cy + 7);
    for (let i = 0; i < 8; i++) {
      const u = x + 147 + i % 2 * 46, v = y + 22 + 33 * Math.floor(i / 2);
      ctx.fillStyle = i < 2 ? ink.plot : ink.haptic;
      ctx.globalAlpha = i === 1 || i === 4 ? 0.52 : 0.18;
      ctx.fillRect(u, v, 38, 27);
      ctx.globalAlpha = 0.88;
      ctx.fillRect(u, v, 38, 3);
      ctx.fillRect(u + 5, v + 15, i % 3 === 0 ? 23 : 12, 3);
    }
    for (let i = 0; i < 23; i++) {
      ctx.fillStyle = i > 17 ? ink.alert : ink.plot;
      ctx.globalAlpha = i / 23 < d.heat ? 0.87 : 0.18;
      ctx.fillRect(x + 16 + i * 10, y + 164, 8, 10);
    }
    ctx.globalAlpha = 1;
  }
  {
    // Bake into the existing emissive batch. The soft fringe needs no
    // additional light, texture upload or full-screen blur pass.
    const [x, y, w, h] = SCREENS.spill;
    ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, h);
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.scale(w / 2, h / 2);
    const haze = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    haze.addColorStop(0, d.condition === 'critical' ? ink.alert : ink.plot);
    haze.addColorStop(1, '#000');
    ctx.globalAlpha = 0.34; ctx.fillStyle = haze;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
    const [u, v, sw, sh] = SCREENS.deck;
    ctx.fillStyle = '#000'; ctx.fillRect(u, v, sw, sh);
    ctx.textAlign = 'left'; ctx.fillStyle = ink.light;
    ctx.font = 'bold 21px ' + FONT; ctx.fillText('CIC', u + 13, v + 40);
    ctx.fillStyle = d.condition === 'critical' ? ink.alert : ink.plot;
    for (let i = 0; i < 3; i++) {
      const x0 = u + 64 + i * 16;
      ctx.beginPath(); ctx.moveTo(x0, v + 40); ctx.lineTo(x0 + 8, v + 22);
      ctx.lineTo(x0 + 19, v + 22); ctx.lineTo(x0 + 11, v + 40); ctx.closePath(); ctx.fill();
    }
  }
  // --- The band that runs round the plot: a scale of ticks and figures, moving. Each mark is drawn where it is
  // and once more a band's length away, so that the band has no seam.
  {
    const [x, y, w, h] = SCREENS.band, shift = (seconds * 14) % w;
    ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, h);
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = ink.plot;
    ctx.globalAlpha = 0.75; ctx.fillRect(x, y + 10, w, 2); ctx.fillRect(x, y + h - 12, w, 2);
    ctx.font = `bold 20px ${FONT}`; ctx.textAlign = 'center';
    for (let i = 0; i < 32; i++) {
      for (const lap of [0, -w]) {
        const at = x + ((i * 16 + shift) % w) + lap, tall = i % 4 === 0;
        ctx.globalAlpha = tall ? 0.95 : 0.5;
        ctx.fillRect(at, y + 14, 2, tall ? 26 : 12);
        if (tall) { ctx.globalAlpha = 0.9; ctx.fillText(`${(i / 4) * 45}`.padStart(3, '0'), at + 24, y + 72); }
        // Lit blocks along the foot of the band, as if counting.
        ctx.globalAlpha = Math.sin(i * 2.9 + Math.floor(seconds * 3) * 0.7) > 0.2 ? 0.8 : 0.18;
        ctx.fillRect(at + 2, y + h - 34, 11, 14);
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  // --- The projector's light: strong at the lens, gone by the plot, in fine rays.
  {
    const [x, y, w, h] = SCREENS.beam;
    ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, h);
    const rise = ctx.createLinearGradient(0, y + h, 0, y);
    rise.addColorStop(0, ink.plot); rise.addColorStop(0.55, 'rgba(0, 0, 0, 0)');
    ctx.globalAlpha = 0.42; ctx.fillStyle = rise; ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 0.16;
    for (let i = 0; i < 32; i++) if ((i * 7) % 5 < 2) ctx.fillRect(x + i * 4, y, 2, h);
    ctx.globalAlpha = 1;
    // (The rays are cut by the same fall of light.)
    const fall = ctx.createLinearGradient(0, y, 0, y + h);
    fall.addColorStop(0, '#000'); fall.addColorStop(0.5, 'rgba(0, 0, 0, 0.55)'); fall.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = fall; ctx.fillRect(x, y, w, h);
  }
  // --- The lock on the door: a ring in three parts round a hub, as a door shows that it is shut.
  {
    const [x, y, w, h] = SCREENS.lock, cx = x + w / 2, cy = y + h / 2;
    ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = d.condition === 'steady' ? ink.haptic : ink.alert;
    ctx.lineWidth = 7;
    for (let i = 0; i < 3; i++) { const a = seconds * 0.4 + (i * Math.PI * 2) / 3; ctx.beginPath(); ctx.arc(cx, cy, 44, a, a + 1.6); ctx.stroke(); }
    ctx.lineWidth = 3; ctx.globalAlpha = 0.7;
    ctx.beginPath(); ctx.arc(cx, cy, 26, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1; ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.fill();
  }
}

// ------------------------------------------------------------------------------- the display on the glass

/** The picture the glass across the bow carries, in pixels. */
export const DISPLAY_SIZE = [1024, 704] as const;

/** The glass as the eye sees it: half its width, and its height above and below the eye's level, as tangents. */
export interface DisplayGlass { tanHalfWidth: number; tanUp: number; tanDown: number }

const RANGE_MARKS = [1, 2, 5, 10, 25, 50, 100, 250, 500] as const;
const CLOSING_SCALES = [0.5, 1, 2, 5, 10, 25] as const;

/**
 * Where on the glass a thing on a bearing is seen, as a share of the glass's half width: 0 dead ahead, 1 at its
 * starboard edge. `bearing` is in radians off the bow, to starboard positive. Pure, so that it can be tested.
 */
export function glassAcross(bearing: number, glass: DisplayGlass): number {
  return Math.tan(bearing) / glass.tanHalfWidth;
}

/** A contact's bearing off the bow, in radians: read off the plot, which is turned to the bow. */
export const bearingOf = (c: Pick<PlotContact, 'x' | 'y'>): number => Math.atan2(c.x, c.y);

/**
 * Paint the tactical display that the glass across the bow carries. It is the bridge's own instrument and is
 * drawn in the bridge's own inks: a strip of bearings along the head of the glass on which every contact ahead
 * is marked where it is seen through the glass under it; the main battery's boresight at the eye's level, ringed
 * by its reload; the range to the target and the rate of closing on ladders at either edge. The canvas is clear
 * where nothing is drawn: the display adds its light to the battle behind it.
 */
export function paintDisplay(ctx: CanvasRenderingContext2D, d: InstrumentData, ink: InstrumentInk, seconds: number, glass: DisplayGlass, halfWidth = Infinity): void {
  const [W, H] = DISPLAY_SIZE, cx = W / 2, eye = H * glass.tanUp / (glass.tanUp + glass.tanDown);
  const hostile = '#ff7060', marked = '#ffbe66';
  ctx.clearRect(0, 0, W, H);
  ctx.lineCap = 'butt';
  ctx.textBaseline = 'alphabetic';
  const across = (bearing: number): number => cx + glassAcross(bearing, glass) * (W / 2);
  const reach = Math.atan(glass.tanHalfWidth), deg = Math.PI / 180;

  // --- Brackets at the corners of the glass.
  ctx.strokeStyle = ink.plot; ctx.lineWidth = 3; ctx.globalAlpha = 0.55;
  for (const [x, y, sx, sy] of [[14, 14, 1, 1], [W - 14, 14, -1, 1], [14, H - 14, 1, -1], [W - 14, H - 14, -1, -1]] as const) {
    ctx.beginPath(); ctx.moveTo(x + sx * 46, y); ctx.lineTo(x, y); ctx.lineTo(x, y + sy * 46); ctx.stroke();
  }

  // --- The strip of bearings: a tick every two degrees and a figure every ten, each where that bearing is seen.
  const stripY = 70;
  ctx.globalAlpha = 0.5; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(70, stripY); ctx.lineTo(W - 70, stripY); ctx.stroke();
  ctx.fillStyle = ink.plot; ctx.textAlign = 'center'; ctx.font = `15px ${FONT}`;
  const first = Math.ceil((d.bearing - reach / deg) / 2) * 2;
  for (let mark = first; mark <= d.bearing + reach / deg; mark += 2) {
    const px = across((mark - d.bearing) * deg);
    if (px < 74 || px > W - 74 || Math.abs(px - cx) < 58) continue;
    const tall = mark % 10 === 0;
    ctx.globalAlpha = tall ? 0.85 : 0.4;
    ctx.fillRect(px - 1, stripY - (tall ? 14 : 7), 2, tall ? 14 : 7);
    if (tall) ctx.fillText(`${((mark % 360) + 360) % 360}`.padStart(3, '0'), px, stripY - 20);
  }
  // The bow's own bearing, boxed, with a caret down onto the strip.
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = 'rgba(2, 8, 16, 0.8)'; ctx.fillRect(cx - 50, 18, 100, 34);
  ctx.strokeStyle = ink.plot; ctx.lineWidth = 2; ctx.strokeRect(cx - 50, 18, 100, 34);
  ctx.fillStyle = '#ffffff'; ctx.font = `bold 24px ${FONT}`;
  ctx.fillText((Math.round(d.bearing) % 360).toString().padStart(3, '0'), cx, 44);
  ctx.fillStyle = ink.plot;
  ctx.beginPath(); ctx.moveTo(cx, stripY - 2); ctx.lineTo(cx - 8, 54); ctx.lineTo(cx + 8, 54); ctx.closePath(); ctx.fill();

  // --- Every contact ahead, marked under the strip where it is seen: friends as the plot shows them, hostiles red.
  let targetOff = 0;
  for (const c of d.contacts) {
    const bearing = bearingOf(c);
    if (c.y <= 0 || Math.abs(bearing) > reach * 0.985) { if (c.target) targetOff = bearing >= 0 ? 1 : -1; continue; }
    const px = across(bearing), py = stripY + 18, size = c.weight === 2 ? 8 : c.weight === 1 ? 5 : 3;
    ctx.globalAlpha = c.friend ? 0.7 : 0.95;
    ctx.fillStyle = c.friend ? ink.plot : hostile;
    ctx.beginPath();
    if (c.friend) { ctx.moveTo(px, py - size); ctx.lineTo(px + size, py + size); ctx.lineTo(px - size, py + size); }
    else { ctx.moveTo(px, py - size); ctx.lineTo(px + size, py); ctx.lineTo(px, py + size); ctx.lineTo(px - size, py); }
    ctx.closePath(); ctx.fill();
    if (c.target && d.target) {
      // The target: bracketed, a line dropped from the strip, and its range under it.
      ctx.globalAlpha = 1; ctx.strokeStyle = marked; ctx.lineWidth = 2.5;
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(px + side * 9, py - 13); ctx.lineTo(px + side * 16, py - 13); ctx.lineTo(px + side * 16, py + 13); ctx.lineTo(px + side * 9, py + 13); ctx.stroke(); }
      ctx.globalAlpha = 0.5; ctx.setLineDash([4, 6]);
      ctx.beginPath(); ctx.moveTo(px, py + 16); ctx.lineTo(px, py + 44); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1; ctx.fillStyle = marked; ctx.font = `bold 15px ${FONT}`;
      const label = `${d.target.range >= 100 ? d.target.range.toFixed(0) : d.target.range.toFixed(1)} KM`;
      ctx.textAlign = px < 130 ? 'left' : px > W - 130 ? 'right' : 'center';
      ctx.fillText(label, px, py + 62);
      ctx.textAlign = 'center';
    }
  }
  if (targetOff !== 0 && d.target) {
    // The target is off the glass: an arrow at that end of the strip.
    const px = targetOff > 0 ? W - 46 : 46;
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(seconds * 5); ctx.fillStyle = marked;
    ctx.beginPath(); ctx.moveTo(px + targetOff * 16, stripY); ctx.lineTo(px - targetOff * 6, stripY - 12); ctx.lineTo(px - targetOff * 6, stripY + 12); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1; ctx.font = `bold 14px ${FONT}`; ctx.textAlign = targetOff > 0 ? 'right' : 'left';
    ctx.fillText('TARGET', px - targetOff * 14, stripY + 32);
    ctx.textAlign = 'center';
  }

  // --- The boresight: where the main battery lies, at the eye's level, ringed by its reload.
  const gun = d.sight;
  ctx.strokeStyle = ink.plot; ctx.lineWidth = 2; ctx.globalAlpha = 0.5;
  ctx.beginPath(); ctx.arc(cx, eye, 40, 0, Math.PI * 2); ctx.stroke();
  // Index marks divide the reload indicator into eighths without obscuring
  // the sight centre. The long marks align to its four axes.
  for (let tick = 0; tick < 8; tick++) {
    const angle = tick * Math.PI / 4, dx = Math.cos(angle), dy = Math.sin(angle);
    const outer = tick % 2 === 0 ? 64 : 60;
    ctx.beginPath(); ctx.moveTo(cx + dx * 56, eye + dy * 56);
    ctx.lineTo(cx + dx * outer, eye + dy * outer); ctx.stroke();
  }
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 28, eye + Math.sin(a) * 28); ctx.lineTo(cx + Math.cos(a) * 12, eye + Math.sin(a) * 12); ctx.stroke(); }
  ctx.globalAlpha = 0.35;
  // Shorten the rails on portrait screens without changing the optical
  // centre, range ladder or bearing-to-screen projection.
  const rail = Math.max(74, Math.min(190, halfWidth - 136));
  const textWidth = Math.max(40,Math.min(128,halfWidth - rail - 22));
  for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + side * 70, eye); ctx.lineTo(cx + side * rail, eye); ctx.lineTo(cx + side * rail, eye + 10); ctx.stroke(); }
  ctx.globalAlpha = 0.94; ctx.fillStyle = ink.plot; ctx.font = `bold 16px ${FONT}`; ctx.textAlign = 'left';
  ctx.fillText(`CLIMB ${d.climb >= 0 ? '+' : '−'}${Math.abs(d.climb).toFixed(0).padStart(2, '0')}`, cx + rail + 10, eye + 5, textWidth);
  ctx.textAlign = 'right';
  ctx.fillText(`${d.speed.toFixed(2)} KM/S`, cx - rail - 10, eye + 5, textWidth);
  if (gun) {
    const ready = gun.ready >= 1, colour = gun.firing ? '#ffffff' : ready ? ink.plot : ink.haptic;
    ctx.strokeStyle = colour; ctx.lineWidth = 5; ctx.globalAlpha = gun.firing ? 1 : ready ? 0.7 + 0.25 * Math.sin(seconds * 4) : 0.9;
    ctx.beginPath(); ctx.arc(cx, eye, 52, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, gun.ready)); ctx.stroke();
    // Clear the ship silhouette and the central contact brackets. A split
    // baseline keeps the readouts legible against sunlit plating below.
    const compact = halfWidth < 370;
    const line = eye + (compact ? 87 : 61);
    ctx.globalAlpha = .92; ctx.fillStyle = colour; ctx.strokeStyle = colour; ctx.lineWidth=2;
    ctx.font = `bold 16px ${FONT}`; ctx.textAlign = compact ? 'center' : 'right';
    const label = clip(gun.name.toUpperCase().replace(/ *\(.*/, ''), 26);
    ctx.fillText(label, compact ? cx : cx - 100, line, compact ? 255 : 225);
    ctx.font = `bold 16px ${FONT}`; ctx.textAlign = compact ? 'center' : 'left';
    ctx.fillText(gun.state.endsWith(' s') ? 'CHARGE '+pct(gun.ready) : gun.state.toUpperCase(),
      compact ? cx : cx + 100, line+(compact ? 21 : 0),175);
    if (!compact) for (const sign of [-1,1]) {
      ctx.beginPath(); ctx.moveTo(cx + sign*52,eye + 27);
      ctx.lineTo(cx + sign*78,line + 9); ctx.lineTo(cx + sign*122,line + 9); ctx.stroke();
    }
  }

  // --- The range to the target, on a ladder at the port edge: each step is as far again, more or less.
  {
    const x = 58, y0 = 190, y1 = H - 250, at = (km: number): number => y1 - (Math.log(Math.min(500, Math.max(1, km))) / Math.log(500)) * (y1 - y0);
    ctx.globalAlpha = 0.5; ctx.strokeStyle = ink.plot; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();
    ctx.fillStyle = ink.plot; ctx.font = `12px ${FONT}`; ctx.textAlign = 'left';
    for (const mark of RANGE_MARKS) { ctx.globalAlpha = 0.6; ctx.fillRect(x - 8, at(mark) - 1, 8, 2); ctx.fillText(`${mark}`, x - 40, at(mark) + 4); }
    ctx.globalAlpha = 0.9; ctx.font = `bold 13px ${FONT}`;
    ctx.fillText('RANGE KM', x - 40, y0 - 18);
    if (d.target) {
      const py = at(d.target.range);
      ctx.fillStyle = marked; ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.moveTo(x + 4, py); ctx.lineTo(x + 18, py - 9); ctx.lineTo(x + 18, py + 9); ctx.closePath(); ctx.fill();
      ctx.font = `bold 20px ${FONT}`;
      ctx.fillText(d.target.range >= 100 ? d.target.range.toFixed(0) : d.target.range.toFixed(1), x + 24, py + 7);
    } else { ctx.globalAlpha = 0.5; ctx.font = `13px ${FONT}`; ctx.fillText('NO TARGET', x + 12, (y0 + y1) / 2); }
  }
  // --- The rate of closing, on a ladder at the starboard edge: closing above the middle, opening below.
  {
    const x = W - 58, y0 = 190, y1 = H - 250, mid = (y0 + y1) / 2, closing = d.target?.closing ?? 0;
    const full = CLOSING_SCALES.find((s) => s >= Math.abs(closing)) ?? CLOSING_SCALES[CLOSING_SCALES.length - 1];
    const at = (v: number): number => mid - (Math.max(-1, Math.min(1, v / full))) * (y1 - y0) / 2;
    ctx.globalAlpha = 0.5; ctx.strokeStyle = ink.plot; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();
    ctx.fillStyle = ink.plot; ctx.font = `12px ${FONT}`; ctx.textAlign = 'right';
    for (const v of [-1, -0.5, 0, 0.5, 1]) { ctx.globalAlpha = 0.6; ctx.fillRect(x, at(v * full) - 1, 8, 2); ctx.fillText(`${v * full > 0 ? '+' : ''}${(v * full).toString()}`, x + 44, at(v * full) + 4); }
    ctx.globalAlpha = 0.9; ctx.font = `bold 13px ${FONT}`;
    ctx.fillText('CLOSING KM/S', x + 44, y0 - 18);
    if (d.target) {
      const py = at(closing);
      ctx.globalAlpha = 0.55; ctx.fillStyle = closing >= 0 ? ink.haptic : ink.plot;
      ctx.fillRect(x - 6, Math.min(py, mid), 5, Math.abs(py - mid));
      ctx.globalAlpha = 1; ctx.fillStyle = marked;
      ctx.beginPath(); ctx.moveTo(x - 4, py); ctx.lineTo(x - 18, py - 9); ctx.lineTo(x - 18, py + 9); ctx.closePath(); ctx.fill();
      ctx.font = `bold 20px ${FONT}`;
      ctx.fillText(`${closing >= 0 ? '+' : '−'}${Math.abs(closing).toFixed(2)}`, x - 24, py + 7);
    }
  }

  // --- The count of each side, at the foot of the glass, and the ship's condition when it is not steady.
  ctx.font = `bold 14px ${FONT}`; ctx.globalAlpha = 0.85;
  ctx.textAlign = 'left'; ctx.fillStyle = ink.plot; ctx.fillText(`FRIENDLY ${d.friends}`, 18, H - 200);
  ctx.textAlign = 'right'; ctx.fillStyle = hostile; ctx.fillText(`HOSTILE ${d.hostiles}`, W - 18, H - 200);
  ctx.font = `12px ${FONT}`; ctx.globalAlpha = 0.55; ctx.fillStyle = ink.plot;
  ctx.textAlign = 'left'; ctx.fillText(`WITHIN ${d.plotRange} KM`, 18, H - 182);
  if (d.condition !== 'steady') {
    ctx.textAlign = 'center'; ctx.font = `bold 18px ${FONT}`;
    ctx.fillStyle = d.condition === 'critical' ? ink.alert : ink.haptic;
    ctx.globalAlpha = d.condition === 'critical' ? 0.55 + 0.45 * Math.sin(seconds * 7) : 0.9;
    ctx.fillText(d.condition === 'critical' ? 'HULL FAILING' : 'ACTION STATIONS', cx, 150);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}
