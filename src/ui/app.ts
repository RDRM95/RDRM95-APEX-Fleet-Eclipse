import { configureEclipse, eclipseEnabled } from '@/rendering/eclipse';
import { cycle, GRADES, LENSES, gradeOf, lensOf } from '@/rendering/optics';
import { renderWarFilms, type FilmPage } from '@/films/library';
import { renderApexWar } from './screens/apexWar';
import { renderArrival } from './screens/arrival';
import { APEX_CAMPAIGN } from '@/scenarios/apexCampaign';
import { SystemBattle, type SystemConfig } from '@/system/systemBattle';
import { SystemMap } from './systemMap';
import { SOL_SCENARIOS } from '@/system/solScenario';
import { SensorPlot } from './sensorPlot';
import { isReaperStream } from '@/data/weapons';
import { CONVERGENCE } from '@/scenarios/convergence';
import { isFixedDefence } from '@/simulation/defence';
import { OCULUS_PER_SHIP, OCULUS_DEFAULT, withOculus } from '@/scenarios/oculus';
import { audio, panOf, type SoundId } from '@/audio/engine';
import { BattleAcoustics } from '@/audio/battle';
import { Footfalls } from '@/audio/surface';
import { VancouverHorn } from '@/audio/vancouverHorn';
import { guardKind } from '@/simulation/homeGuard';
import { cityGun } from '@/simulation/vancouver';
import { KM } from '@/rendering/geometry';
import { deathSounds } from '@/rendering/deathSequence';
import { installShipReferenceInspector } from '@/references/ShipReferenceInspector';
import { DEFAULT_PREFERENCES, storage, type Preferences } from '@/core/storage';
import { applyLocalGpuProfile, shouldApplyLocalGpuProfile } from '@/core/hardwareProfile';
import { BattleView } from '@/rendering/battleView';
import type { CameraMode } from '@/rendering/cameras';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import type { BattleLike } from '@/simulation/battleLike';
import type { StreamMessage } from '../simulation/tickStream';
import { cycleSubject, SPEEDS } from './battleControls';
import { WorkerPacer } from './workerPacer';
import { RemoteBattle } from '@/simulation/remoteBattle';
import type { FromWorker } from '@/simulation/simWorkerCore';
import { BATTLESPACE_SCALE, displayScale } from '@/simulation/constants';
import type { BattleConfig, BattleEvent, BattleResult, FleetOrders, ShipOrder, ShipState } from '@/simulation/types';
import { PRESETS, getPreset } from '@/timelines/presets';
import { cloneRules, type RuleSet } from '@/timelines/rules';
import type { ComparisonReport } from '@/scenarios/comparison';
import { buildScenario } from '@/scenarios';
import { assignAreaTargets, isArea, meanLevel, rectBetween, type ScreenRect } from './areaOrders';
import { clear, el } from './dom';
import { armadaBenchmarkConfig, fourFleetBenchmarkConfig } from './screens/fleetSize';
import { GpuTimer } from './gpuTimer';
import { ARMADA_MEASURE_SECONDS, BENCHMARK_SCENES, BenchmarkRun, benchmarkJson, formatBenchmark, isSoftwareRenderer, summariseBenchmark, type BenchmarkReport, type BenchmarkScene, type FrameSample } from './benchmark';
import { applyUiScale, normaliseUiScale } from './tvDisplay';
import { helmDue, helmSent, steerHelm, takeHelm, type Helm } from './helm';
import { TacticalOverlay, type OrderMark } from './overlay';
import { createHud, type Hud } from './screens/hud';
import { renderGroundBuilder } from './screens/groundBuilder';
import { renderSol } from './screens/solDefence';
import { postKind } from './sol';
import { renderMenu } from './screens/menu';
import { renderBriefing } from './screens/briefing';
import { renderResults } from './screens/results';
import { renderComparison } from './screens/comparison';
import { renderCodex } from './screens/codex';
import { renderDatabase } from './screens/database';
import { renderCustom } from './screens/custom';
import { renderTimelines } from './screens/timelines';
import { renderSettings } from './screens/settings';
import { renderCampaign, renderCampaignSetup } from './screens/campaign';
import { renderPostWar } from './screens/postwar';
import { renderSaves } from './screens/saves';
import { createPostWar, type PostWarState } from '@/campaign/postwar';
import { applyEngagementResult, createCampaign, type CampaignOptions } from '@/campaign/engine';
import { normaliseCampaign } from '@/campaign/depth';
import type { CampaignState, PendingEngagement } from '@/campaign/state';
import { renderConvergence } from './screens/convergence';
import { renderAuHub } from './screens/auHub';
import { renderCivilization } from './screens/civilization';
import { applyCivilizationBattleResult, beginCivilizationBattle, cancelCivilizationBattle, createCivilization, normalizeCivilizationState } from '@/civilization/engine';
import type { CivilizationInput, CivilizationOrigin, CivilizationState } from '@/civilization/types';
import { buildCustomBattle, type CustomBattleInput, type CustomFleetInput } from '@/scenarios';
import { TargetTelemetry } from './screens/gunneryOverlay';
import { CockpitOverlay } from './screens/cockpitOverlay';
import { gunCamStep, type GunCamState } from './gunCam';
import { CHASE_VIEWS } from '@/rendering/cockpit';
import { detonationTier } from '@/rendering/nuclear';
import { DirectorStudio } from './director/studio';
import { Theatre } from './screens/theatre';
import { primaryGunneryMount,isMainGunShot } from '@/rendering/gunnery';

export type ScreenName = 'ground' | 'sol' | 'war_films' | 'apex_war' | 'arrival' | 'convergence' | 'menu' | 'briefing' | 'battle' | 'results' | 'comparison' | 'codex' | 'database' | 'custom' | 'timelines' | 'settings' | 'campaign' | 'campaign_setup' | 'postwar' | 'saves' | 'au_hub' | 'civilization';

export interface CivilizationBattleLink { civilizationId: string; }

export interface CampaignBattleLink {
  state: CampaignState;
  pending: PendingEngagement;
}

export interface LastBattle {
  sim: BattleLike;
  result: BattleResult;
  config: BattleConfig;
  comparison?: ComparisonReport;
  comparisonSide?: 'a' | 'b';
  campaign?: CampaignBattleLink;
  civilization?: CivilizationBattleLink;
}

export { SPEEDS };

/**
 * Drives a live battle: fixed-step simulation at the chosen speed, the 3D
 * view, the tactical overlay, the HUD and all input.
 */
export class BattleController {
  sim: BattleLike;
  readonly view: BattleView;
  private readonly acoustics: BattleAcoustics;
  private readonly footfalls?: Footfalls;
  private readonly horn?: VancouverHorn;
  readonly overlay: TacticalOverlay;
  hud: Hud;
  readonly gunneryOverlay:TargetTelemetry;
  readonly cockpitOverlay: CockpitOverlay;
  /** Interference across the picture while the exposure is recovering from a flash (sensors, not eyes: none in a reduced-flash session). */
  private readonly sensorWash: HTMLElement;
  private sensorWashShown = 0;
  /** The tactical overlay's cut-out while on a modelled bridge (a CSS clip-path), to set it only when it changes. */
  private overlayClip = '';
  /** The automatic gun camera (see gunCam.ts): on or off, where it is in a cut, and whether the gun has just fired. Toggled with G. */
  autoGunCam = false;
  private gunCam: GunCamState = {};
  private gunCamFired = false;
  readonly theatre: Theatre;
  readonly studio: DirectorStudio;
  private lastGunTarget?:string;
  private lastGunReady=false;
  private lastCritical=false;
  speedIndex = SPEEDS.indexOf(1);
  paused = false;
  hudHidden = false;
  private accumulator = 0;
  private lastFrame = performance.now();
  private raf = 0;
  private disposed = false;
  private keys = new Set<string>();
  private dragging: { button: number; x: number; y: number; moved: boolean } | null = null;
  /** A rectangle being dragged on the battle to mark ships: where it started and where the pointer is. */
  private area: { button: number; from: { x: number; y: number }; to: { x: number; y: number } } | null = null;
  private readonly areaBox = document.createElement('div');
  /** While on, a plain left-drag marks an area; otherwise it takes Shift or Ctrl. Toggled with B. */
  areaMode = false;
  /** The ship whose helm the player has, if any (see helm.ts). */
  helm?: Helm;
  /** The player's own orders to ships, as given: for the overlay's marks and the HUD. The simulation holds the orders themselves. */
  readonly shipOrders = new Map<string, OrderMark>();
  /** Set by L: the next left-click on the battle gives the long rails their line. */
  railLineArmed = false;
  private readonly helmBox = document.createElement('div');
  private hudTimer = 0;
  /** Where the pointer last rested over the battle, until the next frame has looked up what is under it. */
  private hoverAt?: { x: number; y: number; width: number; height: number };
  /** Set when the simulation runs in a worker: `sim` is then this mirror of it. */
  private remote?: RemoteBattle;
  private worker?: Worker;
  // Choose the transport at deployment. Fighter launches and reinforcements
  // can cross this threshold later, when a manual reply may already be due.
  private readonly streamAtDeployment: boolean = false;
  private pacer?: WorkerPacer;
  private streamRate?: number;
  private deploymentReady = false;
  private heldFrame?: FromWorker;
  private pulseCost = 0;
  private ended = false;
  private novaAfterglowUntil = 0;
  /** Events consumed by the HUD since last frame. */
  private pendingEvents: BattleEvent[] = [];
  /** Set while this battle is a benchmark run (see benchmark.ts). */
  benchmark?: BenchmarkRun;
  private benchmarkGpu?: GpuTimer;
  private benchmarkRenderer = '';
  private readonly input = new AbortController();
  private endShown = false;
  readonly sensors: SensorPlot;
  readonly isReplay: boolean;
  /** Set when this battle resolves a campaign engagement. */
  campaignLink?: CampaignBattleLink;
  civilizationLink?: CivilizationBattleLink;

  constructor(
    readonly app: App,
    readonly config: BattleConfig,
    private canvas: HTMLCanvasElement,
    overlayCanvas: HTMLCanvasElement,
    isReplay: boolean,
    readonly system?: { battle: SystemBattle; site: string },
  ) {
    try {
      this.isReplay = isReplay;
      if (system) {
        this.sim = system.battle.simAt(system.site)!;
      } else if (app.prefs.simulationThread === 'worker' && typeof Worker !== 'undefined') {
        // The simulation steps in a worker; this thread draws a mirror of it. See docs/apex/SIM_WORKER_DESIGN_2026-11-11.md.
        const worker = new Worker(new URL('../simulation/simWorker.ts', import.meta.url), { type: 'module' });
        this.worker = worker;
        const remote = new RemoteBattle(config, (message, transfer = []) => worker.postMessage(message, transfer), SIM_DT);
        // Paused squad orders need zero-step acknowledgments even above 255 units.
        this.streamAtDeployment = !config.groundPlan && remote.ships.length >= 256;
        worker.onmessage = (event: MessageEvent<FromWorker>) => {
          if (!this.pacer) remote.receive(event.data);
          else if (event.data.advanced && (this.paused || document.hidden)) {
            this.heldFrame = event.data;
            this.resetWorkerClock();
          }
          else this.presentStream(event.data);
        };
        this.remote = remote;
        this.sim = remote;
      } else {
        this.sim = new BattleSimulation(config);
      }
      this.view = new BattleView(canvas, this.sim, app.prefs.graphics);
      this.acoustics = new BattleAcoustics(audio, this.view.rig.camera);
      if (config.worldState?.surface_site === 'vancouver') {
        this.footfalls = new Footfalls();
        this.horn = new VancouverHorn(this.view.rig.camera, this.sim);
        this.view.onCollapse = (point,strength) =>
          this.acoustics.emit('district_collapse', point, .4+.55*strength, undefined, KM);
        // Background tabs can stop receiving animation frames altogether.
        const silent = () => { this.footfalls?.reset(); audio.setHarbour(); };
        this.input.signal.addEventListener('abort', silent, { once: true });
        document.addEventListener('visibilitychange', () => { if (document.hidden) silent(); }, { signal: this.input.signal });
      }
      this.view.onSignatureCharge = (ship, w) => {
        if (this.view.rig.mode !== 'gunnery' || ship.id === (this.view.gunneryLockedShipId ?? this.view.followId)) this.acoustics.charge(ship, w);
      };
      this.view.onBeamContact = (id, position, shielded, damage) => {
        const aboard = this.listeningAboard(id);
        if (!aboard && this.view.rig.mode === 'gunnery') return;
        if (this.footfalls && !shielded && damage > 120)
          this.acoustics.emit('air_crack', position, Math.min(.72, Math.sqrt(damage / 2000)), undefined, KM);
        this.acoustics.impact(position, shielded ? damage : 0, shielded ? 0 : damage, aboard, true, this.sim.getShip(id)?.faction);
      };
      this.view.onDetonation = (moment, distance) => {
        // Heard when it goes off, which for a penetrator is a beat after its strike. Distances as for every other sound.
        const { plan } = moment;
        if (plan.kind === 'external') audio.play('nuclear_external', distance / 10, Math.min(1, 0.6 + 0.12 * plan.tier));
        else if (plan.tier >= 2) audio.play('nuclear_internal', distance / 10, Math.min(1, 0.35 + 0.2 * plan.tier));
      };
      this.view.onBreakup = (role, position) => {
        const cue = deathSounds(role);
        if (!cue.atBreakup) return;
        const camera = this.view.rig.camera, eye = camera.position, right = camera.matrixWorld.elements;
        const range = position.distanceTo(eye);
        const across = (position.x - eye.x) * right[0] + (position.y - eye.y) * right[1] + (position.z - eye.z) * right[2];
        audio.play(cue.atBreakup, range / KM, cue.intensity, panOf(across, range));
      };
      this.overlay = new TacticalOverlay(overlayCanvas);
      this.overlay.visible = app.prefs.showOverlay;
      this.overlay.detail = app.prefs.overlayDetail;
      const prevOnEvent = this.sim.onEvent;
      this.sim.onEvent = (e) => {
        prevOnEvent?.(e);
        this.pendingEvents.push(e);
        this.onSimEvent(e);
      };
      this.sensors = new SensorPlot(this, overlayCanvas);
      this.hud = createHud(app, this);
      this.gunneryOverlay = new TargetTelemetry(app.ui, this.overlay.track);
      this.cockpitOverlay = new CockpitOverlay(app.ui);
      this.sensorWash = el('div', { class: 'sensor-interference', 'aria-hidden': 'true' });
      app.ui.appendChild(this.sensorWash);
      this.studio = new DirectorStudio(this, canvas);
      this.theatre = new Theatre(app.ui, this);
      this.areaBox.className = 'select-box';
      this.areaBox.style.display = 'none';
      app.ui.appendChild(this.areaBox);
      this.helmBox.className = 'helm-readout';
      this.helmBox.style.display = 'none';
      app.ui.appendChild(this.helmBox);
      this.resize();
      this.bindInput();
      this.loop = this.loop.bind(this);
      this.raf = requestAnimationFrame(this.loop);
      audio.startAmbience(config.scenarioId);
    } catch (error) {
      // No worker, event subscriptions or RAF should outlive a failed deployment.
      this.worker?.terminate();
      this.input.abort();
      cancelAnimationFrame(this.raf);
      this.releasePartial();
      throw error;
    }
  }

