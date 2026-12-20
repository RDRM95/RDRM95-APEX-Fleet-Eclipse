import type { BattleView } from '@/rendering/battleView';
import type { ShipState } from '@/simulation/types';
import { FACTIONS } from '@/data/factions';
import { engagementBand, shipEngagementRange } from '@/simulation/ai';
import { v3 } from '@/core/vec3';
import { layoutLabels, type LabelCandidate } from './labelLayout';
import { resolveOverlayDetail, summariseFleetLabels, type OverlayDetail, type ResolvedOverlayDetail } from './fleetLabels';

/** Tactical annotations stay bounded even when a whole massive fleet is selected.
 * This view only reads the simulation; the main selection gets range envelopes,
 * up to eight target lines, and priority in the non-overlapping label layout.
 */
/** One of the player's own orders to a ship, for the overlay to mark: where it points, in the simulation's space. */
export interface OrderMark {
  shipId: string;
  kind: 'move' | 'hold' | 'helm' | 'line';
  to?: { x: number; y: number; z: number };
}

/** The colours the player's own orders are marked in. */
export const ORDER_COLOURS: Record<OrderMark['kind'], string> = { move: '#7fe0a8', hold: '#ffd27a', helm: '#ffffff', line: '#9dffd6' };

export class TacticalOverlay {
  private ctx: CanvasRenderingContext2D;
  visible = true;
  hoverId?: string;
  detail: OverlayDetail = 'auto';
  private resolvedDetail: ResolvedOverlayDetail = 'ships';
  /** Actual draw workload, also useful to visual/performance QA. */
  drawCounts = { labels: 0, targetLines: 0, rangeRings: 0 };
  /** Camera work is measured separately so aggregate mode can be checked
   * without changing the existing drawing-budget diagnostics. */
  drawStats = { mode: 'ships' as ResolvedOverlayDetail, liveShips: 0, shipProjections: 0, fleetProjections: 0, projections: 0, fleetLabels: 0, shipLabels: 0 };

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(w: number, h: number, dpr: number): void {
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private rangeRing(view: BattleView, ship: ShipState, radius: number, colour: string, dashed: boolean): void {
    if (!(radius > 0)) return;
    const ctx = this.ctx;
    ctx.beginPath();
    let connected = false;
    for (let i = 0; i <= 40; i++) {
      const angle = i * Math.PI / 20;
      this.drawStats.projections++;
      const p = view.project(v3(ship.pos.x + Math.cos(angle) * radius, ship.pos.y, ship.pos.z + Math.sin(angle) * radius), this.width, this.height);
      if (!p) { connected = false; continue; }
      if (connected) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
      connected = true;
    }
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1;
    ctx.setLineDash(dashed ? [5, 7] : []);
    ctx.stroke();
    ctx.setLineDash([]);
    this.drawCounts.rangeRings++;
  }

  private width = 0;
  private height = 0;

  draw(view: BattleView, w: number, h: number, mode: string): void {
    const ctx = this.ctx;
    this.width = w; this.height = h;
    ctx.clearRect(0, 0, w, h);
    this.drawCounts = { labels: 0, targetLines: 0, rangeRings: 0 };
    this.drawStats = { mode: this.resolvedDetail, liveShips: 0, shipProjections: 0, fleetProjections: 0, projections: 0, fleetLabels: 0, shipLabels: 0 };
    if (!this.visible) return;
    const sim = view.sim;
    const fleets = summariseFleetLabels(sim.ships);
    const liveShips = fleets.reduce((total, fleet) => total + fleet.count, 0);
    this.resolvedDetail = resolveOverlayDetail(this.detail, this.resolvedDetail, liveShips);
    this.drawStats.mode = this.resolvedDetail; this.drawStats.liveShips = liveShips;
    const aggregate = this.resolvedDetail === 'fleets';
    const projectionCache = new Map<string, ReturnType<BattleView['project']>>();
    const projectShip = (ship: ShipState) => {
      if (projectionCache.has(ship.id)) return projectionCache.get(ship.id);
      this.drawStats.shipProjections++; this.drawStats.projections++;
      const point = view.project(ship.pos, w, h); projectionCache.set(ship.id, point);
      return point;
    };
    const command = mode === 'command';
    const detailed = mode === 'tactical' || command;
    ctx.font = '10px Consolas, "Roboto Mono", monospace';
    ctx.textBaseline = 'middle';
    let primary: ShipState | undefined;
    for (const id of view.selectedIds) {
      const s = sim.getShip(id);
      if (s?.alive && !s.escaped) { primary = s; break; }
    }
    const inspected = primary ?? (this.hoverId ? sim.getShip(this.hoverId) : undefined);
    if (detailed && inspected?.alive && !inspected.escaped && inspected.weapons.length) {
      this.rangeRing(view, inspected, shipEngagementRange(inspected), 'rgba(79,163,255,0.35)', true);
      this.rangeRing(view, inspected, engagementBand(inspected).preferred, 'rgba(255,138,31,0.40)', false);
    }

    for (const id of view.selectedIds) {
      if (this.drawCounts.targetLines >= 8) break;
      const s = sim.getShip(id);
      if (!s?.alive || s.escaped) continue;
      const t = s.targetId ? sim.getShip(s.targetId) : undefined;
      if (!t?.alive || t.escaped) continue;
      const a = projectShip(s), b = projectShip(t);
      if (!a || !b) continue;
      ctx.strokeStyle = 'rgba(255,138,31,0.55)';
      ctx.setLineDash([4, 6]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      this.drawCounts.targetLines++;
    }
    ctx.setLineDash([]);

    const candidates: LabelCandidate[] = [];
    const fleetDetails = new Map<string, { label: string; colour: string }>();
    if (aggregate) for (const summary of fleets) {
      const fleet = sim.fleets.get(summary.fleetId);
      if (!fleet) continue;
      this.drawStats.fleetProjections++; this.drawStats.projections++;
      const point = view.project(summary.position, w, h);
      if (!point || point.x < -80 || point.y < -80 || point.x > w + 80 || point.y > h + 80) continue;
      const colour = FACTIONS[fleet.spec.faction].colour;
      const fullName = fleet.spec.name || FACTIONS[fleet.spec.faction].shortName;
      const name = fullName.length > 34 ? `${fullName.slice(0, 31)}…` : fullName;
      const label = `${name.toUpperCase()} · ${summary.count} SHIPS`;
      const width = Math.min(w - 8, ctx.measureText(label).width + 12);
      const id = `fleet:${summary.fleetId}`;
      ctx.strokeStyle = colour; ctx.globalAlpha = 0.9; ctx.lineWidth = 1.5;
      ctx.strokeRect(point.x - 8, point.y - 6, 16, 12); ctx.globalAlpha = 1;
      candidates.push({ id, x: point.x - width / 2, y: point.y + 14, width, height: 19,
        priority: fleet.spec.side === sim.config.perspectiveSide ? 50_000 : 40_000 });
      fleetDetails.set(id, { label, colour });
    }

    // Fleet mode inspects only the primary/hovered hull and its target. A mass
    // selection no longer creates a projection/marker for every selected ship.
    const detailShips = new Map<string, ShipState>();
    if (aggregate) for (const id of [primary?.id, this.hoverId, primary?.targetId]) {
      const ship = id ? sim.getShip(id) : undefined;
      if (ship?.alive && !ship.escaped) detailShips.set(ship.id, ship);
    }
    const ships: { s: ShipState; x: number; y: number; depth: number }[] = [];
    for (const s of aggregate ? detailShips.values() : sim.ships) {
      if (!s.alive || s.escaped) continue;
      const p = projectShip(s);
      if (!p || p.x < -40 || p.y < -40 || p.x > w + 40 || p.y > h + 40) continue;
      ships.push({ s, x: p.x, y: p.y, depth: p.depth });
    }
    ships.sort((a, b) => b.depth - a.depth);
    const details = new Map<string, { ship: ShipState; label: string; highlighted: boolean }>();
    for (const { s, x, y, depth } of ships) {
      const friendly = s.side === sim.config.perspectiveSide;
      const colour = FACTIONS[s.faction].colour;
      const selected = view.selectedIds.has(s.id), hovered = this.hoverId === s.id;
      const far = depth > 6000;
      if (s.role === 'fighter' && (far || !command)) {
        if (command || depth < 3000) {
          ctx.fillStyle = colour; ctx.globalAlpha = 0.5;
          ctx.fillRect(x - 1, y - 1, 2, 2); ctx.globalAlpha = 1;
        }
        continue;
      }
      const capital = ['reaper_capital', 'dreadnought', 'carrier'].includes(s.role);
      const size = capital ? 9 : s.role === 'cruiser' || s.role === 'reaper_destroyer' ? 7 : 5;
      ctx.strokeStyle = colour; ctx.lineWidth = selected || hovered ? 2 : 1;
      ctx.globalAlpha = selected || hovered ? 1 : 0.75;
      ctx.beginPath();
      if (friendly) {
        ctx.moveTo(x, y - size); ctx.lineTo(x + size, y); ctx.lineTo(x, y + size); ctx.lineTo(x - size, y);
      } else { ctx.moveTo(x, y - size); ctx.lineTo(x + size, y + size); ctx.lineTo(x - size, y + size); }
      ctx.closePath(); ctx.stroke();
      if (selected && (view.selectedIds.size <= 12 || s.id === primary?.id || hovered)) {
        ctx.strokeStyle = '#ff8a1f';
        ctx.strokeRect(x - size - 6, y - size - 6, size * 2 + 12, size * 2 + 12);
      }
      const showDetail = command || selected || hovered || (!far && size >= 7) || depth < 2500;
      if (showDetail) {
        const important = selected || hovered || s.id === primary?.targetId;
        const label = important || size >= 9 || (size >= 7 && depth < 1200) ? s.name.toUpperCase() : '';
        const width = Math.max(40, label ? ctx.measureText(label).width + 4 : 40);
        const priority = (s.id === primary?.id ? 1_000_000 : selected ? 100_000 : hovered ? 90_000 : s.id === primary?.targetId ? 80_000 : 0) + (capital ? 1000 : size === 7 ? 100 : 10) + Math.max(0, 3000 - depth) / 100;
        candidates.push({ id: s.id, x: x - width / 2, y: y + size + 4, width, height: label ? 24 : 9, priority });
        details.set(s.id, { ship: s, label, highlighted: important });
      }
      ctx.globalAlpha = 1;
    }
    for (const placement of layoutLabels(candidates, w, h, command ? 90 : 60)) {
      const fleet = fleetDetails.get(placement.id);
      if (fleet) {
        ctx.fillStyle = 'rgba(6,9,15,0.82)';
        ctx.fillRect(placement.x, placement.y, placement.width, placement.height);
        ctx.fillStyle = fleet.colour; ctx.textAlign = 'center';
        ctx.fillText(fleet.label, placement.x + placement.width / 2, placement.y + placement.height / 2, placement.width - 8);
        this.drawCounts.labels++; this.drawStats.fleetLabels++;
        continue;
      }
      const detail = details.get(placement.id)!;
      const s = detail.ship;
      const centre = placement.x + placement.width / 2;
      const by = placement.y + 1;
      const bx = centre - 18;
      if (detail.highlighted) {
        ctx.fillStyle = 'rgba(6,9,15,0.8)';
        ctx.fillRect(placement.x, placement.y, placement.width, placement.height);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(bx, by, 36, 5);
      ctx.fillStyle = '#4fa3ff'; ctx.fillRect(bx, by, 36 * Math.max(0, s.barriers) / Math.max(1, s.maxBarriers), 2);
      ctx.fillStyle = s.hull / s.maxHull < 0.3 ? '#ff3b2f' : '#ff8a1f';
      ctx.fillRect(bx, by + 3, 36 * Math.max(0, s.hull) / Math.max(1, s.maxHull), 2);
      if (detail.label) {
        ctx.fillStyle = FACTIONS[s.faction].colour; ctx.textAlign = 'center';
        ctx.fillText(detail.label, centre, by + 14);
      }
      this.drawCounts.labels++;
      this.drawStats.shipLabels++;
    }
    ctx.globalAlpha = 1;
    if (command) {
      ctx.strokeStyle = 'rgba(79,163,255,0.12)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = 0; gx < w; gx += 60) { ctx.moveTo(gx, 0); ctx.lineTo(gx, h); }
      for (let gy = 0; gy < h; gy += 60) { ctx.moveTo(0, gy); ctx.lineTo(w, gy); }
      ctx.stroke();
    }
    this.drawOrders(view, w, h);
    ctx.strokeStyle = 'rgba(79,163,255,0.35)'; ctx.lineWidth = 1;
    const m = 8, L = 26;
    ctx.beginPath();
    for (const [cx, cy, sx, sy] of [[m, m, 1, 1], [w - m, m, -1, 1], [m, h - m, 1, -1], [w - m, h - m, -1, -1]]) {
      ctx.moveTo(cx, cy + sy * L); ctx.lineTo(cx, cy); ctx.lineTo(cx + sx * L, cy);
    }
    ctx.stroke();
  }

  /** The player's own orders to ships, set by the battle screen. */
  orders: OrderMark[] = [];

  /**
   * Mark the player's own orders: a dashed line from the ship to the place it was sent with a diamond at the
   * place; a square about a ship told to hold; a long rail's line run on through its point to the end of the
   * gun's reach; a ring about the ship whose helm the player has.
   */
  private drawOrders(view: BattleView, w: number, h: number): void {
    if (!this.orders.length) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.lineWidth = 1.5;
    for (const order of this.orders) {
      const ship = view.sim.getShip(order.shipId);
      if (!ship || !ship.alive || ship.escaped) continue;
      const from = view.project(ship.pos, w, h);
      if (!from) continue;
      const colour = ORDER_COLOURS[order.kind];
      ctx.strokeStyle = colour; ctx.fillStyle = colour;
      if (order.kind === 'helm') {
        ctx.globalAlpha = 0.9; ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(from.x, from.y, 16, 0, Math.PI * 2); ctx.stroke();
        ctx.font = 'bold 10px Consolas, "Roboto Mono", monospace'; ctx.textAlign = 'center';
        ctx.fillText('HELM', from.x, from.y - 22);
        continue;
      }
      if (order.kind === 'hold') {
        ctx.globalAlpha = 0.85; ctx.setLineDash([]);
        ctx.strokeRect(from.x - 11, from.y - 11, 22, 22);
        continue;
      }
      if (!order.to) continue;
      let end = order.to;
      if (order.kind === 'line') {
        // Run the line on through its point to the end of the gun's reach.
        const reach = Math.max(0, ...ship.weapons.filter((x) => x.def.pierce).map((x) => x.def.range));
        const dx = end.x - ship.pos.x, dy = end.y - ship.pos.y, dz = end.z - ship.pos.z, len = Math.hypot(dx, dy, dz);
        if (len > 1e-9 && reach > len) end = { x: ship.pos.x + (dx / len) * reach, y: ship.pos.y + (dy / len) * reach, z: ship.pos.z + (dz / len) * reach };
      }
      const to = view.project(end, w, h);
      if (!to) continue;
      ctx.globalAlpha = order.kind === 'line' ? 0.8 : 0.6;
      ctx.setLineDash(order.kind === 'line' ? [10, 5] : [4, 6]);
      ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
      ctx.setLineDash([]);
      const at = order.kind === 'line' ? view.project(order.to, w, h) : to;
      if (!at) continue;
      ctx.globalAlpha = 0.95;
      ctx.beginPath(); ctx.moveTo(at.x, at.y - 7); ctx.lineTo(at.x + 7, at.y); ctx.lineTo(at.x, at.y + 7); ctx.lineTo(at.x - 7, at.y); ctx.closePath();
      if (order.kind === 'line') ctx.stroke(); else ctx.fill();
    }
    ctx.restore();
  }
}
