import './systemMap.css';
import { AU_KM, SOL_BODIES, SOL_SITES, bodyPosition, formatDistance, getSite, siteDistanceKm, siteOnMap, hopSeconds, type Flat } from '@/system/sol';
import { SHIP_CLASSES } from '@/data/ships';
import type { SystemBattle, SystemFleet } from '@/system/systemBattle';
import type { Side } from '@/simulation/types';
import { el } from './dom';

/**
 * The system map: the whole of a system battle on one screen, at its true scale.
 *
 * The owner, 18 Dec 2026: "system wide battle with correct scale but easy navigation and zoom out".
 *
 * The map is drawn to scale, and the scale is whatever the player has zoomed to: the wheel runs from the whole
 * system (eighty astronomical units across) down to a planet and its moon, about the pointer; a drag moves it.
 * Because the true distances are so unlike (Luna is a four-hundredth of the way from Earth to the Sun), getting
 * about is by name as well: every place is a row in the panel beside the map, with what is there, a button to look
 * at it on the map, one to go down into its battle, and one to send the chosen fleet there.
 *
 * This file's arithmetic (`mapView`, `toScreen`, `toSystem`, `zoomAbout`, `fitTo`) is free of the browser and tested
 * by itself; the class below is the screen.
 */
export interface MapView { cx: number; cz: number; kmPerPx: number }

/** The widest and narrowest the map goes: the whole system with room to spare, and a planet filling the picture. */
export const MAP_SCALE = { max: (120 * AU_KM) / 600, min: 8 };
/**
 * The zoom is one zoom: wheeling out past a place's own plot carries on into this map, opened on that place at its
 * closest scale (MAP_SCALE.min, about the width of a battle), and wheeling in on a place at that scale goes down
 * into its battle. This much further wheeling in, once the map is at its closest, is taken as asking for that; and
 * a place is "wheeled in on" if it is within this many pixels of the pointer.
 */
export const DROP_IN = { wheel: 260, reach: 220 };
/** Seconds the map takes to come up over a battle, or to clear from over one. */
export const MAP_FADE_SECONDS = 0.35;

export const toScreen = (view: MapView, p: Flat, width: number, height: number): { x: number; y: number } =>
  ({ x: width / 2 + (p.x - view.cx) / view.kmPerPx, y: height / 2 + (p.z - view.cz) / view.kmPerPx });
export const toSystem = (view: MapView, x: number, y: number, width: number, height: number): Flat =>
  ({ x: view.cx + (x - width / 2) * view.kmPerPx, z: view.cz + (y - height / 2) * view.kmPerPx });

/** Zoom by a factor about a point of the screen: what was under the pointer stays under it. */
export function zoomAbout(view: MapView, factor: number, x: number, y: number, width: number, height: number): MapView {
  const kmPerPx = Math.min(MAP_SCALE.max, Math.max(MAP_SCALE.min, view.kmPerPx * factor));
  const at = toSystem(view, x, y, width, height);
  return { kmPerPx, cx: at.x - (x - width / 2) * kmPerPx, cz: at.z - (y - height / 2) * kmPerPx };
}

/** The view that holds every one of some points with a margin: for "the whole system", "the inner system", one place. */
export function fitTo(points: readonly Flat[], width: number, height: number, margin = 0.2, least = 400_000): MapView {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of points) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const spanX = Math.max(least, x1 - x0) * (1 + 2 * margin), spanZ = Math.max(least, z1 - z0) * (1 + 2 * margin);
  const kmPerPx = Math.min(MAP_SCALE.max, Math.max(MAP_SCALE.min, Math.max(spanX / Math.max(1, width), spanZ / Math.max(1, height))));
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, kmPerPx };
}

/** A round length for the scale bar: 1, 2 or 5 times a power of ten kilometres, about a sixth of the picture wide. */
export function scaleBar(kmPerPx: number, width: number): { km: number; px: number } {
  const want = kmPerPx * width / 6, power = 10 ** Math.floor(Math.log10(Math.max(1, want)));
  const km = [1, 2, 5, 10].map((k) => k * power).reduce((best, k) => (Math.abs(k - want) < Math.abs(best - want) ? k : best));
  return { km, px: km / kmPerPx };
}

const SIDE = { ours: '#58b8ff', theirs: '#ff6a4a' };

interface Box { x: number; y: number; w: number; h: number }

/** A fixed, transparent sky tile over the map's CSS backdrop. No simulation random draws. */
function stars(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 768;
  const sky = tile.getContext('2d')!;
  let seed = 2186;
  const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  for (let i = 0; i < 410; i++) {
    sky.fillStyle = random() < 0.8 ? '#b3d6ff' : '#ffe2c2';
    sky.globalAlpha = .1 + random() * .49;
    const size = .7 + random() ** 5;
    sky.fillRect(random()*768, random()*768, size, size);
  }
  return ctx.createPattern(tile, 'repeat');
}