  private releasePartial(): void {
    if (this.sim) this.sim.onEvent = undefined;
    this.studio?.dispose();
    this.theatre?.dispose();
    this.view?.dispose();
  }

  get speed(): number {
    return SPEEDS[this.speedIndex];
  }

  get playerFleetIds(): string[] {
    if (this.system) {
      const ids: string[] = [];
      for (const fleet of this.system.battle.fleetsAt(this.system.site))
        if (fleet.spec.playerControlled && fleet.where.state === 'present') ids.push(fleet.where.simFleetId);
      return ids;
    }
    return this.config.fleets.filter((f) => f.playerControlled).map((f) => f.id);
  }

  /** Active organic fleets whose spinal batteries the player may command. */
  get fireControlFleetIds(): string[] {
    return this.playerFleetIds.filter((id) => {
      const fleet = this.sim.fleets.get(id);
      return fleet?.spec.side === this.config.perspectiveSide && fleet.spec.faction !== 'reaper';
    });
  }

  /** Fire-control scope is separate from the existing general fleet orders. */
  setPrimaryFire(held: boolean, fleetId?: string): void {
    if (this.sim.finished) return;
    const permitted = this.fireControlFleetIds;
    const ids = fleetId ? permitted.filter((id) => id === fleetId) : permitted;
    let accepted = 0;
    for (const id of ids) {
      if (!this.sim.fleetBatteryStatus(id)?.total) continue;
      this.sim.issueOrders(id, { primaryFire: held ? 'hold' : 'free' });
      accepted++;
    }
    this.hud.refresh();
    if (accepted > 0) {
      this.app.playUi('ui_confirm');
      this.hud.toast(held ? 'SPINAL BATTERIES: HOLD FIRE' : 'SPINAL BATTERIES: FREE FIRE');
    }
  }

  releasePrimaryVolley(fleetId?: string): void {
    if (this.sim.finished) return;
    const permitted = this.fireControlFleetIds;
    const ids = fleetId ? permitted.filter((id) => id === fleetId) : permitted;
    let released = 0;
    for (const id of ids) if (this.sim.releasePrimaryVolley(id)) released++;
    this.hud.refresh();
    if (released > 0) {
      this.app.playUi('ui_confirm');
      this.hud.toast(`SPINAL VOLLEY: ${released} ${released === 1 ? 'FLEET' : 'FLEETS'}`);
    }
  }

  setSpeed(i: number): void {
    this.speedIndex = Math.max(0, Math.min(SPEEDS.length - 1, i));
    this.resetWorkerClock();
    this.hud.refresh();
  }
  togglePause(): void {
    this.paused = !this.paused;
    this.resetWorkerClock();
    this.hud.refresh();
  }
  /** Our fighters in flight (an Oculus, when we command the Reapers), in ship order. */
  private flyingFighters(): ShipState[] {
    return this.sim.ships.filter((s) => s.alive && !s.escaped && s.role === 'fighter' && s.side === this.config.perspectiveSide && !s.rearming);
  }

  private mapBeforeFlagship?: { followed?: string; yaw: number; pitch: number; distance: number; x: number; y: number; z: number };

  /** Inspect either side's lead ship without spending the player's current order selection. */
  watchFlagship(fleetId: string): void {
    const rig = this.view.rig;
    let lead: ShipState | undefined;
    for (const s of this.sim.ships) {
      if (s.fleetId !== fleetId || !s.alive || s.escaped) continue;
      if (!lead || s.pointValue > lead.pointValue) lead = s;
    }
    if (!lead) return;
    if (postKind(lead)) return this.watchPost(lead.id);
    if (rig.mode === 'follow' && rig.flagshipId === lead.id && this.view.followId === lead.id) return this.setCamera('tactical');
    if (rig.mode === 'tactical' || rig.mode === 'command') {
      const { yaw, pitch, distance, focus: { x, y, z } } = rig;
      this.mapBeforeFlagship = { followed: this.view.followId, yaw, pitch, distance, x, y, z };
    }
    this.view.followId = rig.flagshipId = lead.id;
    this.setCamera('follow');
    // Look across the bow, back into the following formation.
    rig.yaw = -2.21;
    rig.pitch = .055;
    rig.distance = 365;
  }

  setCamera(mode: CameraMode, scripted=false): void {
    const cut = !scripted && mode === 'cinematic' && this.view.rig.mode === mode;
    if (!scripted) this.studio?.stop(false);
    if (cut) this.view.nextShot();
    if (mode === 'tactical' && this.mapBeforeFlagship) {
      const { followed, yaw, pitch, distance, x, y, z } = this.mapBeforeFlagship;
      if (this.view.followId === this.view.rig.flagshipId) this.view.followId = followed;
      const rig = this.view.rig;
      rig.yaw = yaw; rig.pitch = pitch; rig.distance = distance;
      rig.focus.set(x, y, z);
      this.mapBeforeFlagship = undefined;
    }
    if (!scripted && mode === 'cockpit') {
      // The seat is the followed ship's. With no ship followed it is a fighter's, if one is flying; asking for the
      // cockpit again while in it moves to the next fighter.
      const current = this.view.followId ? this.sim.getShip(this.view.followId) : undefined;
      const fighters = this.flyingFighters();
      if (this.view.rig.mode === 'cockpit' && fighters.length) {
        const i = fighters.findIndex((f) => f.id === current?.id);
        this.view.followId = fighters[(i + 1) % fighters.length].id;
      } else if (!current?.alive && fighters.length) this.view.followId = fighters[0].id;
    }
    if (!scripted && mode === 'chase' && this.view.rig.mode === 'chase') this.hud.toast(`CHASE: ${this.view.rig.nextChaseView().toUpperCase()}`);
    else if (!scripted && mode === 'chase') this.hud.toast(`CHASE: ${CHASE_VIEWS[this.view.rig.chaseIndex % CHASE_VIEWS.length].name.toUpperCase()} · AGAIN FOR THE NEXT`);
    if(mode==='gunnery'){
      const current=this.view.followId?this.sim.getShip(this.view.followId):undefined;
      if(!current?.alive||!primaryGunneryMount(current)){
        const preferred=this.sim.ships.find(s=>s.alive&&!s.escaped&&
          s.side===this.config.perspectiveSide&&!!primaryGunneryMount(s));
        this.view.followId=preferred?.id;
      }
      this.view.gunneryLockedShipId=this.view.followId;
      this.lastGunTarget=undefined;this.lastGunReady=false;this.lastCritical=false;
      audio.init();
    } else {
      this.view.gunneryLockedShipId=undefined;
    }
    this.view.rig.setMode(mode);
    this.overlay.track.focus(mode === 'gunnery' ? this.view.gunneryLockedShipId ?? this.view.followId :
      mode === 'follow' || mode === 'cockpit' || mode === 'chase' ? this.view.followId : undefined);
    this.gunneryOverlay.show(mode==='gunnery');
    this.cockpitOverlay.show(mode === 'cockpit');
    this.hud.root.classList.toggle('gunnery-mode',mode==='gunnery');
    this.syncSeat();
    this.theatre.refresh();
    this.hud.refresh();
  }
  /** The automatic gun camera's step for this frame: cut to the followed ship's gun sight for its shot, and back. */
  private stepGunCam(): void {
    const id = this.view.gunneryLockedShipId ?? this.view.followId;
    const ship = id ? this.sim.getShip(id) : undefined;
    const mount = ship?.alive && !ship.escaped ? primaryGunneryMount(ship) : undefined;
    const target = ship?.targetId ? this.sim.getShip(ship.targetId) : undefined;
    const inRange = !!ship && !!mount && !!target?.alive && !target.escaped
      && Math.hypot(target.pos.x - ship.pos.x, target.pos.y - ship.pos.y, target.pos.z - ship.pos.z) <= mount.def.range && (mount.ammo === undefined || mount.ammo > 0);
    const action = gunCamStep(this.gunCam, { now: performance.now() / 1000, mode: this.view.rig.mode, fired: this.gunCamFired,
      gun: mount ? { reload: mount.def.cooldown, ready: Math.max(0, mount.cooldown), hasTarget: inRange } : undefined });
    this.gunCamFired = false;
    if (!action) return;
    this.setCamera('cut' in action ? action.cut : action.back as CameraMode);
  }

  toggleAutoGunCam(): void {
    this.autoGunCam = !this.autoGunCam;
    this.gunCam = {}; this.gunCamFired = false;
    this.hud.toast(this.autoGunCam ? 'AUTO GUN CAMERA ON · CUTS TO THE MAIN GUN FOR ITS SHOT' : 'AUTO GUN CAMERA OFF');
    this.hud.refresh();
  }

  /** Cycles full HUD → minimal (top bar only) → none (clean frame for recordings). */
  hudLevel: 'full' | 'minimal' | 'none' = 'full';
  toggleHud(): void {
    this.hudLevel = this.hudLevel === 'full' ? 'minimal' : this.hudLevel === 'minimal' ? 'none' : 'full';
    this.hudHidden = this.hudLevel !== 'full';
    this.hud.root.classList.toggle('hidden', this.hudHidden);
    this.hud.root.classList.toggle('none', this.hudLevel === 'none');
    document.body.classList.toggle('hud-none', this.hudLevel === 'none');
    this.syncOverlayVisibility();
    this.hud.refresh();
  }

  private fighterSeat = false;
  private fighterContacts = true;
  private contactsOnGlass = false;
  private theatreContacts = false;
  get tacticalVisible() { return this.overlay.visible; }

  // A camera can automatically inherit a new subject when its pilot is lost.
  private syncSeat(): void {
    const fighter = this.view.rig.mode === 'cockpit' && !!this.view.followId &&
      this.sim.getShip(this.view.followId)?.role === 'fighter';
    if (fighter === this.fighterSeat) return;
    this.fighterSeat = fighter;
    this.hud.root.classList.toggle('fighter-seat', fighter);
    this.syncOverlayVisibility();
  }

  /** What theatre mode replaced, to put back on leaving it. */
  private beforeTheatre?: { hudLevel: BattleController['hudLevel']; camera: CameraMode };
  get inTheatre(): boolean { return this.theatre.active; }
  get cameraMode(): CameraMode { return this.view.rig.mode; }
  leaveTheatre(): void { this.setTheatre(false); }
  /**
   * Theatre mode: no interface, no annotations, cinema bars, and the director's camera unless the player is already
   * flying or following. Leaving puts the interface and the camera back as they were. It never touches the battle's
   * pause or speed.
   */
  setTheatre(on: boolean): void {
    if (!on) this.studio?.leave();
    if (on === this.theatre.active) return;
    if (on) {
      this.theatreContacts = false;
      const camera = this.view.rig.mode;
      this.beforeTheatre = { hudLevel: this.hudLevel, camera };
      while (this.hudLevel !== 'none') this.toggleHud();
      if (camera !== 'free' && camera !== 'follow' && camera !== 'cinematic' && camera !== 'chase' && camera !== 'cockpit') this.setCamera('cinematic');
    }
    this.theatre.show(on);
    if (!on && this.beforeTheatre) {
      const { hudLevel, camera } = this.beforeTheatre;
      this.beforeTheatre = undefined;
      while (this.hudLevel !== hudLevel) this.toggleHud();
      if (this.view.rig.mode === 'cinematic' && camera !== 'cinematic') this.setCamera(camera);
    }
    this.syncOverlayVisibility();
    this.theatre.refresh();
    this.hud.refresh();
  }

  /** HUD layout and tactical annotations have separate visibility policies. */
  syncOverlayVisibility(): void {
    this.overlay.visible = this.theatre.active ? this.theatreContacts :
      this.fighterSeat ? this.fighterContacts && (this.contactsOnGlass || this.hudLevel !== 'none' || this.app.prefs.overlayIndependent) :
      this.app.prefs.showOverlay && (!this.hudHidden || this.app.prefs.overlayIndependent);
    this.cockpitOverlay.root.classList.toggle('flight-contacts', this.fighterSeat && this.overlay.visible);
    this.overlay.detail = this.app.prefs.overlayDetail;
  }

  setOverlayDetail(detail: Preferences['overlayDetail']): void {
    this.app.prefs.overlayDetail = detail;
    this.overlay.dotOverride = undefined;
    this.overlay.detail = detail;
    void this.app.savePrefs();
    this.hud.refresh();
  }

  setOverlayIndependent(independent: boolean): void {
    this.app.prefs.overlayIndependent = independent;
    this.syncOverlayVisibility();
    void this.app.savePrefs();
    this.hud.refresh();
  }

