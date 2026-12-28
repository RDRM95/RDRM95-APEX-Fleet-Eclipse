import { LENSES, type Lens } from './optics';
import type { CityPose } from './vancouverShots';
import type { FlightFrame } from './longShot';
import * as THREE from 'three';
import type { ShipRole } from '@/data/types';
import { FilmCamera, filmMode, type FilmShot } from './filmCamera';
import { CHASE_VIEWS, COCKPIT_FOV, type Seat } from './cockpit';

/**
 * Battle camera rig. All modes write a desired position/look target; the rig
 * smooths toward them so switching modes produces a transition rather than a
 * cut. Positions are in render units.
 */
/**
 * The hull's own right and up, from where it points. Without `up` they are level with the horizon across, as a
 * ship is flown; with it (the up the hull is drawn with, see `drawnUp` in attitude.ts) they are the hull's own,
 * whatever its roll.
 */
function hullFrame(heading: THREE.Vector3, up?: THREE.Vector3): { right: THREE.Vector3; up: THREE.Vector3 } {
  const right = new THREE.Vector3().crossVectors(heading, up ?? new THREE.Vector3(0, 1, 0));
  if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
  right.normalize();
  return { right, up: new THREE.Vector3().crossVectors(right, heading).normalize() };
}

/** Keep part of a fighter's bank on screen. During the inverted part of
 * a loop the horizon is ambiguous, so ride with the hull until it levels. */
function fighterFrame(s: CameraSubject, share: number) {
  const frame = hullFrame(s.heading);
  if (s.up) {
    const level = (1 - THREE.MathUtils.smoothstep(Math.abs(s.heading.y), .65, .93)) *
      THREE.MathUtils.smoothstep(frame.up.dot(s.up), -.55, .4);
    frame.up.lerp(s.up, 1 - (1 - share) * level).normalize();
    frame.right.crossVectors(s.heading, frame.up).normalize();
  }
  return frame;
}

/** How far the head turns from straight ahead in a seat, in radians: to either side, up, and down. */
export const GLANCE_LIMIT = { yaw: THREE.MathUtils.degToRad(78), up: THREE.MathUtils.degToRad(32), down: THREE.MathUtils.degToRad(24) } as const;

export type CameraMode = 'tactical' | 'cinematic' | 'follow' | 'free' | 'projectile' | 'reaper' | 'command' | 'gunnery' | 'cockpit' | 'chase';

export const CAMERA_MODE_LABELS: Record<CameraMode, string> = {
  tactical: 'Tactical',
  cinematic: 'Cinematic',
  follow: 'Ship follow',
  free: 'Free',
  projectile: 'Long shot',
  reaper: 'Reaper',
  command: 'Command',
  gunnery: 'First-person gunnery',
  cockpit: 'Cockpit',
  chase: 'Chase',
};

/**
 * Where the Reaper view sits and looks, in hull lengths from the hull's centre (see the `reaper` camera). A capital
 * is seen from the brow of its hood. A destroyer is a compact body over four legs with no hood to stand on: it is
 * seen from close behind and above, over its back. (Its camera used to sit 0.27 of a unit above its centre, inside
 * its carapace plates, and showed the insides of them.)
 */
export const REAPER_VIEW = {
  capital: { forward: -0.035, up: 0.178, right: 0.055, lookDown: 0.12 },
  destroyer: { forward: -0.78, up: 0.44, right: 0.18, lookDown: 0.06 },
};

export interface CameraSubject {
  /** Which hull this is, so the rig knows when it has been given another one. */
  id?: string;
  role?: ShipRole;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  heading: THREE.Vector3;
  size: number;
  /** Grounded units have a world horizon even when their mounts aim skyward. */
  surface?: boolean;
  /** Where the cockpit camera sits in this hull (see cockpit.ts). */
  seat?: Seat;
  /**
   * The hull's own up as it is drawn, of length one and at right angles to `heading`. A camera in or on the hull
   * (the cockpit, the Reaper view) takes its place from it. Without it the hull is taken to be level.
   */
  up?: THREE.Vector3;
}

/**
 * How the camera travels during a shot.
 *
 *   arc    swings round what it frames
 *   push   closes in
 *   pull   draws back
 *   rise   climbs from below the subject's level to above it
 *   flyby  stands still in space and turns to watch a hull go past
 */
export type CameraMove = 'arc' | 'push' | 'pull' | 'rise' | 'flyby';
export const CAMERA_MOVES: readonly CameraMove[] = ['arc', 'push', 'pull', 'rise', 'flyby'];

export interface ShotMove {
  staging?: import('./director').Staging;
  kind: CameraMove;
  /** Which way round: 1 or −1. */
  side: 1 | -1;
  /** Seconds the shot is planned to last: the move is spread over them. */
  hold: number;
  /** For a flyby: where the camera stands. */
  anchor?: THREE.Vector3;
}

export interface CinematicFrame {
  city?: CityPose;
  from: CameraSubject;
  to?: CameraSubject;
  age: number;
  group?: { centre: THREE.Vector3; radius: number; heading: THREE.Vector3 };
  /** The camera's travel in this shot. Without one the framing only drifts, as it always did. */
  move?: ShotMove;
  /** The number of this shot. When it changes the camera cuts to the new shot instead of flying across to it. */
  shot?: number;
}

/** How far each move takes the camera over a shot. */
export const MOVE_TRAVEL = {
  /** Every move swings a little, so that no shot stands still (radians, whole shot). */
  swing: THREE.MathUtils.degToRad(14),
  /** An arc's swing. */
  arc: THREE.MathUtils.degToRad(56),
  /**
   * A push runs from `far` to `near` times the framing's distance and a pull the other way. `near` is as close as
   * two fighting cruisers can be framed with both still in the picture; the rest of the travel is on the far side.
   */
  near: 0.9,
  far: 1.3,
  /** A rise starts this far below the framing's elevation and ends this far above it (radians). */
  riseFrom: THREE.MathUtils.degToRad(-12),
  riseTo: THREE.MathUtils.degToRad(12),
} as const;

/**
 * Carry a framing (camera position and look point) along a move, `age` seconds into it. An arc and a rise pass
 * through the framing halfway, so the shot is as well framed at its middle as it was when it did not move; a push
 * ends, and a pull begins, just inside it. The camera turns about `about`: the look point, unless the shot has a hull
 * in its foreground, which it then turns about instead, so that the hull stays in the foreground.
 */
