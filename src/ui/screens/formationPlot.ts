import type { Vec3 } from '@/core/vec3';
import { displayScale } from '@/simulation/constants';
import { slotToWorld } from '@/simulation/formations';
import type { FleetState, ShipState } from '@/simulation/types';

export type Projection = 'plan' | 'aft' | 'oblique';
interface Blip {
  ship: ShipState;
  x: number;
  y: number;
  dx: number;
  dy: number;
  fixed: boolean;
  selected: boolean;
}
export const PLOT_W = 460,
  PLOT_H = 176;
const edge = 19;

/** Project the live formation and its assigned stations onto a common
 * camera plane, relative to the lead fleet. Plotting never steers a ship. */
export function plotFormation(
  canvas: HTMLCanvasElement,
  ships: ShipState[],
  fleets: Map<string, FleetState>,
  selected: ReadonlySet<string>,
  view: Projection,
  preview?: Map<string, Vec3>,
) {
  const ctx = canvas.getContext('2d');
  const reference = fleets.values().next().value;
  const hits: Blip[] = [];
  if (!ctx) return hits;
  const w = PLOT_W,
    h = PLOT_H;
  ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (!reference || !ships.length) return hits;
  const forward = reference.heading;
  let left = Infinity,
    right = -Infinity,
    high = -Infinity,
    low = Infinity;
  const across = (p: Vec3) => p.x * forward.z - p.z * forward.x;
  const vertical = (p: Vec3) => {
    if (view === 'aft') return p.y;
    const along = p.x * forward.x + p.z * forward.z;
    return view === 'plan' ? along : along * 0.62 + p.y * 0.78;
  };
  const step = Math.max(1, Math.ceil(ships.length / 1800));
  for (let i = 0; i < ships.length; i++) {
    const ship = ships[i],
      fleet = fleets.get(ship.fleetId)!;
    const fixed = ship.maxSpeed <= 0,
      marked = selected.has(ship.id);
    const slot = preview?.get(ship.id) ?? ((!fleet.opened && ship.openingSlot) || ship.slot);
    const to = fixed ? ship.pos : slotToWorld(fleet.anchor, fleet.heading, slot);
    const x = across(ship.pos),
      y = vertical(ship.pos),
      dx = across(to),
      dy = vertical(to);
    // Even when the drawing is dense enough to sample, frame the entire force.
    left = Math.min(left, x, dx);
    right = Math.max(right, x, dx);
    high = Math.max(high, y, dy);
    low = Math.min(low, y, dy);
    if (i % step === 0 || (marked && selected.size < 80) || (fixed && ships.length < 2500))
      hits.push({ ship, x, y, dx, dy, fixed, selected: marked });
  }
  const zoom = Math.min((w - 2 * edge) / Math.max(right - left, 6), (h - 2 * edge) / Math.max(high - low, 3));
  const cx = (left + right) * 0.5,
    cy = (high + low) * 0.5;
  const px = (x: number) => w * 0.5 + (x - cx) * zoom;
  const py = (y: number) => h * 0.5 - (y - cy) * zoom;
  for (const p of hits) {
    p.x = px(p.x);
    p.y = py(p.y);
    p.dx = px(p.dx);
    p.dy = py(p.dy);
  }
  // Round the reference grid to useful nominal kilometres at every zoom.
  const toKm = 1 / displayScale(ships[0]);
  const amount = (42 * toKm) / zoom,
    decade = 10 ** Math.floor(Math.log10(amount));
  const km = decade * ([1, 2, 5, 10].find((n) => n * decade >= amount) ?? 10);
  const unit = (km * zoom) / toKm;
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = '#72c6ff22';
  ctx.beginPath();
  for (let x = (w * 0.5) % unit; x < w; x += unit) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  for (let y = (h * 0.5) % unit; y < h; y += unit) {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();
  ctx.strokeStyle = '#73bfdb68';
  ctx.beginPath();
  ctx.moveTo(11, h - 12);
  ctx.lineTo(11, h - 8);
  ctx.lineTo(11 + unit, h - 8);
  ctx.lineTo(11 + unit, h - 12);
  ctx.stroke();
  ctx.fillStyle = '#9ebdd3';
  ctx.font = '12px monospace';
  ctx.fillText(km + ' km', 15 + unit, h - 5);
  ctx.textAlign = 'right';
  ctx.fillText(view === 'plan' ? 'FWD ↑' : view === 'aft' ? 'UP ↑' : 'FWD + UP ↑', w - 9, 14);
  if (step > 1) ctx.fillText('1 in ' + step + ' plotted', w - 9, h - 6);
  ctx.textAlign = 'left';
  if (hits.length <= 180) {
    ctx.beginPath();
    ctx.strokeStyle = preview ? '#ffc97158' : '#64eaff45';
    for (const p of hits)
      if (!p.fixed) {
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.dx, p.dy);
      }
    ctx.stroke();
  }
  const radius = hits.length > 750 ? 1.25 : hits.length > 180 ? 2.1 : 3.8;
  ctx.beginPath();
  ctx.strokeStyle = preview ? '#ffc66d' : '#61dbff';
  ctx.lineWidth = 1.35;
  for (const p of hits) if (!p.fixed) ctx.rect(p.dx - radius, p.dy - radius, 2 * radius, 2 * radius);
  ctx.stroke();
  // Draw selected ships last, keeping platforms visibly anchored.
  for (const type of [0, 1, 2]) {
    ctx.fillStyle = ['#eef7ff', '#ffad74', '#6df9be'][type];
    ctx.beginPath();
    for (const p of hits) {
      if ((p.selected ? 2 : p.fixed ? 1 : 0) !== type) continue;
      const big = p.ship.role === 'dreadnought' || p.ship.role === 'carrier' || p.ship.role === 'reaper_capital';
      const r = radius * (big ? 0.91 : p.ship.role === 'fighter' ? 0.5 : 0.72);
      if (p.fixed) {
        ctx.rect(p.x - r, p.y - r, 2 * r, 2 * r);
        continue;
      }
      if (view === 'aft' || hits.length > 180) {
        ctx.moveTo(p.x + r, p.y);
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      } else {
        ctx.moveTo(p.x, p.y - r * 1.5);
        ctx.lineTo(p.x + r, p.y + r);
        ctx.lineTo(p.x, p.y + r * 0.48);
        ctx.lineTo(p.x - r, p.y + r);
        ctx.closePath();
      }
    }
    ctx.fill();
  }
  return hits;
}
