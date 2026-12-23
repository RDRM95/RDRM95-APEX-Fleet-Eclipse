import { streamWeights } from '@/core/streamProfile';
import { addScaled, clone, copy, cross, distance, interceptPoint, lengthSq, normalize, scale, set, sub, v3, type Vec3 } from '@/core/vec3';
import { inWeaponArc, weaponWorldOffset } from './fireControl';
import { glanceMultiplier, impactPattern, segmentSphere } from './impactGeometry';
import type { DamageOutcome } from './damage';
import type { ProjectileBroadphase } from './projectileBroadphase';
import type { ShipState, WeaponState } from './types';

/** One visible streak per discharge, in simulation km. The last material
 * continues across the field after its source stops emitting. */
export interface ReaperStreamView {
  shooterId: string;
  targetId: string;
  weaponIndex: number;
  /** Seconds since first emission, including the detached tail. */
  age: number;
  /** Distance already travelled by the last material at the inlet. */
  offset: number;
  start: Vec3;
  end: Vec3;
  prevStart: Vec3;
  prevEnd: Vec3;
  hit: boolean;
  /** Only consecutive contacts on the same hull can share a visible sweep. */
  continuous: boolean;
  detached: boolean;
  /** Contact resolved on this tick, before any other gun or later worker step. */
  barrierDamage: number;
  hullDamage: number;
  barriersCollapsed: boolean;
}

interface Packet { pos: Vec3; axis: Vec3; left: number; seconds: number }
// The three standard profiles are shared between every hull. Restored partial
// discharges use their own remaining interval, without growing this cache.
const profiles = new Map<number, Float64Array>();
type Strike = (source: ShipState, victim: ShipState, weapon: WeaponState, dose: number, point: Vec3, from: Vec3) => DamageOutcome;

/**
 * A burst commits to a predicted crossing at release. The launch solution
 * draws a short line across that plane, extrapolating the observed velocity
 * but never reading the victim's live position or attitude again. The mount
 * slews towards that line at a bounded rate. Ejected material cannot steer.
 *
 * The packet pool is bounded by flight time (five ticks for a capital at
 * maximum range). Query the existing projectile index, including intervening
 * hulls. No per-packet events, worker objects or full-roster target scans.
 */
export class ReaperDischarge {
  readonly view: ReaperStreamView;
  private readonly initial: Vec3;
  private readonly traverse: Vec3;
  private readonly axis: Vec3;
  private readonly duration: number;
  private elapsed = 0;
  private frame = 0;
  private weights?: Float64Array;
  private scored = false;
  private readonly packets: Packet[] = [];
  private readonly free: Packet[] = [];

  constructor(private readonly shooter: ShipState, private readonly mount: WeaponState, private readonly target: ShipState,
              origin: Vec3, onCourse: boolean, missAngle?: number) {
    this.duration = mount.beamRemaining;
    const { angle: patternAngle, radial } = impactPattern(shooter.stats.shotsFired, mount.index, target.id);
    const angle = missAngle ?? patternAngle;
    const lead = interceptPoint(origin, target.pos, target.vel, mount.def.projectileSpeed);
    const forward = normalize(sub(lead, origin));
    let across = cross(forward, v3(0, 1, 0));
    if (lengthSq(across) < 1e-8) across = cross(forward, v3(1, 0, 0));
    across = normalize(across);
    const sweep = addScaled(scale(across, Math.cos(angle)), cross(forward, across), Math.sin(angle));
    // The lighter destroyer rakes close to a silhouette even on a miss.
    // Its entire line still clears a stationary hull. A crossing can clip it.
    const miss = shooter.role === 'reaper_destroyer' ? (1.04 + 0.38 * radial) * target.radiusKm : 1.7 * target.radiusKm + 0.18;
    const bias = onCourse ? 0.45 * radial * target.radiusKm : miss;
    const reach = target.radiusKm * (shooter.role === 'reaper_destroyer' ? 0.42 : 0.68);
    this.initial = addScaled(addScaled(lead, cross(forward, sweep), bias), sweep, -reach);
    this.traverse = addScaled(target.vel, sweep, (2 * reach) / this.duration);
    this.axis = normalize(sub(this.initial, origin));
    this.view = {
      shooterId: shooter.id, targetId: target.id, weaponIndex: mount.index, hit: false, detached: false, age: 0, offset: 0,
      barrierDamage: 0, hullDamage: 0, barriersCollapsed: false,
      start: clone(origin), end: clone(origin), prevStart: clone(origin), prevEnd: clone(origin), continuous: false,
    };
    mount.beamHit = false;
  }

