import './gunneryOverlay.css';
import { TrackHistory, inspectTrack, trackPoint } from '@/rendering/sight';
import type { BattleLike } from '@/simulation/battleLike';
import type { BattleEvent, ShipState } from '@/simulation/types';
import { primaryGunneryMount } from '@/rendering/gunnery';
import { displayScale } from '@/simulation/constants';
import { KM } from '@/rendering/geometry';
import type { BattleView } from '@/rendering/battleView';

const metres = (km:number) => km >= 1 ? km.toFixed(km < 10 ? 1 : 0)+' KM' : Math.round(km*1000)+' M';
const pct = (a:number,b:number) => b>0 ? Math.max(0,Math.min(100,Math.round(100*a/b))) : 0;

function caution(ship: ShipState) {
  const alerts = [];
  if (ship.hull / Math.max(1,ship.maxHull) < .26) alerts.push('Hull critical');
  if (ship.subsystems.engines < .24) alerts.push('Propulsion critical');
  if (ship.subsystems.weapons < .22) alerts.push('Battery damaged');
  if (ship.maxBarriers > 0 && ship.barriers / ship.maxBarriers < .08) alerts.push('Barriers down');
  return alerts.slice(0,2).join('  /  ');
}

// Both halves use the same projected centre. The lower pair of arcs fill from
// the outside inward as the simulated battery recharges.
const dial = [-1,1].map(side => `
  <g transform="scale(${side} 1)">
    <path class="opt-hair" d="M14 -109 A110 110 0 0 1 109 -14 M109 14 A110 110 0 0 1 14 109 M121 0 H197 M22 0 H46"/>
    <path class="opt-engraving" d="M22 -101 A103 103 0 0 1 101 -22 M101 22 A103 103 0 0 1 22 101"/>
    <path class="opt-base" d="M33 -104 A109 109 0 0 1 77 -77 M78 77 A110 110 0 0 1 33 105"/>
    <path class="opt-power" pathLength="100" stroke-dasharray="100" d="M78 77 A110 110 0 0 1 33 105"/>
    <path d="M107 -6 V6 M114 -3 V3 M144 -3 V3 M166 -3 V3 M188 -4 V4 M70 -70 l7 -7"/>
    <path class="opt-bead" d="M96 0 L102 -3 V3 Z M10 0 L17 -2 V2 Z"/>
  </g>`).join('');

const lens = `
  <div class="opt-top">
    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 7V3H7 M13 3h5v4 M2 13v4h5 M13 17h5v-4"/><circle cx="10" cy="10" r="3"/></svg>
    <span>Main battery</span>
    <button type="button" class="gunnery-zoom" aria-label="Toggle gunnery optical zoom" aria-keyshortcuts="Z" aria-pressed="false">
      <span>Zoom</span><b>1×</b><b>2×</b><kbd>Z</kbd>
    </button>
  </div>
  <div class="gunnery-warning" data-field="warning" aria-live="polite"></div>
  <div class="opt-glass" aria-hidden="true">
    <svg viewBox="-210 -128 420 256" class="opt-dial">
      ${dial}
      <path d="M0 -118v14 M-3 -114h6 M0 104v14 M-3 114h6 M0 10v8 M0 -18v8"/>
      <circle class="opt-bead" r="1.4"/>
    </svg>
    <div class="target-marker" hidden>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 15V5L5 0H15M85 0H95L100 5V15M100 85V95L95 100H85M15 100H5L0 95V85"/></svg>
    </div>
  </div>
  <div class="opt-deck">
    <section class="gunner-readout-panel opt-card">
      <header>Platform <b data-field="kills"></b></header>
      <strong data-field="source"></strong>
      <p data-field="weapon"></p>
      <footer><span>Heat <b data-field="heat"></b></span><span>Ammo <b data-field="ammo"></b></span></footer>
    </section>
    <section class="opt-cycle">
      <div class="gunnery-line" data-field="status"></div>
      <div class="charge-track"><i class="charge-fill"></i></div>
      <div class="opt-load">Charge <b data-field="charge"></b></div>
    </section>
    <section class="fire-readout opt-card">
      <header>Track <b data-field="range"></b></header>
      <strong data-field="target"></strong>
      <p data-field="reach"></p>
      <footer><span>Barriers <b data-field="field"></b></span><span>Hull <b data-field="hull"></b></span></footer>
    </section>
  </div>
  <div class="opt-disconnect"><span>Optical feed</span><strong data-field="link" role="status"></strong><p data-field="hint"></p></div>`;

