import { SectorTroops } from './sectorTroops';
import { attachScar, farPlate, plateAt, trackScars, type Plate } from './armourContact';
import { battleDensity, eclipseEnabled } from './eclipse';
import { SolarRig, solarHull } from './eclipseLight';
import { FilmFinish, LENSES, lensOf, type Grade, type Lens } from './optics';
import { LongShot } from './longShot';
import * as THREE from 'three';
import { Rng } from '@/core/rng';
import { BattleOptics } from './battleOptics';
import { CinematicClearance } from './cinematicClearance';
import { cinematicWing, planCoverage, DirectorRoster, COVERAGE_STYLES, COVERAGE_LABELS, STAGING_LABELS, type CoverageStyle, type ShotKind } from './director';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { BattleLike } from '@/simulation/battleLike';
import { StreamRunout } from './streamRunout';
import { streamPressure } from '@/core/streamProfile';
import { SIM_DT } from '@/simulation/battle';
import type { BattleEvent, ShipState, WeaponState } from '@/simulation/types';
import { getFaction } from '@/data/factions';
import { CameraRig, type CameraSubject, type CinematicFrame, type ShotMove } from './cameras';
import type { FilmFrame } from '@/director/types';
import { filmMode, FilmSubjects } from './filmCamera';
import { CONVERGENCE, EARTH_REPLY_DELAY, EARTH_REPLY_DURATION, LAST_RELIEF } from '@/scenarios/convergence';
import { KlendagonEffect } from './klendagonEffect';
import { NovaBurst } from './novaBurst';
import { coalitionWing, ConvergenceArrival } from './convergenceArrival';
import { frameJump, type Jump } from './arrivalCamera';
import { FtlTransit } from './ftlTransit';
import { EffectsSystem, type BeamLook } from './effects';
import type { DetonationMoment } from './nuclear';
import { battleLocation } from './locations';
import { buildEnvironment, disposeEnvironment, type EnvironmentBuild } from './environment';
import { KM } from './geometry';
import { BeamContactPose, type HullContact } from './beamContactPose';
import { instantiateShip, getShipTemplate, hasModel, type BuiltShip } from './ships';
import { BreachEffects } from './breach';
import { MoltenStreams, placeStreamTip } from './moltenStream';
import { BARRIER_EFFICIENCY, isReaperStream } from '@/data/weapons';
import { SHIP_CLASSES } from '@/data/ships';
import { InstancedFleet } from './instancedFleet';
import { fleetThreshold, inspectSelection } from './fleetScale';
import { createRefit } from './refit';
import { finishHull } from './finish';
import { DETAIL_MESH_NAMES, lodLevelSquared, type LodLevel } from './lod';
import { detailReach } from '@/core/hardwareProfile';
import { CHARGE_LEAD, chargeShare, MAC_HEAVY, projectorWeight, engineGlowSize, explosionSize, farPointBrightness, muzzleFlashSize, tracerColour } from './visualWeight';
import { pointOnLevel, rectContains, type ScreenRect } from '@/ui/areaOrders';
import { canopyPitch, cockpitStyle, seatFor, type Seat } from './cockpit';
import { fitBridgeSeat, fitCanopySeat, readHull } from './seatFit';
import { AllianceCanopy } from './interior/canopy';
import { InteriorView } from './interior/interiorView';
import { weaponBeamOrigin, weaponFlashPose, weaponMuzzleInto } from './weaponFlash';
import { weaponWorldOffset } from '@/simulation/fireControl';
import { primaryGunneryMount,isMainGunShot,gunneryFrame } from './gunnery';
import { attitudeOffset, drawnUp, hullAttitude, turnBank } from './attitude';
import { buildPlume, plumeMaterial } from './plumes';
import { animateReaperRig, captureReaperRig, isArticulatedReaper, selectReaperRigDetail, type ReaperRig } from './reaperMotion';
import { collectLimbs } from './breakup';
import { deathLight, deathList, isStagedDeath } from './deathSequence';
import { DAMAGE_LEVELS, WOUND_THRESHOLD, damageLook, destructionPlan, woundWidth, type DeathCause, type DestructionBurst, type DestructionPlan, type FatalBlow, type HullBox } from './destruction';
import { CORE_STRIKE_FRACTION, crossesCore, MAX_WOUNDS, addWound, coolWounds, createHullDamage, damageHull, disposeHullDamage, isPlating, woundCount, type HullDamage } from './hullDamage';
import { isSurfaceGun } from '@/simulation/surface';
import { SurfaceFX } from './surfaceFX';
import { HarbourLift } from './harbourLift';
import { VancouverDirector, type CityTake, type CityCategory } from './vancouverDirector';
import { VancouverCity } from './vancouverCity';
import { poseWalker, getWalkerAttitude, collapseWalker } from './surfaceWalker';
import { grounded, walkingRig, cityGun } from '@/simulation/vancouver';
import { groundUnit, type GroundUnit } from '@/simulation/homeGuard';
import { HomeGuard } from './homeGuard';
import { Aurora } from './aurora';
import { SurfaceWorks } from './surfaceWorks';
import { DefenceGrid } from './defenceGrid';
import { DAMAGE_ONSET, REAPER_SEAM_MESHES, reaperDamageGlow, type ReaperDamageGlow } from './damageGlow';
import { EmitterLightPool, approachHeat, easeEmitterCharge, emitterGather, emitterTarget } from './emitterLights';
import { bloomFor, createBloomPipeline, type BloomPipeline } from './bloom';
import { TONE_EXPOSURE } from './sceneColour';

/**
 * Binds a BattleSimulation to a Three.js scene. The simulation owns all
 * state; this class only reads it (with interpolation between fixed steps)
 * and reacts to its events.
 */

// A system site can already have fought for minutes when the player enters.
// Keep historical casualties in the simulation, out of visual initialization.
export function deploymentRoster<T extends Pick<ShipState, 'alive' | 'escaped' | 'side' | 'role'>>(
  ships: readonly T[], side: ShipState['side'],
) {
  const live = ships.filter(s => s.alive && !s.escaped);
  const own = live.filter(s => s.side === side && s.role !== 'fighter');
  if (own.length) return { live, frame: own };
  const line = live.filter(s => s.role !== 'fighter');
  return { live, frame: line.length ? line : live };
}

const RECOIL = new THREE.Euler(), LEVER = new THREE.Vector3();

export interface ShipVisual {
  lunarShotAt?: number;
  ship: ShipState;
  built: BuiltShip;
  glows: THREE.Sprite[];
  /** The light its drives throw astern (plumes.ts): one mesh for all of them. Reapers have none. */
  plume?: THREE.Mesh;
  dying?: { timer: number; plan: DestructionPlan; next: number; shown: boolean; seamBase?: number[]; glowBase?: number[] };
  removed: boolean;
  /** It has been hit where the view could see: its scars are where those rounds landed. */
  witnessed?: boolean;
  /** How far the last blows have turned it from its attitude, and how fast (radians). Reapers. */
  recoil?: { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number };
  /** Whether the hull has its own materials (made the first time it is hurt). */
  tinted: boolean;
  /** The damage this hull is drawn with (hullDamage.ts): wounds, scorching, fire inside. Its own materials share it. */
  damage?: HullDamage;
  /** Actual hull loss during one observed stream, counted once per tick. */
  scour?: { source: string; fired: number; tick: number; total: number; exited: boolean };
  /** Its lights and its drive, with the brightness each had intact: they flicker and fail as the hull does. */
  lightMats?: { mat: THREE.MeshStandardMaterial; base: number }[];
  driveMats?: { mat: THREE.MeshStandardMaterial; base: number }[];
  /** Its plating, for finding the place on it a blow fell. */
  plating?: THREE.Mesh[];
  /** The last blow that reached the hull: if it dies of it, how it dies (destruction.ts). */
  blow?: FatalBlow & { t: number };
  /** Light inside the hull from a warhead that has just gone off in it; it dies away. */
  innerFlash?: number;
  /** Combat time of the last close view. Batched or hidden armour cools on return. */
  lastScarTime?: number;
  nextVent?: number;
  /** Wounds given to a hull that came into view already hurt (each tried once, wherever it fell). */
  scars?: number;
  /** Reaper damage response: its own seam materials (cloned with the tint). */
  seamMats?: THREE.MeshStandardMaterial[];
  seamPower?: number[];
  /** Current level of detail. */
  lod: LodLevel;
  refit?: THREE.Group;
  reaperRig?: ReaperRig;
  /** Eased glow of the weapon emitter, 0 to 1 (render state). */
  emitterCharge?: number;
}

/** Release only allocations owned by this hull. The hull template, sprite
 * texture and drive-colour material are shared by the remaining fleet. */
function releaseVisual(v: ShipVisual): void {
  v.built.group.removeFromParent();
  for (const glow of v.glows) glow.material.dispose();
  v.plume?.geometry.dispose();
  if (v.damage) disposeHullDamage(v.damage);
}

export interface GraphicsSettings {
  lens?: Lens;
  grade?: Grade;
  gradeStrength?: number;
  /** `ultra` is for a strong discrete GPU: detail three times further out, native pixel density, 8x antialiasing. */
  quality: 'low' | 'medium' | 'high' | 'ultra';
  showEngineGlow: boolean;
  pixelRatioCap: number;
  /** Optional oversampling of the 3D scene on Ultra. */
  renderScale?: number;
  /** Restrained HDR bloom on light sources. Unset: on with the high preset. */
  bloom?: boolean;
  /** Distance-based level of detail (default on). */
  lod?: boolean;
  /** A modelled bridge round the cockpit camera on a warship (default on). Off: the flat window frame. */
  interiors?: boolean;
  /** Accessibility: detonation flashes at three tenths of their brightness and exposure that barely moves. */
  reducedFlash?: boolean;
  /** Accessibility: how much the camera is shaken by blasts, 0 (not at all) to 1 (default). */
  cameraShake?: number;
}

const INITIAL_FAR_POINTS = 2048;
const INTERIOR_KEEP_SECONDS = 30;
const ARRIVAL_SHOT_SECONDS = 4.2;
/** The sun on a hull, and the fill that rides with the camera. */
const SUN_LIGHT = 2.65, FILL_LIGHT = 0.38;
/** How strongly hulls mirror their surroundings: from outside, and from a seat aboard. */
const ENVIRONMENT = 0.31, SEAT_ENVIRONMENT = 0.06;
/** A detonation smaller than this in the picture (its size over its distance) is drawn as its flash alone. */
export const DETONATION_DETAIL_ANGLE = 0.0016;
/** With the reduced-flash setting: this much of every flash's brightness and of every dip in exposure. */
export const REDUCED_FLASH = 0.3;

/** How wide the gun camera's own beam is drawn, as a share of its width from any other camera. */
export const OWN_BEAM_IN_SIGHT = 0.4;
/** Places found on hulls by ray in one frame (a wound is put where the plating is): past this a blow is marked where the simulation put it. */
const SURFACE_CASTS_A_FRAME = 4;
/** A blow counts as what killed a hull if it fell this many seconds or fewer before the hull died. */
const FATAL_BLOW_SECONDS = 1.2;

/**
 * Which mounts are firing is fixed for a simulation tick. A same-tick worker
 * reply updates orders in place and cannot start or end a beam. Keep live
 * references in ship/mount order so muzzle positions, contact effects and
 * camera-specific intensity can still be evaluated every display frame.
 */
export class ActiveBeamIndex {
  private source?: readonly ShipState[];
  private count = 0;
  private tick = -1;
  readonly ships: ShipState[] = [];
  readonly mounts: WeaponState[] = [];
  readonly chargingShips: ShipState[] = [];
  readonly charging: WeaponState[] = [];
  private readonly announced = new WeakSet<WeaponState>();
  announce(w: WeaponState): boolean {
    if (this.announced.has(w)) return false;
    this.announced.add(w);
    return true;
  }
  firstReaper?: ShipState;

  clear(): void {
    this.source = undefined;
    this.firstReaper = undefined;
    this.ships.length = this.mounts.length = 0;
    this.chargingShips.length = this.charging.length = 0;
  }

  refresh(ships: readonly ShipState[], tick: number): void {
    if (this.source === ships && this.count === ships.length && this.tick === tick) return;
    this.source = ships;
    this.count = ships.length;
    this.tick = tick;
    this.firstReaper = undefined;
    let n = 0, charging = 0;
    for (const ship of ships) {
      if (!ship.alive) continue;
      for (const mount of ship.weapons) {
        const signature = mount.def.signature;
        if (signature === 'mac' || signature === 'energy_projector') {
          if (!(mount.beamRemaining > 0) && mount.cooldown < CHARGE_LEAD[signature]! && mount.cooldown > -1.5 &&
              (mount.ammo === undefined || mount.ammo > 0)) {
            this.chargingShips[charging] = ship;
            this.charging[charging++] = mount;
          } else this.announced.delete(mount);
        }
        if (!(mount.beamRemaining > 0)) continue;
        // The emitter can be active one sample before the endpoints exist.
        if (!this.firstReaper && mount.def.kind === 'reaper_beam') this.firstReaper = ship;
        if (!mount.beamStart || !mount.beamEnd) continue;
        this.ships[n] = ship;
        this.mounts[n++] = mount;
      }
    }
    this.ships.length = this.mounts.length = n;
    this.chargingShips.length = this.charging.length = charging;
  }
}

/** Use the same presented time as rounds and molten streams. The simulation
 * already includes playback speed. A late worker or a pause at alpha=1 can
 * repeat or rewind part of a tick, which must never age an effect twice. */
export class CombatClock {
  private last?: number;

  reset(): void { this.last = undefined; }

  elapsed(sim: Pick<BattleLike, 'time' | 'finished'>, alpha: number, timeScale: number, realDt: number): number {
    const now = Math.max(0, sim.time - (1 - alpha) * SIM_DT);
    const prior = this.last ?? now;
    this.last = Math.max(prior, now);
    if (!timeScale) return 0;
    // The results screen still shows the last hulls breaking apart, but
    // no more simulation ticks arrive. Let their existing effects finish.
    // Let 8× run at 60 Hz but cap a stall at three ticks. Don't discard
    // an entire shield tear (230 ms) before its first frame or build debt.
    return Math.min(3 * SIM_DT, sim.finished ? Math.max(0, realDt) : this.last - prior);
  }
}