  private emit(dt: number): boolean {
    const { shooter, mount, target } = this;
    const remaining = this.duration - this.elapsed;
    if (remaining < 1e-8 || !shooter.alive || shooter.escaped || !target.alive || target.escaped || mount.beamRemaining <= 0) return false;
    const origin = weaponWorldOffset(shooter, mount);
    const aim = addScaled(this.initial, this.traverse, this.elapsed);
    const desired = normalize(sub(aim, origin));
    const cap = (shooter.role === 'reaper_destroyer' ? 0.065 : 0.042) * dt;
    const change = distance(this.axis, desired);
    if (change > cap) {
      copy(this.axis, normalize(addScaled(this.axis, sub(desired, this.axis), cap / change)));
    } else copy(this.axis, desired);
    if (!inWeaponArc(shooter, mount, addScaled(origin, this.axis, 1), origin)) return false;
    const packet = this.free.pop() ?? { pos: v3(), axis: v3(), left: 0, seconds: 0 };
    copy(packet.pos, origin);
    copy(packet.axis, this.axis);
    packet.left = mount.def.range;
    if (!this.weights) {
      const cacheable = this.duration === mount.def.beamDuration && dt === .05;
      const key = this.duration;
      this.weights = (cacheable && profiles.get(key)) || streamWeights(this.duration, dt);
      if (cacheable) profiles.set(key, this.weights);
    }
    packet.seconds = this.weights[this.frame++];
    this.packets.push(packet);
    mount.beamRemaining = remaining;
    this.elapsed += Math.min(remaining, dt);
    return true;
  }

  private from = v3();
  private readonly to = v3();
  private victim?: ShipState;
  private first = Infinity;
  private index = Infinity;
  private readonly consider = (ship: ShipState, index: number): void => {
    // Same heavy-shot filter and equal-time tie breaker as ordinary rounds.
    if (!ship.alive || ship.escaped || ship.role === 'fighter') return;
    const t = segmentSphere(this.from, this.to, ship.pos, ship.radiusKm);
    if (t !== undefined && (t < this.first || (t === this.first && index < this.index))) {
      this.first = t;
      this.index = index;
      this.victim = ship;
    }
  };

  /** Returns false when both the emitter and its tail are exhausted. */
  step(dt: number, field: ProjectileBroadphase, strike: Strike): boolean {
    const { shooter, mount, view, packets, to } = this;
    if (!view.detached && !this.emit(dt)) {
      view.detached = true;
      mount.beamRemaining = 0;
      mount.beamTargetId = undefined;
      mount.beamHit = false;
      mount.beamStart = mount.beamEnd = mount.beamLocalHit = undefined;
      mount.beamGlance = undefined;
    }
    if (!packets.length) return false;
    view.age += dt;
    view.offset = mount.def.range - packets[packets.length - 1].left;
    copy(view.prevStart, view.start);
    copy(view.prevEnd, view.end);
    copy(view.start, packets[packets.length - 1].pos);
    const lastContact = view.hit ? view.targetId : undefined;
    view.hit = false;
    view.barrierDamage = view.hullDamage = 0;
    view.barriersCollapsed = false;
    let keep = 0;
    for (let i = 0; i < packets.length; i++) {
      const packet = packets[i];
      const from = this.from = packet.pos;
      const d = Math.min(packet.left, mount.def.projectileSpeed * dt);
      set(to, from.x + d * packet.axis.x, from.y + d * packet.axis.y, from.z + d * packet.axis.z);
      this.first = this.index = Infinity;
      this.victim = undefined;
      field.forSegment(shooter.side, from, to, this.consider);
      const victim = this.victim as ShipState | undefined;
      if (victim) {
        const point = addScaled(from, packet.axis, d * this.first);
        copy(view.end, point);
        // Two packets can cross the same moving hull in one step. Sum
        // only consecutive contacts belonging to this visible endpoint.
        if (view.hit && view.targetId !== victim.id) {
          view.barrierDamage = view.hullDamage = 0;
          view.barriersCollapsed = false;
        }
        view.hit = true;
        view.targetId = victim.id;
        const glance = glanceMultiplier(packet.axis, point, victim);
        if (!this.scored) { this.scored = true; shooter.stats.hits++; }
        const out = strike(shooter, victim, mount, mount.def.damage * packet.seconds * glance, point, from);
        view.barrierDamage += out.barrierDamage;
        view.hullDamage += out.hullDamage;
        view.barriersCollapsed ||= out.barriersCollapsed;
      } else {
        if (i === 0) copy(view.end, to);
        packet.left -= d;
        if (packet.left > 1e-8) {
          copy(from, to);
          packets[keep++] = packet;
          continue;
        }
      }
      this.free.push(packet);
    }
    packets.length = keep;
    view.continuous = view.hit && lastContact === view.targetId;
    if (!view.hit) view.targetId = this.target.id;
    if (!view.detached) {
      mount.beamStart = view.start;
      mount.beamEnd = view.end;
      mount.beamHit = view.hit;
    }
    return true;
  }
}