/** Optical overlay only. The simulation owns the target, charge, shot and contact. */
export class TargetTelemetry {
  readonly root:HTMLDivElement;
  private readonly marker:HTMLDivElement;
  private readonly zoomButton:HTMLButtonElement;
  private readonly fields:Record<string,HTMLElement> = {};
  private opticalView?: BattleView;
  private clearTop = '';
  private signalLossUntilMs = 0;
  private aperture = '';
  private pulse = '';
  private power = -1;
  alignedTrack?: string;
  charged = false;
  enabled = false;

  constructor(stage:HTMLElement, private readonly track = new TrackHistory()) {
    const root = document.createElement('div');
    root.className = 'target-telemetry battery-optics';
    root.hidden = true;
    root.innerHTML = lens;
    stage.append(root);
    this.root = root;
    for (const el of root.querySelectorAll<HTMLElement>('[data-field]')) this.fields[el.dataset.field!] = el;
    this.marker = root.querySelector('.target-marker')!;
    this.zoomButton = root.querySelector('.gunnery-zoom')!;
    this.zoomButton.addEventListener('click',()=>this.opticalView?.rig.toggleGunneryZoom());
  }

  private write(key:string, value:string) {
    const el = this.fields[key];
    if (el.textContent !== value) el.textContent = value;
  }

  /** The HUD reports its unobscured top edge at the user's UI scale. */
  clearOf(top:string) {
    if (top === this.clearTop) return;
    this.clearTop = top;
    if (top) this.root.style.setProperty('--gunnery-top',top);
    else this.root.style.removeProperty('--gunnery-top');
  }

  show(on:boolean) {
    if (on && !this.enabled) this.signalLossUntilMs = 0;
    this.enabled = on;
    this.root.hidden = !on;
  }

  notify(event:BattleEvent, id?:string) {
    if (event.type === 'ship_destroyed' && event.shipId === id) this.signalLossUntilMs = performance.now()+1150;
  }