export class SystemMap {
  private sky?: CanvasPattern | null;
  private readonly labels: (Box & { id: string })[] = [];
  readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly panel: HTMLElement;
  private readonly logBox: HTMLElement;
  private readonly clock: HTMLElement;
  private view: MapView = { cx: 0, cz: 0, kmPerPx: MAP_SCALE.max };
  private raf = 0;
  private panelAt = -1;
  /** What the panel was last built from, and each fleet's line of status in it: the panel is rebuilt only when what
   * is in it changes (a click must not land on an element that has just been replaced), and between times only the
   * words that count down are rewritten. */
  private panelShape = '';
  private readonly statusOf = new Map<string, HTMLElement>();
  private drag?: { x: number; y: number; moved: boolean };
  /** How far the wheel has gone on turning in since the map reached its closest scale. */
  private wheeledIn = 0;
  /** How far the map has come up over the battle, 0 to 1, and when it was last drawn. */
  fade = 0;
  private fadeAt = 0;
  /** The fleet the player has chosen to give an order to. */
  selected?: string;
  open = false;

  constructor(
    private readonly system: SystemBattle,
    private readonly actions: { viewSite: (site: string) => void; close: () => void; currentSite: () => string | undefined; toast: (text: string) => void; menu: () => void; enterSite: (site: string) => void },
  ) {
    this.canvas = el('canvas', { class: 'system-map-canvas', 'data-system': 'canvas' });
    this.panel = el('div', { class: 'system-map-panel', 'data-system': 'panel' });
    this.logBox = el('div', { class: 'system-map-log', 'data-system': 'log' });
    this.clock = el('span', { class: 'mono', 'data-system': 'clock' }, '');
    const zoom = (label: string, action: string, ids: string[] | 'all'): HTMLElement => el('button', { class: 'btn small', 'data-action': action, onclick: () => this.frame(ids) }, label);
    this.root = el('div', { class: 'system-map', 'data-system': 'map', style: { display: 'none' } }, [
      el('div', { class: 'system-map-head' }, [
        el('b', {}, system.config.name.toUpperCase()), this.clock,
        el('span', { class: 'spacer' }),
        zoom('Whole system', 'system-fit-all', 'all'), zoom('Inner system', 'system-fit-inner', ['earth', 'luna', 'mars']), zoom('Earth and Luna', 'system-fit-earth', ['earth', 'luna']),
        el('button', { class: 'btn small primary', 'data-action': 'system-close', onclick: () => this.actions.close() }, 'Back to battle · Shift U'),
      ]),
      el('div', { class: 'system-map-body' }, [this.panel, el('div', { class: 'system-map-view' }, [this.canvas,
        el('div', { class: 'system-map-hint dim' }, 'Wheel to zoom  ·  Drag to pan  ·  Click to inspect  ·  Right-click to send  ·  Space to pause')])]),
      this.logBox,
    ]);
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = this.canvas.getBoundingClientRect();
      const closest = this.view.kmPerPx <= MAP_SCALE.min * 1.0001;
      this.view = zoomAbout(this.view, Math.exp(e.deltaY * 0.0016), e.clientX - r.left, e.clientY - r.top, r.width, r.height);
      // Still wheeling in with the map as close as it goes: this is the way down into the place under the pointer.
      if (e.deltaY < 0 && closest) {
        this.wheeledIn += -e.deltaY;
        const site = this.siteNear(e.clientX, e.clientY, DROP_IN.reach);
        if (this.wheeledIn >= DROP_IN.wheel && site && this.system.simAt(site)) { this.wheeledIn = 0; this.actions.enterSite(site); }
      } else this.wheeledIn = 0;
    }, { passive: false });
    this.canvas.addEventListener('pointerdown', (e) => { this.drag = { x: e.clientX, y: e.clientY, moved: false }; this.canvas.setPointerCapture(e.pointerId); });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      if (!this.drag.moved && Math.hypot(dx, dy) < 4) return;
      this.drag.moved = true;
      this.view = { ...this.view, cx: this.view.cx - dx * this.view.kmPerPx, cz: this.view.cz - dy * this.view.kmPerPx };
      this.drag.x = e.clientX; this.drag.y = e.clientY;
    });
    let released = false, inspected: string | undefined;
    this.canvas.addEventListener('pointercancel', () => { this.drag = undefined; released = false; });
    this.canvas.addEventListener('pointerup', (e) => {
      const d = this.drag;
      this.drag = undefined;
      released = !!d && !d.moved;
      if (released && e.button === 2) {
        const site = this.siteAt(e.clientX, e.clientY);
        if (site) this.send(site);
      }
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener('click', (e) => {
      if (!released) { inspected = undefined; return; }
      // The first click recentres the site immediately. A second hit test at
      // the original pointer position would now point at somewhere else.
      if (e.detail === 2 && inspected) {
        this.actions.viewSite(inspected);
        inspected = undefined;
        return;
      }
      inspected = this.siteAt(e.clientX, e.clientY);
      if (inspected) this.frame([inspected]);
    });
  }

  // ------------------------------------------------------------------ showing

  /**
   * Bring the map up over the battle, or clear it. `at`: the place to open on, at the map's closest scale (the wheel
   * has carried on out of that place's plot); without it the map opens as it was last left, or on the whole system.
   */
  show(on: boolean, at?: string): void {
    if (on && at) {
      const p = siteOnMap(at, this.system.config.year);
      this.view = { cx: p.x, cz: p.z, kmPerPx: MAP_SCALE.min };
    }
    if (on === this.open) return;
    this.open = on;
    this.wheeledIn = 0;
    if (on) {
      this.root.style.display = '';
      this.root.style.pointerEvents = '';
      this.panelAt = -1;
      this.panelShape = '';
      this.logShown = -1;
      if (!at && this.view.kmPerPx === MAP_SCALE.max) this.frame('all');
    } else this.root.style.pointerEvents = 'none';
    // Drawn while it is open and while it is clearing: it comes up and goes over MAP_FADE_SECONDS.
    cancelAnimationFrame(this.raf);
    this.fadeAt = performance.now();
    const draw = (): void => {
      const now = performance.now(), step = (now - this.fadeAt) / 1000 / MAP_FADE_SECONDS;
      this.fadeAt = now;
      this.fade = this.open ? Math.min(1, this.fade + step) : Math.max(0, this.fade - step);
      this.root.style.opacity = String(this.fade);
      if (!this.open && this.fade <= 0) { this.root.style.display = 'none'; return; }
      this.draw();
      this.raf = requestAnimationFrame(draw);
    };
    this.raf = requestAnimationFrame(draw);
  }

  dispose(): void { cancelAnimationFrame(this.raf); this.root.remove(); this.open = false; }

  /** Put some places in the picture: all of them, or those named. */
  frame(ids: string[] | 'all'): void {
    const year = this.system.config.year, r = this.canvas.getBoundingClientRect();
    const sites = ids === 'all' ? SOL_SITES.map((s) => s.id) : ids;
    const points = sites.map((id) => siteOnMap(id, year));
    if (ids === 'all') points.push({ x: 0, z: 0 });
    this.view = fitTo(points, r.width || 900, r.height || 600, ids === 'all' ? 0.12 : 0.3, sites.length === 1 ? 2_000_000 : 400_000);
  }

  // ------------------------------------------------------------------ orders

  /** Our fleets that are at a place and can be sent somewhere. */
  private sendable(): SystemFleet[] {
    return [...this.system.fleets.values()].filter((f) => f.spec.playerControlled && f.where.state === 'present' && this.system.canMove(f));
  }

  select(fleetId: string | undefined): void { this.selected = fleetId; this.panelAt = -1; }

  /** Send the chosen fleet to a place. */
  send(site: string): void {
    const fleet = this.selected ? this.system.fleets.get(this.selected) : undefined;
    if (!fleet) { this.actions.toast('CHOOSE ONE OF YOUR FLEETS IN THE LIST FIRST'); return; }
    if (fleet.where.state !== 'present') { this.actions.toast(`${fleet.spec.name.toUpperCase()} IS NOT AT A PLACE TO BE ORDERED FROM`); return; }
    if (fleet.where.site === site) { this.actions.toast(`${fleet.spec.name.toUpperCase()} IS ALREADY THERE`); return; }
    if (!this.system.orderJump(fleet.spec.id, site)) { this.actions.toast(`${fleet.spec.name.toUpperCase()} CANNOT GO THERE`); return; }
    this.panelAt = -1;
  }

  private siteAt(clientX: number, clientY: number): string | undefined {
    const r = this.canvas.getBoundingClientRect(), x = clientX - r.left, y = clientY - r.top;
    return this.labels.find(b => x >= b.x && x <= b.x+b.w && y >= b.y && y <= b.y+b.h)?.id
      ?? this.siteNear(clientX, clientY, 18);
  }

  /** Where a place is on the screen now (client pixels), for a pointer to be put on it. */
  screenOf(site: string): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect(), p = toScreen(this.view, siteOnMap(site, this.system.config.year), r.width, r.height);
    return { x: r.left + p.x, y: r.top + p.y };
  }

  /** The place nearest a point of the screen, within some pixels of it. */
  private siteNear(clientX: number, clientY: number, reach: number): string | undefined {
    const r = this.canvas.getBoundingClientRect(), year = this.system.config.year;
    let best: string | undefined, bestD = reach;
    for (const site of SOL_SITES) {
      const p = toScreen(this.view, siteOnMap(site.id, year), r.width, r.height);
      const d = Math.hypot(p.x - (clientX - r.left), p.y - (clientY - r.top));
      if (d < bestD) { best = site.id; bestD = d; }
    }
    return best;
  }

  // ------------------------------------------------------------------ the panel of places

  private status(fleet: SystemFleet): string {
    const w = fleet.where, n = this.system.shipsOf(fleet).length;
    const ships = `${n} ship${n === 1 ? '' : 's'}`;
    if (w.state === 'present' && w.leaveAt !== undefined) return `${ships} · leaving for ${getSite(w.to!).name} in ${Math.max(0, w.leaveAt - this.system.time).toFixed(0)} s`;
    if (w.state === 'crossing') return `${ships} · crossing to ${getSite(w.to).name}, ${Math.max(0, w.arriveAt - this.system.time).toFixed(0)} s`;
    if (w.state === 'lost') return 'lost';
    return ships;
  }

  /** Everything the panel's structure depends on, as one string. */
  private shape(): string {
    const sys = this.system, enemy = sys.config.perspectiveSide === 'A' ? 'B' : 'A';
    const fleets = [...sys.fleets.values()].map((f) => { const w = f.where; return `${f.spec.id}:${w.state}:${w.state === 'present' ? `${w.site}:${w.leaveAt !== undefined}` : w.state === 'crossing' ? w.to : ''}`; });
    const sites = SOL_SITES.map((s) => `${s.id}:${sys.holds(sys.config.perspectiveSide, s.id)}:${sys.holds(enemy, s.id)}:${!!sys.simAt(s.id)}`);
    return [this.selected ?? '', this.actions.currentSite() ?? '', sys.result?.winner ?? '', this.resultDismissed, ...fleets, ...sites].join('|');
  }

  private renderPanel(): void {
    const sys = this.system, year = sys.config.year, here = this.actions.currentSite();
    const t = sys.time;
    this.clock.textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')} · ${formatDistance(this.view.kmPerPx * 100)} to 100 px`;
    const shape = this.shape();
    if (shape === this.panelShape) {
      for (const [id, span] of this.statusOf) { const f = sys.fleets.get(id); if (f) span.textContent = this.status(f); }
      this.renderGoal();
      this.renderLog();
      return;
    }
    this.panelShape = shape;
    this.statusOf.clear();
    const chosen = this.selected ? sys.fleets.get(this.selected) : undefined;
    const from = chosen?.where.state === 'present' ? chosen.where.site : undefined;
    const row = (fleet: SystemFleet): HTMLElement => {
      const ours = !!fleet.spec.playerControlled, w = fleet.where;
      const leaving = w.state === 'present' && w.leaveAt !== undefined;
      const status = el('span', { class: 'dim' }, this.status(fleet));
      this.statusOf.set(fleet.spec.id, status);
      return el('div', { class: `system-fleet ${ours ? 'ours' : fleet.spec.side === sys.config.perspectiveSide ? 'ours' : 'theirs'} ${this.selected === fleet.spec.id ? 'chosen' : ''}`, 'data-fleet': fleet.spec.id,
        onclick: ours ? () => this.select(this.selected === fleet.spec.id ? undefined : fleet.spec.id) : undefined }, [
        el('b', {}, fleet.spec.name), status,
        ours && leaving ? el('button', { class: 'btn small', 'data-action': `system-hold-${fleet.spec.id}`, onclick: (e: Event) => { e.stopPropagation(); sys.cancelJump(fleet.spec.id); this.panelAt = -1; } }, 'Hold') : null,
      ]);
    };
    // From the way in to the place the battle is for.
    const order = ['charon', 'saturn', 'jupiter', 'mars', 'luna', 'earth'];
    const sites = [...SOL_SITES].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    const blocks = sites.map((site) => {
      const fleets = sys.fleetsAt(site.id), ours = sys.holds(sys.config.perspectiveSide, site.id), theirs = sys.holds(sys.config.perspectiveSide === 'A' ? 'B' : 'A', site.id);
      const state = ours && theirs ? 'FIGHTING' : theirs ? 'ENEMY HELD' : ours ? 'HELD' : 'EMPTY';
      const canSend = !!from && from !== site.id && !!chosen && sys.canMove(chosen);
      const seconds = canSend ? hopSeconds(siteDistanceKm(from!, site.id, year), chosen!.spec.faction === 'reaper') : 0;
      return el('div', { class: `system-site ${state === 'FIGHTING' ? 'fighting' : ''} ${here === site.id ? 'here' : ''}`, 'data-site': site.id }, [
        el('div', { class: 'system-site-head' }, [
          el('b', {}, site.name.toUpperCase()), el('span', { class: `tag ${state === 'FIGHTING' ? 'hot' : state === 'ENEMY HELD' ? 'theirs' : ''}` }, state),
          site.id === sys.config.objectiveSite ? el('span', { class: 'tag' }, 'OBJECTIVE') : null,
          here === site.id ? el('span', { class: 'tag' }, 'YOU ARE HERE') : null,
        ]),
        el('div', { class: 'dim system-site-note' }, `${site.note}${from && from !== site.id ? ` ${formatDistance(siteDistanceKm(from, site.id, year))} from ${getSite(from).name}.` : ''}`),
        el('div', { class: 'row' }, [
          el('button', { class: 'btn small', 'data-action': `system-look-${site.id}`, onclick: () => this.frame([site.id]) }, 'Show on map'),
          el('button', { class: 'btn small', 'data-action': `system-view-${site.id}`, disabled: !sys.simAt(site.id) || here === site.id, onclick: () => this.actions.viewSite(site.id) }, 'Go to battle'),
          el('button', { class: 'btn small primary', 'data-action': `system-send-${site.id}`, disabled: !canSend, onclick: () => this.send(site.id) }, canSend ? `Send ${chosen!.spec.name} (${seconds.toFixed(0)} s)` : 'Send chosen fleet'),
        ]),
        ...fleets.map(row),
      ]);
    });
    const crossing = [...sys.fleets.values()].filter((f) => f.where.state === 'crossing');
    const result = sys.result;
    this.goalBox = sys.config.goal && !result ? el('div', { class: 'system-goal', 'data-system': 'goal' }, [el('b', {}), el('div', { class: 'system-goal-bar' }, [el('i', {})]), el('span', { class: 'dim' })]) : undefined;
    this.renderGoal();
    this.renderResult();
    const parts: (Node | undefined | null)[] = [
      result ? el('div', { class: `system-result ${result.winner === sys.config.perspectiveSide ? 'won' : 'lost'}`, 'data-system': 'result-note' }, [
        el('b', {}, this.heading()), el('div', {}, `${result.reason} After ${Math.round(result.time)} s.`),
        el('div', { class: 'row' }, [
          el('button', { class: 'btn small', 'data-action': 'system-result-show', onclick: () => { this.resultDismissed = false; this.panelAt = -1; } }, 'Losses'),
          el('button', { class: 'btn small primary', 'data-action': 'system-menu-note', onclick: () => this.actions.menu() }, 'Main menu')])]) : el('div', { class: 'dim system-map-intro' },
        chosen ? `Chosen: ${chosen.spec.name}. Pick where to send it, or click it again to let it go.` : 'Click one of your fleets to choose it, then send it to a place.'),
      this.goalBox,
      ...blocks,
      crossing.length ? el('div', { class: 'system-site' }, [el('div', { class: 'system-site-head' }, [el('b', {}, 'CROSSING')]), ...crossing.map(row)]) : null,
    ];
    this.panel.replaceChildren(...parts.filter((n): n is Node => !!n));
    this.renderLog();
  }

  private goalBox?: HTMLElement;
  private resultBox?: HTMLElement;
  /** Whether the player has put the result away to look at the map. */
  private resultDismissed = false;

  private heading(): string {
    const sys = this.system, result = sys.result;
    if (!result) return '';
    if (result.winner === 'draw') return 'NOTHING LEFT';
    const won = result.winner === sys.config.perspectiveSide;
    return won ? sys.config.outcome?.won ?? 'SOL HELD' : sys.config.outcome?.lost ?? 'SOL LOST';
  }

  /** The ship the battle turns on: where it is, and how far its work at the place has got. */
  private renderGoal(): void {
    const sys = this.system, goal = sys.config.goal, box = this.goalBox;
    if (!goal || !box) return;
    const at = sys.goalShipAt(), name = SHIP_CLASSES[goal.classId]?.shortName ?? SHIP_CLASSES[goal.classId]?.name ?? goal.classId, done = Math.min(1, sys.goalSeconds / goal.seconds);
    const where = at === 'awaited' ? 'not yet in the system' : at === 'crossing' ? 'crossing' : at === 'lost' ? 'lost' : `at ${getSite(at).name}`;
    (box.children[0] as HTMLElement).textContent = `${name.toUpperCase()}: ${where}`;
    ((box.children[1] as HTMLElement).firstElementChild as HTMLElement).style.width = `${(done * 100).toFixed(1)}%`;
    (box.children[2] as HTMLElement).textContent = at === goal.site ? `${goal.doing}: ${Math.floor(sys.goalSeconds)} of ${goal.seconds} s`
      : `Bring it to ${getSite(goal.site).name} and keep it alive there for ${goal.seconds} s${sys.goalSeconds >= 1 ? ` (${Math.floor(sys.goalSeconds)} s done)` : ''}.`;
  }

  /** The end, over the map: what happened, and what each side lost, by class and by place. */
  private renderResult(): void {
    const sys = this.system, result = sys.result;
    if (!result || this.resultDismissed) { this.resultBox?.remove(); this.resultBox = undefined; return; }
    if (this.resultBox) return;
    const mine = sys.config.perspectiveSide, theirs: Side = mine === 'A' ? 'B' : 'A';
    const column = (side: Side, title: string): HTMLElement => {
      const l = sys.losses(side);
      const classes = Object.entries(l.byClass).sort((a, b) => (SHIP_CLASSES[b[0]]?.pointValue ?? 0) - (SHIP_CLASSES[a[0]]?.pointValue ?? 0));
      const places = Object.entries(l.byPlace).sort((a, b) => b[1] - a[1]);
      return el('div', { class: `system-losses ${side === mine ? 'ours' : 'theirs'}`, 'data-losses': side === mine ? 'ours' : 'theirs' }, [
        el('h4', {}, title),
        el('div', { class: 'system-losses-total' }, [el('b', { 'data-lost': 'ships' }, String(l.ships)), ` warships lost · ${l.left} left`, l.craft ? ` · ${l.craft} small craft lost` : '']),
        el('div', { class: 'system-losses-head' }, 'BY CLASS'),
        ...(classes.length ? classes.map(([id, n]) => el('div', { class: 'system-losses-row' }, [el('span', {}, SHIP_CLASSES[id]?.shortName ?? SHIP_CLASSES[id]?.name ?? id), el('b', {}, String(n))])) : [el('div', { class: 'dim' }, 'None.')]),
        el('div', { class: 'system-losses-head' }, 'BY PLACE'),
        ...(places.length ? places.map(([id, n]) => el('div', { class: 'system-losses-row' }, [el('span', {}, getSite(id).name), el('b', {}, String(n))])) : [el('div', { class: 'dim' }, 'None.')]),
      ]);
    };
    const t = result.time;
    this.resultBox = el('div', { class: `system-result-screen ${result.winner === mine ? 'won' : 'lost'}`, 'data-system': 'result' }, [
      el('div', { class: 'system-result-card' }, [
        el('div', { class: 'dim' }, sys.config.name),
        el('h2', {}, this.heading()),
        el('p', {}, `${result.reason} After ${Math.floor(t / 60)} min ${String(Math.floor(t % 60)).padStart(2, '0')} s.`),
        el('div', { class: 'system-losses-pair' }, [column(mine, 'YOUR FLEETS'), column(theirs, 'THE ENEMY')]),
        el('div', { class: 'row' }, [
          el('button', { class: 'btn small', 'data-action': 'system-result-map', onclick: () => { this.resultDismissed = true; this.panelAt = -1; } }, 'Look at the map'),
          el('button', { class: 'btn small primary', 'data-action': 'system-menu', onclick: () => this.actions.menu() }, 'Main menu'),
        ]),
      ]),
    ]);
    this.root.appendChild(this.resultBox);
  }

  private logShown = -1;
  private renderLog(): void {
    const sys = this.system;
    if (sys.log.length === this.logShown) return;
    this.logShown = sys.log.length;
    this.logBox.replaceChildren(...sys.log.slice(-5).map((l) => el('div', { class: l.side === sys.config.perspectiveSide ? 'ours' : 'theirs' }, `${Math.floor(l.t / 60)}:${String(Math.floor(l.t % 60)).padStart(2, '0')}  ${l.text}`)));
  }

  // ------------------------------------------------------------------ the map

  private draw(): void {
    // The panel twice a second, or at once after a choice or an order: it is built of elements, not painted.
    if (this.panelAt < 0 || performance.now() - this.panelAt > 500) { this.renderPanel(); this.panelAt = performance.now(); }
    const c = this.canvas, r = c.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!r.width || !r.height) return;
    if (c.width !== Math.round(r.width * dpr) || c.height !== Math.round(r.height * dpr)) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const W = r.width, H = r.height, view = this.view, sys = this.system, year = sys.config.year;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (this.sky === undefined) this.sky = stars(ctx);
    if (this.sky) { ctx.fillStyle = this.sky; ctx.fillRect(0, 0, W, H); }
    const at = (p: Flat) => toScreen(view, p, W, H);
    ctx.lineWidth = 1;
    const font = Math.max(11, Math.min(15, Math.round(W / 95)));
    ctx.font = font + 'px ui-monospace, Menlo, Consolas, monospace';
    const sun = at({x:0,z:0});
    const notes: {name:string;x:number;y:number;colour:string}[] = [];
    this.labels.length = 0;
    const occupied: Box[] = SOL_SITES.map(site => {
      const p = at(siteOnMap(site.id, year));
      return {x:p.x-11,y:p.y-11,w:22,h:22};
    });
    const available = (x:number, y:number, w:number, h:number) => x >= 5 && x+w <= W-5 && y >= 35 && y+h <= H-32
      && !occupied.some(b => x < b.x+b.w+3 && x+w+3 > b.x && y < b.y+b.h+3 && y+h+3 > b.y);
    ctx.textBaseline = 'middle';
    // Orbits, each about the body it goes round, and the bodies at their true sizes (never under a dot).
    for (const b of SOL_BODIES) {
      const p = at(bodyPosition(b.id, year));
      if (b.orbits) {
        const centre = at(bodyPosition(b.orbits, year)), radius = b.orbitKm / view.kmPerPx;
        if (radius > 6 && radius < 60_000) { ctx.strokeStyle = 'rgba(120,150,190,0.22)'; ctx.beginPath(); ctx.arc(centre.x, centre.y, radius, 0, Math.PI * 2); ctx.stroke(); }
      }
      const size = Math.max(b.id === 'sun' ? 4 : 2.2, b.radiusKm / view.kmPerPx);
      if (p.x < -size || p.y < -size || p.x > W + size || p.y > H + size) continue;
      const star = b.id === 'sun';
      if (size > 3 || star) {
        const r = size + Math.min(star ? 75 : 28, size * (star ? 10 : .4));
        const glow = ctx.createRadialGradient(p.x,p.y,size,p.x,p.y,r);
        glow.addColorStop(0,b.colour+'65'); glow.addColorStop(1,b.colour+'00');
        ctx.fillStyle = glow; ctx.fillRect(p.x-r,p.y-r,2*r,2*r);
        const angle = Math.atan2(sun.y-p.y,sun.x-p.x);
        const offset = star ? 0 : .72 * size;
        const shade = ctx.createRadialGradient(p.x+offset*Math.cos(angle),p.y+offset*Math.sin(angle),0,
          p.x,p.y,size);
        shade.addColorStop(0,star ? '#fffbed' : b.colour);
        shade.addColorStop(.62,star ? '#ffe7a4' : b.colour);
        shade.addColorStop(.85,star ? '#ffd885' : '#182942');
        shade.addColorStop(1,star ? '#ffac48' : '#070e1b');
        ctx.fillStyle = shade;
      } else ctx.fillStyle = b.colour;
      ctx.beginPath(); ctx.arc(p.x, p.y, size, 0, Math.PI * 2); ctx.fill();
      if (size > 3 && !star) { ctx.strokeStyle=b.colour+'7f';ctx.stroke(); }
      // A body that is not a place is named once its orbit is big enough on the screen to tell it from its neighbours.
      const isSite = SOL_SITES.some((s) => s.body === b.id);
      // Keep fleet readouts off the Sun and other small bodies, but allow
      // labels over a planet whose disc fills the viewport at close zoom.
      if (!isSite && size < W/6) occupied.push({x:p.x-size,y:p.y-size,w:2*size,h:2*size});
      if (!isSite && (b.id === 'sun' || b.orbitKm / view.kmPerPx > 40)) notes.push({name:b.name, x:p.x+size+6, y:p.y, colour:'#9eafc5'});
    }
    // Crossings: a line from where the fleet left to where it is going, and the fleet as far along it as it has got.
    for (const f of sys.fleets.values()) {
      const w = f.where;
      if (w.state !== 'crossing') continue;
      const a = at(siteOnMap(w.from, year)), b = at(siteOnMap(w.to, year));
      const k = Math.min(1, Math.max(0, (sys.time - w.departedAt) / Math.max(0.001, w.arriveAt - w.departedAt)));
      const colour = f.spec.side === sys.config.perspectiveSide ? SIDE.ours : SIDE.theirs;
      ctx.strokeStyle = colour; ctx.globalAlpha = 0.5; ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1;
      const x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k;
      ctx.fillStyle = colour; ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + 5, y + 4); ctx.lineTo(x - 5, y + 4); ctx.closePath(); ctx.fill();
      notes.unshift({name:`${f.spec.name} ${Math.max(0, w.arriveAt - sys.time).toFixed(0)} s`, x:x+9, y, colour});
    }
    // The places: a ring, a name, and what each side has there. Names step around other sites.
    const here = this.actions.currentSite();
    for (const site of SOL_SITES) {
      const p = at(siteOnMap(site.id, year));
      if (p.x < -40 || p.y < -40 || p.x > W + 40 || p.y > H + 40) continue;
      const sim = sys.simAt(site.id);
      let mine = 0, other = 0;
      if (sim) for (const s of sim.ships) if (s.alive && !s.escaped && s.role !== 'fighter') {
        if (s.side === sys.config.perspectiveSide) mine++; else other++;
      }
      const ours = mine > 0, theirs = other > 0;
      ctx.strokeStyle = ours && theirs ? '#ffd24a' : theirs ? SIDE.theirs : ours ? SIDE.ours : 'rgba(170,185,205,0.7)';
      ctx.lineWidth = site.id === here ? 2.5 : 1.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, 9, 0, Math.PI * 2); ctx.stroke();
      if (ours && theirs) { ctx.globalAlpha = 0.35 + 0.35 * Math.abs(Math.sin(performance.now() / 300)); ctx.beginPath(); ctx.arc(p.x, p.y, 14, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1; }
      ctx.lineWidth = 1;
      // A fleet spinning up: a ring closing on the place.
      for (const f of sys.fleetsAt(site.id)) {
        const w = f.where;
        if (w.state !== 'present' || w.leaveAt === undefined) continue;
        const left = Math.max(0, w.leaveAt - sys.time) / 8;
        ctx.strokeStyle = f.spec.side === sys.config.perspectiveSide ? SIDE.ours : SIDE.theirs;
        ctx.beginPath(); ctx.arc(p.x, p.y, 12 + 14 * left, 0, Math.PI * 2); ctx.stroke();
      }
      // Reserve the whole readout, including both force counts and dive prompt.
      const hint = view.kmPerPx < MAP_SCALE.min * 8 && sim ? 'WHEEL IN · ENTER BATTLE' : '';
      const name = site.name.toUpperCase(), counts = [mine,other].filter(Boolean).map(n => '■ '+n).join('  ');
      const w = Math.ceil(Math.max(...[name,counts,hint].map(t => ctx.measureText(t).width))) + 14;
      const line = font+3, h = line * (1 + Number(!!counts) + Number(!!hint)) + 7;
      for (let i = 0; i < 24; i++) {
        const step = Math.floor(i/2);
        const x = Math.round(i%2 ? p.x-18-w : p.x+18);
        const y = Math.round(Math.max(35, Math.min(H-33-h, p.y - h/2 + Math.ceil(step/2)*(step%2 ? 1 : -1)*(h+6))));
        if (!available(x,y,w,h)) continue;
        const box = { id:site.id,x,y,w,h };
        occupied.push(box); this.labels.push(box);
        ctx.strokeStyle = '#91b8d580';ctx.beginPath();ctx.moveTo(p.x+(i%2 ? -9 : 9),p.y);
        ctx.lineTo(i%2 ? x+w : x,y+h/2);ctx.stroke();
        ctx.fillStyle = site.id === here ? '#102b46f0' : '#081626ee'; ctx.fillRect(x,y,w,h);
        ctx.fillStyle = '#e4f2ff';ctx.fillText(name,x+7,y+4+line*.5);
        let tx=x+7;
        if (mine) { ctx.fillStyle=SIDE.ours;ctx.fillText('■ '+mine,tx,y+4+line*1.5);tx+=ctx.measureText('■ '+mine+'  ').width; }
        if (other) { ctx.fillStyle=SIDE.theirs;ctx.fillText('■ '+other,tx,y+4+line*1.5); }
        if (hint) { ctx.fillStyle='#a4c8ea';ctx.fillText(hint,x+7,y+h-3-line*.5); }
        break;
      }
    }
    // Active sites first, moving fleets next, then incidental bodies if room remains.
    for (const note of notes) {
      const w=ctx.measureText(note.name).width, h=font+4;
      for (const x of [note.x,note.x-w-18]) {
        const y=note.y-h/2;
        if (!available(x,y,w,h)) continue;
        occupied.push({x,y,w,h});
        ctx.fillStyle=note.colour;ctx.fillText(note.name,x,note.y);break;
      }
    }
    // The scale, as a bar of a round length.
    const bar = scaleBar(view.kmPerPx, W);
    ctx.strokeStyle = '#c8d6e6'; ctx.fillStyle = '#c8d6e6';
    ctx.beginPath(); ctx.moveTo(16, H - 18); ctx.lineTo(16 + bar.px, H - 18); ctx.moveTo(16, H - 23); ctx.lineTo(16, H - 13); ctx.moveTo(16 + bar.px, H - 23); ctx.lineTo(16 + bar.px, H - 13); ctx.stroke();
    ctx.fillText(formatDistance(bar.km), 22 + bar.px, H - 18);
  }
}