export class BattleView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly rig: CameraRig;
  readonly effects = new EffectsSystem();
  private arrivals?: ConvergenceArrival;
  private transit?: FtlTransit;
  private klendagon?: KlendagonEffect;
  private nova?: NovaBurst;
  private readonly molten = new MoltenStreams();
  private readonly outflow = new StreamRunout();
  private readonly breaches = new BreachEffects();
  private city?: VancouverCity;
  private cityDirector?: VancouverDirector;
  private readonly cityPose = {eye:new THREE.Vector3(),look:new THREE.Vector3(),up:new THREE.Vector3(),fov:50};
  private street?: SurfaceFX;
  private terminal?: HarbourLift;
  private aurora?: Aurora;
  private guard?: HomeGuard;
  private marines?: SectorTroops;
  private streetSubject?: { id: string; x: number; y: number; z: number; focus: THREE.Vector3; guard?: boolean; streetHeight?: boolean };
  private lastLanding = -Infinity;
  private postIndex = -1;
  onCollapse?: (point: THREE.Vector3, strength: number) => void;
  private releaseCity() {
    this.effects.wrecks.onGround = undefined;
    this.lastLanding = -Infinity;
    this.aurora?.dispose();
    if (this.marines) {
      this.scene.remove(this.marines.group);
      this.marines.dispose();
      this.marines=undefined;
    }
    this.guard?.dispose();
    this.guard = undefined;
    this.rig.surfaceOrbitMin = undefined;
    this.aurora = this.streetSubject = undefined;
    this.postIndex = -1;
    this.city?.dispose();
    this.street?.group.removeFromParent();
    this.street?.dispose();
    this.terminal?.dispose();
    this.city=undefined;
    this.cityDirector=undefined;
    this.street=undefined;
    this.terminal=undefined;
  }
  private readonly skyLight = new THREE.HemisphereLight(0x99c2ff, 0x2a2235, .48);
  /** Craters, carriages and reactors of guns on the ground. */
  private readonly surfaceWorks = new SurfaceWorks();
  /** Links and beacons of an orbital grid. */
  private readonly defenceGrid = new DefenceGrid();
  private readonly streamStart = new THREE.Vector3();
  private readonly streamEnd = new THREE.Vector3();
  private rosterSeen = 0;
  /** One plume material for each colour of drive, shared by every ship of it; and the clock their shiver runs by. */
  private readonly plumeMaterials = new Map<number, THREE.ShaderMaterial>();
  private readonly plumeClock = { seconds: 0 };
  private readonly combatClock = new CombatClock();
  readonly instances = new InstancedFleet();
  private readonly MAX_HERO_VISUALS = 96;
  fleetRangeCount = 0;
  private readonly frustum = new THREE.Frustum();
  private readonly frustumMatrix = new THREE.Matrix4();
  private readonly sphere = new THREE.Sphere();
  readonly visuals = new Map<string, ShipVisual>();
  env!: EnvironmentBuild;
  sim: BattleLike;
  /** Interpolation alpha within the current fixed step (0..1). */
  alpha = 0;
  selectedIds = new Set<string>();
  followId?: string;
  /** Optional authored shot. Ordinary manual controls and automatic
   * cinematography stay on their own path when it is absent. */
  filmFrame?: FilmFrame;
  /** A temporary colour treatment on shuffled shots, never written to preferences. */
  shotGrade?: Grade;
  private filmSubjects?: FilmSubjects;
  /** A gunnery camera can never jump to another hull after locking. */
  gunneryLockedShipId?: string;
  gunneryShot?: {t:number;shipId:string;targetId:string;weaponIndex:number;kind:string};
  gunnerySignalUntilMs=0;
  get gunnerySignalLost():boolean {return this.rig.mode==='gunnery'&&performance.now()<this.gunnerySignalUntilMs;}

  /** Cinematic director state. */
  private earthReplyAt?: number;
  private readonly roster = new DirectorRoster(id=>this.sim.getShip(id));
  private directorRng = new Rng(1);
  private cine: { city?:CityTake; fromId?: string; toId?: string; age: number; hold: number; wreck?: boolean; arrivalAt?: number; reply?: boolean; members?: string[]; kind?: ShotKind; move?: ShotMove; shot: number } = { age: 0, hold: 0, shot: 0 };
  /** Battle seconds that pass in one real second (0 while paused), set by the controller: the director plans a
   * flyby by where a hull will be in real time. */
  timeScale = 1;
  /** Shots shown so far; each new one has the next number, which is how the camera knows to cut. */
  private shotNumber = 0;
  private cineShot = 0;
  private closeEffects?: BattleOptics;
  private readonly clearance = new CinematicClearance();
  private coverage: CoverageStyle = 'auto';
  private heldOffset?: THREE.Vector3;
  private holdFrame = false;

  get shotHeld() { return this.holdFrame; }
  get coverageName() { return COVERAGE_LABELS[this.coverage]; }
  get shotSubject() { return this.cine.fromId && this.sim.getShip(this.cine.fromId)?.name; }
  get cityShot() { return this.cine.city?.category; }
  cueCity(category:CityCategory) {
    if (this.cityDirector && this.rig.mode==='cinematic' && !this.filmFrame) this.pickCinematicShot(category);
  }
  get shotLabel() {
    if (this.cine.city) return this.cine.city.label;
    const {move,kind,reply,arrivalAt,wreck} = this.cine;
    if (move?.staging) return STAGING_LABELS[move.staging];
    if (arrivalAt !== undefined) return reply ? 'Response' : 'Arrival';
    if (wreck) return 'Breakup';
    if (move?.kind === 'flyby') return 'Flyby';
    const labels = {duel:'Duel',kill:'Final approach',beam:'Beam track',fleet:'Formation',pass:'Pass',solo:'Orbit'};
    return kind ? labels[kind] : 'Acquiring';
  }
  nextShot(changeStyle = false) {
    if (this.rig.mode !== 'cinematic' || this.filmFrame) return;
    if (changeStyle) this.coverage = COVERAGE_STYLES[(COVERAGE_STYLES.indexOf(this.coverage)+1) % COVERAGE_STYLES.length];
    this.earthReplyAt = undefined;
    this.pickCinematicShot();
  }
  toggleShotHold() {
    if (this.rig.mode !== 'cinematic' || this.filmFrame || !this.cine.fromId) return;
    if (this.holdFrame) { this.nextShot(); return; }
    const subject = this.subjectFor(this.sim.getShip(this.cine.fromId));
    if (!subject) return;
    this.holdFrame = true;
    this.earthReplyAt = undefined;
    // On a flyby, turn the stationary camera into an escort at the
    // current offset so the subject cannot fly away from the held frame.
    if (this.cine.move?.anchor)
      this.heldOffset = this.cine.move.anchor.clone().sub(subject.position);
  }
  private get canInterrupt() {
    return !this.cine.city && !this.holdFrame && (this.coverage === 'auto' || this.coverage === 'action');
  }
  private longShot?: LongShot;
  private readonly missileVisible = (id:number) => this.effects.torpedoes.hasTrack(id);
  get flightLabel() { return this.longShot?.label ?? 'Waiting for long flight'; }
  private readonly activeBeams = new ActiveBeamIndex();
  private readonly beamContacts = new BeamContactPose();
  private readonly beamDraw: { start: THREE.Vector3; end: THREE.Vector3; kind: BeamLook; intensity: number; miss?: boolean }[] = [];
  private nextBeamShieldAt = new Map<string, number>();
  private nextBeamWoundAt = new Map<string, number>();
  /** Blasts of the last moments (render units): a hull that dies inside one was shattered by it. */
  private blasts: { t: number; at: THREE.Vector3; radius: number }[] = [];
  /**
   * The damage shaders, compiled before they are wanted: one damaged hull of each class in the battle is drawn for
   * a few frames at the start, too small to see, so that the first hull to be hurt does not stop the picture
   * while its shader is built. The materials are kept (a program is dropped when nothing uses it).
   */
  private prewarm?: { groups: THREE.Group[]; damage: HullDamage[]; frames: number };
  /** How the hulls drawn as themselves have died in this battle, by kind of death (destruction.ts): for QA. */
  readonly deaths: Record<string, number> = {};
  private surfaceCasts = 0;
  private readonly surfaceRay = new THREE.Raycaster();
  private readonly surfaceHits: THREE.Intersection[] = [];
  private readonly impactOrigin = new THREE.Vector3();
  private impactNormal?: THREE.Vector3;
  // Mid-distance instanced ships have no scene node. Keep lightweight,
  // temporary attachment frames for the handful showing a barrier pulse.
  private readonly fieldFrames = new Map<string, { node: THREE.Object3D; ship: ShipState; remaining: number }>();
  private readonly hullBoxes = new Map<string, HullBox>();
  /** Render-side chance (where a wound vents, which wound): never the simulation's. */
  private readonly fxRng = new Rng('view-fx');
  private readonly tmpC = new THREE.Vector3();
  private readonly tmpD = new THREE.Vector3();
  private readonly tmpM = new THREE.Matrix4();
  private readonly unitScale = new THREE.Vector3(1, 1, 1);
  private readonly glowTex: THREE.Texture;
  private solar?: SolarRig;
  private readonly reflection: THREE.WebGLRenderTarget;
  private sunLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private readonly damageGlow: ReaperDamageGlow = { seam: new THREE.Color(), seamIntensity: 0 };
  /** Local weapon light for the nearest charging or firing Reaper emitters. */
  readonly emitterLights = new EmitterLightPool();
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpQ = new THREE.Quaternion();
  settings: GraphicsSettings;
  private eventQueue: BattleEvent[] = [];
  /** Shared point cloud for ships beyond mesh range (one draw call). */
  private readonly farPoints: THREE.Points;
  private farPositions = new Float32Array(INITIAL_FAR_POINTS * 3);
  private farColours = new Float32Array(INITIAL_FAR_POINTS * 3);
  private readonly tmpColour = new THREE.Color();
  private readonly farColourCache = new Map<string, readonly [number, number, number]>();
  /** Draw calls of the last rendered frame. */
  drawCalls = 0;
  /** Triangles of the scene pass in the last frame. */
  triangles = 0;
  /** Called when a nuclear detonation goes off (a penetrator's is a beat after its strike): `distance` from the camera in render units. */
  onDetonation?: (moment: DetonationMoment, distance: number) => void;
  /** How far the exposure is pulled down by the last flash (0 to 1 of it), and the seconds it takes to come back. */
  exposureDip = 0;
  private exposureRecovery = 1;
  /** Called when a staged death reaches its breakup (render units), so the explosion is heard when it is seen. */
  onSignatureCharge?: (ship: ShipState, weapon: WeaponState) => void;
  onBeamContact?: (targetId: string, position: THREE.Vector3, shielded: boolean, damage: number) => void;
  onBreakup?: (role: string, position: THREE.Vector3) => void;
  /** Post-processing chain when bloom is on; the scene renders straight to the canvas otherwise. */
  private bloom?: BloomPipeline;
  private readonly finish = new FilmFinish();
  lodCounts = { full: 0, reduced: 0, point: 0 };
  /** The bridge the cockpit camera stands on: made the first time it is wanted. */
  private interior?: InteriorView;
  private canopy?: AllianceCanopy;
  get canopyActive(): boolean { return !!this.canopy?.active; }
  private interiorIdle = Infinity;
  /** Bridge and canopy seats, measured once on each class's model. */
  private readonly cockpitSeats = new Map<string, Seat>();
  /** Whether a modelled bridge is being drawn round the camera. */
  get interiorActive(): boolean { return this.interior?.active ?? false; }
  /** On a modelled bridge: its windows in a picture of this size, as a CSS `clip-path`. Empty otherwise. */
  windowClip(width: number, height: number): string { return this.interior?.active ? this.interior.windowClip(width, height) : ''; }

  constructor(canvas: HTMLCanvasElement, sim: BattleLike, settings: GraphicsSettings) {
    this.settings = settings;
    this.instances.configure(settings.quality);
    const bloom = bloomFor(settings);
    // With bloom the scene is antialiased in its own target, so the canvas does not need a multisampled buffer too.
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: settings.quality !== 'low' && !bloom, powerPreference: 'high-performance', logarithmicDepthBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings.pixelRatioCap));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = TONE_EXPOSURE;
    this.rig = new CameraRig(canvas.clientWidth / Math.max(1, canvas.clientHeight));
    this.rig.lens=lensOf(settings.lens);
    // Image-based lighting so metallic hull plating reads as metal rather than
    // black: a neutral PMREM environment at low intensity.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.reflection = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.reflection.texture;
    room.dispose();
    this.scene.environmentIntensity = ENVIRONMENT;
    pmrem.dispose();
    this.sim = sim;

    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.3, 'rgba(255,255,255,0.6)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    this.glowTex = new THREE.CanvasTexture(c);

    // The sun does the lighting; what fills the shade is kept low, so that a hull has a lit side and a shaded
    // one and its form is read. (Until 7 Dec 2026 the fills together were four fifths of the sun, and a pale
    // hull was near white from every side.)
    this.sunLight = new THREE.DirectionalLight(0xffedd8, SUN_LIGHT);
    this.scene.add(this.sunLight);
    if (eclipseEnabled() && settings.quality === 'ultra') {
      this.solar = new SolarRig(this.renderer, this.scene, this.sunLight);
      this.sunLight.color.setHex(0xffefde);
    }
    this.scene.add(this.skyLight);
    this.scene.add(new THREE.AmbientLight(0x404a60, 0.25));
    // Camera-relative fill so hulls stay readable when viewed against the sun.
    this.fillLight = new THREE.DirectionalLight(0xb4ccff, FILL_LIGHT);
    this.scene.add(this.fillLight, this.fillLight.target);
    this.scene.add(this.breaches.mesh, this.molten.mesh, this.effects.group, this.instances.group, this.emitterLights.group);
    this.effects.wrecks.enableDrift();
    const farGeom = new THREE.BufferGeometry();
    farGeom.setAttribute('position', new THREE.BufferAttribute(this.farPositions, 3).setUsage(THREE.DynamicDrawUsage));
    farGeom.setAttribute('color', new THREE.BufferAttribute(this.farColours, 3).setUsage(THREE.DynamicDrawUsage));
    farGeom.setDrawRange(0, 0);
    this.farPoints = new THREE.Points(farGeom, new THREE.PointsMaterial({ size: 2.2, vertexColors: true, map: this.glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    this.farPoints.frustumCulled = false;
    this.farPoints.name = 'far-points';
    this.scene.add(this.farPoints);
    if (bloom) {
      this.bloom = createBloomPipeline(this.renderer, this.scene, this.rig.camera, bloom, this.finish, !!settings.reducedFlash);
      this.effects.setHdrScene(bloom.beamBoost);
    }
    this.effects.onDetonation = (moment) => this.detonationSeen(moment);
    this.effects.signatures.reduced = !!settings.reducedFlash;
    this.effects.nuclear.flashScale = settings.reducedFlash ? REDUCED_FLASH : 1;
    this.rig.shakeScale = Math.min(1, Math.max(0, settings.cameraShake ?? 1));
    this.bind(sim);
  }

  /** Attach to a (new) simulation, rebuilding the scene content. */
  bind(sim: BattleLike): void {
    this.sim = sim;
    this.combatClock.reset();
    for (const v of this.visuals.values()) releaseVisual(v);
    this.visuals.clear();
    for (const f of this.fieldFrames.values()) f.node.removeFromParent();
    this.fieldFrames.clear();
    this.instances.dispose();
    this.effects.clear();
    this.closeEffects?.select();
    this.breaches.clear();
    this.arrivals?.dispose();
    this.transit?.dispose();
    this.klendagon?.dispose();
    this.nova?.dispose();
    this.nova = undefined;
    this.arrivals = undefined;
    this.transit = sim.config.ftlTransit ? new FtlTransit(this.settings.quality, !!this.bloom) : undefined;
    if (this.transit) this.scene.add(this.transit.group);
    this.klendagon = undefined;
    this.rosterSeen = 0;
    this.eventQueue.length = 0;
    this.activeBeams.clear();
    this.beamContacts.clear();
    this.beamDraw.length = 0;
    this.outflow.clear();
    this.nextBeamShieldAt.clear();
    this.nextBeamWoundAt.clear();
    this.blasts = [];
    this.endPrewarm(true);
    if (this.env) { this.scene.remove(this.env.group); disposeEnvironment(this.env); }
    this.releaseCity();
    this.city = sim.config.worldState?.surface_site === 'vancouver' ? new VancouverCity(this.settings.quality,!!this.bloom,sim.ships,sim.config.groundPlan) : undefined;
    this.cityDirector = this.city && new VancouverDirector((eye,look)=>this.city!.clearSight(eye,look));
    this.scene.fog = this.city ? new THREE.FogExp2(0x957d88,.005) : null;
    this.sunLight.color.setHex(this.city?0xffc089:this.solar?0xffefde:0xffedd8);
    this.sunLight.intensity = this.city ? 2.1 : SUN_LIGHT;
    this.skyLight.color.setHex(this.city?0xaccfff:0x99c2ff);
    this.skyLight.groundColor.setHex(this.city?0x655369:0x2a2235);
    this.skyLight.intensity = this.city?1.15:.48;
    this.env = this.city ? { group:new THREE.Group(),sunDirection:new THREE.Vector3(.35,.22,.91).normalize(),skyObjects:[],name:'Vancouver' }
      : buildEnvironment(battleLocation(sim.config), this.bloom !== undefined, this.settings.quality, sim.config.worldState);
    if(this.city) {
      if (sim.ships.some(s=>s.fleetId==='van-infantry')) {
        this.marines=new SectorTroops(sim.ships,!!this.bloom,sim.config.groundPlan);
        this.scene.add(this.marines.group);
      }
      this.street=new SurfaceFX(!!this.settings.reducedFlash,this.settings.quality==='low');
      this.terminal=new HarbourLift();
      this.street.onScorch = (point,strength) => this.city?.impact(point,strength);
      this.effects.wrecks.onGround = (point,size) => {
        if (size < .22) return;
        const intensity = THREE.MathUtils.clamp(size*.16, .075, .83);
        const now = this.sim.time;
        this.city?.impact(point, intensity);
        if (now - this.lastLanding < .35) return;
        this.lastLanding = now;
        this.street?.collapse(point,intensity,now);
        if (!this.settings.reducedFlash) {
          const distance = this.rig.camera.position.distanceTo(point);
          this.rig.addShake(.095 * intensity / (1 + distance/18));
        }
      };
      this.city.onCollapse = (point,strength) => this.onCollapse?.(point,strength);
      if (sim.ships.some(cityGun)) {
        this.aurora = new Aurora(sim.ships);
        this.scene.add(this.aurora.group);
      }
      this.scene.add(this.city.group,this.street.group,this.terminal.group);
    }
    this.scene.add(this.env.group);
    if ((this.city || this.env.ground) && sim.ships.some(groundUnit)) {
      this.guard = new HomeGuard(this.settings.quality, !!this.bloom, !!this.env.ground, sim.ships, sim.config.groundPlan, this.marines);
      this.scene.add(this.guard.group);
    }
    this.surfaceWorks.clear();
    this.defenceGrid.clear();
    if (sim.config.worldState?.defence_grid === 'orbital') this.scene.add(this.defenceGrid.group); else this.defenceGrid.group.removeFromParent();
    if (this.env.ground) this.scene.add(this.surfaceWorks.group); else this.surfaceWorks.group.removeFromParent();
    this.sunLight.position.copy(this.env.sunDirection).multiplyScalar(10_000);
    this.sunLight.target.position.set(0, 0, 0);
    this.scene.add(this.sunLight.target);
    // Preserve the original small-battle rendering path and its close-up detail.
    // Only larger fleets lazily create hero hulls and batch the rest on the GPU.
    const { live, frame } = deploymentRoster(sim.ships, sim.config.perspectiveSide);
    if (live.length < 150) for (const ship of live) {
      if (!this.guard || !groundUnit(ship)) this.ensureVisual(ship);
    }
    sim.onEvent = e => { if (this.sim === sim) this.eventQueue.push(e); };
    this.gunnerySignalUntilMs=0;

    this.selectedIds.clear();
    this.followId = undefined;
    this.filmFrame = undefined;
    this.filmSubjects = undefined;
    this.cine = { age: 0, hold: 0, shot: 0 };
    this.earthReplyAt = undefined;
    this.shotNumber = 0;
    this.cineShot = 0;
    this.coverage = 'auto';
    this.holdFrame = false;
    this.heldOffset = undefined;
    this.directorRng = new Rng(`director-${sim.config.seed}`);
    // On a lost front, show the occupying fleet instead of empty space.
    const centre = this.rig.focus.set(0, 0, 0);
    for (const ship of frame) centre.add(this.tmpA.set(ship.pos.x, ship.pos.y, ship.pos.z).multiplyScalar(KM));
    if (frame.length) centre.multiplyScalar(1 / frame.length);
    let deploymentRadius = 0;
    for (const ship of frame) {
      deploymentRadius = Math.max(deploymentRadius, this.tmpA.set(ship.pos.x, ship.pos.y, ship.pos.z).multiplyScalar(KM).distanceTo(centre) + ship.lengthKm * KM * 0.6);
    }
    // Fit the actual patrol. The old 320-unit floor left 9 ships in
    // the middle fifth of the screen. Preserve the wide legacy lens.
    const floor = this.rig.lens==='wide'?320:this.rig.lens==='close'?52:88;
    this.rig.distance = Math.max(floor, deploymentRadius * 2.6);
    this.rig.yaw = Math.PI + 0.6;
    this.rig.pitch = 0.42;
    if (this.city) this.cityView('harbour');
  }

  cityView(view: 'harbour' | 'street' | 'district' | 'battery' | 'air'): void {
    if (!this.city) return;
    this.streetSubject = undefined;
    this.rig.surfaceOrbitMin = undefined;
    const walker = this.sim.ships.find(s => grounded(s) && s.alive);
    const x = walker ? walker.pos.x * KM : 0, z = walker ? walker.pos.z * KM : 14;
    const V = THREE.Vector3;
    if (view === 'district' && walker) {
      // A dolly moving parallel to the advancing machine. Pan or change mode to leave it.
      const giant = walker.role === 'reaper_capital';
      const look = new V(x, giant ? 7.3 : 1.2, z);
      this.rig.frameSurface(new V(giant ? 5.6 : x+4.4, giant ? 4.8 : 3.1, z-(giant ? 13.8 : 5)), look);
      this.streetSubject = { id:walker.id, x, y:0, z, focus:look };
    } else if (view === 'battery') {
      const sites = this.sim.ships.filter(cityGun);
      if (!sites.length) return;
      let post = sites[0];
      for (let i=0; i<sites.length; i++) {
        this.postIndex = (this.postIndex+1)%sites.length;
        post = sites[this.postIndex];
        if (post.alive) break;
      }
      if (post.alive) this.watchGuard(post.id);
    } else if (view === 'street') {
      this.rig.frameSurface(new V(-5.4,.23,-8.05), new V(walker ? x : 0,walker ? 6.2 : 10, z));
    } else if (view === 'air' || view === 'district') {
      this.rig.frameSurface(new V(31,29,-40), new V(-1,8.6,2));
    } else {
      this.rig.frameSurface(new V(3.45,3.25,-19.8), new V(walker ? -5.4 : 0,walker ? 7.55 : 12, 13));
    }
  }

  /** Track the real installation or vehicle. Drag or wheel to orbit, pan to leave. */
  watchGuard(id: string): void {
    const ship = this.sim.getShip(id);
    if (!ship?.alive || ship.escaped) return;
    const kind = this.guard && groundUnit(ship);
    const terra = this.env.ground && isSurfaceGun(ship.classId);
    const aurora = this.aurora && cityGun(ship);
    if (!kind && !terra && !aurora) return;
    const length = ship.lengthKm * KM;
    const look = new THREE.Vector3().copy(ship.prevPos).lerp(ship.pos, this.alpha).multiplyScalar(KM);
    const {x, y, z} = look;
    // On Luna keep a neighbouring battery above the horizon. In the city,
    // look down the street towards the advancing line and across the inlet.
    const side = Math.sign(x) || 1;
    const outer = terra && !this.sim.ships.some(other => isSurfaceGun(other.classId) &&
      other.alive && other.pos.x * KM * side > Math.abs(x) + 1);
    const scout=kind==='rover' && !!ship.groundVariant;
    const yaw = scout ? this.guard!.parkedYaw(id)+side*.92 :
      ship.squadStatus && this.marines ? this.marines.bearing(id)+side*2.66 :
      side * (this.env.ground ? (outer ? 1.38 : -1.68)
      : aurora ? (z > 0 ? 2.12 : 2.68) : kind === 'rover' ? (x < 0 ? 2.95 : 2.66)
      : kind === 'artillery' ? 2.08 : kind === 'bastion' ? 2.26 : 2.5);
    const pitch = scout ? .27 : ship.squadStatus ? .032 : kind==='infantry' ? .045 : kind === 'silo' ? .28 : .112;
    // The field vehicles' simulated positions are at the roof joint.
    // Frame the hull below it so the tyres or lift gap remain visible.
    const lift = scout ? (ship.groundVariant==='unsc' ? -.15 : -.1) : kind==='infantry' ? .012 : aurora ? -.06 : kind === 'rover' ? .03 : kind === 'silo' ? .06 : kind === 'bastion' ? .05 : .115;
    look.y += length * lift;
    const range = scout ? 1.16 : ship.squadStatus ? .8 : kind==='infantry' ? .94 : kind === 'rover' ? 1.55 : kind === 'artillery' || kind === 'hades' ? 1.86 : 1.68;
    const distance = length * range / Math.min(1, Math.max(.5, this.rig.camera.aspect));
    const eye = new THREE.Vector3();
    const place = (angle: number, elevation: number) => eye.set(Math.sin(angle) * Math.cos(elevation),
      Math.sin(elevation), Math.cos(angle) * Math.cos(elevation)).multiplyScalar(distance).add(look);
    place(yaw, pitch);
    if (this.city && (aurora || this.sim.config?.groundPlan)) {
      // Sample the local collision grid only on a cut. A free placement
      // might put the usual eye inside a building or another emplacement.
      for (const turn of [.38, -.42, .78, -1.1, 1.57, -1.57, Math.PI]) {
        if(this.city.clearSight(eye,look))break;
        place(yaw + side * turn, turn === Math.PI ? .64 : pitch+.07);
      }
      if(!this.city.clearSight(eye,look))place(yaw,1.4);
    }
    this.rig.frameSurface(eye, look, length * (ship.squadStatus ? .26 : terra ? .9 : .76));
    this.streetSubject = { id, x, y, z, focus:look, guard:true, streetHeight:scout||kind==='infantry' };
  }

  get watchedGuardId(): string | undefined {
    const track = this.streetSubject;
    if (!track?.guard || this.rig.surfaceOrbitMin === undefined || this.rig.mode !== 'tactical' ||
        !this.rig.focus.equals(track.focus)) return;
    const ship = this.sim.getShip(track.id);
    if (ship?.alive && !ship.escaped) return track.id;
  }

  private followStreet(alpha: number) {
    const track = this.streetSubject;
    if (!track) return;
    const s = this.sim.getShip(track.id);
    if (this.rig.mode !== 'tactical' || !s?.alive || s.escaped || !this.rig.focus.equals(track.focus) ||
        (track.guard && this.rig.surfaceOrbitMin === undefined)) {
      this.rig.surfaceOrbitMin = undefined;
      this.streetSubject = undefined;
      return;
    }
    const x = THREE.MathUtils.lerp(s.prevPos.x,s.pos.x,alpha)*KM;
    const z = THREE.MathUtils.lerp(s.prevPos.z,s.pos.z,alpha)*KM;
    if (track.guard) {
      const y = THREE.MathUtils.lerp(s.prevPos.y,s.pos.y,alpha)*KM;
      this.rig.pitch = Math.max(s.squadStatus ? .032 : .11, this.rig.pitch);
      // Move eye and look together. Smoothing the focus alone trails a fast rover.
      if (x !== track.x || y !== track.y || z !== track.z) {
        this.rig.translateFrame(this.tmpA.set(x-track.x, y-track.y, z-track.z));
        track.focus.copy(this.rig.focus);
        track.x = x; track.y = y; track.z = z;
      }
      return;
    }
    track.focus.x += x-track.x;
    track.focus.z += z-track.z;
    track.x = x;
    track.z = z;
    this.rig.focus.copy(track.focus);
  }

  /** Grow far-ship GPU buffers geometrically; never drop ships beyond 2048. */
  private appendBeacon(i: number, ship: ShipState, x: number, y: number, z: number, strength: number): void {
    this.farPositions[i * 3] = x;
    this.farPositions[i * 3 + 1] = y;
    this.farPositions[i * 3 + 2] = z;
    let colour = this.farColourCache.get(ship.faction);
    if (!colour) {
      this.tmpColour.setHex(getFaction(ship.faction).engineColourHex);
      colour = [this.tmpColour.r, this.tmpColour.g, this.tmpColour.b];
      this.farColourCache.set(ship.faction, colour);
    }
    const light = farPointBrightness(ship.role) * strength;
    this.farColours[i * 3] = colour[0] * light;
    this.farColours[i * 3 + 1] = colour[1] * light;
    this.farColours[i * 3 + 2] = colour[2] * light;
  }

  private ensureFarCapacity(required: number): void {
    if (required * 3 <= this.farPositions.length) return;
    let next = Math.max(INITIAL_FAR_POINTS, this.farPositions.length / 3);
    while (next < required) next *= 2;
    const positions = new Float32Array(next * 3);
    const colours = new Float32Array(next * 3);
    // The next loop refills the entire visible prefix. Release the smaller GPU buffers.
    this.farPoints.geometry.dispose();
    this.farPositions = positions;
    this.farColours = colours;
    this.farPoints.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.farPoints.geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3).setUsage(THREE.DynamicDrawUsage));
  }

  private ensureVisual(ship: ShipState): ShipVisual {
    let v = this.visuals.get(ship.id);
    if (v) return v;
    const built = instantiateShip(ship.classId);
    finishHull(built.group);
    if (this.solar) solarHull(built.group);
    const glows: THREE.Sprite[] = [];
    if (this.settings.showEngineGlow) {
      const color = ship.faction === 'reaper' ? built.glowColor : getFaction(ship.faction).engineColourHex;
      built.engineNodes.forEach((node, i) => {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85 }));
        sp.position.copy(node);
        const s = engineGlowSize(built.lengthUnits, ship.role, ship.faction === 'reaper') * (built.glowScales?.[i] ?? 1);
        sp.scale.set(s, s, 1);
        built.group.add(sp);
        glows.push(sp);
      });
    }
    // A plume astern of every drive. A Reaper's drives throw none: it is moved by something that shows no flame.
    let plume: THREE.Mesh | undefined;
    if (this.settings.showEngineGlow && ship.faction !== 'reaper' && built.engineNodes.length) {
      const colour = getFaction(ship.faction).engineColourHex;
      let material = this.plumeMaterials.get(colour);
      if (!material) { material = plumeMaterial(colour, this.bloom !== undefined); this.plumeMaterials.set(colour, material); }
      const size = engineGlowSize(built.lengthUnits, ship.role, false);
      plume = buildPlume(built.engineNodes, built.engineNodes.map((_, i) => size * (built.glowScales?.[i] ?? 1)), material, this.plumeClock);
      built.group.add(plume);
    }
    built.group.name = ship.id;
    built.group.userData.shipId = ship.id;
    this.scene.add(built.group);
    v = { ship, built, glows, plume, removed: false, tinted: false, lod: 'full',
      reaperRig: isArticulatedReaper(ship) ? captureReaperRig(built.group, ship.id) : undefined };
    this.visuals.set(ship.id, v);
    this.placeVisual(v, 1);
    return v;
  }

  private placeVisual(v: ShipVisual, alpha: number): void {
    const s = v.ship;
    const g = v.built.group;
    g.position.set(
      (s.prevPos.x + (s.pos.x - s.prevPos.x) * alpha) * KM,
      (s.prevPos.y + (s.pos.y - s.prevPos.y) * alpha) * KM,
      (s.prevPos.z + (s.pos.z - s.prevPos.z) * alpha) * KM,
    );
    this.tmpA.set(s.prevHeading.x + (s.heading.x - s.prevHeading.x) * alpha, s.prevHeading.y + (s.heading.y - s.prevHeading.y) * alpha, s.prevHeading.z + (s.heading.z - s.prevHeading.z) * alpha).normalize();
    if(this.city && walkingRig(s)) getWalkerAttitude(s,this.sim.time,alpha,g.quaternion);
    else hullAttitude(this.tmpA, g.quaternion);
    if (v.lunarShotAt !== undefined) {
      const age = Math.max(0, this.sim.time - v.lunarShotAt - (1 - alpha) * SIM_DT);
      // A quick compression followed by the slower return of the carriage.
      if (age > 1.8) v.lunarShotAt = undefined;
      else g.position.addScaledVector(this.tmpA, (cityGun(s) ? -.165 : -3.4) * (1 - Math.exp(-22 * age)) * Math.exp(-3.4 * age));
    }
    // Engine exhaust is driven by commanded acceleration, not current speed.
    // Coasting / disabled engines retain only a dim idle lens.
    const output=THREE.MathUtils.clamp(s.engineThrust??0.5,0,1);
    for(const glow of v.glows) {
      const material=glow.material as THREE.SpriteMaterial;
      material.opacity=s.inertialCoast?.12:(.22+.62*Math.sqrt(output));
    }
    // The plume follows the thrust asked of the drives, less what their damage has cost them.
    if (v.plume) v.plume.userData.thrust = s.inertialCoast ? 0 : output * (0.3 + 0.7 * s.subsystems.engines);

    // Controlled ME-style turns: fighter banking, mild escort corrections,
    // and heavy Reapers/dreadnoughts staying essentially level.
    const bank = turnBank(s, this.tmpA.x, this.tmpA.z, this.sim.time, alpha);
    if (v.plume) v.plume.userData.bank = bank;
    // A Reaper holds its own roll and trim (attitude.ts): the same ones its batched copy is drawn at.
    const offset=this.city && walkingRig(s) ? null : attitudeOffset(s,this.sim.time,bank);
    if(offset)g.quaternion.multiply(offset);
    if (v.recoil) {
      // A slow, heavily damped spring: it takes the blow, leans, and comes back over several seconds.
      const k = v.recoil, step = THREE.MathUtils.clamp(this.sim.time - k.t, 0, .1);
      k.t = this.sim.time;
      for (const a of ['x', 'y', 'z'] as const) {
        const w = `v${a}` as const;
        k[w] += (-1.1 * k[a] - 1.05 * k[w]) * step;
        k[a] += k[w] * step;
      }
      g.quaternion.multiply(this.tmpQ.setFromEuler(RECOIL.set(k.x, k.y, k.z)));
    }
  }

  // ------------------------------------------------------------- per frame

  private placeField(node: THREE.Object3D, ship: ShipState): void {
    const a = this.alpha;
    node.position.set(ship.prevPos.x + (ship.pos.x - ship.prevPos.x) * a,
      ship.prevPos.y + (ship.pos.y - ship.prevPos.y) * a, ship.prevPos.z + (ship.pos.z - ship.prevPos.z) * a).multiplyScalar(KM);
    const h = this.tmpA.set(ship.prevHeading.x + (ship.heading.x - ship.prevHeading.x) * a,
      ship.prevHeading.y + (ship.heading.y - ship.prevHeading.y) * a, ship.prevHeading.z + (ship.heading.z - ship.prevHeading.z) * a).normalize();
    hullAttitude(h, node.quaternion);
    const offset = attitudeOffset(ship, this.sim.time, turnBank(ship, h.x, h.z, this.sim.time, a));
    if (offset) node.quaternion.multiply(offset);
  }

  private fieldSource(ship: ShipState, visual?: ShipVisual): THREE.Object3D | undefined {
    // A guard uses the fleet platform's simulation class, but its shape and
    // dimensions differ. Keep the contact spark and omit the orbital shell.
    if (visual?.removed || ship.escaped || (this.guard && groundUnit(ship))) return;
    if (visual?.built.group.visible) return visual.built.group;
    const frame = this.fieldFrames.get(ship.id);
    if (frame) { frame.remaining = 1; return frame.node; }
    // Leave slots for in-focus ships when distant fleets trade hundreds of hits.
    if (this.fieldFrames.size >= 20 || this.effects.barriers.activeCount >= 32) return;
    const camera = this.rig.camera;
    const p = this.sphere.center.set(ship.pos.x, ship.pos.y, ship.pos.z).multiplyScalar(KM);
    const length = ship.lengthKm * KM;
    const focal = this.renderer.domElement.height * 0.5 * camera.projectionMatrix.elements[5];
    if (length * focal < 9 * camera.position.distanceTo(p)) return;
    this.sphere.radius = length;
    if (!this.frustum.intersectsSphere(this.sphere)) return;
    const node = new THREE.Object3D();
    node.scale.copy(getShipTemplate(ship.classId).group.scale);
    this.placeField(node, ship);
    this.scene.add(node);
    this.fieldFrames.set(ship.id, { node, ship, remaining: 1 });
    return node;
  }

  /** Whether a ship's target is alive and within 1.1 × the reach of its main battery (read-only on the simulation). */
  private reaperEngaged(ship: ShipState): boolean {
    const target = ship.targetId ? this.sim.getShip(ship.targetId) : undefined;
    if (!target?.alive || target.escaped) return false;
    let reach = 0;
    for (const w of ship.weapons) if (!w.def.antiSmall && w.def.range > reach) reach = w.def.range;
    const tx = target.pos.x - ship.pos.x, ty = target.pos.y - ship.pos.y, tz = target.pos.z - ship.pos.z;
    return tx * tx + ty * ty + tz * tz <= reach * reach * 1.21;
  }

  /** Apply a level of detail to a visual: toggles detail meshes, glow sprites and the far-point fallback. */
  private applyLod(v: ShipVisual, level: LodLevel): void {
    if (v.lod === level) return;
    v.lod = level;
    const g = v.built.group;
    g.visible = level !== 'point';
    for (const child of g.children) {
      if ((child as THREE.Sprite).isSprite || child.name === 'plume') child.visible = level === 'full';
      else if (DETAIL_MESH_NAMES.has(child.name)) child.visible = level === 'full';
    }
  }

  // Only the camera subject gets close detail. An authored film and
  // reduced-flash playback retain their chosen base presentation.
  private syncOptics() {
    const mode = this.rig.mode;
    const owner = this.filmFrame || this.settings.reducedFlash ? undefined :
      mode === 'cinematic' ? this.cine.fromId :
      mode === 'gunnery' ? this.gunneryLockedShipId ?? this.followId :
      mode === 'cockpit' || mode === 'chase' ? this.followId : undefined;
    if (!owner) { this.closeEffects?.select(); return; }
    if (!this.closeEffects) {
      this.closeEffects = new BattleOptics(this.glowTex);
      this.scene.add(this.closeEffects.sparks.mesh);
    }
    this.closeEffects.select(owner, mode === 'cinematic' ? this.cine.shot : -1);
    return this.closeEffects;
  }

  update(realDt: number, alpha: number): void {
    const dt = this.combatClock.elapsed(this.sim, alpha, this.timeScale, realDt);
    this.alpha = alpha;
    this.plumeClock.seconds += dt;
    this.surfaceCasts = 0;
    for (const [id, f] of this.fieldFrames) {
      f.remaining -= dt;
      if (f.remaining <= 0 || f.ship.escaped) {
        f.node.removeFromParent();
        this.fieldFrames.delete(id);
      } else this.placeField(f.node, f.ship);
    }
    // Reinforcements append to the live roster. Check new arrivals before
    // consuming events, even when interpolation skips the first frame.
    while (!this.klendagon && this.rosterSeen < this.sim.ships.length) {
      if (this.sim.ships[this.rosterSeen++].classId !== 'cerberus_klendagon') continue;
      this.klendagon = new KlendagonEffect(this.rig.camera, !!this.settings.reducedFlash, (ship: ShipState) => {
        const built = this.visuals.get(ship.id)?.built;
        return built?.group.visible && built.muzzle ? built.group.localToWorld(built.muzzle.clone()) : undefined;
      });
      this.scene.add(this.klendagon.group);
    }
    if (this.rig.mode !== 'cinematic' && this.holdFrame) {
      this.holdFrame = false;
      this.heldOffset = undefined;
      this.cine.hold = 0;
    }
    if (this.eventQueue.length) {
      this.syncOptics();
      this.processEvents();
    }
    this.activeBeams.refresh(this.sim.ships, this.sim.tick);
    // Cull against this frame's lens and position, even on the first frame of a cut.
    if (this.arrivals) {
      const clock = this.sim.time - (1 - alpha) * SIM_DT;
      this.arrivals.update(clock, this.settings.reducedFlash ? REDUCED_FLASH : 1, this.sim.finished ? realDt : 0);
      if (this.rig.mode !== 'cinematic') this.earthReplyAt = undefined;
      if (this.earthReplyAt !== undefined && clock >= this.earthReplyAt) {
        const at = this.earthReplyAt;
        this.earthReplyAt = undefined;
        const wing = clock < at + EARTH_REPLY_DURATION && coalitionWing(this.sim.ships);
        if (wing) this.cine = { ...wing, age: 0, hold: EARTH_REPLY_DURATION, arrivalAt: at, reply: true, kind: 'fleet', shot: ++this.shotNumber };
      }
      // Use the same presentation clock for the transit and the cut, including pause or skipped ticks.
      if (this.cine.arrivalAt !== undefined && !this.holdFrame) {
        this.cine.age = Math.max(0, clock - this.cine.arrivalAt);
        this.cine.hold = (this.cine.reply ? EARTH_REPLY_DURATION : this.earthReplyAt !== undefined ? EARTH_REPLY_DELAY : ARRIVAL_SHOT_SECONDS) - this.cine.age;
        if (this.rig.mode !== 'cinematic') {
          this.cine.arrivalAt = undefined;
          this.cine.hold = 0;
        }
      }
    }
    if (this.transit) {
      const tracked = this.rig.mode === 'gunnery' ? this.gunneryLockedShipId ?? this.followId :
        this.followId ?? this.selectedIds.values().next().value;
      this.transit.update(this.sim, this.rig, alpha, tracked, this.settings.reducedFlash ? REDUCED_FLASH : 1);
    }
    if (this.streetSubject) this.followStreet(alpha);
    this.updateCamera(realDt);
    const surfaceTime = Math.max(0,this.sim.time-(1-alpha)*SIM_DT);
    const optics = this.syncOptics();
    if (optics && this.rig.mode === 'cinematic')
      optics.pose(this.rig.camera, surfaceTime, this.rig.shakeScale);
    if(this.city) {
      const camera=this.rig.camera;
      const watched=this.watchedGuardId;
      const atPost=watched && this.streetSubject?.streetHeight;
      const floor=atPost || (this.rig.mode==='cinematic' && this.cine.city && !this.filmFrame) ? .014 : .17;
      if(camera.position.y<floor) { camera.position.y=floor; camera.updateMatrixWorld(); }
      if(this.rig.mode==='free') this.rig.freeGoal.y=Math.max(.17,this.rig.freeGoal.y);
      this.city.update(surfaceTime,camera,this.sim.ships);
      this.terminal?.update(surfaceTime);
      this.marines?.update(surfaceTime,camera,this.sim.ships,alpha,watched);
      this.aurora?.update(surfaceTime);
      const shock = this.street?.update(surfaceTime,camera,this.sim.ships);
      if (shock) this.rig.addShake(shock);
    }
    this.guard?.update(surfaceTime, this.rig.camera, this.sim.ships, alpha);
    this.warmDamageShaders();
    const sim = this.sim;
    const cam = this.rig.camera.position;
    const lodOn = this.settings.lod !== false;
    const reach = detailReach(this.settings.quality);
    // Every battle is batched: a hull is drawn as its own detailed model only near the camera or when it is
    // individually inspected, followed or in a cinematic shot. Others share per-class GPU batches.
    // Battles under 150 ships used to draw every hull as its own model wherever it was: the Battle of Earth
    // (71 hulls) took 356 draw calls where the Final Battle (278) took 134.
    let far = 0;
    let articulatedHeroes = 0;
    let refitCount = 0;
    let nearVisuals = 0;
    this.lodCounts.full = this.lodCounts.reduced = this.lodCounts.point = 0;
    this.fleetRangeCount = 0;
    const filmTarget = this.filmFrame?.lookId;
    // Stop promoting a whole wing to full detail on return to the map.
    const shot = this.rig.mode === 'cinematic' || this.rig.mode === 'projectile' ? this.cine : undefined;
    const inspect = inspectSelection(this.selectedIds.size);
    const lead = !inspect && this.selectedIds.size ? this.selectedIds.values().next().value : undefined;
    const cutoff = fleetThreshold(sim.ships.length, this.settings.quality, lodOn);
    const focal = this.renderer.domElement.height * .5 * this.rig.camera.projectionMatrix.elements[5];
    const rangeSquared = cutoff > 0 && focal > 0 ? (focal / cutoff) ** 2 : Infinity;
    // Keep subpixel contacts readable on the tactical display at both HD and 4K.
    // The same point buffer fades their drive lights into view under small meshes.
    const mapLights = cutoff > 0 && (this.rig.mode === 'tactical' || this.rig.mode === 'command');
    const dots = this.farPoints.material as THREE.PointsMaterial;
    if (dots.sizeAttenuation === mapLights) {
      dots.sizeAttenuation = !mapLights;
      dots.needsUpdate = true;
    }
    dots.size = mapLights ? Math.max(2.7, this.renderer.domElement.height / 335) / this.renderer.getPixelRatio() : 2.2;
    this.instances.begin(sim.ships, sim.time);
    this.solar?.begin();
    this.emitterLights.begin();
    this.ensureFarCapacity(sim.ships.length);
    this.rig.camera.updateMatrixWorld();
    this.frustumMatrix.multiplyMatrices(this.rig.camera.projectionMatrix, this.rig.camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.frustumMatrix);
    for (const ship of sim.ships) {
      // Ground units are batched separately, including their burnt-out state.
      if (this.guard && groundUnit(ship)) continue;
      const previous = this.visuals.get(ship.id);
      if (previous?.removed) continue;
      if (!ship.alive) {
        // Some dying craft shed one trail per update. A stationary frame
        // must not spawn more debris while inspecting a paused battle.
        if (previous && (dt > 0 || !previous.dying)) this.updateDying(previous, dt);
        continue;
      }
      if (ship.escaped) {
        if (previous) previous.built.group.visible = false;
        continue;
      }
      const lengthUnits = previous?.built.lengthUnits ?? getShipTemplate(ship.classId).lengthUnits;
      const px = (ship.prevPos.x + (ship.pos.x - ship.prevPos.x) * alpha) * KM;
      const py = (ship.prevPos.y + (ship.pos.y - ship.prevPos.y) * alpha) * KM;
      const pz = (ship.prevPos.z + (ship.pos.z - ship.prevPos.z) * alpha) * KM;
      const dx = px - cam.x, dy = py - cam.y, dz = pz - cam.z;
      const distanceSquared = dx * dx + dy * dy + dz * dz;
      const walking = !!this.city && walkingRig(ship);
      const priority = walking || (!!this.aurora && cityGun(ship)) || this.followId === ship.id || this.gunneryLockedShipId === ship.id ||
        filmTarget === ship.id ||
        (inspect ? this.selectedIds.has(ship.id) : lead === ship.id) ||
        (!!shot && (shot.fromId === ship.id || shot.toId === ship.id || !!shot.members?.includes(ship.id)));
      const level = priority ? 'full' : lodLevelSquared(distanceSquared, lengthUnits, ship.role, lodOn, reach);
      this.sphere.center.set(px, py, pz);
      this.sphere.radius = lengthUnits * .8 + 2;
      const onScreen = this.frustum.intersectsSphere(this.sphere);
      if (level === 'point') {
        this.lodCounts.point++;
        if (previous) previous.built.group.visible = false;
        if (onScreen) this.appendBeacon(far++, ship, px, py, pz, 1);
        continue;
      }
      if (!onScreen && !priority) {
        this.lodCounts[level]++;
        if (previous) previous.built.group.visible = false;
        continue;
      }
      const nearbyRange = Math.max(75, lengthUnits * 22);
      const hero = priority ||
        (distanceSquared <= nearbyRange * nearbyRange && nearVisuals < this.MAX_HERO_VISUALS);
      if (!hero) {
        if (previous) previous.built.group.visible = false;
        // The compact mesh is reserved for small, non-inspected hulls.
        // No simulation object is removed, and picks still use the actual hull dimensions.
        const distant = distanceSquared > lengthUnits * lengthUnits * rangeSquared;
        if (distant) {
          this.fleetRangeCount++;
          if (mapLights) {
            const pixels = focal * lengthUnits / Math.sqrt(distanceSquared);
            if (pixels < 5) this.appendBeacon(far++, ship, px, py, pz, Math.min(1, (5 - pixels) / 4));
          }
        }
        this.lodCounts[distant ? 'reduced' : level]++;
        this.instances.add(ship, alpha, level, distant);
        continue;
      }
      this.lodCounts[level]++;
      const v = previous ?? this.ensureVisual(ship);
      this.placeVisual(v, alpha);
      this.applyLod(v, level);
      v.built.group.visible = true;
      if (this.solar && onScreen && level === 'full')
        this.solar.offer(v.built.group, lengthUnits, distanceSquared, this.followId===ship.id, this.rig.camera);
      nearVisuals++;
      // Keep close-up fittings off the instanced path. Only a limited
      // number of nearby models need to carry them, regardless of fleet size.
      const quality=this.settings.quality;
      const refitRange=lengthUnits*(quality==='ultra'?23:quality==='high'?13:8);
      const close=!walking && quality!=='low' && level==='full' && onScreen && (
        this.followId===ship.id || (distanceSquared<refitRange*refitRange && refitCount<(quality==='ultra'?28:12))
      );
      if (close) {
        refitCount++;
        if(!v.refit) {
          v.refit=createRefit(ship.classId);
          if (this.solar) solarHull(v.refit);
          v.built.group.add(v.refit);
          if(v.damage)damageHull(v.refit,v.damage);
        }
      }
      if(v.refit)v.refit.visible=close;
      let gather = 0, engaged = false;
      if ((v.reaperRig || ship.classId === 'collector_cruiser') && v.built.muzzle) {
        let firing = false, imminent = false, stream = false;
        for (const w of ship.weapons) {
          if (w.def.antiSmall || (w.def.kind !== 'reaper_beam' && w.def.kind !== 'thanix')) continue;
          const kinetic = ship.faction === 'reaper' && isReaperStream(w.def.id);
          stream ||= kinetic;
          if (w.beamRemaining > 0) firing = true;
          else if (kinetic && ship.targetId) {
            const target = w.cooldown <= 0 && !ship.overheated ? sim.getShip(ship.targetId) : undefined;
            const approach = target?.alive && !target.escaped ? approachHeat(ship,target,w.def.range) : 0;
            gather = Math.max(gather, approach, emitterGather(w.cooldown, ship.subsystems.weapons, (1-alpha)*SIM_DT));
          } else if (ship.targetId && w.cooldown < 1.5) imminent = true;
        }
        engaged = this.reaperEngaged(ship);
        if (!engaged || firing) gather = 0;
        const targetLight = Math.max(gather, emitterTarget(firing, imminent && engaged));
        const charge = Math.max(walking ? .38 : 0, easeEmitterCharge(v.emitterCharge ?? 0, targetLight, dt));
        v.emitterCharge = charge;
        if (charge > .02) {
          const sight = this.rig.mode === 'gunnery' && ship.id === (this.gunneryLockedShipId ?? this.followId);
          this.emitterLights.offer({ id: ship.id, charge, distanceSq: distanceSquared, size: lengthUnits,
            hood: !!v.reaperRig, color: stream ? 0xff745e : v.built.glowColor,
            aperture: stream && !firing && !sight && onScreen ? charge : 0,
            position: v.built.group.localToWorld(v.built.muzzle.clone()) });
        }
      } else if (v.reaperRig) engaged = this.reaperEngaged(ship);
      if (v.reaperRig) {
        const detailRange = Math.max(55, lengthUnits * 10);
        const detailed = walking || articulatedHeroes < 24 && (priority ||
          (distanceSquared <= detailRange * detailRange && articulatedHeroes < 12));
        selectReaperRigDetail(v.reaperRig, detailed);
        if (detailed) {
          articulatedHeroes++;
          animateReaperRig(v.reaperRig, ship, sim.time, dt, engaged, gather);
        }
      }
      if(walking) poseWalker(ship,v.built,sim.time,alpha);
      const speedFrac = Math.min(1, Math.hypot(ship.vel.x, ship.vel.y, ship.vel.z) / Math.max(.01, ship.maxSpeed));
      if (walking || (this.aurora && cityGun(ship))) { for (const gl of v.glows) gl.visible = false; }
      else if (level === 'full') for (const gl of v.glows)
        (gl.material as THREE.SpriteMaterial).opacity = this.solar
          ? (.17 + .39 * speedFrac) * ship.subsystems.engines
          : .35 + .6 * speedFrac * ship.subsystems.engines;
      // A ship holding its speed asks little of its drives, but they are lit: its plume is drawn for the way it
      // has on as well as for the thrust it is asking for.
      if (v.plume && level === 'full' && !ship.inertialCoast) v.plume.userData.thrust = Math.max(v.plume.userData.thrust as number, 0.62 * speedFrac * (0.3 + 0.7 * ship.subsystems.engines));
      const hullFrac = ship.hull / ship.maxHull;
      if (!v.damage && hullFrac < DAMAGE_LEVELS[0] && ship.role !== 'fighter') this.ensureDamage(v);
      if (v.damage) this.showDamage(v, hullFrac, dt, level === 'full');
      if (v.seamMats && v.seamPower && v.reaperRig) {
        // Keep each model's own optics. Dim continuously from its authored
        // intensity, including the first frame below the damage threshold.
        const power = hullFrac >= DAMAGE_ONSET ? 1 :
          reaperDamageGlow(hullFrac, sim.time, v.reaperRig.phase, this.damageGlow).seamIntensity / .9;
        for (let i=0; i<v.seamMats.length; i++) v.seamMats[i].emissiveIntensity = v.seamPower[i] * power;
      }
    }
    this.instances.end();
    this.emitterLights.end();
    this.solar?.update(this.env,cam);
    const farGeom = this.farPoints.geometry;
    farGeom.setDrawRange(0, far);
    if (far) for (const name of ['position','color']) {
      const attribute = farGeom.attributes[name] as THREE.BufferAttribute;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0,far*3);
      attribute.needsUpdate = true;
    }
    this.farPoints.visible = far > 0;
    // Effects from sim state.
    // GPU visuals read simulation-owned data directly. No per-shot allocations.
    for (let i = 0; i < this.activeBeams.charging.length; i++) {
      const ship = this.activeBeams.chargingShips[i], w = this.activeBeams.charging[i];
      const target = ship.targetId ? sim.getShip(ship.targetId) : undefined;
      if (!target?.alive || target.escaped || ship.escaped || ship.overheated) continue;
      const dx = target.pos.x - ship.pos.x, dy = target.pos.y - ship.pos.y, dz = target.pos.z - ship.pos.z;
      if (dx*dx + dy*dy + dz*dz > (w.def.range * 1.05)**2) continue;
      const v = this.visuals.get(ship.id), signature = w.def.signature!;
      if (v && !v.removed && v.built.group.visible) {
        const at = weaponMuzzleInto(this.tmpC, v.built.group, v.built.muzzle, w);
        const share = chargeShare(w.cooldown, CHARGE_LEAD[signature]!);
        this.effects.signatures.chargeGlow(at, share, signature, w.def.damage, w.index + ship.pointValue);
      }
      if (this.activeBeams.announce(w)) this.onSignatureCharge?.(ship, w);
    }
    const beams = this.beamDraw;
    let used = 0;
    for (let i = 0; i < this.activeBeams.mounts.length; i++) {
      const ship = this.activeBeams.ships[i], w = this.activeBeams.mounts[i];
      const origin = w.beamStart, contact = w.beamEnd;
      if (!origin || !contact || !ship.alive || !(w.beamRemaining > 0)) continue;
      if (ship.faction === 'reaper' && isReaperStream(w.def.id)) continue;
      const kind: BeamLook = w.def.kind === 'thanix' ? 'thanix' : w.def.id === 'collector_particle_beam' ? 'collector' : 'reaper_beam';
      const v = this.visuals.get(ship.id);
      // Eyes and narrow forward projectors use their model muzzle;
      // turreted lance decks use the actual visible-hull hardpoint.
      const beam = beams[used] ??= { start: new THREE.Vector3(), end: new THREE.Vector3(), kind, intensity: 0 };
      let start: THREE.Vector3;
      if (v?.built.group.visible) start = weaponBeamOrigin(v.built.group, v.built.muzzle, w, ship.faction === 'reaper');
      else start = beam.start.set(origin.x * KM, origin.y * KM, origin.z * KM);
      const t = w.beamTargetId ? sim.getShip(w.beamTargetId) : undefined;
      const victim = w.beamHit && t?.alive && !t.escaped ? this.visuals.get(t.id) : undefined;
      const frame = victim && !victim.removed && victim.built.group.visible ? victim.built.group : undefined;
      const end = beam.end.set(contact.x * KM, contact.y * KM, contact.z * KM);
      const response = BARRIER_EFFICIENCY[w.def.damageType] * w.def.barrierEfficiencyMultiplier;
      const coupled = w.beamHit && t?.alive && t.barriers > 0 && response > 0;
      const mark = this.beamContacts.place(w, sim.time, frame, !!coupled, end);
      if (coupled && t) {
        const source = this.fieldSource(t, victim);
        if (source) {
          // Keep contact on the moving outer envelope between pulses.
          if (sim.time >= (this.nextBeamShieldAt.get(t.id) ?? 0)) {
            const hit = this.effects.barriers.hit(t.id, t.classId, source, end, w.def.damage * 0.25, false, start);
            if (hit) {
              end.copy(hit);
              this.onBeamContact?.(t.id, end, true, w.def.damage * 0.25);
            }
            else this.effects.barriers.surface(t.classId, source, end, start, end);
            this.nextBeamShieldAt.set(t.id, sim.time + 0.25);
          } else this.effects.barriers.surface(t.classId, source, end, start, end);
        }
      }
      // Directed energy that bypasses a kinetic barrier still marks the hull.
      if (mark && victim && t) {
        const sample = sim.time >= (this.nextBeamWoundAt.get(t.id) ?? 0);
        if (sample || !mark.ready) {
          this.woundAt(victim, end, sample ? w.def.damage * .35 : 0, 1, this.tmpD.copy(end).sub(start), 2.6, 0, mark);
        }
        if (sample) {
          this.nextBeamWoundAt.set(t.id, sim.time + .35);
          this.noteBlow(victim, 'beam', end, this.tmpD.copy(end).sub(start));
          this.onBeamContact?.(t.id, end, false, w.def.damage * .35);
        }
      }
      const intensity = w.def.id === 'oculus_beam' ? 0.055 :
        kind === 'reaper_beam' ? (ship.role === 'reaper_capital' ? 1.3 : 0.7) : kind === 'collector' ? 1.0 : 0.9;
      // Seen from its own gun camera a beam starts a few tenths of a unit from the lens: at full width it is a
      // wall of light across the picture. The gunner's own beam is drawn narrower (OWN_BEAM_IN_SIGHT).
      const own = this.rig.mode === 'gunnery' && ship.id === (this.gunneryLockedShipId ?? this.followId);
      beam.miss = !w.beamHit;
      if (beam.miss) {
        // Keep travelling down the original miss line, without adding
        // another hit test or a phantom impact at the target's distance.
        const length = Math.max(end.distanceTo(start) * 1.8, w.def.range * KM * 1.6);
        end.sub(start).setLength(length).add(start);
      }
      if (w.def.signature === 'energy_projector' || w.def.signature === 'pulse_laser') {
        const pulse = w.def.signature === 'pulse_laser';
        const weight = projectorWeight(w.def.damage) * (own ? OWN_BEAM_IN_SIGHT : 1);
        const age = Math.max(0, (w.def.beamDuration ?? 2) - w.beamRemaining);
        this.effects.signatures.beam(start, end, weight, beam.miss, age, w.beamRemaining, pulse, w.index);
        if (!pulse && w.beamHit && t?.alive && !coupled && age >= .14)
          this.effects.projectorBurn(end, start, weight, this.tmpD.set(t.vel.x,t.vel.y,t.vel.z).multiplyScalar(KM));
        continue;
      }
      used++;
      beam.start = start;
      beam.kind = kind;
      beam.intensity = own ? intensity * OWN_BEAM_IN_SIGHT : intensity;
    }
    beams.length = used;
    this.effects.setBeams(beams);
    optics?.begin(this.rig.camera.position, surfaceTime);
    this.effects.setTracers(sim.projectiles, alpha, SIM_DT, this.longShot?.tracerId, optics);
    optics?.end();
    this.drawStreams(alpha);
    this.effects.setPointDefence(sim.flashes, KM);
    this.klendagon?.update(this.sim, alpha);
    if (this.nova?.mesh.visible) this.nova.update(dt, this.settings.reducedFlash ? REDUCED_FLASH : 1);
    this.breaches.update(dt, this.rig.camera, !!this.settings.reducedFlash);
    // A cut can put the eye directly behind a newly launched torpedo. Size
    // its light against this frame's eye or it can cover the entire canopy.
    this.effects.setMissiles(sim.missiles, alpha, SIM_DT, this.rig.camera.position, sim.time, !!this.settings.reducedFlash);
    this.effects.update(dt, this.rig.camera.position);
    // The exposure comes back by itself after a flash has pulled it down: quickly at first, as an iris opens.
    if (this.exposureDip > 0) {
      this.exposureDip *= Math.exp(-dt * 3 / Math.max(0.2, this.exposureRecovery));
      if (this.exposureDip < 0.004) this.exposureDip = 0;
    }
    this.renderer.toneMappingExposure = TONE_EXPOSURE * (1 - this.exposureDip);

    // From a seat the ship's own hull is seen along its length, and at that angle it mirrors the surroundings'
    // lamps: a white glare where its deck should be. The surroundings are turned down for a seat.
    this.scene.environmentIntensity = this.rig.mode === 'cockpit' ? SEAT_ENVIRONMENT : ENVIRONMENT;
    if (this.defenceGrid.group.parent) this.defenceGrid.update(sim.ships, sim.time, this.renderer.domElement.height);
    if (this.env.ground) {
      const { centre, radius } = this.env.ground;
      this.surfaceWorks.update(sim.ships, centre, ship => { const v = this.visuals.get(ship.id); return !v || v.removed; }, alpha);
      // No camera, free or directed, goes underground.
      const eye = this.rig.camera.position, height = eye.distanceTo(centre);
      // The flat central guard apron supports metre-scale views. Keep that
      // clearance on losing a rover so the camera can see the blast and wreck.
      const edge = Math.max(Math.abs(eye.x), Math.abs(eye.z));
      const floor = radius + (this.guard && edge < 50
        ? THREE.MathUtils.lerp(.09, 14, THREE.MathUtils.smoothstep(edge, 25, 50)) : 14);
      if (height < floor) { eye.sub(centre).multiplyScalar(floor / height).add(centre); this.rig.camera.updateMatrixWorld(); }
    }
    // Fill light rides with the camera.
    this.fillLight.position.copy(this.rig.camera.position);
    this.fillLight.target.position.copy(this.rig.camera.position).add(this.rig.camera.getWorldDirection(this.tmpB).multiplyScalar(100));
    // Use battle time so a pause, accelerated playback and a replay agree.
    this.env.animateLandmark?.(this.settings.reducedFlash ? 0 : sim.time);
    if (this.env.planet && !this.env.ground) this.env.planet.rotation.y = sim.time * 0.000045;
    // Sky objects follow the camera so the starfield never parallaxes.
    for (const o of this.env.skyObjects) if (o.name !== 'sun') o.position.copy(this.rig.camera.position);
    this.env.group.getObjectByName('sun')?.position.copy(this.rig.camera.position).addScaledVector(this.env.sunDirection, 150_000);
  }

  /**
   * Give a hull its own materials, drawn with damage (hullDamage.ts): from here on it can be wounded, scorched,
   * lit from inside, torn and burnt through. Made the first time the hull is hurt, so an unmarked fleet shares its
   * materials as it always did.
   */
  private ensureDamage(v: ShipVisual): HullDamage {
    if (v.damage) return v.damage;
    const damage = createHullDamage(v.built.lengthUnits, v.ship.faction === 'reaper');
    const seamMats: THREE.MeshStandardMaterial[] = [];
    const lightMats: { mat: THREE.MeshStandardMaterial; base: number }[] = [], driveMats: { mat: THREE.MeshStandardMaterial; base: number }[] = [];
    const seen = new Set<THREE.Material>();
    damageHull(v.built.group, damage, (mesh, copy) => {
      if (seen.has(copy)) return;
      seen.add(copy);
      const mat = copy as THREE.MeshStandardMaterial;
      if (v.reaperRig) {
        // A Reaper's seams dim as it fails (damageGlow.ts): its own copies of them.
        if (REAPER_SEAM_MESHES.has(mesh.name)) seamMats.push(mat);
        return;
      }
      if (mesh.name === 'windows' || mesh.name === 'lights') lightMats.push({ mat, base: mat.emissiveIntensity });
      else if (mesh.name === 'engine') driveMats.push({ mat, base: mat.emissiveIntensity });
    });
    if (v.reaperRig) {
      v.seamMats = seamMats;
      v.seamPower = seamMats.map(mat => mat.emissiveIntensity);
    }
    v.lightMats = lightMats; v.driveMats = driveMats;
    v.damage = damage;
    v.tinted = true;
    this.followDamage(v);
    return damage;
  }

  /** Draw one damaged hull of each class in the battle, those yet to arrive included, far too small to see: see `prewarm`. */
  private warmDamageShaders(): void {
    if (!this.prewarm) {
      const groups: THREE.Group[] = [], damage: HullDamage[] = [], classes = new Set<string>();
      // One of each class: classes differ in what their materials ask of the shader, and each difference is a
      // program. Those that ask the same share one, so this compiles only what the battle can need.
      for (const ship of this.sim.ships) if (ship.role !== 'fighter' && !(this.guard && groundUnit(ship))) classes.add(ship.classId);
      // Fleets still to arrive are in the battle's orders: their classes are warmed too, so that a reinforcement's
      // first loss does not stop the picture either.
      for (const fleet of this.sim.config.fleets) for (const group of fleet.ships) {
        if (this.guard && groundUnit({ fleetId: fleet.id })) continue;
        if (SHIP_CLASSES[group.classId] && SHIP_CLASSES[group.classId].role !== 'fighter' && hasModel(group.classId)) classes.add(group.classId);
      }
      for (const classId of classes) {
        const built = instantiateShip(classId), own = createHullDamage(built.lengthUnits);
        finishHull(built.group);
        damageHull(built.group, own);
        this.effects.barriers.prewarm(classId, built.group);
        built.group.scale.setScalar(1e-5);
        this.scene.add(built.group);
        groups.push(built.group); damage.push(own);
      }
      this.prewarm = { groups, damage, frames: 0 };
    }
    const warm = this.prewarm;
    if (!warm.groups.length) return;
    if (warm.frames++ >= 3) { for (const group of warm.groups) this.scene.remove(group); warm.groups = []; return; }
    // In front of the camera, so that it is in the picture (and so drawn), a hundredth of a millimetre long.
    const ahead = this.rig.camera.getWorldDirection(this.tmpC).multiplyScalar(5).add(this.rig.camera.position);
    for (const group of warm.groups) group.position.copy(ahead);
  }

  private endPrewarm(forget: boolean): void {
    if (!this.prewarm) return;
    for (const group of this.prewarm.groups) this.scene.remove(group);
    for (const damage of this.prewarm.damage) disposeHullDamage(damage);
    this.prewarm = forget ? undefined : { groups: [], damage: [], frames: 99 };
  }

  /** A hull's frame for its damage, from where it is drawn now. */
  private followDamage(v: ShipVisual): void {
    const g = v.built.group;
    trackScars(v.damage!,g);
    v.damage!.uniforms.uHullInverse.value.copy(this.tmpM.compose(g.position, g.quaternion, this.unitScale)).invert();
  }

  /** A sustained hit can drive all the way through a hull. Track only
   * actual hull loss and only once per tick, even during pause. */
  private streamScar(v: ShipVisual, from: THREE.Vector3, at: THREE.Vector3, source: string, age: number,
                     amount: number, hullLoss: number, mark?: HullContact): void {
    const sim = this.sim, fired = sim.time - age, id = v.ship.id;
    let scour = v.scour;
    if (scour?.tick === sim.tick) {
      // A second source can start striking the same ship on this tick.
      if (mark && !mark.ready) this.woundAt(v, at, 0, 1, this.tmpD.copy(at).sub(from), 2.2, 0, mark);
      return;
    }
    if (!scour || scour.source !== source || Math.abs(scour.fired - fired) > .01) {
      scour = v.scour = { source, fired, tick: -1, total: 0, exited: false };
    }
    scour.tick = sim.tick;
    const before = scour.total;
    scour.total += hullLoss;
    const force = !scour.exited && scour.total >= CORE_STRIKE_FRACTION * v.ship.maxHull;
    const firstHeavy = force && before < CORE_STRIKE_FRACTION * v.ship.maxHull;
    if (!firstHeavy && v.ship.alive && sim.time < (this.nextBeamWoundAt.get(id) ?? 0)) {
      if (mark && !mark.ready) this.woundAt(v, at, 0, 1, this.tmpD.copy(at).sub(from), 2.2, 0, mark);
      return;
    }
    if (v.ship.barriers <= 0) this.effects.barriers.exposed(id);
    this.nextBeamWoundAt.set(id, sim.time + .22);
    // A pressure peak changes the spectacle. Only damage resolved against
    // real hull can punch through to the far plating.
    const loss = force ? scour.total : Math.max(hullLoss, Math.min(amount, scour.total));
    const exited = this.woundAt(v, at, loss, 1, this.tmpD.copy(at).sub(from), 2.2, force ? scour.total : 0, mark);
    scour.exited ||= exited;
    this.noteBlow(v, scour.exited ? 'beam' : 'kinetic', at, this.tmpD.copy(at).sub(from));
    this.onBeamContact?.(id, at, false, amount);
  }

  /** Each discharge follows simulation snapshots, including the loose tail
   * after cutoff. Never aim at a new enemy or tether a missed shot to it. */
  private drawStreams(alpha: number): void {
    const { sim, molten, streamStart: start, streamEnd: end } = this;
    const streams = sim.streams;
    const lag = (1 - alpha) * SIM_DT, now = sim.time - lag;
    const eyes = this.emitterLights.visible;
    molten.begin((streams?.length ?? 0) + this.outflow.begin(now) + eyes.length, now, !!this.settings.reducedFlash);
    for (const eye of eyes) if (eye.aperture) molten.gather(eye.position, eye.size, eye.aperture);
    if (streams) for (const pulse of streams) {
      const ship = sim.getShip(pulse.shooterId);
      const weapon = ship?.weapons[pulse.weaponIndex];
      if (!ship || !weapon) continue;
      const age = Math.max(0, pulse.age - lag), speed = weapon.def.projectileSpeed * KM;
      const duration = weapon.def.beamDuration ?? 2.8, range = weapon.def.range * KM;
      const offset = Math.max(0, pulse.offset * KM - lag * speed);
      const from = pulse.prevStart, at = pulse.start;
      const visual = !pulse.detached && ship.alive ? this.visuals.get(ship.id) : undefined;
      if (visual?.built.group.visible && visual.built.muzzle) {
        // The group moved this frame. matrixWorld may still reflect the last render.
        visual.built.group.localToWorld(start.copy(visual.built.muzzle));
      } else {
        start.set(from.x + (at.x - from.x) * alpha, from.y + (at.y - from.y) * alpha,
          from.z + (at.z - from.z) * alpha).multiplyScalar(KM);
      }
      const contact = placeStreamTip(pulse, alpha, age * speed, offset, start, end);
      const target = contact ? sim.getShip(pulse.targetId) : undefined;
      const shield = pulse.barrierDamage > 0 && pulse.hullDamage <= 0;
      const victim = target && !target.escaped ? this.visuals.get(target.id) : undefined;
      const plating = target?.alive && pulse.hullDamage > 0 && victim?.built.group.visible && !victim.removed;
      if (!plating) this.beamContacts.forget(weapon);
      if (target && !target.escaped) {
        const contactAge = Math.max(0, age - (offset + start.distanceTo(end)) / speed);
        const amount = weapon.def.damage * .22 * (.38 + 1.53 * streamPressure(contactAge,duration));
        if (shield) {
          // barriers_down owns the single rupture, including while paused.
          // A final field-only packet must not rekindle a normal ripple.
          const field = this.fieldSource(target, victim);
          if (field && !pulse.barriersCollapsed && sim.time >= (this.nextBeamShieldAt.get(target.id) ?? 0)) {
            const hit = this.effects.barriers.hit(target.id, target.classId, field, end, amount, false, start);
            if (hit) {
              end.copy(hit);
              this.onBeamContact?.(target.id, end, true, amount);
            }
            else this.effects.barriers.surface(target.classId, field, end, start, end);
            this.nextBeamShieldAt.set(target.id, sim.time + .22);
          } else if (field) this.effects.barriers.surface(target.classId, field, end, start, end);
        } else if (plating && victim) {
          const mark = this.beamContacts.stream(weapon, pulse, sim.time, victim.built.group, victim.built.lengthUnits, end);
          this.streamScar(victim, start, end, ship.id, pulse.age, amount, pulse.hullDamage, mark);
        }
      }
      const own = this.rig.mode === 'gunnery' && ship.id === (this.gunneryLockedShipId ?? this.followId);
      const width = ship.classId === 'reaper_ascendant' ? 1.75 : ship.role === 'reaper_capital' ? .92 : .39;
      const size = own ? width * OWN_BEAM_IN_SIGHT : width;
      this.outflow.observe(weapon, start, end, size, contact, duration - age + offset / speed);
      if (!pulse.hit) this.outflow.extend(weapon, start, end, size, age, speed, duration, range, offset);
      molten.add(start, end, size, pulse.detached, contact, age, speed, duration, range, offset, shield);
    }
    this.outflow.finish(molten);
    molten.end();
  }

  /**
   * The place on a hull's plating met by a ray, in the hull's own frame: from `origin` along `way` (both in that
   * frame). Undefined where the ray meets nothing, or when this frame has found enough places already.
   */
  private castHull(v: ShipVisual, origin: THREE.Vector3, way: THREE.Vector3, back?: THREE.Vector3, plates?: Plate[]): THREE.Vector3 | undefined {
    if (this.surfaceCasts >= SURFACE_CASTS_A_FRAME) return undefined;
    this.surfaceCasts++;
    const g = v.built.group;
    g.updateMatrixWorld(true);
    if (!v.plating) {
      v.plating = [];
      g.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && !Array.isArray(mesh.material) && isPlating(mesh.material) && mesh.geometry?.getAttribute('position')) v.plating!.push(mesh);
      });
    }
    // Damage is kept in a rigid hull frame, including on an upscaled root.
    this.surfaceRay.set(origin.clone().divide(g.scale).applyMatrix4(g.matrixWorld), way.clone().transformDirection(g.matrixWorld));
    const hits = this.surfaceHits;
    hits.length = 0;
    for (const mesh of v.plating) {
      // A part that is not shown (a stand-in behind the part it stands in for) is not plating.
      let shown = true;
      for (let o: THREE.Object3D | null = mesh; o && o !== g; o = o.parent) if (!o.visible && !DETAIL_MESH_NAMES.has(o.name)) { shown = false; break; }
      if (shown) mesh.raycast(this.surfaceRay, hits);
    }
    if (!hits.length) return undefined;
    let nearest = hits[0];
    for (const hit of hits) if (hit.distance < nearest.distance) nearest = hit;
    // A severe impact reuses this same ray's intersections. Never cast
    // again for an exit or assume the opposite side is symmetric.
    if (plates) plates.push(plateAt(nearest,g,way));
    if (back) {
      // A claw behind the struck armour is not the far side of the torso.
      const far=farPlate(hits,nearest,v.ship.faction === 'reaper');
      if (plates) plates.push(plateAt(far,g,way,true));
      g.worldToLocal(back.copy(far.point)).multiply(g.scale);
    }
    return g.worldToLocal(nearest.point.clone()).multiply(g.scale);
  }

  /**
   * Where the plating is at a station along the hull, looking in from one side: `along` in hull lengths, and
   * (`across`, `up`) the direction out from the hull's axis to look in from. In the hull's frame.
   */
  private surfaceAt(v: ShipVisual, along: number, across: number, up: number): THREE.Vector3 | undefined {
    const length = v.built.lengthUnits, n = Math.hypot(across, up);
    if (n < 1e-6) return undefined;
    return this.castHull(v, new THREE.Vector3(across / n * length, up / n * length, along * length), new THREE.Vector3(-across / n, -up / n, 0));
  }

  /** Budget fallback for visible tips only. A cached envelope already
   * follows the class profile. Step inside its clearance without creating
   * a field, freezing this estimate in a pin or claiming an entry wound. */
  private insetTip(v: ShipVisual, world: THREE.Vector3): void {
    const g = v.built.group;
    if (!this.guard || !groundUnit(v.ship)) {
      if (this.effects.barriers.inset?.(v.ship.classId, g, world)) return;
    }
    world.lerp(g.position, .94);
  }

  /**
   * A blow has reached a hull's plating at `world`, doing `hullDamage`: it leaves a wound there, as wide as the blow
   * was heavy. `way` (in the world) is the way it was going: the wound is drawn out along it, `furrow` widths long, so
   * a hull's scars point back at what made them.
   */
  private woundAt(v: ShipVisual, world: THREE.Vector3, hullDamage: number, heat = 1, way?: THREE.Vector3,
                  furrow = 1.8, penetratingLoss = 0, mark?: HullContact, piercing = false, normal?: THREE.Vector3): boolean {
    const kinetic = !!normal;
    const ship = v.ship;
    const scar = hullDamage / ship.maxHull >= WOUND_THRESHOLD;
    if (ship.role === 'fighter' || !v.built.group.visible || (!scar && !mark && !kinetic)) return false;
    if (!scar && mark?.ready) return false;
    const length = v.built.lengthUnits, g = v.built.group;
    // Keep some of the shared four rays for major strikes. If another
    // effect spent the budget, hide the tip just inside the silhouette
    // until a real intersection is available. Never write a phantom scar.
    const limit = kinetic && !scar ? 2 : SURFACE_CASTS_A_FRAME;
    if (this.surfaceCasts >= limit) {
      if (!mark?.ready && (mark || kinetic)) this.insetTip(v, world);
      return false;
    }
    const damage = scar ? this.ensureDamage(v) : undefined;
    g.updateMatrixWorld(true);
    const local = g.worldToLocal(this.tmpC.copy(world)).multiply(g.scale).clone();
    // Work in the visible rigid hull frame, independently of the simulation radius.
    const axis = new THREE.Vector3(0, 0, THREE.MathUtils.clamp(local.z, -0.45 * length, 0.45 * length));
    const out = local.clone().sub(axis);
    const along = way && way.lengthSq() > 1e-10 ? way.clone().applyQuaternion(this.tmpQ.copy(g.quaternion).invert()).normalize() : undefined;
    const articulated = ship.faction === 'reaper';
    const plates: Plate[] | undefined = articulated || kinetic ? [] : undefined;
    const back = along && ((articulated && piercing && penetratingLoss>0) ||
      penetratingLoss >= CORE_STRIKE_FRACTION * ship.maxHull) ? new THREE.Vector3() : undefined;
    // Follow the visible incoming path for every directed hit, even without a scar.
    // A gap between limbs can yield no hit. The fallback is entry-only.
    let on = along ? this.castHull(v, local.clone().addScaledVector(along, -length * 1.25), along, back, plates)
      : out.lengthSq() > 1e-8 ? this.castHull(v, axis.clone().addScaledVector(out.normalize(), length * .8), out.clone().negate(), undefined, plates) : undefined;
    const channel = back && on && (crossesCore(on,back,length) ||
      (articulated && plates && piercing && on.distanceToSquared(back)>.012**2*length**2 && plates[0].normal.dot(plates[1].normal)<-.15));
    if (on && along) out.copy(along).negate();
    // A cross section through the forward claws or a forked bow can be empty.
    // Continue inwards to the carapace instead of venting into that gap.
    // This fallback shares the same frame-wide ray budget as the first cast.
    if (!on && this.surfaceCasts < limit) {
      const inward = local.clone().negate();
      if (inward.lengthSq() < 1e-8) inward.set(0, 0, -1);
      inward.normalize();
      out.copy(inward).negate();
      on = this.castHull(v, inward.clone().multiplyScalar(-length * .8), inward, undefined, plates);
    }
    // Running out of the shared cast budget must not leave a fabricated
    // wound floating in space, or in a void between articulated limbs.
    if (!on) {
      if (!mark?.ready && (mark || kinetic)) this.insetTip(v, world);
      return false;
    }
    normal?.copy(plates?.[0].normal ?? out).applyQuaternion(g.quaternion);
    mark?.pin(on, plates?.[0].joint);
    world.copy(on).applyQuaternion(g.quaternion).add(g.position);
    if (!damage) return false;
    const width = woundWidth(hullDamage, ship.maxHull) * length;
    const slot = addWound(damage, on, width, heat, along, width * furrow, plates?.[0].normal ?? out, channel ? -1 : 0);
    if (articulated && plates) attachScar(damage,slot,g,plates[0].joint);
    v.witnessed = true;
    if (along && ship.faction === 'reaper') this.shove(v, on, along, width / length);
    if (!channel || !back || !along || slot < 0) return false;
    const exit = addWound(damage, back, width * 1.12, heat, along, width * .36, plates?.[1].normal ?? along, 1, slot);
    if (articulated && plates) attachScar(damage,exit,g,plates[1].joint);
    if (exit < 0 || exit === slot) {
      damage.uniforms.uWoundFace.value[slot].w = 0;
      return false;
    }
    this.breaches.exit(world, back.applyQuaternion(g.quaternion).add(g.position), ship, penetratingLoss, g);
    return true;
  }

  /** A blow turns a Reaper about its middle, as far as something of that mass is turned: a degree or so, over seconds. */
  private shove(v: ShipVisual, at: THREE.Vector3, way: THREE.Vector3, share: number): void {
    const recoil = v.recoil ??= { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: this.sim.time };
    const lever = LEVER.copy(at).divideScalar(v.built.lengthUnits * .5).cross(way).multiplyScalar(share * .5);
    const most = .05;
    recoil.vx = THREE.MathUtils.clamp(recoil.vx + lever.x, -most, most);
    recoil.vy = THREE.MathUtils.clamp(recoil.vy + lever.y, -most, most);
    recoil.vz = THREE.MathUtils.clamp(recoil.vz + lever.z, -most, most);
  }

  /** Remember the blow that has just reached a hull: what kind, where, and which way it was going (`way`, in the world). */
  private noteBlow(v: ShipVisual, cause: DeathCause, world: THREE.Vector3, way: THREE.Vector3): void {
    const g = v.built.group, length = v.built.lengthUnits;
    g.updateMatrixWorld(true);
    const at = g.worldToLocal(this.tmpC.copy(world)).multiply(g.scale);
    const dir = this.tmpA.copy(way).applyQuaternion(this.tmpQ.copy(g.quaternion).invert()).normalize();
    v.blow = { cause, at: [at.x / length, at.y / length, at.z / length], dir: [dir.x, dir.y, dir.z], t: this.sim.time };
  }

  /**
   * A living hull's damage, each frame: its frame kept, its wounds cooling, as many wounds as its state calls for
   * (a hull that comes into view already hurt is given them), its plating scorched, fires inside, lights and drive
   * faltering, wounds venting. See `damageLook`.
   */
  private showDamage(v: ShipVisual, hullFrac: number, dt: number, close: boolean): void {
    const damage = v.damage!, u = damage.uniforms, ship = v.ship, length = v.built.lengthUnits;
    this.followDamage(v);
    const phase = Rng.hashString(ship.id) % 628 / 100;
    const look = damageLook(hullFrac, this.sim.time, phase);
    const reaper = ship.faction === 'reaper';
    if (reaper) {
      // No ship-wide heat, residual glow floor or old holes reigniting
      // on a new hit. Only updateDying can start a spreading burn.
      const now = this.plumeClock.seconds;
      const elapsed = Math.max(dt, now - (v.lastScarTime ?? now));
      v.lastScarTime = now;
      u.uChar.value = u.uInner.value = 0;
      v.innerFlash = 0;
      coolWounds(damage, elapsed, 0, 3.6);
    } else {
      u.uChar.value = Math.max(u.uChar.value, look.char);
      v.innerFlash = (v.innerFlash ?? 0) * Math.exp(-dt * 2.2);
      u.uInner.value = look.inner + v.innerFlash;
      coolWounds(damage, dt, look.level >= 2 ? 0.16 : 0.03);
    }
    for (const { mat, base } of v.lightMats ?? []) mat.emissiveIntensity = base * look.lights;
    for (const { mat, base } of v.driveMats ?? []) mat.emissiveIntensity = base * look.drive;
    if (look.drive < 1) for (const gl of v.glows) (gl.material as THREE.SpriteMaterial).opacity *= look.drive;
    if (v.plume) v.plume.userData.fade = look.drive;
    if(v.refit?.visible) {
      const optics=v.refit.getObjectByName('refit-optics');
      if(optics)optics.visible=look.lights>.22;
    }
    if (ship.role === 'fighter') return;
    const wounds = woundCount(damage);
    // A Reaper seen being hit carries those hits and no others. One that comes into view already hurt is given its scars.
    if (wounds < look.wounds && !(v.witnessed && ship.faction === 'reaper') && (v.scars ?? 0) < look.wounds + 4 && this.surfaceCasts < SURFACE_CASTS_A_FRAME) {
      // The same hull is always marked in the same places. Each place is tried once: one that falls on a wound
      // already there widens it, and the next is somewhere else.
      v.scars = (v.scars ?? 0) + 1;
      const rng = new Rng(`scar:${ship.id}:${v.scars}`);
      const along = rng.range(-0.4, 0.4), round = rng.range(0, Math.PI * 2);
      const at = this.surfaceAt(v, along, Math.cos(round), Math.sin(round));
      // Old scars are furrows too, each from its own quarter: a hull is not pocked evenly.
      const width = length * rng.range(0.028, 0.05);
      const way = new THREE.Vector3(-Math.cos(round) * rng.range(0.2, 1), -Math.sin(round) * rng.range(0.2, 1), rng.range(-1.4, 1.4));
      if (at) {
        const slot=addWound(damage, at, width, reaper ? 0 : 0.25, way, width * rng.range(0.6, 3),
          new THREE.Vector3(Math.cos(round), Math.sin(round), 0));
        attachScar(damage,slot,v.built.group);
      }
    }
    if (close && look.venting > 0 && wounds > 0 && this.sim.time >= (v.nextVent ?? 0)) {
      v.nextVent = this.sim.time + (0.5 + this.fxRng.next()) / look.venting;
      // What burns inside is blown out through one of the holes.
      let index = this.fxRng.int(0, MAX_WOUNDS);
      if (reaper) {
        // Vents follow new heat. A distant view or a paused camera cut
        // should never restart fire in a cold scar.
        if (dt <= 0) return;
        const heat = u.uWoundHeat.value;
        for (let i=0; i<MAX_WOUNDS; i++) if (heat[i] > heat[index]) index = i;
        if (heat[index] < .14) return;
      }
      const w = u.uWounds.value[index];
      if (w.w > 0) {
        const g = v.built.group;
        const face=u.uWoundFace.value[index];
        const out = this.tmpC.set(face.x,face.y,face.z);
        if (out.lengthSq() < 1e-8) out.set(w.x,w.y,0);
        if (out.lengthSq() < 1e-8) out.set(0, 1, 0);
        out.normalize().applyQuaternion(g.quaternion);
        const at = new THREE.Vector3(w.x, w.y, w.z).applyQuaternion(g.quaternion).add(g.position);
        this.effects.vent(at, out, reaper ? w.w * .84 : Math.max(w.w * 1.6, length * 0.04), this.tmpD.set(ship.vel.x, ship.vel.y, ship.vel.z).multiplyScalar(KM));
        u.uWoundHeat.value[u.uWounds.value.indexOf(w)] = 1;
      }
    }
  }

  /** A hull's extent in its own frame (render units), read once from its class's model. */
  private hullBox(classId: string): HullBox {
    let box = this.hullBoxes.get(classId);
    if (!box) {
      const b = new THREE.Box3().setFromObject(getShipTemplate(classId).group);
      box = { min: [b.min.x, b.min.y, b.min.z], max: [b.max.x, b.max.y, b.max.z] };
      this.hullBoxes.set(classId, box);
    }
    return box;
  }

  /** What killed a hull, as far as it is known: the last blow, if it was recent; a blast it was inside. */
  private fatalBlow(v: ShipVisual): FatalBlow | undefined {
    const ship = v.ship, now = this.sim.time, g = v.built.group;
    for (const blast of this.blasts) {
      if (now - blast.t > 0.4 || g.position.distanceTo(blast.at) > blast.radius) continue;
      // Thrown the way the blast was going: out from where it went off.
      const way = this.tmpA.copy(g.position).sub(blast.at).applyQuaternion(this.tmpQ.copy(g.quaternion).invert()).normalize();
      if (v.blow?.cause === 'nuclear' && now - v.blow.t <= FATAL_BLOW_SECONDS) break;
      return { cause: 'blast', dir: [way.x, way.y, way.z] };
    }
    return v.blow && now - v.blow.t <= FATAL_BLOW_SECONDS ? v.blow : ship.role === 'fighter' ? undefined : { cause: 'kinetic' };
  }

  /** A burst on a dying hull: fire (or a discharge) breaking out through the plating, and the hole it leaves. */
  private deathBurst(v: ShipVisual, burst: DestructionBurst, drift: THREE.Vector3, quiet = false): void {
    const group = v.built.group, length = v.built.lengthUnits;
    const on = v.damage ? this.surfaceAt(v, burst.along, burst.across, burst.up) : undefined;
    // Where no plating is found (open space between a Reaper's limbs), the burst is on the hull's axis, as it was.
    const local = on ?? new THREE.Vector3(burst.across * length * 0.05, burst.up * length * 0.04, burst.along * length);
    if (on && burst.wound > 0 && v.damage) {
      const slot=addWound(v.damage, local, burst.wound * length, 1,
        undefined, 0, new THREE.Vector3(burst.across, burst.up, 0).normalize());
      attachScar(v.damage,slot,group);
    }
    if (quiet) return;
    const at = local.clone().applyQuaternion(group.quaternion).add(group.position);
    // A failed plate vents locally. Overlapping hull-sized fireballs
    // hid the silhouette through almost the entire collapse sequence.
    const scale=length*burst.scale*(v.dying?.plan.staged && !v.dying.plan.core ? .22 : 1);
    if (burst.arc) this.effects.arc(at, scale * 0.45, v.ship.faction === 'reaper' ? v.built.glowColor : getFaction(v.ship.faction).engineColourHex, drift);
    else this.effects.secondary(at, scale, drift);
  }

  private updateDying(v: ShipVisual, dt: number): void {
    const ship = v.ship;
    const group = v.built.group;
    if (!v.dying) {
      // A hull that is not being drawn as itself (too far, out of the picture) dies in its fireball.
      const shown = group.visible && v.lod !== 'point';
      const plan = destructionPlan(ship.role, ship.id, shown ? this.fatalBlow(v) : undefined);
      v.dying = { timer: 0, plan, next: 0, shown };
      if (shown) this.deaths[plan.style] = (this.deaths[plan.style] ?? 0) + 1;
      if (!shown || (plan.duration < 0.2 && !plan.sections.length)) {
        this.finishDeath(v);
        return;
      }
      this.ensureDamage(v);
      if (plan.staged && v.seamMats && v.reaperRig) {
        // A Reaper killed outright never passed through this: its power is failing now.
        const glow = reaperDamageGlow(0, this.sim.time, v.reaperRig.phase, this.damageGlow);
        for (const mat of v.seamMats) { mat.color.copy(glow.seam); mat.emissive.copy(glow.seam); mat.emissiveIntensity = glow.seamIntensity; }
      }
      v.dying.seamBase = (v.seamMats ?? []).map(mat => mat.emissiveIntensity);
      v.dying.glowBase = v.glows.map(gl => (gl.material as THREE.SpriteMaterial).opacity);
    }
    const d = v.dying, plan = d.plan;
    d.timer += dt;
    const f = Math.min(1, d.timer / plan.duration);
    // Keep drifting on the last velocity.
    const drift = this.tmpA.set(ship.vel.x, ship.vel.y, ship.vel.z).multiplyScalar(KM * 0.6).clone();
    group.position.addScaledVector(drift, dt);
    const length = v.built.lengthUnits;
    if (plan.staged) {
      // The hull lists, slowly and then faster; the lights surge and fail; the limbs curl in.
      const list = deathList(f);
      group.rotateZ(dt * list.roll);
      group.rotateX(dt * list.pitch);
      const light = deathLight(f, this.sim.time, v.reaperRig?.phase ?? 0);
      (v.seamMats ?? []).forEach((mat, i) => { mat.emissiveIntensity = (d.seamBase?.[i] ?? mat.emissiveIntensity) * light; });
      v.glows.forEach((gl, i) => { (gl.material as THREE.SpriteMaterial).opacity = (d.glowBase?.[i] ?? 0) * Math.min(1, light); });
      if (v.reaperRig && isArticulatedReaper(ship)) animateReaperRig(v.reaperRig, ship, this.sim.time, dt * 1.8, false);
      if (this.city && grounded(ship)) collapseWalker(v.built, f);
    } else {
      // The hull turns as the blow left it; its lights stutter out and its drive dies.
      group.rotateZ(dt * plan.list.roll);
      group.rotateX(dt * plan.list.pitch);
      group.rotateY(dt * plan.list.yaw);
      const stutter = Math.sin(this.sim.time * 31 + length) * Math.sin(this.sim.time * 7.3) > -0.2 ? 1 : 0.15;
      const fail = (1 - f) * (1 - f) * stutter;
      for (const { mat, base } of v.lightMats ?? []) mat.emissiveIntensity = base * fail;
      for (const { mat, base } of v.driveMats ?? []) mat.emissiveIntensity = base * fail;
      v.glows.forEach((gl, i) => { (gl.material as THREE.SpriteMaterial).opacity = (d.glowBase?.[i] ?? 0) * fail; });
      if (v.plume) v.plume.userData.fade = fail;
      // A craft out of control leaves its fire behind it.
      if (plan.style === 'spiral') this.effects.trail(this.tmpC.set(0, 0, -length * 0.45).applyQuaternion(group.quaternion).add(group.position).clone(), drift, Math.max(0.12, length * 0.55));
    }
    if (v.damage) {
      const u = v.damage.uniforms;
      this.followDamage(v);
      // What burns inside grows until the hull parts; the plating scorches.
      u.uInner.value = Math.max(u.uInner.value, plan.inner * (0.25 + 0.75 * f));
      u.uChar.value = Math.max(u.uChar.value, 0.2 + 0.35 * f);
      coolWounds(v.damage, dt, 0.35);
      if (plan.burn && d.timer >= plan.burn.start) {
        const b = plan.burn;
        u.uBurn.value.set(b.centre[0] * length, b.centre[1] * length, b.centre[2] * length, Math.min(1, (d.timer - b.start) / b.seconds) * b.radius * length);
        u.uBurnHeat.value = 1;
      }
    }
    // Fires breaking out of the hull itself, in the ship's own axes.
    while (d.next < plan.bursts.length && plan.bursts[d.next].t <= d.timer) this.deathBurst(v, plan.bursts[d.next++], drift);
    if (d.timer >= plan.duration) this.finishDeath(v);
  }

  /**
   * The break. A hull that is being drawn as itself is torn into the sections of its plan, which drift off as
   * wrecks (wrecks.ts); a Reaper's limbs come away whole first. Anything else (a fighter, a hull too far off, a
   * plan that leaves nothing) goes in its fireball.
   */
  private finishDeath(v: ShipVisual): void {
    const ship = v.ship, group = v.built.group, length = v.built.lengthUnits, d = v.dying!, plan = d.plan;
    const reaper = ship.faction === 'reaper';
    const pos = group.position.clone();
    const vel = new THREE.Vector3(ship.vel.x, ship.vel.y, ship.vel.z).multiplyScalar(KM * 0.5);
    for (const gl of v.glows) gl.visible = false;
    if (v.plume) v.plume.visible = false;
    let sections = 0;
    // A gun in the ground does not drift away: surfaceWorks lays it across its own wall.
    const emplaced = (!!this.env.ground && isSurfaceGun(ship.classId)) || (!!this.city && cityGun(ship));
    if (this.city && (grounded(ship) || cityGun(ship))) {
      const contact = pos.clone().setY(0);
      const force = ship.role === 'reaper_capital' ? 1 : cityGun(ship) ? .55 : .32;
      this.lastLanding = this.sim.time;
      this.city.impact(contact, force);
      this.street?.collapse(contact, force, this.sim.time);
    }
    if (!emplaced && d.shown && plan.sections.length && group.visible) {
      const damage = this.ensureDamage(v);
      this.followDamage(v);
      // A hull that parts at once still shows where it was hit.
      while (d.next < plan.bursts.length) this.deathBurst(v, plan.bursts[d.next++], vel, d.next > 2);
      if (plan.burn && damage.uniforms.uBurn.value.w <= 0) {
        damage.uniforms.uBurn.value.set(plan.burn.centre[0] * length, plan.burn.centre[1] * length, plan.burn.centre[2] * length, 0.001);
        damage.uniforms.uBurnHeat.value = 1;
      }
      damage.uniforms.uInner.value = Math.max(damage.uniforms.uInner.value, plan.inner);
      // A Reaper's limbs come away whole, outward from the break; its body is what is torn.
      if (v.reaperRig) this.effects.throwPieces(pos, explosionSize(length), collectLimbs(group), vel, true);
      const core = plan.burn ? new THREE.Vector3(...plan.burn.centre).multiplyScalar(length).applyQuaternion(group.quaternion).add(pos) : pos;
      this.effects.rupture(core, plan.staged && !plan.core ? length*.42 : length, vel, plan.flash, plan.shards, reaper);
      if (plan.core || plan.staged) {
        const detail = this.detonationDetail(core, 600);
        if (plan.core && !plan.staged) this.effects.coreBreach(core, length, vel, detail, group.quaternion);
        // Organic field collapse has no second warhead event, camera kick or audio.
        else if (detail) this.effects.discharges.start(core, vel, group.quaternion, plan.core ? length : length*.26, true);
      }
      sections = this.effects.wrecks.breakUp(group, damage, plan, length, this.hullBox(ship.classId), vel, reaper, ship.id);
      // The wreck has the hull's materials now, and ends them when it is gone.
      if (sections) v.damage = v.seamMats = v.lightMats = v.driveMats = undefined;
    }
    if (!sections) {
      this.effects.explosion(pos, length, reaper, [], vel);
      if (!emplaced) this.effects.wrecks.drift(pos, vel, length, reaper, ship.id);
      this.scene.remove(group);
      if (v.damage) { disposeHullDamage(v.damage); v.damage = v.seamMats = v.lightMats = v.driveMats = undefined; }
    }
    if (plan.staged) this.onBreakup?.(ship.role, pos);
    v.removed = true;
    const camDist = this.rig.camera.position.distanceTo(pos);
    this.rig.addShake(Math.min(1, (length * 30) / Math.max(50, camDist)));
    if (this.followId === ship.id && this.rig.mode !== 'gunnery') this.followId = undefined;
    this.selectedIds.delete(ship.id);
  }

  /** A guard carries a scaled installation instead of the orbital template. */
  private renderedLength(ship: ShipState, visual?: ShipVisual): number {
    if (this.guard && groundUnit(ship)) return ship.lengthKm * KM;
    return visual?.built.lengthUnits ?? getShipTemplate(ship.classId).lengthUnits;
  }

  private fireGuard(ship: ShipState, kind: GroundUnit, time: number): void {
    const muzzle = kind==='infantry' ? this.marines?.fire(ship,time) : this.guard?.fire(ship, time);
    if (!muzzle) return;
    const length = ship.lengthKm * KM;
    const distance = this.rig.camera.position.distanceTo(muzzle);
    const direction = kind === 'silo' ? this.tmpC.set(0,1,0) : this.tmpC.copy(ship.heading).normalize();
    const size = length * (kind==='infantry' ? (this.settings.reducedFlash ? .04 : .1) :
      this.settings.reducedFlash ? .25 : .56);
    if (kind === 'infantry' || kind === 'rover' || kind === 'bastion') {
      this.effects.muzzleFlash(muzzle, direction, size);
    } else {
      const colour = kind === 'hades' ? 0xff9864 : kind === 'silo' ? 0xffde97 : 0x72dfff;
      this.effects.lanceDischarge(muzzle, direction, size, colour, kind === 'hades' && !this.settings.reducedFlash);
    }
    if (!this.settings.reducedFlash && distance < 15 * length) {
      this.rig.addShake(.105 * length / (1 + distance / (length * 3)));
    }
  }

  private processEvents(): void {
    const q = this.eventQueue;
    this.eventQueue = [];
    let jumps: Jump[] | undefined;
    let entryPoint: THREE.Vector3 | undefined;
    for (let index = 0; index < q.length; ++index) {
      const e = q[index];
      switch (e.type) {
        case 'ftl_leave':
        case 'normandy_jump':
        case 'ftl_arrival':
        case 'reinforcement_arrival': {
          if (e.type === 'ftl_leave') {
            // Departed ships are compacted out of a site's roster before
            // the ordinary draw loop. Release their visual state here.
            this.rosterSeen = 0;
            for (const id of e.shipIds) {
              const visual = this.visuals.get(id);
              if (!visual) continue;
              releaseVisual(visual);
              this.visuals.delete(id);
            }
          }
          if (e.type === 'ftl_arrival' && !this.transit?.traversed(e.fleetId)) (jumps ??= []).push(e);
          // Snapshots have already populated the mirror by the time its arrival event reaches this queue.
          if (!this.arrivals) {
            this.arrivals = new ConvergenceArrival(this.settings.quality, !!this.bloom, !!this.sim.config.worldState?.refuseChapter);
            this.scene.add(this.arrivals.group);
          }
          const reserve = e.type === 'reinforcement_arrival';
          const direct = this.rig.mode === 'cinematic' && this.canInterrupt && (reserve || this.cine.arrivalAt === undefined);
          const cue = this.arrivals.arrive(e, this.sim.ships, this.sim.time, direct,
            reserve && this.sim.config.scenarioId === CONVERGENCE);
          if (cue) {
            const finale = reserve && this.sim.config.scenarioId === CONVERGENCE && e.fleetId === LAST_RELIEF;
            if (finale) this.earthReplyAt = e.t + EARTH_REPLY_DELAY;
            const hold = ARRIVAL_SHOT_SECONDS;
            this.cine = { ...cue, age: 0, hold, arrivalAt: e.t, kind: 'fleet', shot: ++this.shotNumber,
              move: { kind: 'push', side: e.side === 'A' ? 1 : -1, hold } };
          }
          break;
        }
        case 'surface_impact': {
          if (!this.city) break;
          const at=new THREE.Vector3(e.pos.x,e.pos.y,e.pos.z).multiplyScalar(KM);
          this.city.impact(at,e.strength);
          const model=this.visuals.get(e.shipId)?.built;
          const source=this.sim.getShip(e.shipId);
          if (source) {
            const start=model?.muzzle ? model.group.localToWorld(model.muzzle.clone()) :
              new THREE.Vector3().copy(source.pos).multiplyScalar(KM);
            this.street?.strike(start,at,e.strength,e.t);
          }
          if(!this.settings.reducedFlash)this.rig.addShake(.085*e.strength);
          break;
        }
        case 'weapon_fired': {
          // Natural cinematic opportunity: the sim has actually fired a
          // high-energy main beam. The camera observes an existing action;
          // it never invents a shot, kill, target or combat order.
          if (this.sim.rules.special.reaperHardcore && e.kind === 'reaper_beam' &&
              this.rig.mode === 'cinematic' && this.canInterrupt && this.cine.age > 5) {
            const shooter = this.sim.getShip(e.shipId);
            const weapon = shooter?.weapons[e.weaponIndex];
            const target = e.targetId ? this.sim.getShip(e.targetId) : undefined;
            if (shooter?.role === 'reaper_capital' && weapon?.def.id === 'reaper_capital_beam' &&
                weapon.beamHit && target?.alive) {
              this.cine = { fromId: shooter.id, toId: target.id, age: 0, hold: 6, kind: 'beam', shot: ++this.shotNumber,
                move: { kind: 'arc', side: this.directorRng.next() < 0.5 ? 1 : -1, hold: 6 } };
            }
          }
          if(this.rig.mode==='gunnery'&&e.shipId===this.followId){
            const shooter=this.sim.getShip(e.shipId);
            if(shooter&&isMainGunShot(shooter,e.weaponIndex)){
              this.gunneryShot={t:e.t,shipId:e.shipId,targetId:e.targetId,weaponIndex:e.weaponIndex,kind:e.kind};
              this.rig.addShake(.045);
            }
          }
          const ship = this.sim.getShip(e.shipId);
          const v = ship ? this.visuals.get(ship.id) : undefined;
          if (!ship) break;
          const w = ship.weapons[e.weaponIndex];
          if (!w) break;
          if (this.closeEffects?.owner === e.shipId && isMainGunShot(ship,e.weaponIndex))
            this.closeEffects.kick(e.t, w.def.damage);
          const guard = this.guard && groundUnit(ship);
          if (guard) {
            this.fireGuard(ship, guard, e.t);
            break;
          }
          const signature = w.def.signature;
          // The live beam and point-defence batches include their own emitter.
          if (signature === 'energy_projector' || e.kind === 'gardian') break;
          if (!signature && e.kind !== 'mass_accelerator') break;
          if (signature && !v?.built.group.visible) break;
          const big = w.def.damage >= 600;
          if (!signature && !big && Math.random() > 0.35) break; // thin out small-gun flashes
          const worldMuzzle = v ? undefined : weaponWorldOffset(ship, w);
          const pose = v ? weaponFlashPose(v.built.group, v.built.muzzle, w) : {
            position: new THREE.Vector3(worldMuzzle!.x, worldMuzzle!.y, worldMuzzle!.z).multiplyScalar(KM),
            direction: new THREE.Vector3(ship.heading.x, ship.heading.y, ship.heading.z).normalize()
          };
          const pov = this.rig.mode === 'gunnery' && ship.id === this.followId;
          if (signature === 'mac') {
            const heavy = w.def.damage >= MAC_HEAVY;
            const scale = this.settings.reducedFlash ? .55 : 1;
            this.effects.macDischarge(pose.position, pose.direction, muzzleFlashSize(w.def.damage, pov) * 1.35 * scale, heavy);
            if (pov && !this.settings.reducedFlash) this.rig.addShake(.14);
            break;
          }
          if (signature) {
            const outward = this.tmpA.set(ship.pos.x, ship.pos.y, ship.pos.z).multiplyScalar(-KM).add(pose.position);
            outward.addScaledVector(pose.direction, -outward.dot(pose.direction) * .6);
            if (outward.lengthSq() < 1e-6 || w.def.arc < 180) outward.copy(pose.direction);
            else outward.normalize();
            const size = signature === 'plasma_torpedo' ? 1.5 : signature === 'archer' ?
              1.1 + .8 * Math.min(1, w.def.damage / 3000) : signature === 'plasma_cannon' ? .5 : .8;
            this.effects.launchFlash(signature, pose.position, outward, (pov || this.settings.reducedFlash) ? size * .6 : size);
            break;
          }
          if (this.aurora && cityGun(ship) && e.weaponId === 'alliance_platform_cannon') {
            if (v) v.lunarShotAt = e.t;
            const size = muzzleFlashSize(w.def.damage,pov) * (this.settings.reducedFlash ? .5 : 1.18);
            this.effects.lanceDischarge(pose.position,pose.direction,size,0x7aeaff,false);
            if (!this.settings.reducedFlash) this.rig.addShake(.065 / (1 + this.rig.camera.position.distanceTo(pose.position) / 13));
            break;
          }
          if (e.weaponId === 'alliance_teraton_driver') {
            if (v) v.lunarShotAt = e.t;
            const size = muzzleFlashSize(w.def.damage, pov) * (this.settings.reducedFlash ? .46 : 1.75);
            this.effects.lanceDischarge(pose.position, pose.direction, size, w.def.warhead ? 0xffb668 : 0x79dfff);
            if (!this.settings.reducedFlash) {
              this.effects.macDischarge(pose.position, pose.direction, size * .75, true);
              this.rig.addShake(pov ? .28 : .08);
            }
            break;
          }
          if (e.weaponId === 'klendagon_rift' && this.klendagon) {
            this.klendagon.fire(ship.id, pose.position, this.sim.getShip(e.targetId), e.t);
            if (!this.settings.reducedFlash) this.rig.addShake(pov ? 0.18 : 0.06);
          } else this.effects.muzzleFlash(pose.position, pose.direction, muzzleFlashSize(w.def.damage, pov), ship.faction === 'reaper');
          if (w.def.blast) {
            // A gun whose round carries a blast: the discharge is in the round's colour and is felt.
            this.effects.lanceDischarge(pose.position, pose.direction, muzzleFlashSize(w.def.damage, pov), tracerColour(w.def));
            this.rig.addShake(pov ? 0.22 : 0.07);
          }
          break;
        }
        case 'projectile_impact': {
          const t = this.sim.getShip(e.targetId);
          const v = t ? this.visuals.get(t.id) : undefined;
          const pos = new THREE.Vector3(e.pos.x * KM, e.pos.y * KM, e.pos.z * KM);
          if(this.city && pos.y < 4 && e.hullDamage > 100)
            this.city.impact(pos,Math.min(.8,e.hullDamage/2000));
          // A nuclear warhead goes off against whatever stopped it: the barrier where one held, the plating where none did.
          const shooter = this.sim.getShip(e.shipId);
          // Follow the same incoming line as the terminal wake, even if
          // the shooter has turned, translated or left this system.
          const from = e.trailOrigin ?? shooter?.pos;
          const incoming = from ? this.impactOrigin.set(from.x, from.y, from.z).multiplyScalar(KM) : undefined;
          if (t && e.hullDamage > 0 && e.barrierDamage === 0 && e.barriersAfter === 0)
            this.effects.barriers.exposed(t.id);
          const field = t && e.barrierDamage > 0 ? this.fieldSource(t, v) : undefined;
          const ordnance = shooter?.weapons.find((w) => w.def.id === e.weaponId)?.def;
          if (t && shooter && ordnance?.warhead === 'nuclear') {
            const centre = this.tmpB.set(t.pos.x * KM, t.pos.y * KM, t.pos.z * KM);
            const outward = pos.clone().sub(centre);
            if (outward.lengthSq() < 1e-6) outward.set(shooter.pos.x * KM, shooter.pos.y * KM, shooter.pos.z * KM).sub(centre);
            const length = this.renderedLength(t, v);
            // A missile is reported at its own place, a kilometre off; the warhead is drawn at the surface it met.
            const surface = centre.clone().addScaledVector(outward.clone().normalize(), Math.min(outward.length(), length * 0.5));
            if (field) {
              const contact = this.effects.barriers.hit(t.id, t.classId, field, surface, e.barrierDamage, !!e.barriersCollapsed, incoming);
              if (contact && e.hullDamage <= 0) surface.copy(contact);
            }
            if (v && !v.removed && e.hullDamage > 0) {
              this.woundAt(v, surface, e.hullDamage);
              this.noteBlow(v, 'nuclear', surface, this.tmpD.copy(outward).negate());
              if (v.damage && t.faction !== 'reaper') v.innerFlash = Math.max(v.innerFlash ?? 0, 1.5);
            }
            this.effects.externalDetonation(surface, outward, e.damage, e.hullDamage, length, new THREE.Vector3(t.vel.x, t.vel.y, t.vel.z).multiplyScalar(KM),
              this.hullAnchor(t.id), this.detonationDetail(surface, e.damage));
            break;
          }
          const barrierContact = field && t ? this.effects.barriers.hit(t.id, t.classId, field, pos, e.barrierDamage, !!e.barriersCollapsed, incoming) : undefined;
          if (barrierContact && e.hullDamage <= 0) pos.copy(barrierContact);
          const normal = v && e.hullDamage > 0 && e.damageType === 'kinetic' ? (this.impactNormal ??= new THREE.Vector3()).set(0,0,0) : undefined;
          if (v && !v.removed && e.hullDamage > 0 && !e.glancing) {
            // The round has reached the plating: it leaves its mark, and if the hull dies of it, this is how.
            const beam = e.damageType === 'reaper_beam' || e.damageType === 'thanix_stream' || e.damageType === 'laser';
            const way = from ? this.tmpD.set(e.pos.x - from.x, e.pos.y - from.y, e.pos.z - from.z) : undefined;
            // The solver emits a confirmed internal event immediately after the
            // strike. Resolve the pair against one piece of plating, once.
            const next = e.internalDamage !== undefined ? q[index + 1] : undefined;
            const paired = next?.type === 'hades_detonation' && next.targetId === e.targetId &&
              next.shipId === e.shipId && next.weaponId === e.weaponId && next.t === e.t;
            const piercing=e.through!==undefined || e.weaponId==='alliance_teraton_driver';
            const exit=this.woundAt(v, pos, paired ? Math.max(e.hullDamage, v.ship.maxHull * .02) : e.hullDamage, 1,
              way, beam ? 2.6 : 1.8, e.damageType === 'kinetic' || paired || piercing ? e.hullDamage : 0, undefined, piercing, normal);
            if (exit && e.weaponId==='alliance_teraton_driver' && v.ship.faction==='reaper' && !this.settings.reducedFlash && way)
              this.effects.tearThrough(pos, way.clone().normalize(), v.built.lengthUnits*.57);
            if (paired) entryPoint = pos.clone();
            this.noteBlow(v, beam ? 'beam' : 'kinetic', pos, way ?? this.tmpD.set(0, 0, 1));
          }
          if (v && !v.removed && e.hullDamage > 0 && e.glancing && incoming && e.damageType === 'kinetic') {
            this.woundAt(v, pos, 0, 1, this.tmpD.copy(pos).sub(incoming), 1.8, 0, undefined, false, normal);
          }
          const face = normal && normal.lengthSq() > .5 ? normal : undefined;
          // Cockpit sparks, the terminal trail and breach now share the same projected point.
          if (t && incoming && (e.damageType === 'kinetic' || ordnance?.signature === 'mac') &&
              (this.closeEffects?.owner === e.shipId || this.closeEffects?.owner === e.targetId)) {
            const damage = e.hullDamage + e.barrierDamage;
            this.closeEffects.impact(e.t, pos, incoming, t.vel, damage, e.hullDamage <= 0);
            if (this.closeEffects.owner === e.targetId) this.closeEffects.kick(e.t,damage);
          }
          if (e.weaponId === 'klendagon_rift') this.klendagon?.impact(pos, e.t, e.shipId);
          if (ordnance?.signature && this.effects.signatureImpact(ordnance.signature, pos, e.barrierDamage, e.hullDamage,
              t && this.tmpA.set(t.pos.x,t.pos.y,t.pos.z).multiplyScalar(KM),
              t && this.tmpD.set(t.vel.x,t.vel.y,t.vel.z).multiplyScalar(KM))) break;
          if (t && ordnance?.kind === 'disruptor_torpedo' && !e.glancing) {
            this.breaches.disruptor(pos, incoming, t, e.barrierDamage + e.hullDamage, v?.built.group ?? field);
          } else if (t) this.breaches.impact(e, pos, barrierContact, incoming, t, v?.built.group ?? field, face);
          this.effects.terminalTracer(e, pos, ordnance);
          this.effects.impact(pos, e.barrierDamage, e.hullDamage, v ? v.built.lengthUnits * .55 : t ? t.lengthKm * KM * .55 : 2,
            () => v && !v.removed ? v.built.group.position : t && this.tmpA.set(t.pos.x, t.pos.y, t.pos.z).multiplyScalar(KM),
            e.damageType, e.glancing, incoming, t && this.tmpD.set(t.vel.x, t.vel.y, t.vel.z).multiplyScalar(KM), face);
          break;
        }
        case 'nova_burst': {
          if (!this.nova) {
            this.nova = new NovaBurst(!!this.bloom);
            this.scene.add(this.nova.mesh);
          }
          const at = new THREE.Vector3().copy(e.pos).multiplyScalar(KM);
          const radius = e.radius * KM;
          this.nova.burst(at, radius);
          this.blasts.push({ t: e.t, at, radius });
          if (this.blasts.length > 8) this.blasts.shift();
          if (!this.settings.reducedFlash) {
            const near = Math.min(1, 3 * radius / Math.max(1, this.rig.camera.position.distanceTo(at)));
            this.rig.addShake(.28 * near);
            this.interior?.flash(1.25 * near, 0x80ceff);
          }
          break;
        }
        case 'blast': {
          const shooter = this.sim.getShip(e.shipId);
          const weapon = shooter?.weapons.find((w) => w.def.id === e.weaponId)?.def;
          const from = shooter ? new THREE.Vector3(e.pos.x - shooter.pos.x, e.pos.y - shooter.pos.y, e.pos.z - shooter.pos.z) : new THREE.Vector3(0, 0, 1);
          this.effects.kineticBlast(new THREE.Vector3(e.pos.x * KM, e.pos.y * KM, e.pos.z * KM), e.radius * KM * (this.settings.reducedFlash ? .45 : 1), weapon?.warhead ? 0xffac52 : tracerColour(weapon), from);
          this.blasts.push({ t: e.t, at: new THREE.Vector3(e.pos.x * KM, e.pos.y * KM, e.pos.z * KM), radius: e.radius * KM });
          if (this.blasts.length > 8) this.blasts.shift();
          if (!this.settings.reducedFlash) this.rig.addShake(0.16);
          break;
        }
        case 'hades_detonation': {
          const projected = entryPoint;
          entryPoint = undefined;
          const ship = this.sim.getShip(e.targetId);
          const visual = ship ? this.visuals.get(ship.id) : undefined;
          if (!ship || visual?.removed) break;
          // The simulation has confirmed it: the round reached the hull and its warhead went off inside.
          const centre = new THREE.Vector3(e.pos.x * KM, e.pos.y * KM, e.pos.z * KM);
          const length = this.renderedLength(ship, visual);
          const entry = projected ?? (e.entry ? new THREE.Vector3(e.entry.x * KM, e.entry.y * KM, e.entry.z * KM)
            : centre.clone().addScaledVector(this.tmpA.set(ship.heading.x, ship.heading.y, ship.heading.z), -length * 0.3));
          if (visual && visual.built.group.visible) {
            if (!projected) this.woundAt(visual, entry, Math.max(e.internalDamage, ship.maxHull * 0.02));
            this.noteBlow(visual, 'nuclear', entry, this.tmpD.copy(centre).sub(entry));
            if (visual.damage && ship.faction !== 'reaper') visual.innerFlash = Math.max(visual.innerFlash ?? 0, 2.5);
            if (visual.blow && !ship.alive && e.internalDamage>0) visual.blow.internalKill=true;
          }
          this.effects.internalDetonation(entry, centre, e.payloadDamage, e.internalDamage, length, new THREE.Vector3(ship.vel.x, ship.vel.y, ship.vel.z).multiplyScalar(KM),
            this.hullAnchor(ship.id), this.detonationDetail(centre, e.payloadDamage), ship.faction === 'reaper' && ship.alive);
          this.breaches.internal(e, entry, centre, ship, visual?.built.group);
          break;
        }
        case 'barriers_down': {
          if (e.located) break; // The projectile already started its rupture.
          const ship = this.sim.getShip(e.shipId);
          const visual = ship ? this.visuals.get(ship.id) : undefined;
          const field = ship && this.fieldSource(ship, visual);
          if (ship && field) {
            const at = e.pos ? this.tmpB.set(e.pos.x, e.pos.y, e.pos.z).multiplyScalar(KM) : field.position;
            const source = e.from ? this.impactOrigin.set(e.from.x, e.from.y, e.from.z).multiplyScalar(KM) : undefined;
            this.effects.barriers.hit(ship.id, ship.classId, field, at, e.damage ?? 0, true, source);
          }
          break;
        }
        case 'missile_intercepted': {
          this.effects.impact(new THREE.Vector3(e.pos.x * KM, e.pos.y * KM, e.pos.z * KM), 0, 30, 1, () => undefined, 'warhead');
          break;
        }
        case 'ship_destroyed': {
          const v = this.visuals.get(e.shipId);
          // One-shot deaths choose their breakup before drawStreams. The
          // final pulse must reach that choice even on the very first hit.
          if (v?.built.group.visible && !v.removed && e.killerId && v.ship.role !== 'fighter') {
            const pulse = this.sim.streams?.find(p => p.hit && p.targetId === e.shipId && p.shooterId === e.killerId && p.hullDamage > 0);
            if (pulse) {
              const from = new THREE.Vector3(pulse.start.x,pulse.start.y,pulse.start.z).multiplyScalar(KM);
              const tip = new THREE.Vector3(pulse.end.x,pulse.end.y,pulse.end.z).multiplyScalar(KM);
              this.streamScar(v, from, tip, pulse.shooterId, pulse.age, pulse.hullDamage, pulse.hullDamage);
            }
          }
          // A distant GPU-instanced hull still produces a full explosion when
          // destroyed; only its close-up debris pieces require a hero mesh.
          if (!v) {
            const ship = this.sim.getShip(e.shipId);
            if (ship) {
              const at = new THREE.Vector3(ship.pos.x, ship.pos.y, ship.pos.z).multiplyScalar(KM);
              if (this.guard && groundUnit(ship)) {
                const length = ship.lengthKm * KM;
                this.effects.explosion(at, length, false, [], undefined, this.settings.reducedFlash ? REDUCED_FLASH : 1);
                this.street?.collapse(at, .16 * length, e.t);
                if (this.followId === ship.id && this.rig.mode !== 'gunnery') this.followId = undefined;
                this.selectedIds.delete(ship.id);
                break;
              }
              const length = getShipTemplate(ship.classId).lengthUnits;
              this.effects.explosion(at, length, ship.faction === 'reaper');
              this.effects.wrecks.drift(at, new THREE.Vector3(ship.vel.x, ship.vel.y, ship.vel.z).multiplyScalar(KM * .5),
                length, ship.faction === 'reaper', ship.id);
              // No hero mesh, so no staged death is shown: the breakup is now.
              if (isStagedDeath(ship.role)) this.onBreakup?.(ship.role, at);
            }
          }
          if (v && this.rig.mode === 'cinematic' && this.canInterrupt && this.cine.age >= 5 && (e.role === 'dreadnought' || e.role === 'reaper_capital' || e.role === 'carrier')) {
            // Cinematic director jumps to capital ship deaths.
            // Drawing back from the wreck as it breaks up.
            this.cine = { fromId: e.shipId, toId: undefined, age: 0, hold: 7, wreck: true, shot: ++this.shotNumber,
              move: { kind: 'pull', side: this.directorRng.next() < 0.5 ? 1 : -1, hold: 7 } };
          }
          break;
        }
        default:
          break;
      }
    }
    if (jumps) {
      const trackedId = this.rig.mode === 'gunnery' ? this.gunneryLockedShipId ?? this.followId :
        this.followId ?? this.selectedIds.values().next().value;
      frameJump(this.rig, this.sim, jumps, trackedId);
    }
  }

  /** Where a hull's centre is drawn now, for an effect that stays with it; undefined once the hull is gone. */
  private hullAnchor(shipId: string): () => THREE.Vector3 | undefined {
    const at = new THREE.Vector3();
    return () => {
      const visual = this.visuals.get(shipId);
      if (visual && !visual.removed && visual.built.group.visible) return visual.built.group.position;
      const ship = this.sim.getShip(shipId);
      return ship?.alive && !ship.escaped ? at.set(ship.pos.x * KM, ship.pos.y * KM, ship.pos.z * KM) : undefined;
    };
  }

  /** How much of a detonation is worth drawing from where the camera is: all of it, or (a few pixels across) its flash alone. */
  private detonationDetail(position: THREE.Vector3, payload: number): number {
    const size = 0.8 + 0.8 * Math.log10(1 + Math.max(0, payload) / 40);
    return size / Math.max(1, position.distanceTo(this.rig.camera.position)) < DETONATION_DETAIL_ANGLE ? 0 : 1;
  }

  /**
   * A detonation has gone off. The camera's exposure is pulled down by as much as it fills the picture and comes
   * back by itself; the camera is knocked if it is close; the bridge's windows are lit; and whoever plays the sound
   * is told. A detonation behind the camera is still light on everything in front of it, at a third.
   */
  private detonationSeen(moment: DetonationMoment): void {
    const { plan, position } = moment, camera = this.rig.camera;
    const away = this.tmpA.copy(position).sub(camera.position), distance = Math.max(1, away.length());
    const apparent = plan.flash.radius / distance;
    const ahead = away.multiplyScalar(1 / distance).dot(this.tmpB.set(0, 0, -1).applyQuaternion(camera.quaternion)) > 0.2 ? 1 : 0.33;
    const fill = Math.min(1, apparent * 7) * ahead, reduced = this.settings.reducedFlash ? REDUCED_FLASH : 1;
    const dip = plan.exposure.dip * fill * reduced;
    if (dip > this.exposureDip) { this.exposureDip = dip; this.exposureRecovery = plan.exposure.recovery; }
    if (plan.shake > 0) this.rig.addShake(plan.shake * Math.min(1, (plan.radius * 60) / distance));
    this.interior?.flash(Math.min(2.4, apparent * 60 * (1 + plan.tier)) * reduced, plan.kind === 'external' ? 0xeaf2ff : 0xffe0b0);
    this.onDetonation?.(moment, distance);
  }

  // ------------------------------------------------------------- cameras

  private subjectFor(ship: ShipState | undefined): CameraSubject | undefined {
    if (!ship) return undefined;
    const v = this.visuals.get(ship.id);
    const a = this.alpha;
    // The heading between simulation steps, as the hull itself is drawn: taken at the steps, a turning hull
    // swung the chase camera round it twenty times a second.
    const heading = new THREE.Vector3(ship.prevHeading.x + (ship.heading.x - ship.prevHeading.x) * a, ship.prevHeading.y + (ship.heading.y - ship.prevHeading.y) * a,
      ship.prevHeading.z + (ship.heading.z - ship.prevHeading.z) * a).normalize();
    return {
      id: ship.id, role: ship.role,
      position: new THREE.Vector3(
        (ship.prevPos.x + (ship.pos.x - ship.prevPos.x) * a) * KM,
        (ship.prevPos.y + (ship.pos.y - ship.prevPos.y) * a) * KM,
        (ship.prevPos.z + (ship.pos.z - ship.prevPos.z) * a) * KM
      ),
      velocity: new THREE.Vector3(ship.vel.x, ship.vel.y, ship.vel.z).multiplyScalar(KM),
      heading,
      size: this.renderedLength(ship, v),
      surface: !!(grounded(ship) || groundUnit(ship) || cityGun(ship) || (this.env.ground && isSurfaceGun(ship.classId))),
      seat: this.rig.mode === 'cockpit' ? this.seatOf(ship) : seatFor(ship.role, ship.faction),
      up: drawnUp(ship, heading, this.sim.time, new THREE.Vector3(), a),
    };
  }

  /** An optic has a fixed position. Crewed hulls need a clear view over the bow. */
  private seatOf(ship: ShipState): Seat {
    const table = seatFor(ship.role, ship.faction);
    const style = cockpitStyle(ship.role, ship.faction);
    if (style === 'optic') return table;
    let seat = this.cockpitSeats.get(ship.classId);
    if (!seat) {
      const template = getShipTemplate(ship.classId);
      const fit = style === 'canopy' ? fitCanopySeat : fitBridgeSeat;
      seat = fit(readHull(template.group, template.lengthUnits), template.lengthUnits, table);
      this.cockpitSeats.set(ship.classId, seat);
    }
    return seat;
  }

  /** The bridge round the cockpit camera: shown on a warship, lit and its instruments read each frame; gone otherwise. */
  private syncInterior(dt: number, subject: CameraSubject | undefined): void {
    const ship = this.rig.mode === 'cockpit' && subject?.id ? this.sim.getShip(subject.id) : undefined;
    if (this.settings.interiors !== false && subject && ship?.alive && !ship.escaped &&
        ship.faction === 'alliance' && ship.role === 'fighter') {
      if (this.interior?.active) this.interior.hide();
      const canopy = this.canopy ??= new AllianceCanopy(this.scene.environment);
      const up = this.rig.seatUp, right = this.tmpA.crossVectors(subject.heading, up).normalize(), sun = this.env.sunDirection;
      canopy.update(this.rig.camera, this.rig.glanceYaw, canopyPitch(this.rig.glanceYaw, this.rig.glancePitch),
        this.tmpB.set(sun.dot(right), sun.dot(up), -sun.dot(subject.heading)));
      this.bloom?.setOverlay(canopy);
      return;
    }
    if (this.canopy?.active) {
      this.canopy.active = false;
      this.bloom?.setOverlay(null);
      this.interiorIdle = 0;
    }
    if (this.settings.interiors === false || !subject || !ship?.alive || ship.escaped || cockpitStyle(ship.role, ship.faction) !== 'bridge') {
      if (this.interior?.active) { this.interior.hide(); this.bloom?.setOverlay(null); this.interiorIdle = 0; }
      // The bridge's own picture is as large as the battle's: kept through a cut to the gun camera and back, let
      // go once the camera has been elsewhere for half a minute.
      else if ((this.interior || this.canopy) && this.interiorIdle < INTERIOR_KEEP_SECONDS && (this.interiorIdle += dt) >= INTERIOR_KEEP_SECONDS) this.bloom?.releaseOverlay();
      return;
    }
    if (!this.interior) { this.interior = new InteriorView(); this.interior.setEnvironment(this.scene.environment); }
    const room = this.interior;
    room.show(ship);
    // The sun, in the seat's own frame: x to starboard, y up, the bow at −z.
    const up = this.rig.seatUp, right = this.tmpA.crossVectors(subject.heading, up).normalize(), sun = this.env.sunDirection;
    const target = ship.targetId ? this.sim.getShip(ship.targetId) : undefined;
    room.update(dt, {
      ship, target: target?.alive && !target.escaped ? target : undefined, ships: this.sim.ships,
      sun: this.tmpB.set(sun.dot(right), sun.dot(up), -sun.dot(subject.heading)),
      glanceYaw: this.rig.glanceYaw, glancePitch: this.rig.glancePitch,
      fov: this.rig.camera.fov, aspect: this.rig.camera.aspect, seconds: performance.now() / 1000,
    });
    this.bloom?.setOverlay(room);
  }

  sideCentre(side: 'A' | 'B'): THREE.Vector3 {
    const c = new THREE.Vector3();
    let n = 0;
    for (const s of this.sim.ships) {
      if (s.side !== side || !s.alive || s.escaped || s.role === 'fighter') continue;
      c.add(this.tmpA.set(s.pos.x, s.pos.y, s.pos.z).multiplyScalar(KM));
      n++;
    }
    return n > 0 ? c.multiplyScalar(1 / n) : c;
  }

  private updateCamera(dt: number): void {
    if (this.rig.mode!=='projectile') this.longShot=undefined;
    const sim = this.sim;
    const request = this.filmFrame;
    if (request && request.view !== 'auto' && filmMode(request.view) === this.rig.mode) {
      const lead = sim.getShip(request.subjectId);
      if (lead && !lead.escaped && (lead.alive || this.rig.mode === 'cinematic')) {
        const subject = this.subjectFor(lead);
        // Spread the authored move over the same fixed-step interval as the
        // hulls. The director timestamps the current tick in playing seconds.
        const lag = this.timeScale > 0 ? (1 - this.alpha) * SIM_DT / this.timeScale : 0;
        const frame = { ...request, elapsed: Math.max(0, request.elapsed - lag) };
        const film = (this.filmSubjects ??= new FilmSubjects()).resolve(sim, lead, frame, this.alpha);
        const globe = this.env.planet;
        if ((film.frame.move==='limb' || film.frame.move==='reveal') && globe && globe.geometry instanceof THREE.SphereGeometry)
          film.horizon={centre:globe.position,radius:globe.geometry.parameters.radius};
        this.rig.update(this.timeScale > 0 ? dt : 0, { subject, film, fleetCentre: this.rig.focus });
        this.syncInterior(dt, subject);
        return;
      }
    } else if (this.filmSubjects) this.filmSubjects = undefined;
    let subject: CameraSubject | undefined;
    if (this.rig.mode === 'follow' || this.rig.mode === 'cockpit' || this.rig.mode === 'chase') {
      const id = this.followId ?? this.selectedIds.values().next().value;
      const ship = id ? sim.getShip(id) : undefined;
      subject = this.subjectFor(ship && ship.alive ? ship : undefined);
      if (!subject) {
        // Default to the most valuable friendly ship.
        const best = sim.ships.filter((s) => s.alive && !s.escaped && s.side === sim.config.perspectiveSide).sort((a, b) => b.pointValue - a.pointValue)[0];
        if (best) this.followId = best.id;
        subject = this.subjectFor(best);
      }
    } else if (this.rig.mode === 'reaper') {
      const id = this.followId;
      let ship = id ? sim.getShip(id) : undefined;
      if (!ship || !ship.alive || ship.faction !== 'reaper') {
        ship = sim.ships.filter((s) => s.alive && !s.escaped && s.faction === 'reaper').sort((a, b) => b.pointValue - a.pointValue)[0];
        if (ship) this.followId = ship.id;
      }
      subject = this.subjectFor(ship);
    }
    let gunnery: { position: THREE.Vector3; aim: THREE.Vector3; signalLost?: boolean } | undefined;
    if (this.rig.mode === 'gunnery') {
      const id = this.gunneryLockedShipId ?? this.followId;
      const ship = id ? sim.getShip(id) : undefined;
      if (!ship || !ship.alive || ship.escaped || this.gunnerySignalLost) {
        // Never switch ship, barrel or target after signal loss. Hold the last
        // optical orientation until the user explicitly chooses another POV.
        const station = this.rig.camera.position.clone();
        const aim = station.clone().add(new THREE.Vector3(0,0,-1000).applyQuaternion(this.rig.camera.quaternion));
        gunnery = { position: station, aim, signalLost: true };
      }
      if (ship && ship.alive && !ship.escaped && !this.gunnerySignalLost) {
        // First-person optics always remain on the selected MAIN emitter.
        const weapon = primaryGunneryMount(ship);
        if (weapon) {
          // The fixed barrel shares the hull's interpolated 3D pose. Target
          // changes affect HUD telemetry only, never the optical direction.
          const sight = this.guard && groundUnit(ship) ? undefined : this.ensureVisual(ship);
          if (sight) this.placeVisual(sight, this.alpha);
          gunnery = gunneryFrame(ship, weapon, this.alpha, sight?.built);
        }
      }
    }
    const projectile=this.rig.mode==='projectile'
      ? (this.longShot??=new LongShot()).update(sim,this.alpha,dt,this.timeScale,this.missileVisible)
      : undefined;
    let cinematic: CinematicFrame | undefined;
    if (this.rig.mode === 'cinematic' || (this.rig.mode==='projectile' && !projectile)) {
      if (this.cine.arrivalAt === undefined && !this.holdFrame) {
        this.cine.age += dt;
        this.cine.hold -= dt;
      }
      const from = this.cine.fromId ? sim.getShip(this.cine.fromId) : undefined;
      if (this.cine.hold <= 0 || !from || from.escaped || (from.rearmTimer ?? 0) > 0 || (!from.alive && (!this.cine.wreck || this.holdFrame))) {
        // A fighter can be lost before it crosses the frame. Give the
        // wing one more pass, then keep the next scheduled battery cut.
        const old=this.cine;
        if (old.city?.category==='flyby' && old.city.variant===0 && old.age<1.1 && !this.holdFrame)
          this.pickCinematicShot('flyby');
        if (old===this.cine) this.pickCinematicShot();
      }
      const f = this.cine.fromId ? sim.getShip(this.cine.fromId) : undefined;
      const t = this.cine.toId ? sim.getShip(this.cine.toId) : undefined;
      const fs = this.subjectFor(f);
      if (fs) {
        if (this.heldOffset) this.cine.move?.anchor?.copy(fs.position).add(this.heldOffset);
        cinematic = { from: fs, to: this.subjectFor(t && t.alive && !t.escaped ? t : undefined), age: this.cine.age, move: this.cine.move, shot: this.cine.shot };
        const take=this.cine.city;
        if (take && this.rig.mode==='cinematic' && !this.filmFrame) {
          take.camera.pose({from:fs,to:cinematic.to,age:this.cine.age,hold:take.hold,dt,
            aspect:this.rig.camera.aspect,fov:LENSES[this.rig.lens],held:this.holdFrame,rate:this.timeScale},
            take.variant,take.side,this.cityPose);
          cinematic.city=this.cityPose;
        }
        const members = (this.cine.members ?? []).map(id => sim.getShip(id)).filter((s): s is ShipState => !!s && s.alive && !s.escaped);
        if (members.length >= 3 || (this.cine.arrivalAt !== undefined && members.length > 0)) {
          // Where the hulls are drawn, between simulation steps: taken at the steps, the group's centre moved twenty
          // times a second and the camera with it.
          const a = this.alpha;
          const at = (ship: ShipState): THREE.Vector3 => this.tmpA.set(ship.prevPos.x + (ship.pos.x - ship.prevPos.x) * a,
            ship.prevPos.y + (ship.pos.y - ship.prevPos.y) * a, ship.prevPos.z + (ship.pos.z - ship.prevPos.z) * a).multiplyScalar(KM);
          const centre = new THREE.Vector3();
          for (const ship of members) centre.add(at(ship));
          centre.multiplyScalar(1 / members.length);
          let radius = fs.size;
          for (const ship of members) radius = Math.max(radius, at(ship).distanceTo(centre) + ship.lengthKm * KM * 0.6);
          // Look back across the incoming formation so the wakes fall behind the silhouettes.
          if (this.cine.reply) {
            const pull = THREE.MathUtils.smoothstep(this.cine.age / EARTH_REPLY_DURATION, 0, 1);
            const near = fs.size * .87;
            const wide = Math.max(near, Math.min(radius, fs.size * 3.8));
            cinematic.group = { centre: fs.position.clone().lerp(centre, pull * wide / radius),
              radius: THREE.MathUtils.lerp(near, wide, pull), heading: fs.heading };
          } else if (this.cine.arrivalAt !== undefined) {
            const heading = fs.heading.clone().negate().applyAxisAngle(new THREE.Vector3(0, 1, 0), -.29);
            // Establish the wing, then move into the flagship as its transit signature subsides.
            const approach = THREE.MathUtils.smoothstep(this.cine.age / ARRIVAL_SHOT_SECONDS, .16, .93);
            centre.lerp(fs.position, approach);
            const close = fs.size * 1.08;
            cinematic.group = { centre, radius: THREE.MathUtils.lerp(Math.max(radius * .8, close), close, approach), heading };
          } else cinematic.group = { centre, radius, heading: fs.heading };
        }
      }
    }
    if (this.rig.mode === 'free') {
      // How far the free camera is from the nearest hull: its speed follows from it (CameraRig.freeReach).
      const at = this.rig.freePos;
      let nearest = Infinity;
      for (const ship of sim.ships) {
        if (!ship.alive || ship.escaped) continue;
        const dx = ship.pos.x * KM - at.x, dy = ship.pos.y * KM - at.y, dz = ship.pos.z * KM - at.z;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < nearest) nearest = d;
      }
      this.rig.freeReach = Number.isFinite(nearest) ? Math.sqrt(nearest) : 600;
    }
    // CameraRig consults fleetCentre only when its subject disappears. Avoid
    // walking a second fleet of thousands on every frame of an intact shot.
    const mode = this.rig.mode;
    const fallback = mode === 'cinematic' ? !cinematic : mode === 'projectile' ? !projectile && !cinematic :
      mode === 'gunnery' ? !gunnery :
      (mode === 'cockpit' || mode === 'chase' || mode === 'follow' || mode === 'reaper') && !subject;
    const fleetCentre = fallback ? this.sideCentre(sim.config.perspectiveSide) : this.rig.focus;
    this.rig.update(dt, { subject, cinematic, projectile, gunnery, fleetCentre });
    if (cinematic && mode === 'cinematic' && !cinematic.group && !cinematic.city)
      this.clearance.protect(this.rig.camera, this.rig.cinematicFocus, cinematic.from);
    this.syncInterior(dt, subject);
  }

  private pickCinematicShot(requested?:CityCategory): void {
    const city=this.cityDirector && this.rig.mode==='cinematic' && !this.filmFrame &&
      (requested || this.coverage==='auto' || this.coverage==='action')
      ? this.cityDirector.plan(this.sim.ships,requested,this.sim.time) : undefined;
    if (requested && !city) return;
    this.holdFrame = false;
    this.heldOffset = undefined;
    if (city) {
      this.cine={city,fromId:city.fromId,toId:city.toId,age:0,hold:city.hold,kind:'pass',shot:++this.shotNumber};
      return;
    }
    const plan = planCoverage(this.sim.ships, this.directorRng, { fromId: this.cine.fromId, move: this.cine.move?.kind, kind: this.cine.kind, count: this.cineShot++ }, this.timeScale, this.coverage, this.roster);
    if (!plan) {
      this.cine = { age: 0, hold: 0, shot: this.shotNumber };
      return;
    }
    const members = plan.wide ? cinematicWing(this.sim.ships, plan.fromId) : [];
    const move: ShotMove = { staging: plan.staging, kind: plan.move, side: plan.side, hold: plan.hold };
    if (plan.move === 'flyby') {
      // The camera stands beside where the hull will be halfway through the shot, a little above its level.
      const subject = this.subjectFor(this.sim.getShip(plan.fromId));
      if (subject) {
        const across = new THREE.Vector3().crossVectors(subject.heading, new THREE.Vector3(0, 1, 0));
        if (across.lengthSq() < 1e-6) across.set(1, 0, 0);
        across.normalize();
        move.anchor = subject.position.clone().addScaledVector(subject.velocity, this.timeScale * plan.hold * 0.5)
          .addScaledVector(across, plan.side * (subject.size * 1.6 + 2)).add(new THREE.Vector3(0, subject.size * 0.35 + 0.6, 0));
      } else move.kind = 'arc';
    }
    this.cine = { fromId: plan.fromId, toId: plan.toId, age: 0, hold: plan.hold, kind: plan.kind, move, shot: ++this.shotNumber,
      members: members.length ? members : undefined };
  }

  // ------------------------------------------------------------ picking

  /** Pick all live ships, including those represented by GPU instances or points. */
  pick(x: number, y: number, width: number, height: number): ShipState | undefined {
    const cam = this.rig.camera;
    let best: ShipState | undefined;
    let bestD = Infinity;
    for (const ship of this.sim.ships) {
      if (!ship.alive || ship.escaped) continue;
      const v = this.visuals.get(ship.id);
      if (v?.removed) continue;
      const centre = this.tmpB.set(
        (ship.prevPos.x + (ship.pos.x - ship.prevPos.x) * this.alpha) * KM,
        (ship.prevPos.y + (ship.pos.y - ship.prevPos.y) * this.alpha) * KM,
        (ship.prevPos.z + (ship.pos.z - ship.prevPos.z) * this.alpha) * KM
      );
      const p = this.tmpA.copy(centre).project(cam);
      if (p.z > 1 || p.z < -1) continue;
      const sx = (p.x * .5 + .5) * width;
      const sy = (-p.y * .5 + .5) * height;
      const length = this.renderedLength(ship, v);
      const distance = cam.position.distanceTo(centre);
      const radiusPx = Math.max(14, ((length * .5) / Math.max(1, distance)) *
        (height / (2 * Math.tan(cam.fov * Math.PI / 360))));
      const d = Math.hypot(sx - x, sy - y);
      if (d < radiusPx + 6 && d < bestD) { bestD = d; best = ship; }
    }
    return best;
  }

  /** The living, present ships whose centres are drawn inside a rectangle of the screen and that pass `keep`. */
  shipsInRect(rect: ScreenRect, width: number, height: number, keep: (ship: ShipState) => boolean): ShipState[] {
    const cam = this.rig.camera, found: ShipState[] = [];
    for (const ship of this.sim.ships) {
      if (!ship.alive || ship.escaped || !keep(ship) || this.visuals.get(ship.id)?.removed) continue;
      const p = this.tmpA.set(
        (ship.prevPos.x + (ship.pos.x - ship.prevPos.x) * this.alpha) * KM,
        (ship.prevPos.y + (ship.pos.y - ship.prevPos.y) * this.alpha) * KM,
        (ship.prevPos.z + (ship.pos.z - ship.prevPos.z) * this.alpha) * KM).project(cam);
      if (p.z > 1 || p.z < -1) continue;
      if (rectContains(rect, { x: (p.x * .5 + .5) * width, y: (-p.y * .5 + .5) * height })) found.push(ship);
    }
    return found;
  }

  /** Where a point of the screen falls on the level plane at height `level` (simulation units), if it does. */
  pointOnLevel(x: number, y: number, width: number, height: number, level: number): { x: number; y: number; z: number } | undefined {
    const cam = this.rig.camera;
    const direction = this.tmpA.set((x / width) * 2 - 1, -(y / height) * 2 + 1, 0.5).unproject(cam).sub(cam.position).normalize();
    const hit = pointOnLevel(cam.position, direction, level * KM, cam.far);
    return hit && { x: hit.x / KM, y: hit.y / KM, z: hit.z / KM };
  }

  /** Project a world position (km) to screen; returns undefined when behind the camera. */
  project(pos: { x: number; y: number; z: number }, width: number, height: number): { x: number; y: number; depth: number } | undefined {
    const p = this.tmpA.set(pos.x * KM, pos.y * KM, pos.z * KM);
    const depth = p.distanceTo(this.rig.camera.position);
    p.project(this.rig.camera);
    if (p.z > 1) return undefined;
    return { x: (p.x * 0.5 + 0.5) * width, y: (-p.y * 0.5 + 0.5) * height, depth };
  }

  resize(width: number, height: number): void {
    const native = Math.min(window.devicePixelRatio, this.settings.pixelRatioCap);
    const density = battleDensity(native, this.solar ? this.settings.renderScale : 1,
      width, height, this.renderer.capabilities.maxTextureSize);
    if (density !== this.renderer.getPixelRatio()) {
      this.renderer.setPixelRatio(density);
      this.bloom?.setPixelRatio(density);
    }
    this.renderer.setSize(width, height, false);
    this.bloom?.setSize(width, height);
    this.rig.resize(width / Math.max(1, height));
  }

  render(): void {
    if (this.shotGrade) this.finish.set(this.shotGrade, (this.settings.gradeStrength ?? .68)*.74);
    else this.finish.set(this.settings.grade,this.settings.gradeStrength);
    if (this.bloom) {
      this.bloom.render();
      this.drawCalls = this.bloom.sceneDrawCalls();
      this.triangles = this.bloom.sceneTriangles();
      return;
    }
    this.renderer.render(this.scene, this.rig.camera);
    this.drawCalls = this.renderer.info.render.calls;
    this.triangles = this.renderer.info.render.triangles;
    const foreground = this.canopy?.active ? this.canopy : this.interior;
    if (foreground?.active) {
      // The bridge, over the battle: a fresh depth buffer, so the ship's own hull cannot come through its deck.
      const auto = this.renderer.autoClear;
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(foreground.scene, foreground.camera);
      this.renderer.autoClear = auto;
    }
    this.finish.overlay(this.renderer);
  }

  dispose(): void {
    this.finish.dispose();
    this.bloom?.dispose();
    this.interior?.dispose();
    this.canopy?.dispose();
    this.arrivals?.dispose();
    this.transit?.dispose();
    this.klendagon?.dispose();
    this.nova?.dispose();
    this.breaches.dispose();
    this.releaseCity();
    this.surfaceWorks.dispose();
    this.defenceGrid.dispose();
    this.molten.dispose();
    this.closeEffects?.dispose();
    this.effects.dispose();
    this.activeBeams.clear();
    this.beamContacts.clear();
    this.beamDraw.length = 0;
    this.outflow.clear();
    for (const material of this.plumeMaterials.values()) material.dispose();
    this.plumeMaterials.clear();
    this.endPrewarm(false);
    this.instances.dispose();
    this.glowTex.dispose();
    disposeEnvironment(this.env);
    this.solar?.dispose();
    this.reflection.dispose();
    for (const v of this.visuals.values()) releaseVisual(v);
    this.visuals.clear();
    this.farPoints.geometry.dispose();
    (this.farPoints.material as THREE.Material).dispose();
    // The next battle reuses this canvas/context. Clear texture unpack flags
    // before its renderer creates typed-array 3D placeholder textures.
    this.renderer.resetState();
    this.renderer.dispose();
  }
}