  toggleOverlay(): void {
    const visible = !this.overlay.visible;
    if (this.theatre.active || this.fighterSeat) {
      if (this.theatre.active) this.theatreContacts = visible;
      else {
        this.fighterContacts = visible;
        this.contactsOnGlass = visible;
      }
      this.syncOverlayVisibility();
      this.theatre.refresh();
      this.hud.refresh();
      return;
    }
    this.app.prefs.showOverlay = visible;
    // An explicit request to show annotations while the HUD is hidden should
    // take effect immediately, and survive subsequent HUD/camera changes.
    if (visible && this.hudHidden) this.app.prefs.overlayIndependent = true;
    this.syncOverlayVisibility();
    void this.app.savePrefs();
    this.hud.refresh();
  }

  /** One-click viewing mode respects the chosen annotation policy and never
   * changes simulation speed or pause state. */
  toggleWatch(): void {
    const watching = this.view.rig.mode === 'cinematic' && this.hudLevel !== 'full';
    this.setCamera(watching ? 'tactical' : 'cinematic');
    const desired = watching ? 'full' : 'minimal';
    while (this.hudLevel !== desired) this.toggleHud();
    this.hud.refresh();
  }

  /** Spectating never changes which ships receive the player's next order. */
  browseShip(step: 1 | -1, fighter = false, hostile = false): void {
    if (this.helm) return this.hud.toast('RELEASE HELM WITH C TO CHANGE SHIPS');
    const own = this.config.perspectiveSide;
    const side = hostile ? own === 'A' ? 'B' : 'A' : own;
    const ship = cycleSubject(this.sim.ships, this.view.followId, side, fighter, step);
    if (!ship) return this.hud.toast(`NO ${hostile ? 'HOSTILE' : 'ALLIED'} ${fighter ? 'FIGHTERS IN FLIGHT' : 'WARSHIPS'}`);
    this.studio?.stop(false);
    this.view.followId = ship.id;
    this.view.rig.flagshipId = undefined;
    // A second press of the Chase button cycles the angle. Changing the
    // subject instead should preserve that angle.
    const mode = fighter ? 'chase' : 'follow';
    if (this.view.rig.mode !== mode) this.setCamera(mode);
    else this.hud.refresh();
  }

  /** Issue a fleet order to all player fleets (or one fleet). */
  order(patch: Partial<FleetOrders>, fleetId?: string): void {
    const ids = fleetId ? [fleetId] : this.playerFleetIds;
    for (const id of ids) this.sim.issueOrders(id, patch);
    this.app.playUi('ui_confirm');
    this.hud.refresh();
    if (patch.order) this.hud.toast(`ORDER: ${patch.order.replace('_', ' ').toUpperCase()}`);
    if (patch.formation) this.hud.toast(`FORMATION: ${patch.formation.replace('_', ' ').toUpperCase()}`);
  }

  /** Right-click / attack command for the current selection. */
  attackWithSelection(targetId: string): void {
    const sel = [...this.view.selectedIds].filter((id) => {
      const s = this.sim.getShip(id);
      return s && s.side === this.config.perspectiveSide && s.alive;
    });
    if (sel.length > 0) this.sim.orderShipsAttack(sel, targetId);
    else for (const id of this.playerFleetIds) this.sim.issueOrders(id, { order: 'attack_target', targetId });
    this.app.playUi('ui_confirm');
    const t = this.sim.getShip(targetId);
    this.hud.toast(`ATTACK: ${(t?.name ?? targetId).toUpperCase()}`);
  }

  /** Whether a press with these keys starts an area and not a camera drag. The free camera keeps Shift for its speed. */
  private startsArea(e: PointerEvent): boolean {
    if (e.pointerType === 'touch' || this.view.rig.mode === 'gunnery' || (e.button !== 0 && e.button !== 2)) return false;
    return e.ctrlKey || (e.shiftKey && this.view.rig.mode !== 'free') || (this.areaMode && e.button === 0);
  }

  /** Our own hulls on the field, fighters aside: what an area can select and what can be ordered about. */
  private ownHull(ship: ShipState): boolean {
    return ship.side === this.config.perspectiveSide && ship.role !== 'fighter';
  }

  /** Select the ships of ours inside a dragged area. `add` keeps what was selected. */
  selectArea(rect: ScreenRect, width: number, height: number, add = false): number {
    const inside = this.view.shipsInRect(rect, width, height, (s) => this.ownHull(s));
    if (!add) this.view.selectedIds.clear();
    for (const ship of inside) this.view.selectedIds.add(ship.id);
    this.hud.refresh();
    if (inside.length) { this.app.playUi('ui_click'); this.hud.toast(`SELECTED: ${inside.length} SHIP${inside.length === 1 ? '' : 'S'}`); }
    return inside.length;
  }

  /**
   * Order an attack on the enemy ships inside a dragged area. The selection attacks them, or every ship of ours
   * if nothing is selected, shared out so that the marked group is engaged as a group.
   */
  attackArea(rect: ScreenRect, width: number, height: number): number {
    const targets = this.view.shipsInRect(rect, width, height, (s) => s.side !== this.config.perspectiveSide && s.role !== 'fighter');
    if (!targets.length) return 0;
    const selected = [...this.view.selectedIds].map((id) => this.sim.getShip(id)).filter((s): s is ShipState => !!s && s.alive && !s.escaped && this.ownHull(s));
    const attackers = selected.length ? selected : this.sim.ships.filter((s) => s.alive && !s.escaped && this.ownHull(s));
    for (const [targetId, shipIds] of assignAreaTargets(attackers, targets)) this.sim.orderShipsAttack(shipIds, targetId);
    this.app.playUi('ui_confirm');
    this.hud.toast(`ATTACK: ${targets.length} TARGET${targets.length === 1 ? '' : 'S'} · ${attackers.length} SHIP${attackers.length === 1 ? '' : 'S'}`);
    return targets.length;
  }

  /**
   * Order the fleets of the selected ships to a point of the screen, taken on those ships' own level. They move
   * there and hold: the order is the fleet's "defend position". Returns the point (simulation units) or nothing if
   * there is no selection or the point is off the level (above the horizon).
   */
  moveSelectionTo(x: number, y: number, width: number, height: number): { x: number; y: number; z: number } | undefined {
    const selected = [...this.view.selectedIds].map((id) => this.sim.getShip(id)).filter((s): s is ShipState => !!s && s.alive && !s.escaped && this.ownHull(s));
    if (!selected.length) return undefined;
    const point = this.view.pointOnLevel(x, y, width, height, meanLevel(selected));
    if (!point) return undefined;
    const fleets = new Set(selected.map((s) => s.fleetId).filter((id) => this.playerFleetIds.includes(id)));
    if (!fleets.size) return undefined;
    // Orders take positions in catalogue kilometres; the simulation scales them.
    const position = { x: point.x / BATTLESPACE_SCALE, y: point.y / BATTLESPACE_SCALE, z: point.z / BATTLESPACE_SCALE };
    for (const id of fleets) this.sim.issueOrders(id, { order: 'defend_position', position });
    this.app.playUi('ui_confirm');
    this.hud.refresh();
    this.hud.toast(`MOVE: ${fleets.size} FLEET${fleets.size === 1 ? '' : 'S'}`);
    return point;
  }

  // ------------------------------------------------------------ one ship's own orders

  /** The selected ships that are ours to order, or (with none selected) the ship the camera is with. */
  private orderable(): ShipState[] {
    const own = (id: string | undefined): ShipState | undefined => {
      const s = id ? this.sim.getShip(id) : undefined;
      return s && s.alive && !s.escaped && s.side === this.config.perspectiveSide ? s : undefined;
    };
    const selected = [...this.view.selectedIds].map(own).filter((s): s is ShipState => !!s);
    if (selected.length) return selected;
    const with_ = own(this.view.followId);
    return with_ ? [with_] : [];
  }

  /** Give ships the player's own order, and remember it for the overlay. `to` is where it points, in the simulation's space. */
  orderShips(ships: readonly ShipState[], order: ShipOrder | null, to?: { x: number; y: number; z: number }): void {
    if (!ships.length) return;
    this.sim.orderShips(ships.map((s) => s.id), order);
    for (const s of ships) {
      if (!order) this.shipOrders.delete(s.id);
      else this.shipOrders.set(s.id, { shipId: s.id, kind: order.kind, to });
    }
    this.overlay.orders = [...this.shipOrders.values()];
  }

  /** Send ships to a point of the screen, each to its own place about it as they stand about their middle now. */
  moveShipsTo(ships: readonly ShipState[], x: number, y: number, width: number, height: number): boolean {
    if (!ships.length) return false;
    const point = this.view.pointOnLevel(x, y, width, height, meanLevel(ships));
    if (!point) return false;
    const mid = { x: 0, y: 0, z: 0 };
    for (const s of ships) { mid.x += s.pos.x / ships.length; mid.y += s.pos.y / ships.length; mid.z += s.pos.z / ships.length; }
    for (const s of ships) {
      const to = { x: point.x + s.pos.x - mid.x, y: point.y + s.pos.y - mid.y, z: point.z + s.pos.z - mid.z };
      // Orders take positions in catalogue kilometres; the simulation scales them.
      this.orderShips([s], { kind: 'move', position: { x: to.x / BATTLESPACE_SCALE, y: to.y / BATTLESPACE_SCALE, z: to.z / BATTLESPACE_SCALE } }, to);
    }
    if (this.helm && ships.some((s) => s.id === this.helm!.shipId)) this.helm = undefined;
    this.app.playUi('ui_confirm');
    this.hud.refresh();
    this.hud.toast(ships.length === 1 ? `MOVE: ${ships[0].name.toUpperCase()}` : `MOVE: ${ships.length} SHIPS`);
    return true;
  }

  /** X: the ships hold where they are (under the helm: all stop). */
  holdSelection(): void {
    if (this.helm) { this.helm.throttle = 0; this.hud.toast('HELM: ALL STOP'); return; }
    const ships = this.orderable();
    if (!ships.length) return;
    for (const s of ships) this.orderShips([s], { kind: 'hold' }, { ...s.pos });
    this.app.playUi('ui_confirm');
    this.hud.refresh();
    this.hud.toast(ships.length === 1 ? `HOLD: ${ships[0].name.toUpperCase()}` : `HOLD: ${ships.length} SHIPS`);
  }

  /** V: the ships go back to their fleets' places for them. */
  rejoinSelection(): void {
    const ships = this.orderable().filter((s) => this.shipOrders.has(s.id));
    if (!ships.length) return;
    if (this.helm && ships.some((s) => s.id === this.helm!.shipId)) this.helm = undefined;
    this.orderShips(ships, null);
    this.app.playUi('ui_confirm');
    this.hud.refresh();
    this.hud.toast(ships.length === 1 ? `REJOIN: ${ships[0].name.toUpperCase()}` : `REJOIN: ${ships.length} SHIPS`);
  }

  /** C: take the helm of the ship the camera is with (or the one ship selected), or give it back. */
  toggleHelm(): void {
    if (this.helm) { this.releaseHelm(); return; }
    const ships = this.orderable();
    const ship = ships.length === 1 ? ships[0] : ships.find((s) => s.id === this.view.followId);
    if (!ship) { this.hud.toast('HELM: SELECT ONE OF YOUR SHIPS'); return; }
    if(isFixedDefence(ship.classId)) { this.hud.toast('Select a mobile ship to take the helm'); return; }
    const speed = Math.hypot(ship.vel.x, ship.vel.y, ship.vel.z);
    this.studio?.stop(false);
    this.helm = takeHelm(ship.id, ship.heading, ship.maxSpeed > 0 ? speed / ship.maxSpeed : 0);
    this.view.selectedIds.clear();
    this.view.selectedIds.add(ship.id);
    this.view.followId = ship.id;
    // The helm is steered from with the ship: behind it, or on its bridge.
    if (!['follow', 'chase', 'cockpit'].includes(this.view.rig.mode)) this.setCamera('chase');
    this.sendHelm(ship, true);
    audio.play('helm_bell');
    this.hud.refresh();
    this.hud.toast(`YOU HAVE THE HELM: ${ship.name.toUpperCase()}`);
  }

  releaseHelm(lost = false): void {
    const helm = this.helm;
    if (!helm) return;
    this.helm = undefined;
    const ship = this.sim.getShip(helm.shipId);
    if (ship && ship.alive && !ship.escaped) this.orderShips([ship], null);
    else this.shipOrders.delete(helm.shipId);
    this.overlay.orders = [...this.shipOrders.values()];
    this.helmBox.style.display = 'none';
    this.hud.refresh();
    this.hud.toast(lost ? 'HELM LOST: SHIP DESTROYED' : 'HELM GIVEN BACK');
  }

  private sendHelm(ship: ShipState, force = false): void {
    const helm = this.helm;
    if (!helm) return;
    const now = performance.now() / 1000;
    if (!force && !helmDue(helm, now)) return;
    this.orderShips([ship], { kind: 'helm', heading: helm.heading, throttle: helm.throttle });
    helmSent(helm, now);
  }

  /** Each frame while the player has a helm: the keys, the order, and the readout. */
  private steer(dt: number): void {
    const helm = this.helm;
    if (!helm) return;
    const ship = this.sim.getShip(helm.shipId);
    if (!ship || !ship.alive || ship.escaped) { this.releaseHelm(true); return; }
    const k = this.keys, withShip = ['follow', 'chase', 'cockpit', 'cinematic', 'gunnery'].includes(this.view.rig.mode) && !this.paused;
    // From the tactical, command and free cameras the same keys move the camera: the ship keeps its last heading.
    if (withShip) steerHelm(helm, { turn: (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0), climb: (k.has('r') ? 1 : 0) - (k.has('f') ? 1 : 0),
      power: (k.has('w') ? 1 : 0) - (k.has('s') ? 1 : 0), stop: false }, ship.heading, dt);
    this.sendHelm(ship);
    const speed = Math.hypot(ship.vel.x, ship.vel.y, ship.vel.z) / displayScale(ship);
    const bearing = ((Math.atan2(ship.heading.x, ship.heading.z) * 180) / Math.PI + 360) % 360;
    this.helmBox.style.display = this.hudHidden ? 'none' : 'block';
    this.helmBox.textContent = `HELM · ${ship.name.toUpperCase()} · THROTTLE ${Math.round(helm.throttle * 100)}% · ${speed.toFixed(2)} KM/S · BRG ${bearing.toFixed(0).padStart(3, '0')}`
      + (withShip ? ' · W/S A/D R/F · X STOP · C RELEASE' : ' · CAMERA KEYS ACTIVE (0: CHASE, 9: BRIDGE)');
  }