export function travel(position: THREE.Vector3, look: THREE.Vector3, move: ShotMove, age: number, about: THREE.Vector3 = look): void {
  if (move.kind === 'flyby') return;
  const p = THREE.MathUtils.clamp(age / Math.max(1, move.hold), 0, 1) - 0.5; // −½ at the start, ½ at the end
  const offset = position.clone().sub(about);
  const swing = move.kind === 'arc' ? MOVE_TRAVEL.arc : MOVE_TRAVEL.swing;
  offset.applyAxisAngle(UP, move.side * swing * p);
  if (move.kind === 'push' || move.kind === 'pull') {
    const { near, far } = MOVE_TRAVEL;
    const t = move.kind === 'push' ? 0.5 - p : 0.5 + p; // far to near for a push, near to far for a pull
    offset.multiplyScalar(near + (far - near) * t);
  } else if (move.kind === 'rise') {
    // Tilt the offset up about the level axis across it.
    const across = new THREE.Vector3().crossVectors(UP, offset);
    if (across.lengthSq() > 1e-9) {
      const lift = MOVE_TRAVEL.riseFrom + (MOVE_TRAVEL.riseTo - MOVE_TRAVEL.riseFrom) * (p + 0.5);
      // Rotating about `across` by a negative angle raises the camera.
      offset.applyAxisAngle(across.normalize(), -lift);
    }
  }
  position.copy(about).add(offset);
}
const UP = new THREE.Vector3(0, 1, 0);
const axis = new THREE.Vector3(), across = new THREE.Vector3(), vertical = new THREE.Vector3(), ray = new THREE.Vector3();
/** Resolve the exact additional stand-off for both frustum axes in one pass.
 * Backing up along the look vector leaves each subject's lateral offsets unchanged. */
export function keepInPicture(eye: THREE.Vector3, look: THREE.Vector3, subjects: readonly THREE.Vector3[], fov: number, aspect: number, safe = .88) {
  const length = axis.subVectors(look, eye).length();
  if (length < 1e-6) return 1;
  axis.multiplyScalar(1/length);
  across.crossVectors(axis, UP);
  if (across.lengthSq() < 1e-10) across.set(1,0,0);
  across.normalize(); vertical.crossVectors(across, axis);
  const tan = Math.tan(fov * Math.PI / 360) * safe;
  let margin = 0;
  for (const p of subjects) {
    ray.subVectors(p,eye);
    const required = Math.max(Math.abs(ray.dot(across))/aspect, Math.abs(ray.dot(vertical))) / tan;
    margin = Math.max(margin, Math.max(.1, required) - ray.dot(axis));
  }
  eye.addScaledVector(axis,-margin);
  return 1 + margin / length;
}
/** How fast the picture's up follows the hull's in a seat, and the head its glance (each a rate a second). */
const SEAT_ROLL_RATE = 3.5;
const GLANCE_RATE = 9;

/**
 * Chase and orbit distances in hull lengths, by hull size (render units). Small hulls keep the roomy framing they
 * always had; a capital-scale hull (a 2 km Reaper is 20 units) is held closer so that it fills the frame instead of
 * sitting in the middle of it: at the old 2.4 lengths a Reaper side-on spanned a quarter of the frame's width.
 */
const capitalScale = (size: number): number => THREE.MathUtils.smoothstep(size, 6, 20);
export const followLengths = (size: number): number => 2.4 - 1.0 * capitalScale(size);
export const cinematicOrbitLengths = (size: number): number => 3.2 - 1.45 * capitalScale(size);
export const cinematicOrbitHeight = (size: number): number => 1.0 - 0.62 * capitalScale(size);
/**
 * How far a two-ship cinematic shot leans to an over-the-shoulder view of its larger ship, 0 to 1. The side-on
 * two-shot backs off with the distance between the ships, so a 2 km Reaper firing at a target 20 km away spanned a
 * tenth of the frame's width. For a capital-scale hull whose partner is more than about three hull lengths off, the camera
 * moves in behind that hull's shoulder and looks down the line of fire instead: the hull fills the foreground and
 * the target stays in the picture. Small hulls and close pairs keep the side-on two-shot.
 */
export const overShoulderWeight = (size: number, separation: number): number =>
  capitalScale(size) * THREE.MathUtils.smoothstep(separation / Math.max(size, 1e-6), 1.5, 3.5);

