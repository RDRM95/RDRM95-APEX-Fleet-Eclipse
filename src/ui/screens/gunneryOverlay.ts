import { TrackHistory, inspectTrack, trackPoint } from '@/rendering/sight';
import type { BattleLike } from '@/simulation/battleLike';
import type { BattleEvent } from '@/simulation/types';
import { primaryGunneryMount } from '@/rendering/gunnery';
import { BATTLESPACE_SCALE } from '@/simulation/constants';
import type { BattleView } from '@/rendering/battleView';


const metres = (km:number)=>km >= 1 ? km.toFixed(km<10?1:0)+' KM' : Math.round(km*1000)+' M';
const pct = (a:number,b:number)=>b>0?Math.max(0,Math.min(100,Math.round(100*a/b))):0;
const tidy = (s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

/**
 * HUD-only renderer. Every marker is projected from a real simulated ship position;
 * this class never generates weapon shots, impacts or fake combat information.
 */
export class TargetTelemetry {
  readonly root:HTMLDivElement;
  private marker:HTMLDivElement;
  private readonly zoomButton: HTMLButtonElement;
  private opticalView?: BattleView;
  private panel:HTMLDivElement;
  private lastPanel='';
  private lastReadout='';
  private readout:HTMLDivElement;
  alignedTrack?: string;
  charged=false;
  private readonly line:HTMLDivElement;
  private readonly charge:HTMLElement;
  private signalLossUntilMs=0;
  private readonly warning:HTMLDivElement;


  enabled=false;
  constructor(private stage:HTMLElement, private readonly track = new TrackHistory()){
    const root=document.createElement('div');
    root.className='target-telemetry';
    root.hidden=true;
    root.innerHTML='<div class="target-scope"><span class="scope-top">MAIN BATTERY   /   OPTICAL FEED</span><div class="scope-center">+</div><span class="scope-bottom">AUTO   /   TRACK</span></div><button type="button" class="gunnery-zoom" aria-label="Toggle gunnery optical zoom">ZOOM ×2 · Z</button><div class="gunnery-line" role="status"></div><div class="gunnery-warning" aria-live="polite"></div><div class="charge-track"><i class="charge-fill"></i></div><div class="target-marker" aria-hidden="true"><span></span></div><div class="gunner-readout-panel"></div><div class="fire-readout"></div>';
    stage.append(root);
    this.root=root;
    this.line=root.querySelector('.gunnery-line') as HTMLDivElement;
    this.warning=root.querySelector('.gunnery-warning') as HTMLDivElement;
    this.charge=root.querySelector('.charge-fill') as HTMLElement;
    this.marker=root.querySelector('.target-marker') as HTMLDivElement;
    this.zoomButton=root.querySelector('.gunnery-zoom') as HTMLButtonElement;
    this.zoomButton.addEventListener('click',()=>this.opticalView?.rig.toggleGunneryZoom());
    this.panel=root.querySelector('.gunner-readout-panel') as HTMLDivElement;
    this.readout=root.querySelector('.fire-readout') as HTMLDivElement;
  }
  /** Keep the sight's captions clear of the interface's top bar: `top` is where the space under it begins (a CSS length). */
  clearOf(top: string): void {
    if (top === this.clearTop) return;
    this.clearTop = top;
    if (top) this.root.style.setProperty('--gunnery-top', top);
    else this.root.style.removeProperty('--gunnery-top');
  }
  private clearTop = '';

  show(on:boolean){
    if(on&&!this.enabled){
      this.signalLossUntilMs=0;
    }
    this.enabled=on;this.root.hidden=!on;
  }
  /** Called only for actual simulation events. No visual timers fire weapons. */
  notify(event: BattleEvent, id?: string) {
    if (event.type === 'ship_destroyed' && event.shipId === id) this.signalLossUntilMs=performance.now()+1150;
  }

  update(sim:BattleLike,view:BattleView,shipId:string|undefined){
    if(!this.enabled)return;
    this.track.focus(shipId);
    this.alignedTrack = undefined;
    this.charged = false;
    this.opticalView = view;
    this.zoomButton.textContent = view.rig.gunneryZoomed ? 'ZOOM ×1 · Z' : 'ZOOM ×2 · Z';
    const source=shipId?sim.shipById.get(shipId):undefined;
    const platformLost=!!shipId&&(!source||!source.alive||source.escaped);
    const lost=platformLost || performance.now()<this.signalLossUntilMs || view.gunnerySignalLost;
    this.root.classList.toggle('signal-lost',lost);
    if(lost){
      this.marker.hidden=true;
      this.warning.textContent='';
      this.line.textContent=platformLost?'SIGNAL LOST · STATION ENDED':'SIGNAL LOST · LINK INTERRUPTED';
      this.lastPanel=this.lastReadout='';
      this.panel.textContent='TELEMETRY LINK INTERRUPTED';
      this.readout.textContent='STANDBY';
      this.charge.style.width='0%';
      return;
    }
    if(!source||!source.alive||source.escaped){
      this.lastPanel=this.lastReadout='';
      this.panel.textContent='SELECT A LIVING VESSEL TO ACCESS ITS GUNNERY TELEMETRY';
      this.readout.textContent='NO ACTIVE WEAPON PLATFORM';
      this.marker.hidden=true;
      this.root.classList.remove('reaper-hud','cerberus-hud','firing','impact');
      this.line.textContent='AWAITING ACTIVE WEAPON PLATFORM';
      this.charge.style.width='0%';
      return;
    }
    this.root.classList.toggle('reaper-hud',source.faction==='reaper');
    this.root.classList.toggle('cerberus-hud',source.faction==='cerberus');
    const selected=source.targetId ? sim.shipById.get(source.targetId) : undefined;
    const target=selected?.alive && !selected.escaped && selected.side !== source.side ? selected : undefined;
    const primary=primaryGunneryMount(source);
    const cautions:string[]=[];
    if(source.hull/Math.max(1,source.maxHull)<.26)cautions.push('HULL CRITICAL');
    if(source.subsystems.engines<.24)cautions.push('PROPULSION CRITICAL');
    if(source.subsystems.weapons<.22)cautions.push('WEAPON SYSTEM DAMAGED');
    if(source.barriers/Math.max(1,source.maxBarriers)<.08)cautions.push('BARRIERS DOWN');
    this.warning.textContent=cautions.slice(0,2).join(' · ');
    const weaponLabel=primary?.def.name??'NO OFFENSIVE BATTERY';
    const cooldown=Math.max(0,primary?.cooldown??0);
    const charge=pct(Math.max(0,(primary?.def.cooldown??0)-cooldown),primary?.def.cooldown??0);
    const heat=pct(source.heat,source.heatCapacity);
    const state = target && primary ? inspectTrack(sim,source,target,primary) : undefined;
    const range = (state?.range ?? 0) / BATTLESPACE_SCALE;
    const inRange = state?.within;
    const report = target ? this.track.read(sim.time,target.id,true) : undefined;
    const impact = !!(report?.contact || state?.contact);
    this.root.classList.toggle('firing',!!report && !impact);
    this.root.classList.toggle('impact',impact);
    this.charge.style.width=charge+'%';
    if (state?.label === 'TRACK') this.alignedTrack = target?.id;
    this.charged = !!primary && cooldown <= 0 && !primary.beamRemaining &&
      (primary.ammo ?? 1)>0 && !(source.overheated && primary.def.heat>0);
    const line = report && (report.contact || !state?.contact) ? report.family+' · '+report.label :
      !primary ? 'NO MAIN BATTERY' : !state ? 'SCANNING' :
      state.label === 'TRACK' ? 'TRACK IN ARC' : state.label === 'RANGE' ? 'OUT OF RANGE' :
      state.label === 'ALIGN' ? 'OUTSIDE ARC' : /^\d/.test(state.label) ? 'RECHARGE  ·  '+state.label : state.label;
    if (this.line.textContent !== line) this.line.textContent=line;
    const panel='<strong>'+tidy(source.name)+'</strong><small>'+tidy(weaponLabel)+'</small><div>CHARGE <b>'+charge+'%</b> · HEAT <b>'+heat+'%</b></div><div>AMMUNITION <b>'+(primary?.ammo===undefined?'UNLIMITED':String(primary.ammo))+'</b> · KILLS <b>'+source.stats.kills+'</b></div>';
    const readout=target&&target.alive?
      '<div>TRACK <b>'+tidy(target.name)+'</b></div><div>RANGE <b>'+metres(range)+'</b> · '+(inRange?'WITHIN BATTERY RANGE':'OUTSIDE BATTERY RANGE')+'</div><div>TARGET BARRIERS <b>'+pct(target.barriers,target.maxBarriers)+'%</b> · HULL <b>'+pct(target.hull,target.maxHull)+'%</b></div>':
      '<div>NO DESIGNATION</div><div>AUTONOMOUS FIRE CONTROL SEARCHING</div>';
    if (panel !== this.lastPanel) { this.panel.innerHTML=panel; this.lastPanel=panel; }
    if (readout !== this.lastReadout) { this.readout.innerHTML=readout; this.lastReadout=readout; }
    if(!target||!target.alive){this.marker.hidden=true;return;}
    const w = this.root.clientWidth, h = this.root.clientHeight;
    const point = view.project(trackPoint(target,view.alpha),w,h);
    const visible = point && point.x>=20 && point.x<w-20 && point.y>=24 && point.y<h-24;
    this.marker.hidden = !visible;
    if (visible) {
      this.marker.style.left=point.x+'px';
      this.marker.style.top=point.y+'px';
      this.marker.style.color=impact ? '#ffdc96' : this.alignedTrack ? '#84eaff' : '#bdd0d8';
      this.marker.style.opacity=impact ? '1' : this.alignedTrack ? '.86' : '.58';
      const width = 38+Math.round((100-charge)*.16);
      this.marker.style.width=this.marker.style.height=width+'px';
    }
  }
}