  /** L: arm the long rails. The next left-click on the battle is the point their line is laid through. */
  armRailLine(): void {
    const rails = this.railShips();
    if (!rails.length) { this.hud.toast('NO LONG RAIL IN YOUR FLEET'); return; }
    this.railLineArmed = !this.railLineArmed;
    this.hud.toast(this.railLineArmed ? `LONG RAIL: CLICK A POINT TO FIRE DOWN THE LINE (${rails.length} SHIP${rails.length === 1 ? '' : 'S'})` : 'LONG RAIL: CANCELLED');
  }

  /** The selected ships that carry a piercing gun, or every one of ours that does. */
  private railShips(): ShipState[] {
    const piercing = (s: ShipState): boolean => s.alive && !s.escaped && s.side === this.config.perspectiveSide && s.weapons.some((w) => !!w.def.pierce);
    const selected = [...this.view.selectedIds].map((id) => this.sim.getShip(id)).filter((s): s is ShipState => !!s && piercing(s));
    return selected.length ? selected : this.sim.ships.filter(piercing);
  }

  /** Lay the long rails' line through a point of the screen: the ship under it, or the point on the rail ships' level. */
  railLineAt(x: number, y: number, width: number, height: number): boolean {
    this.railLineArmed = false;
    const rails = this.railShips();
    if (!rails.length) return false;
    const hit = this.view.pick(x, y, width, height), under = hit ? this.sim.getShip(hit.id) : undefined;
    const point = under ? { ...under.pos } : this.view.pointOnLevel(x, y, width, height, meanLevel(rails));
    if (!point) { this.hud.toast('LONG RAIL: NO POINT THERE'); return false; }
    this.orderShips(rails, { kind: 'line', point: { x: point.x / BATTLESPACE_SCALE, y: point.y / BATTLESPACE_SCALE, z: point.z / BATTLESPACE_SCALE } }, point);
    if (this.helm && rails.some((s) => s.id === this.helm!.shipId)) this.helm = undefined;
    this.app.playUi('ui_confirm');
    this.hud.refresh();
    this.hud.toast(`LONG RAIL: ${rails.length} SHIP${rails.length === 1 ? '' : 'S'} FIRING DOWN THE LINE · V TO REJOIN`);
    return true;
  }

  /** A brief ring on the screen where an order was placed. */
  private ping(x: number, y: number, kind: 'move' | 'attack'): void {
    const mark = document.createElement('div');
    mark.className = `order-ping ${kind}`;
    mark.style.left = `${x}px`; mark.style.top = `${y}px`;
    this.areaBox.parentElement?.appendChild(mark);
    window.setTimeout(() => mark.remove(), 700);
  }

  private drawArea(): void {
    const a = this.area;
    if (!a) { this.areaBox.style.display = 'none'; return; }
    const r = rectBetween(a.from, a.to);
    this.areaBox.className = `select-box ${a.button === 2 ? 'attack' : 'select'}`;
    Object.assign(this.areaBox.style, { display: isArea(r) ? 'block' : 'none', left: `${r.left}px`, top: `${r.top}px`, width: `${r.right - r.left}px`, height: `${r.bottom - r.top}px` });
  }

  select(id: string | undefined, additive = false): void {
    if (!additive) this.view.selectedIds.clear();
    if (id) {
      if (additive && this.view.selectedIds.has(id)) this.view.selectedIds.delete(id);
      else this.view.selectedIds.add(id);
      if(this.view.rig.mode!=='gunnery') this.view.followId = id;
    }
    this.hud.refresh();
  }

  selectFleet(): void {
    this.view.selectedIds.clear();
    for (const s of this.sim.ships) if (s.alive && !s.escaped && s.side === this.config.perspectiveSide && s.role !== 'fighter') this.view.selectedIds.add(s.id);
    this.hud.refresh();
  }

  /** Fleet-summary rows select one deployed group with one HUD refresh. */
  /** Take a fleet from fleet command, or hand it back. */
  assignFleet(fleetId: string, to: 'command' | 'player'): void {
    if (this.isReplay || !this.playerFleetIds.includes(fleetId)) return;
    this.sim.assignFleet(fleetId, to);
    this.hud.refresh();
  }

  selectBattleFleet(fleetId: string, additive = false): void {
    const ships = this.sim.ships.filter(s => s.fleetId === fleetId && s.alive && !s.escaped && s.role !== 'fighter');
    const remove = additive && ships.length > 0 && ships.every(s => this.view.selectedIds.has(s.id));
    if (!additive) this.view.selectedIds.clear();
    for (const ship of ships) {
      if (remove) this.view.selectedIds.delete(ship.id); else this.view.selectedIds.add(ship.id);
    }
    if (this.view.rig.mode!=='gunnery' && !remove && ships.length > 0) this.view.followId = ships.reduce((a, b) => a.pointValue >= b.pointValue ? a : b).id;
    this.hud.refresh();
  }

  private pickContact(x:number, y:number, w:number, h:number) {
    return (this.overlay.visible && !this.sensors.active ? this.overlay.dots.pick(x,y) : undefined)
      ?? this.view.pick(x,y,w,h);
  }

  watchPost(id:string) {
    if (this.sensors.active) this.sensors.close(false);
    this.setCamera('tactical');
    this.view.watchGuard(id);
    this.hud.refresh();
  }

  focusOn(id: string): void {
    const s = this.sim.getShip(id);
    if (!s) return;
    if (postKind(s)) return this.watchPost(id);
    this.view.rig.focus.set(s.pos.x * 10, s.pos.y * 10, s.pos.z * 10);
    if(this.view.rig.mode!=='gunnery') this.view.followId = id;
  }

  private listeningAboard(shipId: string): boolean {
    const mode = this.view.rig.mode;
    if (mode === 'gunnery') return shipId === (this.view.gunneryLockedShipId ?? this.view.followId);
    return mode === 'cockpit' && shipId === this.view.followId;
  }

  private onSimEvent(e: BattleEvent): void {
    if (e.type === 'projectile_impact' || e.type === 'weapon_fired') {
      const mode = this.view.rig.mode;
      const id = mode === 'gunnery' ? this.view.gunneryLockedShipId ?? this.view.followId :
        mode === 'cockpit' || mode === 'follow' || mode === 'chase' ? this.view.followId : undefined;
      if (id && e.shipId === id) {
        const ship = this.sim.getShip(id);
        if (ship) this.overlay.track.observe(e, ship);
      }
    }
    if (this.footfalls) {
      if (e.type === 'surface_impact') this.acoustics.emit('street_strike', e.pos, e.strength);
      if (e.type === 'projectile_impact' && !e.glancing && e.hullDamage > 120)
        this.acoustics.emit('air_crack', e.pos, Math.min(.84, Math.sqrt(e.hullDamage / 1800)));
    }
    if (e.type === 'nova_burst') {
      // Let the pulse and first breakups read before an immediate victory covers the field.
      this.novaAfterglowUntil = performance.now() + 2250;
      this.acoustics.emit('nuclear_nova', e.pos, 1);
      return;
    }
    if (e.type === 'normandy_jump') { audio.jumpArrival('alliance'); return; }
    if (e.type === 'reinforcement_arrival' || e.type === 'ftl_arrival') {
      const spec = this.sim.fleets.get(e.fleetId)?.spec ?? this.config.fleets.find(f => f.id === e.fleetId);
      if (e.type === 'reinforcement_arrival' && this.config.scenarioId === CONVERGENCE) {
        if (spec) audio.convergenceArrival(spec.faction);
        return;
      }
      if (spec && spec.ships.some(g => g.count > 0 && !isFixedDefence(g.classId))) audio.jumpArrival(spec.faction);
      else if (e.type === 'reinforcement_arrival') audio.play('alert');
      if (e.type === 'reinforcement_arrival') this.hud.toast('REINFORCEMENTS DETECTED');
      return;
    }
    if (this.autoGunCam && e.type === 'weapon_fired' && e.shipId === (this.view.gunneryLockedShipId ?? this.view.followId)) {
      const shooter = this.sim.getShip(e.shipId);
      if (shooter && isMainGunShot(shooter, e.weaponIndex)) this.gunCamFired = true;
    }
    if(this.view.rig.mode==='gunnery'){
      const id=this.view.gunneryLockedShipId??this.view.followId;
      this.gunneryOverlay.notify(e,id);
      if(e.type==='weapon_fired'&&e.shipId===id){
        const shooter=this.sim.getShip(e.shipId);
        if(shooter&&isMainGunShot(shooter,e.weaponIndex)){
          const kind=shooter.weapons[e.weaponIndex].def.kind;
          if (e.weaponId === 'alliance_teraton_driver') { audio.play('teraton', 0, .72, 0, undefined, undefined, true); return; }
          if (this.acoustics.signature(shooter, e.weaponIndex, true)) return;
          if (shooter.faction === 'reaper' && isReaperStream(e.weaponId)) this.acoustics.reaperStream(shooter, e.weaponIndex, true);
          else if (e.weaponId !== 'klendagon_rift') audio.play(kind==='reaper_beam'?'gunner_beam':
            kind==='thanix'?'gunner_thanix':'gunner_spinal',0,.54);
        }
      }else if(e.type==='projectile_impact'&&e.shipId===id&&e.glancing){
        audio.play('gunner_glance',0,.24);
      }else if(e.type==='ship_destroyed'&&e.shipId===id){
        this.view.gunnerySignalUntilMs=performance.now()+1150;
        audio.play('gunner_signal',0,.7);
      } else if (e.type === 'projectile_impact' && e.targetId === id) {
        this.acoustics.projectile(e, true, this.sim.getShip(e.targetId)?.faction);
      } else if (e.type === 'barriers_down' && e.shipId === id) {
        const own = this.sim.getShip(e.shipId);
        if (!e.located && own) this.acoustics.overload(e.pos ?? own.pos, 1, true, e.damage, own.faction);
      }
      if(e.type==='battle_end')this.ended=true;
      return;
    }
    // The simulation can deliver a whole fleet volley between frames.
    // Select the clearest source of each kind before rate-limiting voices.
    switch (e.type) {
      case 'weapon_fired': {
        if (e.weaponId === 'klendagon_rift') break; // The charged release has its own spatial mix.
        const s = this.sim.getShip(e.shipId);
        if (!s || this.acoustics.signature(s, e.weaponIndex)) break;
        if (this.footfalls && guardKind(s)) this.acoustics.emit('pylon_pulse', s.pos, Math.min(.68, s.lengthKm*4));
        if (this.footfalls && cityGun(s) && e.weaponId === 'alliance_platform_cannon') {
          this.acoustics.emit('pylon_pulse', s.pos, .7);
          break;
        }
        if (e.kind === 'mass_accelerator') {
          const w = s.weapons[e.weaponIndex];
          if (w?.def.id === 'alliance_teraton_driver') this.acoustics.emit('teraton', s.pos, 1);
          else if (w?.def.pierce) this.acoustics.emit('rail_fire', s.pos, 1);
          else if (w && w.def.damage >= 600) this.acoustics.emit('ma_large', s.pos, 1);
          else this.acoustics.emit('ma_small', s.pos, s.role === 'fighter' ? 0.14 : 0.6);
        } else if (s.faction === 'reaper' && isReaperStream(e.weaponId)) this.acoustics.reaperStream(s, e.weaponIndex, false);
        else if (e.weaponId === 'oculus_beam') this.acoustics.emit('oculus_pulse', s.pos, 0.42);
        else if (e.kind === 'reaper_beam') this.acoustics.emit('reaper_beam', s.pos, s.role === 'reaper_capital' ? 1 : 0.6);
        else if (e.kind === 'thanix') this.acoustics.emit('thanix', s.pos, 1);
        else if (e.kind === 'gardian') this.acoustics.emit('gardian', s.pos, 0.4);
        else if (e.kind === 'disruptor_torpedo' || e.kind === 'missile') this.acoustics.emit('torpedo', s.pos, 0.5);
        break;
      }
      case 'barriers_down': {
        const s = this.sim.getShip(e.shipId), aboard = this.listeningAboard(e.shipId);
        if (!e.located && s && (aboard || s.role !== 'fighter')) this.acoustics.overload(e.pos ?? s.pos, aboard ? 1 : s.role === 'frigate' ? 0.45 : 0.8, aboard, e.damage, s.faction);
        break;
      }
      case 'fighters_launched': {
        const s = this.sim.getShip(e.carrierId);
        if (s) this.acoustics.emit('fighter_launch', s.pos, 0.8);
        break;
      }
      case 'hades_detonation':
        // An escort's round is the short knock it always was; from a dreadnought's up, the warhead is heard as one
        // when it goes off (the view tells us when: a beat after the strike). See onDetonation below.
        if (detonationTier(e.payloadDamage) < 2) this.acoustics.emit('hades_internal', e.pos, Math.min(1, Math.sqrt(e.payloadDamage / 1000)));
        break;
      case 'projectile_impact': {
        this.acoustics.projectile(e, this.listeningAboard(e.targetId), this.sim.getShip(e.targetId)?.faction);
        break;
      }
      case 'ship_destroyed': {
        // A staged death (a Reaper) is heard dying now; its explosion follows at the breakup (see onBreakup).
        if(this.footfalls && e.installation && e.installation!=='aurora') { this.acoustics.emit('pylon_loss',e.pos,.45); break; }
        if (this.footfalls && e.installation==='aurora') {
          this.acoustics.emit('pylon_loss', e.pos, 1);
          break;
        }
        const cue = deathSounds(e.role);
        this.acoustics.emit(cue.atKill, e.pos, cue.intensity);
        break;
      }
      case 'battle_end':
        this.ended = true;
        break;
      default:
        break;
    }
  }