/** How far a directed two-ship shot leans to the over-the-shoulder view for being far apart: 0 to 1, from six to ten hull lengths. */
export const distantPair = (size: number, separation: number): number =>
  THREE.MathUtils.smoothstep(separation / Math.max(size, 1e-6), 6, 10);

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  mode: CameraMode = 'tactical';
  /** Centre one inspected flagship between the command rails. */
  flagshipId?: string;
  /** Optical magnification never changes simulation, targeting or camera mount. */
  gunneryZoomed = false;
  /** Orbit state for tactical camera. */
  yaw = 0.6;
  pitch = 0.55;
  distance = 900;
  /** A close surface orbit can be smaller than the normal fleet zoom limit. */
  surfaceOrbitMin?: number;
  focus = new THREE.Vector3();
  /** Free camera state. */
  freePos = new THREE.Vector3(0, 300, -900);
  freeYaw = 0;
  freePitch = -0.2;
  /** Where the free camera is flying to; it eases there, so a wheel notch or a key is a glide, not a jump. */
  freeGoal = new THREE.Vector3(0, 300, -900);
  /**
   * How far the free camera is from the nearest thing worth looking at (units), set by the view. Its speed follows
   * from it: slow and exact beside a frigate, fast across an empty field. It flew at 600 units a second anywhere,
   * which crosses a frigate's length five hundred times a second.
   */
  freeReach = 600;
  /** Smoothing. */
  private desiredPos = new THREE.Vector3();
  private desiredLook = new THREE.Vector3();
  private currentLook = new THREE.Vector3();
  /** Live optical target. Copy before making any post-pose adjustments. */
  get cinematicFocus(): THREE.Vector3 { return this.currentLook; }
  private readonly stageForward = new THREE.Vector3();
  private readonly stageRight = new THREE.Vector3();
  private readonly stageUp = new THREE.Vector3();
  private readonly fleetAxis = new THREE.Vector3();
  private readonly attackAxis = new THREE.Vector3();
  private attackRange = 0;
  private transition = 0;
  private shake = 0;
  /** While the camera rides with a hull: where it and its look point are, measured from that hull. */
  private anchorId: string | undefined;
  private readonly relPos = new THREE.Vector3();
  private readonly relLook = new THREE.Vector3();
  private readonly pivot = new THREE.Vector3();
  private readonly foreground = new THREE.Vector3();
  private riding = false;
  /** While the camera stands still for a flyby: what is left of the knocks it has taken. */
  private standing = false;
  private readonly knocked = new THREE.Vector3();
  private readonly ends = [new THREE.Vector3(), new THREE.Vector3()];
  lens: Lens='wide';
  private lensFov=50;
  private steepPair = false;
  /** Whether the directed two-ship shot now showing is taken over a shoulder (1) or side-on (0). */
  private shotShoulder: number | undefined;
  /** The shot the cinematic camera last showed, to know a cut when it comes. */
  private lastShot: number | undefined;
  private readonly tmp = new THREE.Vector3();
  /** In a seat: the head's turn from straight ahead (radians; yaw to starboard, pitch up), eased toward where it is asked to look. */
  glanceYaw = 0;
  glancePitch = 0;
  private glanceYawGoal = 0;
  private glancePitchGoal = 0;
  /** In a seat: the up the picture is held to, eased after the hull's own, and the hull it belongs to. */
  readonly seatUp = new THREE.Vector3(0, 1, 0);
  private seatedIn: string | undefined;
  private seated = false;
  private readonly film = new FilmCamera();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(50, aspect, 1, 600_000);
    this.camera.position.set(0, 400, -1200);
    this.currentLook.set(0, 0, 0);
  }

  /** Cut directly to a framed tactical view, also resetting the orbit/pan controls. */
  frameSurface(eye:THREE.Vector3, look:THREE.Vector3, minDistance?: number):void {
    this.setMode('tactical');
    this.surfaceOrbitMin = minDistance;
    this.focus.copy(look);
    const d=this.tmp.subVectors(eye,look);
    this.distance=d.length();
    this.yaw=Math.atan2(d.x,d.z);
    this.pitch=Math.asin(d.y/this.distance);
    this.currentLook.copy(look);
    this.transition=this.shake=0;
    this.camera.position.copy(eye);
    this.camera.up.set(0,1,0);
    this.camera.lookAt(look);
    this.camera.updateMatrixWorld();
  }

  /** Preserve the exact framing through a discontinuous translation. Relative ride offsets stay valid. */
  translateFrame(offset: THREE.Vector3): void {
    if (this.mode === 'tactical' || this.mode === 'command') this.focus.add(offset);
    this.camera.position.add(offset);
    this.currentLook.add(offset);
    this.camera.updateMatrixWorld();
  }

  setMode(mode: CameraMode): void {
    this.surfaceOrbitMin = undefined;
    if (mode === this.mode) return;
    if (mode !== 'follow') this.flagshipId = undefined;
    if (mode === 'free') {
      // Start free flight from where the camera currently is.
      this.freePos.copy(this.camera.position);
      this.freeGoal.copy(this.camera.position);
      const dir = this.tmp.copy(this.currentLook).sub(this.camera.position).normalize();
      this.freeYaw = Math.atan2(dir.x, dir.z);
      this.freePitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
    }
    if (mode === 'follow') {
      // Chase view starts behind and slightly above the ship; dragging then orbits freely around it.
      this.yaw = 0;
      this.pitch = 0.15;
      this.distance = 320;
    }
    this.mode = mode;
    // Returning to a still-live close pass is a cut, even if its shot
    // number is unchanged. Never interpolate from a distant map pose.
    this.lastShot = undefined;
    this.film.reset();
    if (mode !== 'gunnery') {
      this.gunneryZoomed = false;
      this.camera.fov = mode === 'cockpit' ? COCKPIT_FOV : 50;
      this.camera.updateProjectionMatrix();
    }
    // Optical gunnery must stay physically attached to the firing mount.
    // And an eye in a seat is in it at once: a cockpit view that flew in from where the last camera was would pass
    // through the hull on its way.
    this.transition = mode === 'gunnery' || mode === 'cockpit' ? 0 : 1;
    this.seated = false;
    this.glanceYaw = this.glancePitch = this.glanceYawGoal = this.glancePitchGoal = 0;
    this.camera.up.set(0, 1, 0);
  }

  /**
   * In a seat, look aside: `yaw` and `pitch` from −1 to 1 of the head's reach (starboard and up are positive).
   * Zero looks ahead again. The head turns; the seat does not move and the hull is not steered.
   */
  glance(yaw: number, pitch: number): void {
    this.glanceYawGoal = THREE.MathUtils.clamp(yaw, -1, 1) * GLANCE_LIMIT.yaw;
    this.glancePitchGoal = pitch >= 0 ? Math.min(1, pitch) * GLANCE_LIMIT.up : Math.max(-1, pitch) * GLANCE_LIMIT.down;
  }

  /** Which fixed chase position is in use (see CHASE_VIEWS). */
  chaseIndex = 0;
  /** Step to the next fixed chase position; returns its name. */
  nextChaseView(): string {
    this.chaseIndex = (this.chaseIndex + 1) % CHASE_VIEWS.length;
    return CHASE_VIEWS[this.chaseIndex].name;
  }

  toggleGunneryZoom(): void {
    if (this.mode !== 'gunnery') return;
    this.gunneryZoomed = !this.gunneryZoomed;

  }

  /** How much of any shake is kept, 0 to 1: the camera-shake setting. */
  shakeScale = 1;

  addShake(amount: number): void {
    this.shake = Math.min(1, this.shake + amount * this.shakeScale);
  }

  // --- Input hooks (called by the controller).
  orbit(dx: number, dy: number): void {
    if (this.mode === 'gunnery' || this.mode === 'cockpit' || this.mode === 'chase') return; // Fixed views: the mouse does not steer them.
    if (this.mode === 'free') {
      this.freeYaw -= dx * 0.003;
      this.freePitch = THREE.MathUtils.clamp(this.freePitch - dy * 0.003, -1.5, 1.5);
      return;
    }
    this.yaw -= dx * 0.005;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.005, -1.5, 1.5); // full orbit: above and below the plane
  }
  zoom(delta: number): void {
    if (this.mode === 'gunnery') return; // Explicit optical toggle only.
    this.distance = THREE.MathUtils.clamp(this.distance * Math.exp(delta * 0.0012), this.surfaceOrbitMin ?? 6, 60_000);
  }
  pan(dx: number, dy: number): void {
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const k = this.distance * 0.0015;
    this.focus.addScaledVector(right, -dx * k).addScaledVector(fwd, -dy * k);
  }
  /** The way the free camera looks. */
  private freeDirection(out: THREE.Vector3): THREE.Vector3 {
    return out.set(Math.sin(this.freeYaw) * Math.cos(this.freePitch), Math.sin(this.freePitch), Math.cos(this.freeYaw) * Math.cos(this.freePitch));
  }
  /** Units a second the free camera flies at under the keys: its distance from the nearest hull, within limits. */
  freeSpeed(fast: boolean): number {
    return THREE.MathUtils.clamp(this.freeReach * 1.2, 12, 2500) * (fast ? 4 : 1);
  }
  /** The free camera's own right and up, as they are on screen. */
  private freeAxes(): { dir: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3 } {
    const dir = this.freeDirection(new THREE.Vector3());
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, dir).normalize();
    return { dir, right, up };
  }
  /**
   * Keys: forward and back along the view, sideways, and straight up and down. Sideways was the wrong way round
   * (D flew the camera to its left): the camera looks along +z at yaw 0, where its right is −x, not +x.
   */
  freeMove(forward: number, strafe: number, up: number, dt: number, fast: boolean): void {
    const speed = this.freeSpeed(fast) * dt;
    const { dir, right } = this.freeAxes();
    this.freeGoal.addScaledVector(dir, forward * speed).addScaledVector(right, strafe * speed).addScaledVector(new THREE.Vector3(0, 1, 0), up * speed);
  }
  /** Mouse wheel: fly along the view, a fifth of the way to the nearest hull for each notch (`notches` < 0 is forward). */
  freeDolly(notches: number): void {
    const step = THREE.MathUtils.clamp(this.freeReach * 0.2, 1.5, 4000);
    this.freeGoal.addScaledVector(this.freeDirection(new THREE.Vector3()), -notches * step);
  }
  /** Middle-button drag (pixels): slide across the view, the scene following the pointer. */
  freeTruck(dx: number, dy: number): void {
    const { right, up } = this.freeAxes();
    const k = THREE.MathUtils.clamp(this.freeReach, 6, 20_000) * 0.0016;
    this.freeGoal.addScaledVector(right, -dx * k).addScaledVector(up, dy * k);
  }

  /**
   * Per-frame update. `subject` is the followed ship for follow/reaper
   * modes; `cinematic` supplies a framing pair; `projectile` is the tracked
   * round. Any may be undefined, in which case the rig falls back to tactical.
   */
  update(dt: number, opts: { subject?: CameraSubject; film?: FilmShot; cinematic?: CinematicFrame; projectile?: FlightFrame; gunnery?: { position: THREE.Vector3; aim: THREE.Vector3; signalLost?: boolean }; fleetCentre: THREE.Vector3 }): void {
    const cam = this.camera;
    // Seat glass, authored film, tactical ranges and the gunner's optics are calibrated.
    // Framed duels can zoom, but their frustum test always uses the tighter lens.
    const movable = this.mode==='follow'||this.mode==='free'||this.mode==='cinematic'||this.mode==='chase';
    this.lensFov = !movable || opts.film ? 50 :
      this.mode==='chase' ? Math.max(42,LENSES[this.lens]) : LENSES[this.lens];
    if (opts.film && opts.subject && opts.film.frame.view !== 'auto' && filmMode(opts.film.frame.view) === this.mode) {
      const shot = this.film;
      shot.compose(dt, cam.aspect, opts.subject, opts.film);
      this.desiredPos.copy(shot.position);
      this.desiredLook.copy(shot.look);
      cam.up.copy(shot.up);
      // The separately drawn bridge and its HUD must see exactly the same
      // head movement as the world through the glass.
      this.seatUp.copy(shot.up);
      this.glanceYaw = shot.yaw;
      this.glancePitch = shot.pitch;
      // Authored cuts are immediate. Apply only the shot's inertial motion,
      // never the ordinary random camera knock on top of the pilot's head.
      this.transition = this.shake = 0;
      return this.apply(dt, true, opts.subject, true);
    }
    if (this.film.active) {
      this.film.reset();
      this.seated = this.riding = false;
      this.lastShot = undefined;
      cam.up.copy(UP);
    }
    let instant = false;
    switch (this.mode==='projectile' && !opts.projectile ? 'cinematic' : this.mode) {
      case 'tactical': {
        this.desiredLook.copy(this.focus);
        const off = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch)).multiplyScalar(this.distance);
        this.desiredPos.copy(this.focus).add(off);
        break;
      }
      case 'command': {
        this.desiredLook.copy(this.focus);
        this.desiredPos.copy(this.focus).add(new THREE.Vector3(Math.sin(this.yaw) * 0.08, 1, Math.cos(this.yaw) * 0.08).normalize().multiplyScalar(Math.max(this.distance, 1200)));
        break;
      }
      case 'gunnery': {
        const station = opts.gunnery;
        if (!station) return this.fallback(dt, opts.fleetCentre);
        if (station.signalLost) this.shake = 0;
        this.desiredPos.copy(station.position);
        this.desiredLook.copy(station.aim);
        instant = true;
        break;
      }
      case 'follow': {
        const s = opts.subject;
        if (!s) return this.fallback(dt, opts.fleetCentre);
        // Free orbit around the followed ship: yaw and pitch rotate the chase offset relative to its heading,
        // so dragging looks at it from any side, above or below; the wheel scales the chase distance.
        const fighter = s.role === 'fighter';
        // The old three-unit standoff was nine times the length of a fighter.
        const standoff = fighter ? Math.min(3, s.size * 2.3) : Math.min(s.size, 3 - 1.6 * capitalScale(s.size));
        const dist = s.size * followLengths(s.size) + standoff;
        const zoom = THREE.MathUtils.clamp(this.distance / 320, 0.35, 5);
        let off: THREE.Vector3;
        if (fighter) {
          const frame = fighterFrame(s, .12);
          // Tilt the orbit over a diving tail while keeping manual yaw and pitch.
          off = s.heading.clone().multiplyScalar(-Math.cos(this.yaw) * Math.cos(this.pitch))
            .addScaledVector(frame.right, Math.sin(this.yaw) * Math.cos(this.pitch))
            .addScaledVector(frame.up, Math.sin(this.pitch) + .25);
          cam.up.lerp(frame.up, 1 - Math.exp(-Math.max(0, dt) * 7)).normalize();
        } else {
          const a = Math.atan2(s.heading.x, s.heading.z) + Math.PI + this.yaw;
          off = new THREE.Vector3(Math.sin(a) * Math.cos(this.pitch), Math.sin(this.pitch) + 0.25, Math.cos(a) * Math.cos(this.pitch));
          cam.up.copy(UP);
        }
        this.desiredPos.copy(s.position).addScaledVector(off.normalize(), dist);
        // Lead the action when looking down the spine. From abeam, that same
        // offset put the stern off screen even with the old wide lens.
        const aft = Math.max(0, -off.dot(s.heading));
        const lead = this.flagshipId === s.id ? .06 : .055 + .31 * aft ** 6;
        this.desiredLook.copy(s.position).addScaledVector(s.heading, s.size * lead);
        this.ends[0].copy(s.position).addScaledVector(s.heading, -.51 * s.size);
        this.ends[1].copy(s.position).addScaledVector(s.heading, .51 * s.size);
        keepInPicture(this.desiredPos, this.desiredLook, this.ends, this.lensFov, cam.aspect, .86);
        // Fit at the reset distance only. Wheel zoom can still inspect a turret.
        this.desiredPos.lerp(s.position, 1 - zoom);
        return this.apply(dt, false, s);
      }
      case 'cockpit': {
        const s = opts.subject;
        if (!s) return this.fallback(dt, opts.fleetCentre);
        // In the seat: fixed to the hull, looking where it points. The eye's place is not eased; a pilot's eye
        // does not lag. The seat is in the hull as it is drawn: by the battle's level it was above a level hull and
        // under the keel of one drawn rolled over.
        const frame = hullFrame(s.heading, s.up);
        const seat = s.seat ?? { forward: 0.2, up: 0.085 };
        this.desiredPos.copy(s.position).addScaledVector(s.heading, s.size * seat.forward).addScaledVector(frame.up, s.size * seat.up);
        // The picture's up follows the hull's. It is eased, so a hull whose drawn roll swings as it comes about
        // turns the picture over a second, not in a frame; in a new seat it is right at once.
        if (!this.seated || this.seatedIn !== s.id) { this.seatUp.copy(frame.up); this.seated = true; this.seatedIn = s.id; }
        else {
          const rate = s.role === 'fighter' ? 7.5 : SEAT_ROLL_RATE;
          this.seatUp.lerp(frame.up, 1 - Math.exp(-Math.max(0, dt) * rate));
          this.seatUp.addScaledVector(s.heading, -this.seatUp.dot(s.heading));
          // Exactly opposite: the way round is not defined, so take one.
          if (this.seatUp.lengthSq() < 1e-6) this.seatUp.copy(frame.right);
          this.seatUp.normalize();
        }
        // The head: eased toward where it is asked to look, about the picture's own up and across.
        const ease = 1 - Math.exp(-Math.max(0, dt) * GLANCE_RATE);
        this.glanceYaw += (this.glanceYawGoal - this.glanceYaw) * ease;
        this.glancePitch += (this.glancePitchGoal - this.glancePitch) * ease;
        if (Math.abs(this.glanceYaw - this.glanceYawGoal) < 1e-4) this.glanceYaw = this.glanceYawGoal;
        if (Math.abs(this.glancePitch - this.glancePitchGoal) < 1e-4) this.glancePitch = this.glancePitchGoal;
        // The image can ease through a bank, but the available opening
        // moves with the airframe. Turning the head in the eased frame
        // would aim through a wing while the pilot was looking sideways.
        const canopy = s.role === 'fighter' && seat.forward < .5;
        const up = canopy ? frame.up : this.seatUp;
        const across = this.tmp.crossVectors(s.heading, up).normalize();
        // The sill rises ahead of the pilot. Keep the lower sight clear
        // over the nose, preserving the full glance out of either side.
        const pitch = canopy && this.glancePitch < 0
          ? this.glancePitch * (1 - .42 * Math.cos(this.glanceYaw) ** 2) : this.glancePitch;
        const cp = Math.cos(pitch), reach = s.size * 4 + 400;
        this.desiredLook.copy(this.desiredPos).addScaledVector(s.heading, reach * cp * Math.cos(this.glanceYaw))
          .addScaledVector(across, reach * cp * Math.sin(this.glanceYaw)).addScaledVector(up, reach * Math.sin(pitch));
        cam.up.copy(this.seatUp);
        if (canopy) return this.apply(dt, true, s, true);
        instant = true;
        break;
      }
      case 'chase': {
        const s = opts.subject;
        if (!s) return this.fallback(dt, opts.fleetCentre);
        // A fixed place behind the hull, in the hull's own frame: it turns, climbs and dives with the ship.
        const view = CHASE_VIEWS[this.chaseIndex % CHASE_VIEWS.length];
        const fighter = s.role === 'fighter';
        const frame = fighter ? fighterFrame(s, .4) : hullFrame(s.heading);
        if (fighter) cam.up.lerp(frame.up, 1 - Math.exp(-Math.max(0, dt) * 7)).normalize();
        else cam.up.copy(UP);
        const clearance = fighter ? Math.min(1.5, 1.4 * s.size) : 1.5;
        this.desiredPos.copy(s.position).addScaledVector(s.heading, -(s.size * view.back + clearance))
          .addScaledVector(frame.up, s.size * view.up + clearance / 3).addScaledVector(frame.right, s.size * view.side);
        this.desiredLook.copy(s.position).addScaledVector(s.heading, s.size * (fighter ? 1.75 : 2.5));
        return this.apply(dt, false, s);
      }
      case 'reaper': {
        const s = opts.subject;
        if (!s) return this.fallback(dt, opts.fleetCentre);
        // On the brow: just behind the crown of the hood and a little off the centre line, looking forward and down
        // over its front lip, so the hood lies under the camera and the limbs reach into the frame with the fight
        // beyond them. The camera used to sit over the aft blade; with a mantle of its proper size the hood stood
        // between that camera and everything ahead of it.
        // The brow is the hull's own: each Reaper holds a roll of its own, and by the battle's level the camera of a
        // hull rolled well over stood off its flank instead of on its hood. The picture itself stays level.
        const { right, up } = hullFrame(s.heading, s.up);
        const w = capitalScale(s.size), a = REAPER_VIEW.destroyer, b = REAPER_VIEW.capital;
        const at = (key: keyof typeof a): number => s.size * (a[key] + (b[key] - a[key]) * w);
        this.desiredPos.copy(s.position).addScaledVector(s.heading, at('forward')).addScaledVector(right, at('right'))
          .add(s.up ? up.clone().multiplyScalar(at('up')) : new THREE.Vector3(0, at('up'), 0));
        this.desiredLook.copy(s.position).addScaledVector(s.heading, s.size * 0.9)
          .add(s.up ? up.clone().multiplyScalar(-at('lookDown')) : new THREE.Vector3(0, -at('lookDown'), 0));
        return this.apply(dt, false, s);
      }
      case 'projectile': {
        const p = opts.projectile;
        if (!p) return this.fallback(dt, opts.fleetCentre);
        this.transition=this.shake=0;
        this.standing=false;
        this.lastShot=undefined;
        this.desiredPos.copy(p.eye);
        this.desiredLook.copy(p.look);
        this.camera.up.copy(p.up);
        return this.apply(dt,true);
      }
      case 'cinematic': {
        cam.up.copy(UP);
        const c = opts.cinematic;
        if (!c) return this.fallback(dt, opts.fleetCentre);
        // Set when the shot has a hull in its foreground: the point a camera move turns about.
        let foreground = false;
        const cut = c.shot !== undefined && c.shot !== this.lastShot;
        this.lastShot = c.shot;
        if (c.city) {
          // The street curb and mounts are world-space constraints. Only
          // shake the aim, never translate the eye through the pavement.
          this.transition=0;
          this.desiredPos.copy(c.city.eye);
          this.desiredLook.copy(c.city.look);
          cam.up.copy(c.city.up);
          this.lensFov=c.city.fov;
          if (cut) cam.fov=this.lensFov;
          return this.apply(dt,true,undefined,cut,true);
        }
        const from = c.from;
        const to = c.to;
        if (c.move?.staging) {
          if (cut) {
            this.transition = 0;
            cam.fov = this.lensFov;
          }
          this.stage(c,c.move,cut);
          return this.apply(dt, false, from, cut);
        }
        if (c.group) {
          const g = c.group;
          const forward = g.heading.clone().setY(0).normalize();
          if (forward.lengthSq() < 1e-6) forward.set(0, 0, 1);
          const side = new THREE.Vector3(forward.z, 0, -forward.x);
          const drift = Math.sin(c.age * 0.08) * 0.06;
          const back = Math.max(30, g.radius * 2.9 / Math.min(1, cam.aspect));
          const offset = forward.clone().negate().addScaledVector(side, 0.50 + drift).add(new THREE.Vector3(0, 0.35, 0)).normalize();
          this.desiredPos.copy(g.centre).addScaledVector(offset, back);
          this.desiredLook.copy(g.centre).addScaledVector(forward, g.radius * 0.12);
        } else if (to) {
          // Frame both subjects from a point off the line between them.
          const mid = from.position.clone().add(to.position).multiplyScalar(0.5);
          const line = to.position.clone().sub(from.position);
          const dist = line.length();
          const side = new THREE.Vector3().crossVectors(line.normalize(), new THREE.Vector3(0, 1, 0));
          if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
          else side.normalize();
          const drift = Math.sin(c.age * 0.10) * 0.07;
          const back = Math.max(from.size * 3, to.size * 3, dist * (0.72 + Math.abs(line.y) * 0.60), 20);
          this.desiredPos.copy(mid).addScaledVector(side, back * (1 + drift)).add(new THREE.Vector3(0, back * 0.30, 0)).addScaledVector(line, -dist * 0.12);
          this.desiredLook.copy(mid);
          // A capital-scale hull with a distant partner: move in over its shoulder and look down the line of fire.
          const anchor = to.size > from.size ? to : from;
          let shoulder = overShoulderWeight(anchor.size, dist);
          if (c.move) {
            // A directed shot is one framing or the other, chosen at the cut and held. Part-way between the two the
            // camera frames neither: a frigate fighting a Reaper two and a half Reaper-lengths off was out of the
            // picture for the whole shot. A pair far apart for their size is taken over the shoulder whatever the
            // hull: side-on, two cruisers 400 units apart were two specks seen from 290 units off.
            if (cut || this.shotShoulder === undefined) this.shotShoulder = Math.max(shoulder, distantPair(anchor.size, dist)) >= 0.5 ? 1 : 0;
            shoulder = this.shotShoulder;
          }
          if (shoulder > 0) {
            const toward = anchor === from ? line : line.clone().negate();
            const s = anchor.size;
            // A small hull is stood off further in its own lengths, or its stern fills the frame (directed shots only).
            const off = c.move ? 1 + 0.8 * (1 - capitalScale(s)) : 1;
            const pos = anchor.position.clone().addScaledVector(toward, -0.8 * s * off).addScaledVector(side, 0.55 * s * off * (1 + drift)).add(new THREE.Vector3(0, 0.27 * s * off, 0));
            const look = anchor.position.clone().addScaledVector(toward, 1.1 * s);
            this.desiredPos.lerp(pos, shoulder);
            this.desiredLook.lerp(look, shoulder);
            this.foreground.copy(this.desiredLook).lerp(anchor.position, shoulder);
            foreground = true;
          }
        } else {
          const ang = this.yaw + Math.sin(c.age * 0.08) * 0.25;
          const r = from.size * cinematicOrbitLengths(from.size) + 8;
          this.desiredPos.copy(from.position).add(new THREE.Vector3(Math.sin(ang) * r, from.size * cinematicOrbitHeight(from.size) + 3, Math.cos(ang) * r));
          this.desiredLook.copy(from.position);
        }
        if (!c.move) break;
        // A directed shot. The camera cuts to it, travels with what it frames (so that uneven frames do not slide
        // the subject about, as they did under the follow camera), and makes its move.
        if (cut) this.transition = 0;
        if (c.move.kind === 'flyby' && c.move.anchor) {
          // Standing still, turning with the hull: nothing to ease, so nothing to lag.
          this.desiredPos.copy(c.move.anchor);
          this.desiredLook.copy(from.position);
          this.riding = false;
          if (cut) this.knocked.set(0, 0, 0);
          this.standing = true;
          this.apply(dt, true);
          this.standing = false;
          return;
        }
        const pivot = this.pivot.copy(this.desiredLook);
        // Decide once at the cut. A moving pair crossing the threshold cannot switch
        // the camera's path in mid-shot. Custom film cues and flybys keep their own poses.
        if (cut || c.shot === undefined) {
          this.steepPair = !!to && !c.group && Math.abs(to.position.y - from.position.y) > from.position.distanceTo(to.position) * .5;
        }
        const move = this.steepPair && c.move.kind !== 'arc' ? { ...c.move, kind:'arc' as const } : c.move;
        travel(this.desiredPos, this.desiredLook, move, c.age, foreground ? this.foreground : this.desiredLook);
        if (to && !c.group && !c.move.staging)
          keepInPicture(this.desiredPos, this.desiredLook, [from.position,to.position], Math.min(this.lensFov,cam.fov), cam.aspect);
        return this.apply(dt, false, { id: `shot-${c.shot ?? 0}`, position: pivot, velocity: from.velocity, heading: from.heading, size: from.size }, cut);
      }
      case 'free': {
        this.freePos.lerp(this.freeGoal, 1 - Math.exp(-Math.max(0, dt) * 10));
        this.desiredPos.copy(this.freePos);
        const dir = this.freeDirection(new THREE.Vector3());
        this.desiredLook.copy(this.freePos).add(dir.multiplyScalar(100));
        instant = true;
        break;
      }
    }
    this.apply(dt, instant);
  }

  private fallback(dt: number, centre: THREE.Vector3): void {
    this.camera.up.set(0, 1, 0);
    this.seated = false;
    this.focus.lerp(centre, 0.05);
    this.desiredLook.copy(this.focus);
    const off = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch)).multiplyScalar(this.distance);
    this.desiredPos.copy(this.focus).add(off);
    this.apply(dt, false);
  }

  /** A dolly in hull coordinates. Translation is exact in apply(), while
   * changing aspect and lens move the eye back along the chosen line. */
  private stage(frame:CinematicFrame, move:ShotMove, cut:boolean):void {
    const { from, to, group } = frame;
    const { side, staging } = move;
    const t = THREE.MathUtils.smoothstep(frame.age / Math.max(.01,move.hold),0,1);
    const sweep = Math.sin(t*Math.PI);
    const cam = this.camera;
    const size = Math.max(.01,from.size);
    const fov = Math.min(this.lensFov,cam.fov);
    const fit = Math.tan(25*Math.PI/180) / Math.tan(fov*Math.PI/360) / Math.min(1,cam.aspect);
    // The Oculus is almost spherical: even its stern presents the full
    // diameter. Leave wing and banking room throughout a close pass.
    const fighter = from.role === 'fighter';
    const d = size*fit*(fighter ? 1.29 : 1);
    const eye = this.desiredPos, aim = this.desiredLook;
    const f = this.stageForward, right = this.stageRight, up = this.stageUp;
    if (staging === 'reveal' || staging === 'panorama') {
      // A lead ship can bank through a half-turn while the formation
      // continues straight. Keep the crane on the bearing set at the cut.
      if (cut || frame.shot === undefined || !this.fleetAxis.lengthSq()) {
        this.fleetAxis.copy(group?.heading ?? from.heading).setY(0).normalize();
        if (!this.fleetAxis.lengthSq()) this.fleetAxis.set(0,0,1);
      }
      f.copy(this.fleetAxis);
      right.crossVectors(f,UP);
      const reveal = staging === 'reveal';
      const radius = Math.max(size*.63, group?.radius ?? size*(reveal ? 1.85 : .88));
      // The growing sphere encloses the lead at every point and the
      // whole group at the end. A close opening stays on the lead first.
      // Change scale at a steady perceptual rate. A linear pull across
      // hundreds of hull lengths would lose the lead in the first instant.
      const start = size*(fighter ? .81 : .63);
      const extent = reveal ? start*Math.pow(radius/start,t) : radius;
      const open = radius > start ? (extent-start)/(radius-start) : 1;
      const angle = reveal ? 2.63 - 1.22*t : -.64 + 1.55*t;
      const elevation = reveal ? .14+.47*t : .95-.77*t;
      const back = extent*fit*(reveal ? 2.58 : 2.65+.62*(1-t));
      aim.copy(from.position);
      if (group) aim.lerp(group.centre,open);
      eye.copy(aim).addScaledVector(f,Math.cos(angle)*Math.cos(elevation)*back)
        .addScaledVector(right,side*Math.sin(angle)*Math.cos(elevation)*back)
        .addScaledVector(UP,Math.sin(elevation)*back);
      return;
    }
    if (staging === 'crossfire') {
      // Travel beside the line between the two subjects. Preserve the last
      // bearing when a target falls instead of cutting away from its blast.
      if (cut || frame.shot === undefined) {
        this.attackAxis.copy(from.heading);
        this.attackRange = Infinity;
      }
      if (to && to.position.distanceToSquared(from.position)>1e-10) {
        this.attackRange = this.attackAxis.subVectors(to.position,from.position).length();
        this.attackAxis.multiplyScalar(1/this.attackRange);
      }
      f.copy(this.attackAxis);
    } else f.copy(from.heading);
    if (from.surface && staging !== 'crossfire') f.y = 0;
    if (f.lengthSq()<1e-8) f.set(0,0,1);
    f.normalize();
    up.copy(from.surface || staging === 'crossfire' ? UP : from.up ?? UP);
    right.crossVectors(f,up);
    if (right.lengthSq()<1e-8) right.set(1,0,0);
    right.normalize();
    up.crossVectors(right,f).normalize();
    if (staging === 'crossfire') {
      const near = 1-THREE.MathUtils.smoothstep(this.attackRange/size,1.2,4.5);
      const retreat = 1.52-.32*t;
      eye.copy(from.position).addScaledVector(f,-d*(retreat-.57*near))
        .addScaledVector(right,side*d*(1.06-.34*t+.72*near))
        .addScaledVector(up,d*(.12+.37*t));
      if (from.surface) eye.y = Math.max(eye.y,from.position.y+d*.12);
      aim.copy(from.position).addScaledVector(f,size*(1.42-.96*near));
      if (to) {
        this.ends[0].copy(from.position);
        this.ends[1].copy(to.position);
        keepInPicture(eye,aim,this.ends,fov,cam.aspect,.79);
      }
      return;
    }

    let along:number, across:number, high:number, lead:number;
    if (staging === 'pursuit') {
      // Cross the wake from above. A little lead leaves room for the turn.
      along = -1.57+.52*t; across = .52-.87*t;
      high = .39+.17*sweep; lead = .45-.21*t;
    } else if (staging === 'overflight') {
      // Keep the bow pointing up the screen as the camera crosses the spine.
      along = 1.38-2.72*t; across = .38-.24*t;
      high = .93+.47*sweep; lead = .035-.07*t;
    } else if (staging === 'broadside') {
      // A low parallel track, picking out the silhouette in profile.
      along = .85-1.64*t; across = 1.18+.14*sweep;
      high = .035+.32*t; lead = .095-.13*t;
    } else if (staging === 'wing') {
      along = -.64-.89*t; across = 1.03-.74*t;
      high = .18+.21*t; lead = .13+.36*t;
    } else if (staging === 'reverse') {
      along = 1.9-.95*t; across = .34+.68*t;
      high = .24-.32*t; lead = -.19+.21*t;
    } else {
      along = -1.22+2.45*t; across = .91+.33*sweep;
      high = -.48+.25*t; lead = -.11+.22*t;
    }
    if (from.surface) high = Math.max(.14,Math.abs(high));
    eye.copy(from.position).addScaledVector(f,along*d)
      .addScaledVector(right,across*side*d).addScaledVector(up,high*d);
    aim.copy(from.position).addScaledVector(f,lead*size*(fighter ? .68 : 1)).addScaledVector(up,(fighter ? .026 : .052)*size);
    if (staging === 'overflight') cam.up.copy(f);
    else cam.up.lerp(up,staging === 'pursuit' ? .67 : staging === 'wing' ? .46 : .18).normalize();
  }

  /**
   * Move the camera toward where this frame wants it. With `ride`, the camera travels with that hull and only its
   * place relative to the hull is eased.
   *
   * The camera used to ease its own position in space toward a point beside a moving hull. An eased follower lags
   * its target by an amount that depends on the length of the frame, so with uneven frames the hull slid back and
   * forth in the picture: the judder was worst when the frame rate was. Riding with the hull, the hull is still
   * in the frame whatever the frames do, and the easing is spent on what should be eased (an orbit drag, the hull
   * turning, the move in from another camera).
   */
  private apply(dt: number, instant: boolean, ride?: CameraSubject, cut = false, mounted = false): void {
    const cam = this.camera;
    if (this.transition > 0) this.transition = Math.max(0, this.transition - dt / 0.9);
    // Slower blend while transitioning, snappier otherwise.
    const k = instant && this.transition === 0 ? 1 : 1 - Math.exp(-dt * (this.transition > 0 ? 4 : 9));
    if (ride) {
      if (cut) {
        // A cut: the camera is at the new shot at once.
        this.relPos.copy(this.desiredPos).sub(ride.position);
        this.relLook.copy(this.desiredLook).sub(ride.position);
        this.riding = true;
        this.anchorId = ride.id;
      } else if (!this.riding || this.anchorId !== ride.id) {
        // Coming from another camera or another hull: start from where the camera is, measured from this hull.
        this.relPos.copy(cam.position).sub(ride.position);
        this.relLook.copy(this.currentLook).sub(ride.position);
        this.riding = true;
        this.anchorId = ride.id;
      }
      this.relPos.lerp(this.tmp.copy(this.desiredPos).sub(ride.position), k);
      this.relLook.lerp(this.tmp.copy(this.desiredLook).sub(ride.position), k);
      cam.position.copy(ride.position).add(this.relPos);
      this.currentLook.copy(ride.position).add(this.relLook);
    } else {
      this.riding = false;
      cam.position.lerp(this.desiredPos, k);
      this.currentLook.lerp(this.desiredLook, k);
      if (this.standing) {
        // Standing still for a flyby: a knock is kept and eased out here too, not thrown away by the next frame.
        this.knocked.multiplyScalar(Math.exp(-Math.max(0, dt) * 9));
        cam.position.add(this.knocked);
      }
    }
    if (this.shake > 0) {
      // Up to 3 units, and never more than 3 % of the way to what the camera is looking at. The knock was 3 units at
      // any distance: nothing from 900 units up, and half the distance to a frigate followed from six units, so a
      // hull dying somewhere near threw a close camera about for half a second.
      const s = this.shake * Math.min(3, cam.position.distanceTo(this.currentLook) * 0.03);
      const knock = this.tmp.set((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
      // From a seat, keep the same angular kick without throwing the eye
      // through the canopy. A full translation can exceed a fighter's length.
      if (mounted || this.mode === 'cockpit') this.currentLook.sub(knock);
      else cam.position.add(knock);
      // A knock moves the camera and is then eased out, riding or not: it is kept, not redrawn every frame.
      if (ride) this.relPos.add(knock);
      else if (this.standing) this.knocked.add(knock);
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    cam.lookAt(this.currentLook);
    // Optical magnification changes the lens only. Ease in tangent space so
    // the target reaches an exact 2x scale without moving the mounted camera.
    // A seat keeps its wider lens: every mode was eased to 50 degrees here, so the cockpit's 66 lasted a third of a
    // second after the cut.
    const targetTangent = Math.tan(THREE.MathUtils.degToRad((this.mode === 'cockpit' ? COCKPIT_FOV : this.lensFov) / 2)) /
      (this.mode === 'gunnery' && this.gunneryZoomed ? 2 : 1);
    const tangent = THREE.MathUtils.lerp(Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)),
      targetTangent, 1 - Math.exp(-Math.max(0, dt) * 12));
    cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(tangent));
    // Gun cameras sit immediately at the muzzle and need a close near plane.
    const d = cam.position.distanceTo(this.currentLook);
    // The Reaper view rides on its own hull, a few tenths of a unit from it on a destroyer: it needs a near plane to
    // match, or the hull it rides on is cut away.
    const closeFighter = ride?.role === 'fighter' && (this.mode === 'chase' || this.mode === 'follow' || this.film.active);
    // A fixed .02 plane could remove almost seven percent of a short
    // fighter, exposing the inner faces of its fairing on a glance down.
    const directed = this.mode === 'cinematic' || (this.mode === 'projectile' && this.lastShot !== undefined);
    // A squad can be watched from a few metres. A three-metre cut there
    // would remove the nearest marine, or the screen directly ahead.
    const atSquad=this.surfaceOrbitMin!==undefined && this.surfaceOrbitMin<.1;
    cam.near = mounted || atSquad ? .001 : directed && ride && !this.film.active
      ? THREE.MathUtils.clamp(d*.002,.001,50)
      : this.mode === 'cockpit' && ride?.role === 'fighter'
      ? THREE.MathUtils.clamp(ride.size * .005, .001, .006)
      : closeFighter || this.mode === 'gunnery' || this.mode === 'cockpit' ? 0.02 : this.mode === 'reaper' || this.surfaceOrbitMin !== undefined ? THREE.MathUtils.clamp(d * 0.002, 0.03, 0.2) : THREE.MathUtils.clamp(d * 0.002, 0.2, 50);
    cam.updateProjectionMatrix();
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