  update(sim:BattleLike, view:BattleView, shipId:string|undefined) {
    if (!this.enabled) return;
    this.track.focus(shipId);
    this.alignedTrack = undefined;
    this.charged = false;
    this.opticalView = view;
    // Read the layout before changing any labels. Only a visible target needs projection.
    const source = shipId ? sim.shipById.get(shipId) : undefined;
    const selected = source?.targetId ? sim.shipById.get(source.targetId) : undefined;
    const target = selected?.alive && !selected.escaped && selected.side !== source?.side ? selected : undefined;
    const w = target ? this.root.clientWidth : 0, h = target ? this.root.clientHeight : 0;
    const ended = !!shipId && (!source || !source.alive || source.escaped);
    const lost = ended || performance.now() < this.signalLossUntilMs || !!view.gunnerySignalLost;
    const root = this.root;
    root.classList.toggle('signal-lost',lost);
    root.classList.toggle('opt-wait',!source && !lost);
    root.classList.toggle('reaper-hud',source?.faction==='reaper');
    root.classList.toggle('cerberus-hud',source?.faction==='cerberus');
    const zoom = String(view.rig.gunneryZoomed);
    if (this.zoomButton.getAttribute('aria-pressed') !== zoom) this.zoomButton.setAttribute('aria-pressed',zoom);
    if (this.zoomButton.disabled !== (lost || !source)) this.zoomButton.disabled = lost || !source;
    if (lost || !source) {
      if (!this.marker.hidden) this.marker.hidden = true;
      root.classList.remove('firing','impact','opt-ready','opt-lock');
      this.write('warning','');
      this.write('link',lost ? 'Signal lost' : 'No active platform');
      this.write('hint',ended ? 'Station ended' : lost ? 'Link interrupted' : 'Select a living vessel with a main battery');
      return;
    }
    this.write('link','');
    const primary = primaryGunneryMount(source);
    const state = target && primary ? inspectTrack(sim,source,target,primary) : undefined;
    const report = target ? this.track.read(sim.time,target.id,true) : undefined;
    const impact = !!(report?.contact || state?.contact);
    const active = !!(report || state?.label==='FIRING');
    if (state?.label === 'TRACK') this.alignedTrack = target?.id;
    this.charged = !!primary && primary.cooldown <= 0 && !primary.beamRemaining &&
      (primary.ammo ?? 1)>0 && !(source.overheated && primary.def.heat>0);
    root.classList.toggle('firing',active && !impact);
    root.classList.toggle('impact',impact);
    root.classList.toggle('opt-ready',this.charged);
    root.classList.toggle('opt-lock',!!this.alignedTrack);

    // Follow the optical lens through its actual transition. The release pulse
    // runs on battle time, so pausing or changing playback speed keeps it in sync.
    const focal = view.rig.camera.projectionMatrix.elements[5];
    const aperture = (1 + .14 * Math.min(1,Math.max(0, focal*Math.tan(25*Math.PI/180)-1))).toFixed(3);
    if (this.aperture !== aperture) root.style.setProperty('--opt-scale',this.aperture=aperture);
    const pulse = report && !view.settings.reducedFlash ? Math.max(0,1-(sim.time-report.at)*2.9).toFixed(2) : '0';
    if (pulse !== this.pulse) root.style.setProperty('--opt-pulse',this.pulse=pulse);
    const capacity = primary?.def.cooldown ?? 0;
    const charge = primary ? (capacity ? pct(capacity-primary.cooldown,capacity) : 100) : 0;
    if (charge !== this.power) {
      this.power = charge;
      root.style.setProperty('--opt-power',String(charge));
      this.write('charge',charge+'%');
    }
    const line = report && (report.contact || !state?.contact) ? report.family+' · '+report.label :
      !primary ? 'NO MAIN BATTERY' : !state ? 'SCANNING' :
      state.label === 'TRACK' ? 'TRACK IN ARC' : state.label === 'RANGE' ? 'OUT OF RANGE' :
      state.label === 'ALIGN' ? 'OUTSIDE ARC' : /^\d/.test(state.label) ? 'RECHARGE  ·  '+state.label : state.label;
    this.write('status',line);
    this.write('warning',caution(source));
    this.write('source',source.name);
    this.write('weapon',primary?.def.name ?? 'No main battery');
    this.write('heat',pct(source.heat,source.heatCapacity)+'%');
    this.write('ammo',!primary ? '—' : primary.ammo===undefined ? 'Unlimited' : String(primary.ammo));
    this.write('kills',source.stats.kills+(source.stats.kills === 1 ? ' kill' : ' kills'));
    this.write('target',target?.name ?? 'No designation');
    this.write('range',state ? metres(state.range/displayScale(source)) : '—');
    this.write('reach',!target ? 'Scanning for contacts' : !state ? 'No main battery' :
      state.within ? 'Within battery range' : 'Outside battery range');
    this.write('field',target ? pct(target.barriers,target.maxBarriers)+'%' : '—');
    this.write('hull',target ? pct(target.hull,target.maxHull)+'%' : '—');

    const point = target && view.project(trackPoint(target,view.alpha),w,h);
    const visible = point && point.x>=20 && point.x<w-20 && point.y>=24 && point.y<h-24;
    if (this.marker.hidden !== !visible) this.marker.hidden = !visible;
    if (visible) {
      const extent = target.lengthKm * KM * h * focal / (2 * Math.max(.01,point.depth));
      const size = Math.round(Math.min(Math.max(44,extent*.68),Math.min(w,h)*.23));
      const transform = 'translate3d('+point.x.toFixed(2)+'px,'+point.y.toFixed(2)+'px,0) translate(-50%,-50%)';
      if (this.marker.style.transform !== transform) this.marker.style.transform = transform;
      if (this.marker.style.width !== size+'px') this.marker.style.width = this.marker.style.height = size+'px';
    }
  }
}