  private presentStream(message: FromWorker): void {
    if (this.disposed || !this.worker || !this.remote || !this.pacer) return;
    const start = performance.now();
    const applied = this.remote.present(message);
    // Start only after the deployment handshake and first draw. On some
    // drivers the initial shader compilation takes several seconds.
    this.deploymentReady = true;
    const ack: StreamMessage = { type: 'consumed', ...applied };
    this.worker.postMessage(ack, applied.recycle);
    if (message.advanced) {
      // Interpolate between the two most recent physics positions, even if
      // several steps elapsed while the browser was drawing the last frame.
      this.pacer.reset(start, !this.paused && !document.hidden);
      this.accumulator = 0;
    }
    if (this.benchmark) this.pulseCost += performance.now() - start;
  }

  private readonly resetWorkerClock = (): void => {
    if (!this.pacer || !this.worker || this.disposed) return;
    const speed = !this.deploymentReady || this.paused || document.hidden || this.sim.finished ? 0 : this.speed;
    if (speed !== this.streamRate) {
      this.streamRate = speed;
      this.pacer.reset(performance.now(), !!speed);
      const message: StreamMessage = { type: 'stream', speed };
      this.worker.postMessage(message);
    }
    if (speed && this.heldFrame) {
      const next = this.heldFrame;
      this.heldFrame = undefined;
      this.presentStream(next);
    }
  };

  private loop(now: number): void {
    if (this.disposed) return;
    const frameMs = now - this.lastFrame;
    const dtReal = Math.min(0.1, frameMs / 1000);
    this.lastFrame = now;
    if (!this.studio.isOpen && !this.hud.groundOrders?.open) this.handleKeys(dtReal);
    if (this.hoverAt && !this.dragging) {
      const at = this.hoverAt;
      const hit = this.pickContact(at.x, at.y, at.width, at.height);
      this.overlay.hoverId = hit?.id;
      this.canvas.style.cursor = hit ? 'pointer' : 'default';
    }
    this.hoverAt = undefined;
    // A benchmark run times the parts of the frame. Six clock reads a frame; nothing when no benchmark is running.
    const probe = this.benchmark;
    const timer = probe?.phase === 'measure' ? this.benchmarkGpu : undefined;
    // Batch asynchronous reads outside the timed CPU sections.
    if (probe && timer && probe.samples.length % 4 === 0) timer.poll(probe.samples);
    if (probe?.fromDeployment) {
      // Only the benchmark controls time during a timed deployment run.
      this.paused = probe.phase !== 'measure';
      this.speedIndex = SPEEDS.indexOf(1);
    }
    let mark = probe ? performance.now() : 0, simMs = 0, updateMs = 0, renderMs = 0, overlayMs = 0;
    const lap = (): number => { const t = performance.now(), took = t - mark; mark = t; return took; };
    if (this.remote) {
      // The worker steps the simulation. This thread only says how much simulated time has passed and applies the
      // snapshots that are due, so a tick costs this frame the copy, not the simulation.
      if (!this.pacer && this.streamAtDeployment) {
        this.pacer = new WorkerPacer();
        document.addEventListener('visibilitychange', this.resetWorkerClock);
      }
      if (this.pacer) {
        this.resetWorkerClock();
        this.accumulator += this.pacer.elapsed(performance.now(), !!this.streamRate) * this.speed;
      } else {
        const running = !this.paused && !this.sim.finished;
        this.remote.advance(running ? dtReal * this.speed : 0, Math.max(0.2, this.speed * 0.2));
        this.accumulator = this.remote.accumulator;
      }
    } else if (!this.paused && !this.sim.finished && !this.system?.battle.result) {
      this.accumulator += dtReal * this.speed;
      // Simulation runs on the main thread, so a 40 ms catch-up budget
      // guarantees visible stutter even on a fast CPU/GPU. Reserve most of
      // each display frame for rendering and input. On 144 Hz monitors the
      // budget is shorter than at 60 Hz; 8x speed cannot be guaranteed if
      // the simulation itself takes longer than real time.
      const budgetMs = Math.max(2, Math.min(8, dtReal * 1000 * 0.35));
      const budgetEnd = performance.now() + budgetMs;
      while (this.accumulator >= SIM_DT) {
        if (this.system) this.system.battle.step();
        else this.sim.step();
        this.accumulator -= SIM_DT;
        if (performance.now() >= budgetEnd) {
          // Permit bounded catch-up after a heavy volley, without creating a
          // seconds-long spiral where each frame tries to repay old work.
          this.accumulator = Math.min(this.accumulator, Math.max(0.2, this.speed * 0.2));
          break;
        }
      }
    }
    if (this.system?.battle.result && !this.endShown) {
      this.endShown = this.paused = true;
      this.app.toggleSystemMap(true);
    }
    // The modal owns the whole view. Keep zero-step worker replies flowing,
    // but leave the paused city in the compositor until orders close.
    if (this.paused && this.hud.groundOrders?.open && !probe && !this.ended && !this.studio.active) {
      this.hudTimer -= dtReal;
      if (this.hudTimer <= 0) {
        this.hudTimer = .08;
        this.hud.groundOrders.refresh();
        audio.setHarbour(undefined, this.view.rig.camera.position.y / KM, this.horn);
        this.footfalls?.reset();
        this.acoustics.flush(0,null);
        this.soundScene(dtReal);
      }
      this.raf = requestAnimationFrame(this.loop);
      return;
    }
    this.sensors.tick(dtReal);
    const alpha = this.paused ? 1 : Math.min(1, this.accumulator / SIM_DT);
    if (probe) { simMs = lap() + this.pulseCost; this.pulseCost = 0; }
    if (this.studio.active) this.studio.update(this.pendingEvents);
    this.view.timeScale = this.paused ? 0 : this.speed;
    this.view.update(dtReal, alpha);
    if (this.footfalls) {
      const time = this.sim.time - (1 - alpha) * SIM_DT;
      const active = !this.paused && !document.hidden && !this.sim.finished;
      if (audio.setHarbour(active ? time : undefined, this.view.rig.camera.position.y / KM, this.horn)) {
        this.footfalls.update(time, this.sim.ships, this.acoustics);
      } else this.footfalls.reset();
    }
    this.acoustics.flush(this.paused ? 0 : this.speed,
      this.view.rig.mode === 'gunnery' ? this.view.gunneryLockedShipId ?? this.view.followId ?? null : null);
    if (!this.paused && this.speed <= 2 && this.view.rig.mode !== 'gunnery' &&
        audio.ready && !audio.settings.vacuum && !audio.settings.muted && audio.settings.sfx > 0) {
      const mode = this.view.rig.mode;
      const attached = mode === 'cockpit' || mode === 'follow' || mode === 'chase';
      this.acoustics.flyby(this.sim.ships, this.sim.time, attached ? this.view.followId : undefined);
    }
    if (probe) updateMs = lap();
    const camera = this.view.rig.mode;
    if (probe && timer) {
      timer.begin(probe.samples.length);
      try { this.view.render(); } finally { timer.end(); }
    } else this.view.render();
    this.studio.composite();
    if (probe) renderMs = lap();
    if (this.view.rig.mode === 'cockpit') this.syncSeat();
    if (this.view.rig.mode === 'cockpit') this.cockpitOverlay.root.dataset.interior = this.view.interiorActive ? 'modelled' : this.view.canopyActive ? 'canopy' : 'flat';
    if (this.view.rig.mode === 'cockpit') this.cockpitOverlay.clearOf(this.hudLevel === 'full' && !this.fighterSeat ? this.hud.root.style.getPropertyValue('--hud-notice-top') : '');
    if (this.view.rig.mode === 'cockpit') this.cockpitOverlay.update({ alpha: this.view.alpha, marked: this.overlay.visible, getShip: (id) => this.sim.getShip(id), project: (pos, w, h) => this.view.project(pos, w, h) }, this.view.followId, performance.now());
    if (this.autoGunCam) this.stepGunCam();
    if(this.view.rig.mode==='gunnery'){
      const id=this.view.gunneryLockedShipId??this.view.followId;
      this.gunneryOverlay.update(this.sim,this.view,id);
      this.gunneryOverlay.clearOf(this.hudLevel === 'none' ? '24px' : this.hud.root.style.getPropertyValue('--hud-notice-top'));
      const ship=id?this.sim.getShip(id):undefined;
      // A target designation is not an impact or permission to fire.
      const track = this.gunneryOverlay.alignedTrack;
      if (track && track !== this.lastGunTarget) audio.play('target_lock',0,.19);
      this.lastGunTarget = track;
      const charged = this.gunneryOverlay.charged;
      if (charged && !this.lastGunReady) audio.play('gunner_charge',0,.22);
      this.lastGunReady = charged;
      const critical=!!ship&&ship.alive&&(
        ship.hull/Math.max(1,ship.maxHull)<.26||
        ship.subsystems.engines<.24||
        ship.subsystems.weapons<.22
      );
      if(critical&&!this.lastCritical)audio.play('gunner_warning',0,.28);
      this.lastCritical=critical;
    }
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (this.sensors.active) this.sensors.draw(w, h);
    else this.overlay.draw(this.view, w, h, this.view.rig.mode);
    // A flash that has pulled the exposure well down leaves the picture's sensors noisy while they recover.
    const wash = this.view.exposureDip > 0.16 ? Math.round(Math.min(0.5, (this.view.exposureDip - 0.16) * 0.9) * 50) / 50 : 0;
    if (wash !== this.sensorWashShown) { this.sensorWashShown = wash; this.sensorWash.style.opacity = String(wash); }
    // On a modelled bridge the labels belong in its windows, not on its walls.
    const clip = this.view.windowClip(w, h);
    if (clip !== this.overlayClip) { this.overlayClip = clip; this.app.overlayCanvas.style.clipPath = clip; }
    if (probe) overlayMs = lap();
    this.hudTimer -= dtReal;
    this.hud.tick(dtReal, this.pendingEvents);
    this.theatre.tick();
    this.pendingEvents = [];
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.25;
      // A ship that is gone has no order to show.
      if (this.shipOrders.size) {
        for (const id of [...this.shipOrders.keys()]) { const s = this.sim.getShip(id); if (!s || !s.alive || s.escaped) this.shipOrders.delete(id); }
        this.overlay.orders = [...this.shipOrders.values()];
      }
      this.hud.refresh();
    }
    if (probe) this.benchmarkFrame(probe, now, {
      frame: frameMs, sim: simMs, update: updateMs, render: renderMs, overlay: overlayMs, hud: lap(),
      drawCalls: this.view.drawCalls, triangles: this.view.triangles, camera, tick: this.sim.tick,
    });
    if (this.disposed) return;
    if (this.studio.finishChapter()) return;
    if (this.ended && this.sim.result && now >= this.novaAfterglowUntil) {
      this.ended = false;
      // The result is part of the interface: the theatre gives way to it.
      this.setTheatre(false);
      this.hud.showEnd(this.sim.result);
    }
    this.raf = requestAnimationFrame(this.loop);
  }

  /** What the listener is in, for the beds that sound all the time: the ship the camera is with, and whether it is on its bridge. */
  private soundScene(dt: number): void {
    const mode = this.view.rig.mode, ship = ['follow', 'chase', 'cockpit', 'gunnery'].includes(mode) && this.view.followId ? this.sim.getShip(this.view.followId) : undefined;
    if (!ship || !ship.alive || this.paused) { audio.setScene({ seat: 'none', thrust: 0, alert: 0 }, dt); return; }
    const hull = ship.maxHull > 0 ? ship.hull / ship.maxHull : 1;
    audio.setScene({ seat: this.view.interiorActive ? 'bridge' : 'ship', thrust: ship.engineThrust ?? 0,
      alert: hull < 0.35 ? 1 : hull < 0.75 || (ship.maxBarriers > 0 && ship.barriers <= 0) ? 0.5 : 0 }, dt);
  }

  private handleKeys(dt: number): void {
    const k = this.keys;
    this.steer(dt);
    this.soundScene(dt);
    if (this.view.rig.mode === 'free') {
      const f = (k.has('w') ? 1 : 0) - (k.has('s') ? 1 : 0);
      const s = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0);
      const u = (k.has('r') || k.has('e') ? 1 : 0) - (k.has('f') || k.has('q') ? 1 : 0);
      if (f || s || u) this.view.rig.freeMove(f, s, u, dt, k.has('shift'));
    } else if (this.view.rig.mode === 'cockpit') {
      // In a seat the arrow keys turn the head, and it looks ahead again when they are let go.
      this.view.rig.glance((k.has('arrowright') ? 1 : 0) - (k.has('arrowleft') ? 1 : 0), (k.has('arrowup') ? 1 : 0) - (k.has('arrowdown') ? 1 : 0));
    } else if (this.view.rig.mode === 'tactical' || this.view.rig.mode === 'command') {
      const f = (k.has('w') ? 1 : 0) - (k.has('s') ? 1 : 0);
      const s = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0);
      if (f || s) this.view.rig.pan(s * 300 * dt, -f * 300 * dt);
      if (k.has('q')) this.view.rig.orbit(-120 * dt, 0);
      if (k.has('e')) this.view.rig.orbit(120 * dt, 0);
    }
  }

  private bindInput(): void {
    const c = this.canvas;
    const signal = this.input.signal;
    this.sensors.bind(c, signal);
    // Touch: track active pointers for pinch-to-zoom.
    const touches = new Map<number, { x: number; y: number }>();
    let pinchDistance = 0;
    let pinchCentre: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement) !== c) return;
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size === 2) {
          const [a, b] = [...touches.values()];
          pinchDistance = Math.hypot(a.x - b.x, a.y - b.y);
          pinchCentre = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          this.dragging = null; // two fingers: zoom and pan, not orbit
          return;
        }
      }
      if (this.startsArea(e)) {
        const rect = c.getBoundingClientRect(), at = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        this.area = { button: e.button, from: at, to: { ...at } };
        c.setPointerCapture(e.pointerId);
        return;
      }
      this.dragging = { button: e.button, x: e.clientX, y: e.clientY, moved: false };
      c.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      const rect = c.getBoundingClientRect();
      if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size >= 2) {
          const [a, b] = [...touches.values()];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (pinchDistance > 0 && Math.abs(d - pinchDistance) > 1) this.view.rig.zoom((pinchDistance - d) * 4);
          pinchDistance = d;
          // Two-finger drag pans: move by the centroid delta.
          const cx = (a.x + b.x) / 2;
          const cy = (a.y + b.y) / 2;
          if (pinchCentre) this.view.rig.pan(cx - pinchCentre.x, cy - pinchCentre.y);
          pinchCentre = { x: cx, y: cy };
          return;
        }
      }
      if (this.area) {
        this.area.to = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        this.drawArea();
        return;
      }
      if (this.dragging) {
        const dx = e.clientX - this.dragging.x;
        const dy = e.clientY - this.dragging.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) this.dragging.moved = true;
        if (this.dragging.moved) {
          if (this.dragging.button === 0 || this.dragging.button === 2) this.view.rig.orbit(dx, dy);
          else if (this.view.rig.mode === 'free') this.view.rig.freeTruck(dx, dy);
          else this.view.rig.pan(dx, dy);
          this.dragging.x = e.clientX;
          this.dragging.y = e.clientY;
        }
      } else {
        // Looked up once a frame (see the loop): a mouse reports up to a thousand moves a second, and finding the
        // ship under it walks every ship.
        this.hoverAt = { x: e.clientX - rect.left, y: e.clientY - rect.top, width: rect.width, height: rect.height };
      }
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        touches.delete(e.pointerId);
        if (touches.size < 2) {
          pinchDistance = 0;
          pinchCentre = null;
        }
      }
      const rect = c.getBoundingClientRect();
      let pressed = this.dragging;
      if (this.area) {
        const a = this.area, r = rectBetween(a.from, a.to);
        this.area = null;
        this.drawArea();
        c.releasePointerCapture(e.pointerId);
        if (isArea(r)) {
          if (a.button === 0) this.selectArea(r, rect.width, rect.height, e.ctrlKey);
          else if (this.attackArea(r, rect.width, rect.height)) this.ping((r.left + r.right) / 2, (r.top + r.bottom) / 2, 'attack');
          return;
        }
        // Too short to be an area: it was a click, with the keys it was pressed with.
        pressed = { button: a.button, x: e.clientX, y: e.clientY, moved: false };
      } else if (pressed) c.releasePointerCapture(e.pointerId);
      if (!pressed) return;
      const d = pressed;
      this.dragging = null;
      if (d.moved) return;
      if (d.button === 0 && this.railLineArmed) {
        // The click the long rails were armed for.
        if (this.railLineAt(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height)) this.ping(e.clientX - rect.left, e.clientY - rect.top, 'attack');
        return;
      }
      const hit = this.pickContact(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
      if (d.button === 0) {
        this.select(hit?.id, e.shiftKey);
        if (hit) this.app.playUi('ui_click');
      } else if (d.button === 2) {
        if (hit && hit.side !== this.config.perspectiveSide) this.attackWithSelection(hit.id);
        else if (hit && hit.side === this.config.perspectiveSide) {
          this.select(hit.id);
          this.view.rig.setMode('follow');
          this.hud.refresh();
        } else if (!hit) {
          // Right-click on open space. One ship selected, or Alt held: those ships go there by themselves.
          // Otherwise the selection's fleets go there.
          const ships = [...this.view.selectedIds].map((id) => this.sim.getShip(id)).filter((s): s is ShipState => !!s && s.alive && !s.escaped && s.side === this.config.perspectiveSide);
          const moved = (ships.length === 1 || e.altKey) && ships.length
            ? this.moveShipsTo(ships, e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height)
            : !!this.moveSelectionTo(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
          if (moved) this.ping(e.clientX - rect.left, e.clientY - rect.top, 'move');
        }
      }
    };
    c.addEventListener('pointerdown', onDown, { signal });
    c.addEventListener('pointermove', onMove, { signal });
    c.addEventListener('pointerup', onUp, { signal });
    c.addEventListener('pointercancel', onUp, { signal });
    c.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      // The free camera has no distance to zoom: the wheel flies it along its view. A notch is 100 in most browsers.
      if (this.view.rig.mode === 'free') this.view.rig.freeDolly(Math.max(-4, Math.min(4, e.deltaY / 100)));
      else this.view.rig.zoom(e.deltaY);
    }, { passive: false, signal });
    c.addEventListener('dblclick', (e) => {
      const rect = c.getBoundingClientRect();
      const hit = this.pickContact(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
      if (hit) {
        this.focusOn(hit.id);
        this.select(hit.id);
      }
    }, { signal });
    this.onKeyDown = this.onKeyDown.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.onResize = this.onResize.bind(this);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('blur', this.clearKeys);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
  }

  private readonly clearKeys = () => this.keys.clear();

  toggleShortcuts(): void {
    this.clearKeys();
    this.hud.toggleShortcuts();
  }

  get cameraLook() { return GRADES[gradeOf(this.view.shotGrade ?? this.view.settings.grade)]; }
  get cameraLens() { return lensOf(this.view.settings.lens); }

  cycleOptics(changeLens:boolean): void {
    const g=this.app.prefs.graphics;
    if(changeLens){
      const lens=cycle(LENSES,this.cameraLens);
      this.view.rig.lens=this.view.settings.lens=g.lens=lens;
      this.hud.toast('EXTERIOR LENS   /   '+lens.toUpperCase()+'   ·   '+LENSES[lens]+'°');
    } else {
      const grade=cycle(GRADES,gradeOf(this.view.shotGrade ?? g.grade));
      this.studio.manualGrade();
      this.view.settings.grade=g.grade=grade;
      this.hud.toast('IMAGE   /   '+GRADES[grade].toUpperCase());
    }
    this.theatre.refresh();
    void this.app.savePrefs();
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (this.studio?.isOpen) return;
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (this.app.systemMap?.open) {
      if ((k === 'u' || k === 'escape') && !e.repeat) this.app.toggleSystemMap(false);
      if (k === ' ' && !e.repeat) { e.preventDefault(); this.togglePause(); }
      return;
    }
    if (this.hud.shortcutsOpen) {
      if (k === '?' || k === 'escape') {
        e.preventDefault();
        if (!e.repeat) this.toggleShortcuts();
      }
      return;
    }
    if (!this.hud.menuOpen && !this.theatre.active && this.hud.formationKey(e)) return;
    if ((e.target as HTMLElement)?.matches?.('input, textarea, select, [contenteditable=true]')) return;
    if (k === '?') {
      e.preventDefault();
      if (!e.repeat) this.toggleShortcuts();
      return;
    }
    if (this.hud.menuOpen && k !== 'escape') return;
    if (k === 'f8') {
      e.preventDefault();
      if (e.repeat || this.benchmark) return;
      // Read the resolved frame before the browser presents and discards it.
      // No persistent drawing buffer and no additional simulation tick.
      const canvas = this.view.renderer.domElement;
      this.view.render();
      if (this.studio.active) this.studio.composite();
      const stamp = `eclipse-${this.config.seed}-t${this.sim.tick}-${canvas.width}x${canvas.height}`;
      canvas.toBlob((image) => {
        if (!image) return this.app.toast('Unable to capture frame');
        const download = document.createElement('a');
        download.href = URL.createObjectURL(image);
        download.download = stamp + '.png';
        download.click();
        setTimeout(() => URL.revokeObjectURL(download.href), 60000);
      }, 'image/png');
      return;
    }
    if (k === ',' || k === '.') {
      if (!e.repeat) this.cycleOptics(k==='.');
      return;
    }
    if (k === 'u' && !this.theatre.active) {
      if (!e.repeat) {
        if (e.shiftKey && this.system) this.app.toggleSystemMap();
        else if (this.sensors.active) this.sensors.close();
        else this.sensors.open();
      }
      return;
    }
    if (this.sensors.active && k === 'escape') { this.sensors.close(); return; }
    if (k==='t' && e.shiftKey) {
      e.preventDefault();
      if (!e.repeat) { this.keys.clear(); this.studio.shuffle(); }
      return;
    }
    if (k==='i') {
      e.preventDefault();
      if (!e.repeat) { this.keys.clear(); if (e.shiftKey) this.studio.toggleRecording(); else this.studio.open(); }
      return;
    }
    this.keys.add(k);
    // The arrow keys turn the head in a seat: they must not also scroll a panel.
    if (k.startsWith('arrow') && this.view.rig.mode === 'cockpit') e.preventDefault();
    if (k === 'shift') this.keys.add('shift');
    switch (k) {
      case ' ':
        e.preventDefault();
        this.togglePause();
        break;
      case '+':
      case '=':
      case ']':
        this.setSpeed(this.speedIndex + 1);
        break;
      case '-':
      case '[':
        this.setSpeed(this.speedIndex - 1);
        break;
      case '/':
      case 'z':
        if (this.view.rig.mode === 'cinematic' && !this.studio.active) {
          e.preventDefault();
          if (e.repeat) break;
          if (k === '/') this.view.nextShot(true);
          else this.view.toggleShotHold();
          if (this.hudLevel === 'full') this.hud.toast(this.view.coverageName + ' · ' + (this.view.shotHeld ? 'Angle held' : this.view.shotLabel));
          this.hud.refresh();
        }
        if(k === 'z' && this.view.rig.mode==='gunnery' && !e.repeat){e.preventDefault();this.view.rig.toggleGunneryZoom();}
        break;
      case 'y':
        if (!e.repeat && !this.theatre.active) this.toggleWatch();
        break;
      case 'j':
      case 'k':
      case 'n':
        if (!e.repeat) this.browseShip(k === 'j' ? -1 : 1, k === 'n', e.shiftKey);
        break;
      case 'p':
        if (!e.repeat && !this.theatre.active) this.hud.togglePanels();
        break;
      case 'h':
        if (!e.repeat && !this.theatre.active) this.toggleHud();
        break;
      case 't':
        if (!e.repeat && this.view.rig.mode !== 'gunnery') this.setTheatre(!this.theatre.active);
        break;
      case 'b':
        if (!e.repeat) {
          this.areaMode = !this.areaMode;
          this.hud.toast(this.areaMode ? 'AREA SELECT ON · LEFT-DRAG MARKS SHIPS' : 'AREA SELECT OFF');
        }
        break;
      case 'o':
        if (!e.repeat) this.toggleOverlay();
        break;
      case '1':
        this.setCamera('tactical');
        break;
      case '2':
        if (!e.repeat) this.setCamera('cinematic');
        break;
      case '3':
        this.setCamera('follow');
        break;
      case '4':
        this.setCamera('free');
        break;
      case '5':
        this.setCamera('projectile');
        break;
      case '6':
        this.setCamera('reaper');
        break;
      case '7':
        this.setCamera('command');
        break;
      case '8':
        if (!e.repeat) this.setCamera('gunnery');
        break;
      case '9':
        if (!e.repeat) this.setCamera('cockpit');
        break;
      case '0':
        if (!e.repeat) this.setCamera('chase');
        break;
      case 'g':
        if (!e.repeat) this.toggleAutoGunCam();
        break;
      case 'c':
        if (!e.repeat) this.toggleHelm();
        break;
      case 'x':
        if (!e.repeat) this.holdSelection();
        break;
      case 'v':
        if (!e.repeat) this.rejoinSelection();
        break;
      case 'l':
        if (!e.repeat) this.armRailLine();
        break;
      case 'tab':
        e.preventDefault();
        this.selectFleet();
        break;
      case 'escape':
        if (e.repeat) break;
        if (this.theatre.active) this.setTheatre(false);
        else this.hud.toggleMenu();
        break;
      default:
        break;
    }
  }
  private onKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.key.toLowerCase());
  }
  private onResize(): void {
    this.resize();
  }

  resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.view.resize(w, h);
    this.overlay.resize(w, h, Math.min(window.devicePixelRatio, 2));
  }

  /** Armada and Four fleets start at deployment. The other benchmarks accelerate until contact. */
  startBenchmark(scene: BenchmarkScene): void {
    const run = new BenchmarkRun(scene, !!this.worker);
    this.benchmark = run;
    this.benchmarkGpu?.dispose();
    const gl = this.view.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    this.benchmarkRenderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    this.benchmarkGpu = new GpuTimer(gl, isSoftwareRenderer(this.benchmarkRenderer));
    if (run.workerPending) this.worker?.addEventListener('message', () => { run.workerPending = false; }, { once: true });
    this.paused = run.fromDeployment;
    this.setSpeed(run.fromDeployment ? SPEEDS.indexOf(1) : SPEEDS.length - 1);
    this.setCamera('tactical');
  }

  private benchmarkFrame(run: BenchmarkRun, now: number, sample: FrameSample): void {
    const step = run.frame(now, sample, this.sim);
    if (step === 'start') {
      run.ships = this.sim.ships.filter((ship) => ship.alive && !ship.escaped).length;
      if (run.fromDeployment) {
        this.paused = false;
        this.resetWorkerClock();
        this.app.toast(`${run.scene === 'armada' ? 'ARMADA' : 'FOUR FLEETS'} · ${ARMADA_MEASURE_SECONDS} SECONDS AT 1× · KEEP THIS TAB ACTIVE`);
      }
      this.setSpeed(SPEEDS.indexOf(1));
    }
    if (step !== 'report') return;
    this.benchmark = undefined;
    this.paused = true;
    const renderer = this.view.renderer;
    this.benchmarkGpu?.poll(run.samples);
    const gpuCoverage = this.benchmarkGpu?.finish();
    this.benchmarkGpu = undefined;
    const graphics = this.app.prefs.graphics;
    const { bloom } = graphics;
    const gl = renderer.getContext();
    this.app.showBenchmarkReport(summariseBenchmark(run.samples, {
      scene: BENCHMARK_SCENES[run.scene].label,
      deployment: BENCHMARK_SCENES[run.scene].deployment,
      ships: run.ships,
      ...run.measuredTime(now, this.sim),
      build: {
        version: __APP_VERSION__,
        source: document.querySelector<HTMLMetaElement>('meta[name="eclipse-source"]')?.content || 'unversioned',
        capturedUTC: new Date().toISOString(),
      },
      scenario: { benchmark: run.scene, seed: this.config.seed, rules: this.config.rules.id, environment: this.config.environment },
      gpuCoverage,
      renderSettings: {
        nativePixelRatio: window.devicePixelRatio, requestedScale: graphics.quality === 'ultra' ? graphics.renderScale ?? 1 : 1,
        eclipse: eclipseEnabled(), shadows: renderer.shadowMap.enabled, lod: graphics.lod !== false,
        engineGlow: graphics.showEngineGlow, reducedFlash: !!graphics.reducedFlash,
      },
      quality: graphics.quality,
      bloom: bloom === undefined ? 'auto' : bloom ? 'on' : 'off',
      simulationThread: this.remote ? 'its own thread' : 'the main thread',
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
      pixelRatio: renderer.getPixelRatio(),
      renderer: this.benchmarkRenderer,
      triangles: this.view.triangles,
    }), run.scene, run.samples);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.benchmarkGpu?.dispose();
    this.benchmarkGpu = undefined;
    this.input.abort();
    this.sim.onEvent = undefined;
    document.removeEventListener('visibilitychange', this.resetWorkerClock);
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('blur', this.clearKeys);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    this.hud.closeFormation();
    this.hud.root.remove();
    document.body.classList.remove('hud-none');
    this.gunneryOverlay.root.remove();
    this.cockpitOverlay.root.remove();
    this.sensorWash.remove();
    this.app.overlayCanvas.style.clipPath = '';
    this.studio.dispose();
    this.theatre.dispose();
    this.areaBox.remove();
    this.helmBox.remove();
    // The beds that sounded for the ship the camera was with fall silent with the battle.
    audio.setScene({ seat: 'none', thrust: 0, alert: 0 }, 0);
    this.acoustics.stopStreams();
    audio.stopConvergence();
    this.view.dispose();
    this.worker?.terminate();
    this.overlay.resize(1, 1, 1);
  }
}

export class App {
  system?: SystemBattle;
  systemMap?: SystemMap;
  readonly ui: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly overlayCanvas: HTMLCanvasElement;
  prefs: Preferences = { ...DEFAULT_PREFERENCES };
  customTimelines: RuleSet[] = [];
  history: BattleResult[] = [];
  battle?: BattleController;
  lastBattle?: LastBattle;
  screen: ScreenName = 'menu';
  campaign?: CampaignState;
  postwar?: PostWarState;
  civilization?: CivilizationState;
  civilizationBackup?: CivilizationState;
  civilizationBattleConfig?: BattleConfig;
  /** Set when returning to the campaign screen after a fought battle. */
  campaignResume = false;
  private toastTimer = 0;
  private toastElement?: HTMLElement;

  constructor() {
    this.ui = document.getElementById('ui')!;
    this.canvas = document.getElementById('battle-canvas') as HTMLCanvasElement;
    this.overlayCanvas = document.getElementById('overlay-canvas') as HTMLCanvasElement;
    // Acquire a context only on a gesture. A device interruption, background
    // tab or restored page can later suspend that same context while the
    // simulation is still running. Retry on return and on the next gesture.
    const unlock = () => {
      if (audio.ready) { audio.resumeIfInterrupted(); return; }
      audio.settings = { ...this.prefs.audio };
      audio.init();
      audio.applySettings();
    };
    const recover = () => { if (!document.hidden) audio.resumeIfInterrupted(); };
    document.addEventListener('visibilitychange', recover);
    window.addEventListener('pageshow', recover);
    window.addEventListener('focus', recover);
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    this.ui.addEventListener('change', (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLSelectElement ||
        (target instanceof HTMLInputElement && (target.type === 'range' || target.type === 'checkbox'))) {
        this.playUi('ui_click');
      }
    });
  }

  async init(): Promise<void> {
    const stored = await storage.get<Partial<Preferences> | undefined>('preferences', undefined);
    const savedPreferences = stored ?? DEFAULT_PREFERENCES;
    this.prefs = { ...DEFAULT_PREFERENCES, ...savedPreferences };
    this.prefs.uiScale = normaliseUiScale(savedPreferences?.uiScale, window.innerWidth);
    applyUiScale(this.ui, this.prefs.uiScale);
    this.prefs.graphics = { ...DEFAULT_PREFERENCES.graphics, ...this.prefs.graphics };
    this.prefs.audio = { ...DEFAULT_PREFERENCES.audio, ...this.prefs.audio };
    // The local launcher opens the game with ?profile=local-gpu: apply the local-hardware profile the first time.
    if ((!stored && (location.protocol === 'file:' || import.meta.env.PROD)) ||
        shouldApplyLocalGpuProfile(window.location.search, this.prefs)) {
      this.prefs = applyLocalGpuProfile(this.prefs);
      void this.savePrefs();
    }
    configureEclipse(this.prefs.graphics.quality === 'ultra');
    this.prefs.overlayIndependent = this.prefs.overlayIndependent === true;
    if (!['auto', 'dots', 'ships', 'fleets'].includes(this.prefs.overlayDetail)) this.prefs.overlayDetail = 'auto';
    this.customTimelines = await storage.get('customTimelines', []);
    this.history = await storage.get('battleHistory', []);
    this.civilization = normalizeCivilizationState(await storage.get('civilization', undefined));
    this.civilizationBackup = normalizeCivilizationState(await storage.get('civilizationBackup', undefined));
    const pendingConfig = await storage.get<BattleConfig | undefined>('civilizationBattle', undefined);
    if (pendingConfig && typeof pendingConfig === 'object' && pendingConfig.id === this.civilization?.pendingBattle?.id && Array.isArray(pendingConfig.fleets)) this.civilizationBattleConfig = pendingConfig;
    audio.settings = { ...this.prefs.audio };
    audio.applySettings();
    this.show('menu');
    installShipReferenceInspector();
    // ?benchmark=standard, large, armada or four-fleets starts the corresponding benchmark immediately.
    const params = new URLSearchParams(window.location.search);
    const wanted = params.get('benchmark');
    if (wanted === 'standard' || wanted === 'large' || wanted === 'armada' || wanted === 'four-fleets') this.runBenchmark(wanted);
    else if (params.get('ship')) this.show('database', {
      ship: params.get('ship'), pose: params.get('pose'), expand: params.get('expand') === '1',
    });
    document.getElementById('boot')?.classList.add('hidden');
  }

  // ------------------------------------------------------------- timelines

  allTimelines(): RuleSet[] {
    return [...PRESETS, ...this.customTimelines];
  }
  getTimeline(id: string): RuleSet {
    const c = this.customTimelines.find((t) => t.id === id);
    if (c) return cloneRules(c);
    try {
      return getPreset(id);
    } catch {
      return getPreset('canon_me3');
    }
  }
  currentRules(): RuleSet {
    return this.getTimeline(this.prefs.lastTimelineId);
  }
  selectTimeline(id: string): void {
    this.prefs.lastTimelineId = id;
    void this.savePrefs();
  }
  saveCustomTimeline(rules: RuleSet): void {
    const i = this.customTimelines.findIndex((t) => t.id === rules.id);
    if (i >= 0) this.customTimelines[i] = rules;
    else this.customTimelines.push(rules);
    void storage.set('customTimelines', this.customTimelines);
  }
  deleteCustomTimeline(id: string): void {
    this.customTimelines = this.customTimelines.filter((t) => t.id !== id);
    if (this.prefs.lastTimelineId === id) this.prefs.lastTimelineId = 'canon_me3';
    void storage.set('customTimelines', this.customTimelines);
  }

  async savePrefs(): Promise<void> {
    configureEclipse(this.prefs.graphics.quality === 'ultra');
    applyUiScale(this.ui, this.prefs.uiScale);
    audio.settings = { ...this.prefs.audio };
    audio.applySettings();
    await storage.set('preferences', this.prefs);
  }

  playUi(id: SoundId): void {
    audio.play(id);
  }

  // ---------------------------------------------------------------- screens

  show(screen: ScreenName, params?: unknown): void {
    if (screen !== this.screen && screen !== 'battle') this.playUi('ui_open');
    if (screen !== 'battle') this.endSystem();
    if (screen !== 'battle' && this.battle) {
      this.battle.dispose();
      this.battle = undefined;
      this.canvas.style.visibility = 'hidden';
    }
    this.screen = screen;
    clear(this.ui);
    let node: HTMLElement;
    switch (screen) {
      case 'menu':
        node = renderMenu(this);
        break;
      case 'ground':
        node = renderGroundBuilder(this, params as Parameters<typeof renderGroundBuilder>[1]);
        break;
      case 'sol':
        node = renderSol(this);
        break;
      case 'briefing':
        node = renderBriefing(this, params as Parameters<typeof renderBriefing>[1]);
        break;
      case 'results':
        node = renderResults(this);
        break;
      case 'comparison':
        node = renderComparison(this, params as { report?: ComparisonReport } | undefined);
        break;
      case 'codex':
        node = renderCodex(this);
        break;
      case 'database':
        node = renderDatabase(this, params as Parameters<typeof renderDatabase>[1]);
        break;
      case 'custom':
        node = renderCustom(this, params as { template?: CustomBattleInput } | undefined);
        break;
      case 'timelines':
        node = renderTimelines(this, params as { editId?: string } | undefined);
        break;
      case 'settings':
        node = renderSettings(this);
        break;
      case 'campaign_setup':
        node = renderCampaignSetup(this);
        break;
      case 'campaign':
        node = this.campaign ? renderCampaign(this, this.campaign) : renderMenu(this);
        break;
      case 'postwar':
        node = this.postwar ? renderPostWar(this, this.postwar) : renderMenu(this);
        break;
      case 'saves':
        node = renderSaves(this, params as { saveCurrent?: 'campaign' | 'postwar' } | undefined);
        break;
      case 'war_films':
        node = renderWarFilms(this,params as FilmPage|undefined);
        break;
      case 'apex_war':
        node = renderApexWar(this, typeof params === 'string' ? params : undefined);
        break;
      case 'arrival':
        node = renderArrival(this);
        break;
      case 'convergence':
        node = renderConvergence(this);
        break;
      case 'au_hub':
        node = renderAuHub(this);
        break;
      case 'civilization':
        node = renderCivilization(this, params as { found?: boolean; origin?: CivilizationOrigin } | undefined);
        break;
      case 'battle':
        node = el('div');
        break;
    }
    node.dataset.screen = screen;
    this.ui.appendChild(node);
  }

  /** Start (or replay) a battle. */
  startCampaign(opts: CampaignOptions): void {
    this.campaign = createCampaign(opts);
    void storage.set('campaign', this.campaign);
    this.show('campaign');
  }

  startPostWar(rules: RuleSet, seed: number): void {
    this.postwar = createPostWar(rules, seed);
    void storage.set('postwar', this.postwar);
    this.show('postwar');
  }

  async loadPostWar(): Promise<boolean> {
    const saved = await storage.get<PostWarState | undefined>('postwar', undefined);
    if (!saved || typeof saved !== 'object' || !saved.metrics) return false;
    this.postwar = saved;
    this.show('postwar');
    return true;
  }

  async loadCampaign(): Promise<boolean> {
    const saved = await storage.get<CampaignState | undefined>('campaign', undefined);
    if (!saved || typeof saved !== 'object' || !saved.systems || !saved.fleets) return false;
    this.resumeCampaign(saved);
    return true;
  }

  /** Resume a campaign from slot data: it becomes the active game and the autosave. */
  resumeCampaign(state: CampaignState): void {
    this.campaign = normaliseCampaign(state);
    void storage.set('campaign', this.campaign);
    this.show('campaign');
  }

  resumePostWar(state: PostWarState): void {
    this.postwar = state;
    void storage.set('postwar', this.postwar);
    this.show('postwar');
  }

  startBattle(config: BattleConfig, opts: { replay?: boolean; comparison?: ComparisonReport; comparisonSide?: 'a' | 'b'; campaign?: CampaignBattleLink; civilization?: CivilizationBattleLink; system?: { battle: SystemBattle; site: string } } = {}): void {
    if (!opts.system) this.endSystem();
    const previous = this.screen;
    const oldNodes = Array.from(this.ui.childNodes);
    if (this.battle) this.battle.dispose();
    this.battle = undefined;
    try {
      // A replay is the battle that was fought: it keeps the Oculus that battle had.
      if (!opts.replay && !opts.system && !config.scenarioId.startsWith('apex-')) config = withOculus(config, this.prefs.reaperOculus ?? OCULUS_DEFAULT);
      // No clock on a battle unless its setup asked for one. A replay keeps whatever the battle it records had.
      if (!opts.replay && !config.worldState?.timeLimit) config = { ...config, worldState: { ...config.worldState, timeLimit: 'none' } };
      clear(this.ui);
      this.screen = 'battle';
      this.canvas.style.visibility = 'visible';
      const controller = new BattleController(this, config, this.canvas, this.overlayCanvas, !!opts.replay, opts.system);
      this.battle = controller;
      this.ui.appendChild(controller.hud.root);
      if (config.scenarioId === CONVERGENCE && config.worldState?.operation_view === 'cinematic') controller.toggleWatch();
      controller.hud.setComparison(opts.comparison, opts.comparisonSide);
      controller.campaignLink = opts.campaign;
      controller.civilizationLink = opts.civilization;
      if (!opts.system && !config.scenarioId.startsWith('apex-') && config.scenarioId !== 'campaign') {
        this.prefs.lastScenarioId = config.scenarioId;
        void this.savePrefs();
      }
    } catch (error) {
      this.battle?.dispose();
      this.battle = undefined;
      this.endSystem();
      this.canvas.style.visibility = 'hidden';
      if (previous === 'battle' || !oldNodes.length) this.show('menu');
      else { this.ui.replaceChildren(...oldNodes); this.screen = previous; }
      console.error('Deployment failed', error);
      this.toast('DEPLOYMENT FAILED  /  ' + (error instanceof Error ? error.message : 'Check the fleet setup and graphics settings'));
    }
  }

  startSystem(config: SystemConfig): void {
    this.endSystem();
    // The Reapers fly Oculus as the player has set, as in any battle started from the game.
    const each = OCULUS_PER_SHIP[this.prefs.reaperOculus ?? OCULUS_DEFAULT];
    if (each !== undefined) config = { ...config, fleets: config.fleets.map((f) => (f.faction === 'reaper' && f.oculus === undefined ? { ...f, oculus: each } : f)) };
    const system = new SystemBattle(config);
    this.system = system;
    this.systemMap = new SystemMap(system, {
      viewSite: (site) => this.viewSite(site),
      close: () => this.toggleSystemMap(false),
      currentSite: () => this.battle?.system?.site,
      toast: (text) => this.toast(text),
      menu: () => this.show('menu'),
      enterSite: (site) => this.viewSite(site, true),
    });
    this.viewSite(config.startSite ?? config.objectiveSite);
    this.toast('SHIFT + U   /   SOL SYSTEM MAP');
  }

  /** The Sol battle, under the timeline the player last chose (Strict Lore fields it without the invented emplacements). */
  startSolSystem(id?: string): void {
    this.playUi('ui_confirm');
    const scenario = SOL_SCENARIOS.find((s) => s.id === id) ?? SOL_SCENARIOS[0];
    this.startSystem(scenario.build(this.getTimeline(this.prefs.lastTimelineId), Math.floor(Math.random() * 100000)));
  }

  /** Go down into the battle at a place of the system battle. */
  viewSite(site: string, onPlot = false): void {
    const system = this.system, sim = system?.simAt(site);
    if (!system || !sim) { this.toast('NOTHING HAS BEEN THERE YET'); return; }
    // The map stays up over the change of place and clears once the place is on the screen behind it.
    if (this.battle?.system?.site !== site) {
      const was = this.battle?.system ? { speedIndex: this.battle.speedIndex, paused: this.battle.paused } : undefined;
      this.startBattle(sim.config, { system: { battle: system, site } });
      if (was && this.battle) { this.battle.speedIndex = was.speedIndex; this.battle.paused = was.paused; }
      if (this.systemMap) document.body.appendChild(this.systemMap.root);
    }
    // Wheeled in on from the map: the place is entered as the map left it, pulled right back on its own plot, so
    // that the wheel goes on in from there. Asked for by name: its ordinary view.
    if (onPlot && this.battle) { this.battle.sensors.open(); this.systemMap?.show(false); }
    else this.systemMap?.show(false);
  }

  /** Open or close the system map over the battle. Time goes on while it is open. */
  toggleSystemMap(on?: boolean, at?: string): void {
    const map = this.systemMap;
    if (!map || !this.system) return;
    if (!map.root.isConnected) document.body.appendChild(map.root);
    map.show(on ?? !map.open, at);
  }

  private endSystem(): void {
    this.systemMap?.dispose();
    this.systemMap = undefined;
    this.system = undefined;
  }

  recordOperation(id: string, outcome: string): void {
    if (!APEX_CAMPAIGN.some(op => op.id === id)) return;
    this.prefs.apexRecord = { ...this.prefs.apexRecord, [id]: outcome };
    void this.savePrefs();
  }

  /** Called by the HUD when a battle ends and the player views results. */
  finishBattle(comparison?: ComparisonReport, comparisonSide?: 'a' | 'b'): void {
    const b = this.battle;
    if (!b || !b.sim.result) return;
    this.lastBattle = { sim: b.sim, result: b.sim.result, config: b.config, comparison, comparisonSide, campaign: b.campaignLink, civilization: b.civilizationLink };
    if (!b.isReplay && b.civilizationLink?.civilizationId === this.civilization?.id && this.civilization) {
      const survivors: Record<string, number> = {};
      for (const ship of b.sim.ships) if (ship.fleetId === 'custom-a' && ship.alive) survivors[ship.classId] = (survivors[ship.classId] ?? 0) + 1;
      const applied = applyCivilizationBattleResult(this.civilization, b.sim.result, survivors);
      if (applied.ok) { this.civilizationBattleConfig = undefined; void this.saveCivilization(); }
      else this.toast(applied.reason ?? 'CIVILIZATION RESULT COULD NOT BE APPLIED');
    }
    if (b.campaignLink && b.campaignLink.state.pending) {
      applyEngagementResult(b.campaignLink.state, b.campaignLink.pending, b.sim.result);
      this.campaign = b.campaignLink.state;
      this.campaignResume = true;
      void storage.set('campaign', this.campaign);
    }
    if (!b.isReplay) {
      if (b.config.scenarioId.startsWith('apex-'))
        this.recordOperation(b.config.scenarioId.slice(5), b.sim.result.outcome + ' · seed ' + b.config.seed + ' · ' + Number(b.config.worldState?.campaignScale ?? 1)*100 + '%');
      this.history.push(b.sim.result);
      this.history = this.history.slice(-50);
      void storage.set('battleHistory', this.history);
    }
    this.show('results');
  }

  async saveCivilization(): Promise<void> {
    await storage.set('civilization', this.civilization ?? null);
    await storage.set('civilizationBackup', this.civilizationBackup ?? null);
    await storage.set('civilizationBattle', this.civilizationBattleConfig ?? null);
  }

  foundCivilization(input: CivilizationInput): void {
    if (this.civilization?.pendingBattle) return this.toast('RESOLVE OR CANCEL THE PENDING ENGAGEMENT FIRST');
    this.adoptCivilization(createCivilization(input));
  }

  adoptCivilization(state: CivilizationState): void {
    if (this.civilization?.pendingBattle) return this.toast('RESOLVE OR CANCEL THE PENDING ENGAGEMENT FIRST');
    const safe = normalizeCivilizationState(state); if (!safe) return this.toast('INVALID CIVILIZATION');
    this.civilizationBackup = this.civilization;
    this.civilization = safe; this.civilizationBattleConfig = undefined;
    void this.saveCivilization(); this.show('civilization');
  }

  restoreCivilizationBackup(): void {
    if (this.civilization?.pendingBattle || !this.civilizationBackup) return;
    const previous = this.civilization; this.civilization = this.civilizationBackup; this.civilizationBackup = previous;
    this.civilizationBattleConfig = undefined;
    void this.saveCivilization(); this.show('civilization');
  }

  cancelCivilizationDeployment(): void {
    const state = this.civilization; if (!state?.pendingBattle) return;
    const result = cancelCivilizationBattle(state, state.pendingBattle.id);
    if (!result.ok) return this.toast(result.reason ?? 'NO PENDING DEPLOYMENT');
    this.civilizationBattleConfig = undefined; void this.saveCivilization();
  }

  startCivilizationBattle(encounter: 'patrol' | 'harvest' | 'invasion' | 'skynet' = 'harvest'): void {
    const state = this.civilization; if (!state) return;
    if (state.pendingBattle) {
      if (this.civilizationBattleConfig?.id !== state.pendingBattle.id) return this.toast('PENDING BATTLE CONFIGURATION MISSING; CANCEL ITS DEPLOYMENT TO CONTINUE');
      this.startBattle(this.civilizationBattleConfig, { civilization: { civilizationId: state.id } }); return;
    }
    const launch = beginCivilizationBattle(state);
    if (!launch.ok || !launch.battle) return this.toast(launch.reason ?? 'FLEET UNAVAILABLE');
    const enemy: CustomFleetInput = encounter === 'skynet'
      ? { faction: 'skynet', name: 'Skynet orbital machines', formation: 'strike_wedge', counts: { skynet_hunter: 8, skynet_harvester: 1 } }
      : { faction: 'reaper', name: 'Reaper harvest force', formation: 'strike_wedge', counts: encounter === 'patrol' ? { reaper_destroyer: 2 } : encounter === 'invasion' ? { reaper_capital: 4, reaper_destroyer: 8 } : { reaper_capital: 1, reaper_destroyer: 4 } };
    const rulesId = state.faction === 'past_cycle' ? 'past_cycles' : 'player_civilization';
    try {
      const cfg = buildCustomBattle({ seed: launch.battle.seed, rulesId, rosterMode: encounter === 'skynet' ? 'multiverse' : 'mass_effect', environment: 'deep_space', startingDistanceKm: 90, maxDuration: 300, sideA: launch.battle.fleet, sideB: enemy });
      cfg.id = launch.battle.id; cfg.name = `${state.name} — engagement ${state.battleSerial}`;
      this.civilizationBattleConfig = cfg; void this.saveCivilization();
      this.startBattle(cfg, { civilization: { civilizationId: state.id } });
    } catch (error) {
      cancelCivilizationBattle(state, launch.battle.id); void this.saveCivilization(); this.toast(error instanceof Error ? error.message : 'CIVILIZATION LAUNCH FAILED');
    }
  }

  /** Run a fixed battle and report what its frames cost on this machine (see benchmark.ts). */
  runBenchmark(scene: BenchmarkScene): void {
    this.benchmarkReport = undefined;
    const config = scene === 'armada' ? armadaBenchmarkConfig()
      : scene === 'four-fleets' ? fourFleetBenchmarkConfig()
      : scene === 'standard' ? buildScenario('final_battle_of_earth', 'prime_apex', 1)
      : buildCustomBattle({ seed: 42, rulesId: 'prime_apex', environment: 'deep_space', startingDistanceKm: 60, maxDuration: 600,
        sideA: { faction: 'alliance', name: 'Alliance line', formation: 'line_abreast', counts: { alliance_dreadnought: 144, alliance_cruiser: 432, alliance_frigate: 720 } },
        sideB: { faction: 'reaper', name: 'Reaper pressure', formation: 'strike_wedge', counts: { reaper_capital: 192, reaper_destroyer: 720 } } });
    this.startBattle(config, { replay: true });
    this.battle!.startBenchmark(scene);
    this.toast(scene === 'armada' ? 'ARMADA · DEPLOYING 4,096 SHIPS'
      : scene === 'four-fleets' ? 'FOUR FLEETS · DEPLOYING 12,351 SHIPS'
      : 'THE FLEETS CLOSE, THEN 30 SECONDS ARE MEASURED');
  }

  /** The last benchmark report, for anything that drives the page from outside. */
  benchmarkReport?: BenchmarkReport;

  showBenchmarkReport(report: BenchmarkReport, scene: BenchmarkScene, trace: readonly FrameSample[]): void {
    this.benchmarkReport = report;
    const text = formatBenchmark(report);
    const copied = el('span', { class: 'dim', style: { marginLeft: '10px' } });
    // No more frames are needed. Release the worker, HUD and GPU resources
    // before presenting the report, including any transient comms overlays.
    this.battle?.dispose();
    this.canvas.style.visibility = 'hidden';
    clear(this.ui);
    const stat = (name: string, value: string, detail: string) => el('div', {}, [
      el('span', {}, name), el('strong', {}, value), el('small', {}, detail),
    ]);
    const rate = report.simulation;
    const panel = el('div', { class: 'screen pace-result', 'data-screen': 'benchmark-report' }, [
      el('div', { class: 'panel' }, [
        el('div', { class: 'panel-title' }, 'BENCHMARK RESULT'),
        el('h2', {}, report.scene),
        el('p', { class: 'dim' }, [
          report.deployment ? report.deployment + ' · ' : `${report.ships.toLocaleString('en-US')} active · Seed ${report.scenario?.seed} · `,
          `${report.width} × ${report.height} · ${report.quality.toUpperCase()} · ${report.seconds.toFixed(2)} s measured`,
        ]),
        el('div', { class: 'pace-metrics' }, [
          rate ? stat('Simulation pace', `${rate.pace.toFixed(3)}×`, `${rate.ticks.toLocaleString('en-US')} ticks · ${rate.seconds.toFixed(2)} s simulated`)
            : stat('Active ships at start', report.ships.toLocaleString('en-US'), 'Measured from first contact'),
          stat('Average FPS', String(report.fps.average), `1% low · ${report.fps.onePercentLow} FPS`),
          stat('Frame time · p95', `${report.frameMs.p95} ms`, `Median · ${report.frameMs.median} ms`),
        ]),
        report.gpuMs ? el('p', { class: 'dim' },
          `GPU render · ${report.gpuMs.median} ms median · ${report.gpuMs.p95} ms p95 · ${report.gpuMs.samples} of ${report.frames} frames`) : null,
        report.software ? el('p', { class: 'pace-warning' }, 'Software rendering detected. Check browser graphics acceleration before comparing GPU performance.') : null,
        el('details', {}, [
          el('summary', {}, 'Full report and renderer details'),
          el('pre', { class: 'selectable', 'data-benchmark': 'text' }, text),
        ]),
        el('div', { class: 'row' }, [
          el('button', { class: 'btn', 'data-action': 'benchmark-copy', onclick: () => {
            const fallback = () => {
              panel.querySelector('details')!.open = true;
              copied.textContent = 'Select the full report to copy it.';
            };
            if (!navigator.clipboard) return fallback();
            void navigator.clipboard.writeText(text).then(() => { copied.textContent = 'Copied.'; }, fallback);
          } }, 'Copy result'),
          el('button', { class: 'btn', 'data-action': 'benchmark-json', onclick: () => {
            const url = URL.createObjectURL(new Blob([benchmarkJson(report, trace)], { type: 'application/json' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = `eclipse-${scene}-${Date.now()}.json`;
            link.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
          } }, 'Save JSON'),
          el('button', { class: 'btn', 'data-action': 'benchmark-again', onclick: () => this.runBenchmark(scene) }, 'Run again'),
          el('button', { class: 'btn', 'data-action': 'benchmark-close', onclick: () => this.show('settings') }, 'Close'),
          copied,
        ]),
      ]),
    ]);
    this.ui.appendChild(panel);
  }

  toast(text: string): void {
    this.toastElement?.remove();
    const t = el('div', { class: 'toast' }, text);
    this.toastElement = t;
    this.ui.appendChild(t);
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      t.remove();
      this.toastElement = undefined;
      this.toastTimer = 0;
    }, 2200);
  }
}
