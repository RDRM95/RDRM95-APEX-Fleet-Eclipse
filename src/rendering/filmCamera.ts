import { MathUtils, Quaternion, Vector3 } from 'three';
import type { FilmFrame } from '@/director/types';
import type { BattleLike } from '@/simulation/battleLike';
import type { ShipState } from '@/simulation/types';
import type { CameraMode, CameraSubject } from './cameras';
import { KM, M } from './geometry';

const { clamp, smoothstep, degToRad: radians } = MathUtils;
const WORLD_UP = new Vector3(0, 1, 0);
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** World positions are resolved at draw time. No camera decision changes a
 * pilot's AI target, heading, orders, time step or random number stream. */
export type FilmMove = 'standard' | 'crane' | 'crossing' | 'outrigger' | 'steady' | 'limb' | 'bow' | 'landmark' | 'approach' | 'reveal';
export interface FilmShot {
  frame: FilmFrame & { move?: FilmMove };
  attention?: Vector3;
  horizon?: { centre:Vector3; radius:number };
  wing?: { centre: Vector3; radius: number; hulls: readonly { centre: Vector3; radius: number }[] };
}

export function filmMode(view: FilmFrame['view']): CameraMode {
  return view === 'fighter' || view === 'bridge' ? 'cockpit' : view === 'chase' ? 'chase' : 'cinematic';
}

function drawnPosition(out: Vector3, s: ShipState, alpha: number): Vector3 {
  return out.lerpVectors(s.prevPos, s.pos, alpha).multiplyScalar(KM);
}

/** Sample a neighbourhood once per establishing shot. Keep up to twelve
 * nearby hulls even in a formation with thousands of fighters. Avoid sorting
 * the whole roster and avoid jumping between neighbours as ranks change. */
export class FilmSubjects {
  private serial?: number;
  private leader?: string;
  private readonly members: { id: string; distance: number }[] = [];
  private readonly min = new Vector3();
  private readonly max = new Vector3();
  private readonly temp = new Vector3();
  private readonly attention = new Vector3();
  private readonly samples = Array.from({ length: 14 }, () => ({ centre: new Vector3(), radius: 0 }));
  private readonly wing = { centre: new Vector3(), radius: 0, hulls: this.samples.slice() };

  resolve(sim: BattleLike, lead: ShipState, frame: FilmShot['frame'], alpha: number): FilmShot {
    const shot: FilmShot = { frame };
    const other = frame.lookId && frame.lookId !== lead.id && sim.getShip(frame.lookId);
    if (other && other.alive && !other.escaped) shot.attention = drawnPosition(this.attention, other, alpha);
    else if (frame.point) shot.attention = this.attention.copy(frame.point).multiplyScalar(KM);
    if (frame.view !== 'wide') return shot;

    if (this.serial !== frame.serial || this.leader !== lead.id) {
      this.serial = frame.serial;
      this.leader = lead.id;
      const group = this.members;
      group.length = 0;
      for (const s of sim.ships) {
        if (!s.alive || s.escaped || s.fleetId !== lead.fleetId || s.id === lead.id) continue;
        if (s.role === 'fighter' && lead.role !== 'fighter') continue;
        const distance = this.temp.copy(s.pos).distanceToSquared(lead.pos);
        // Shuffle takes are deliberately local. A scattered formation
        // should not zoom out to include an escort dozens of kilometres away.
        if (frame.move && distance > Math.max(lead.lengthKm * 9, s.lengthKm * 3.5) ** 2) continue;
        // A reveal is framed on the flagship's own division. The rest of the
        // fleet falls away behind it as depth.
        const most = frame.move === 'reveal' ? 9 : 12;
        if (group.length === most && group[most - 1].distance <= distance) continue;
        let i = group.length;
        while (i > 0 && group[i - 1].distance > distance) i--;
        group.splice(i, 0, { id: s.id, distance });
        if (group.length > most) group.pop();
      }
    }
    // A bounding box around these same interpolated hulls. Include a nearby
    // event, but a distant witness must not turn the whole wing into a pixel.
    drawnPosition(this.temp, lead, alpha);
    const extent = lead.lengthKm * KM;
    const w = this.wing;
    w.hulls.length = 0;
    const add = (at: Vector3, radius: number): void => {
      const sample = this.samples[w.hulls.length];
      sample.centre.copy(at);
      sample.radius = radius;
      w.hulls.push(sample);
    };
    add(this.temp, extent * .6);
    this.min.copy(this.temp).addScalar(-extent);
    this.max.copy(this.temp).addScalar(extent);
    for (const member of this.members) {
      const ship = sim.getShip(member.id);
      if (!ship?.alive || ship.escaped) continue;
      const r = ship.lengthKm * KM * .58;
      drawnPosition(this.temp, ship, alpha);
      add(this.temp, r);
      this.min.min(this.temp.addScalar(-r));
      this.max.max(this.temp.addScalar(2 * r));
    }
    w.centre.lerpVectors(this.min, this.max, .5);
    if (shot.attention && shot.attention.distanceTo(w.centre) < 2 * this.max.distanceTo(this.min)) {
      add(shot.attention, other ? other.lengthKm * KM * .58 : 0);
      this.min.min(shot.attention);
      this.max.max(shot.attention);
      w.centre.lerpVectors(this.min, this.max, .5);
    }
    w.radius = .5 * this.max.distanceTo(this.min);
    shot.wing = w;
    return shot;
  }
}

/** Exact critically damped response to a held goal. Limit angular speed when
 * a new event replaces the previous one on the opposite side of the canopy. */
class HeadAxis {
  position = 0;
  velocity = 0;
  reset(): void { this.position = this.velocity = 0; }

  step(goal: number, dt: number, rate: number, speed: number): number {
    if (!dt) return this.position;
    const error = this.position - goal, drive = this.velocity + rate * error;
    const decay = Math.exp(-rate * dt);
    const next = goal + (error + drive * dt) * decay;
    this.velocity = clamp((this.velocity - rate * drive * dt) * decay, -speed, speed);
    this.position += clamp(next - this.position, -speed * dt, speed * dt);
    return this.position;
  }
}

/** Directed camera only. Translation is always measured from the current
 * rendered hull so the subject cannot slide around between physics steps. */
export class FilmCamera {
  readonly position = new Vector3();
  readonly look = new Vector3();
  readonly up = new Vector3();
  yaw = 0;
  pitch = 0;
  private readonly pan = new HeadAxis();
  private readonly tilt = new HeadAxis();
  private yawLag = 0;
  private pitchLag = 0;
  private readonly forward = new Vector3();
  private readonly previous = new Vector3();
  private readonly horizontal = new Vector3();
  private readonly vertical = new Vector3();
  private readonly right = new Vector3();
  private readonly bodyUp = new Vector3();
  private readonly target = new Vector3();
  private readonly offset = new Vector3();
  private readonly cross = new Vector3();
  private readonly radial = new Vector3();
  private readonly turn = new Quaternion();
  private radius = 0;
  private serial?: number;
  private id?: string;
  private view?: FilmFrame['view'];

  get active(): boolean { return this.serial !== undefined; }
  reset(): void { this.serial = undefined; }

  compose(dt: number, aspect: number, subject: CameraSubject, shot: FilmShot): void {
    const { frame } = shot;
    const cut = this.serial !== frame.serial || this.id !== frame.subjectId || this.view !== frame.view;
    if (cut) {
      this.serial = frame.serial;
      this.id = frame.subjectId;
      this.view = frame.view;
      this.pan.reset();
      this.tilt.reset();
      this.pitch = this.yaw = this.pitchLag = this.yawLag = 0;
      this.previous.copy(subject.heading);
      this.offset.set(0, 0, 0);
    }
    // The simulation advances at a fixed rate. Head motion is independent
    // of that tick, including several rendered frames on one sensor sample.
    const step = clamp(dt, 0, .1);
    if (frame.view === 'fighter' || frame.view === 'bridge') this.seat(subject, shot, step, cut);
    else this.exterior(subject, shot, step, cut, aspect);
    this.previous.copy(subject.heading);
  }

  /** Carry the old horizon through a pitch manoeuvre before applying roll.
   * A signed rotation also works at an exact inversion, unlike blending two
   * opposite up vectors. No angular wrap when the ship crosses the pole. */
  private level(forward: Vector3, reference: Vector3, dt: number, cut: boolean, rate: number): void {
    if (cut) this.up.copy(reference);
    else this.up.applyQuaternion(this.turn.setFromUnitVectors(this.previous, forward));
    this.up.addScaledVector(forward, -this.up.dot(forward));
    if (this.up.lengthSq() < 1e-8) this.up.set(0, 0, 1);
    this.up.normalize();
    if (cut) return;
    const error = Math.atan2(this.cross.crossVectors(this.up, reference).dot(forward), this.up.dot(reference));
    const limit = radians(120) * dt;
    this.up.applyAxisAngle(forward, clamp(error * ease(rate, dt), -limit, limit));
  }

  private seat(s: CameraSubject, shot: FilmShot, dt: number, cut: boolean): void {
    const seat = s.seat ?? { forward: .2, up: .085 };
    const pilot = s.role === 'fighter' && seat.forward < .5;
    const f = s.heading, right = this.right, bodyUp = this.bodyUp;
    right.crossVectors(f, s.up ?? WORLD_UP);
    if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
    right.normalize();
    bodyUp.crossVectors(right, f).normalize();
    this.position.copy(s.position).addScaledVector(f, s.size * seat.forward).addScaledVector(bodyUp, s.size * seat.up);
    // Keep some bank, gently counter-roll in ordinary turns. Near vertical
    // flight the world horizon ceases to be useful and the hull takes over.
    const reference = this.target.copy(bodyUp);
    if (pilot) reference.lerp(WORLD_UP, .36 * (1 - smoothstep(Math.abs(f.y), .62, .92)));
    reference.addScaledVector(f, -reference.dot(f)).normalize();
    this.level(f, reference, dt, cut, pilot ? 5.6 : 3.8);
    // The pilot's aperture turns with the actual airframe. A modelled bridge
    // is rendered separately and shares the camera's smoothed roll.
    const up = pilot ? bodyUp : this.up;
    right.crossVectors(f, up).normalize();
    let pan = 0, tilt = 0;
    if (shot.attention) {
      const to = this.target.subVectors(shot.attention, this.position);
      if (to.lengthSq() > 1e-8) {
        to.normalize();
        const x = to.dot(right), y = to.dot(up), z = to.dot(f);
        const across = Math.hypot(x, z);
        // Release astern contacts before the atan2 seam. Looking vertically
        // upward also fades the ill-defined bearing instead of flipping it.
        const visible = smoothstep(z, -.66, -.05);
        pan = Math.atan2(x, z) * visible * smoothstep(across, .04, .35);
        tilt = Math.atan2(y, across) * visible;
      }
    }
    const yawLimit = radians(pilot ? 61 : 39), upLimit = radians(pilot ? 25 : 16);
    const downLimit = radians(pilot ? 8 : 10);
    const rate = pilot ? 10 : 7, speed = radians(pilot ? 128 : 84);
    const yaw = this.pan.step(clamp(pan, -yawLimit, yawLimit), dt, rate, speed);
    const pitch = this.tilt.step(clamp(tilt, -downLimit, upLimit), dt, rate, speed * .76);
    // The flight path turns first. A small part of the previous line of sight
    // persists as the pilot braces and catches up. No procedural camera bob.
    const lag = pilot ? .44 : .21, decay = Math.exp(-dt * 8);
    this.yawLag = clamp(this.yawLag * decay + this.previous.dot(right) * lag, -.083, .083);
    this.pitchLag = clamp(this.pitchLag * decay + this.previous.dot(up) * lag, -.065, .065);
    this.yaw = clamp(yaw + this.yawLag, -yawLimit, yawLimit);
    this.pitch = clamp(pitch + this.pitchLag, -downLimit, upLimit);
    if (pilot) {
      // Side lean into a glance, compression under pitch load. The measured
      // canopy clearance is .004 lengths. Use at most half of that margin.
      const reach = Math.min(.04 * M, .002 * s.size);
      const lateral = .48 * yaw / yawLimit + .45 * this.yawLag / .083;
      const vertical = .21 * pitch / upLimit + .23 * this.pitchLag / .065;
      this.offset.lerp(this.target.set(lateral, vertical, .18 * Math.abs(yaw) / yawLimit).clampLength(0, 1), ease(11, dt));
      this.position.addScaledVector(right, this.offset.x * reach).addScaledVector(up, this.offset.y * reach)
        .addScaledVector(f, this.offset.z * reach);
    }
    const cp = Math.cos(this.pitch);
    this.look.copy(this.position).addScaledVector(f, cp * Math.cos(this.yaw) * 400)
      .addScaledVector(right, cp * Math.sin(this.yaw) * 400).addScaledVector(up, Math.sin(this.pitch) * 400);
  }

  private exterior(s: CameraSubject, shot: FilmShot, dt: number, cut: boolean, aspect: number): void {
    const { frame, attention, wing } = shot;
    const t = clamp(frame.elapsed / Math.max(.01, frame.duration), 0, 1);
    // Ease into and out of the move without lingering on a static frame.
    const travel = frame.move==='steady' ? .46 : .45 * t + .55 * smoothstep(t, 0, 1);
    const side = frame.serial % 2 === 0 ? 1 : -1;
    const size = Math.max(.01, s.size), fit = Math.min(1, Math.max(.25, aspect));
    const axis = this.target.copy(s.heading);
    if ((frame.view === 'reverse' || frame.move === 'landmark' || frame.view === 'wide' && frame.move!=='approach') && attention) {
      axis.subVectors(attention, s.position);
      if (axis.lengthSq() < 1e-8) axis.copy(s.heading);
      else axis.normalize();
    }
    // Turn the dolly frame gradually. Interpolating the position itself can
    // pass through the hull on a quick reversal or lag during a high-speed run.
    const f = this.forward;
    if (cut) f.copy(axis);
    else {
      this.previous.copy(f);
      const gain = ease(frame.view === 'chase' ? 13 : frame.view === 'wide' ? 2 : 7, dt);
      const angle = f.angleTo(axis);
      if (angle > 1e-8) {
        const amount = Math.min(gain, radians(165) * dt / angle);
        this.turn.setFromUnitVectors(f, axis).slerp(IDENTITY, 1 - amount);
        f.applyQuaternion(this.turn).normalize();
      }
    }
    const reference = this.bodyUp.copy(WORLD_UP).addScaledVector(f, -f.y);
    if (reference.lengthSq() < 1e-7) reference.copy(s.up ?? FORWARD);
    if (Math.abs(reference.dot(f)) > .99) reference.copy(FORWARD);
    reference.normalize();
    this.level(f, reference, dt, cut, 3.5);
    const up = this.up, right = this.right.crossVectors(f, up).normalize();
    this.look.copy(s.position);
    this.position.copy(s.position);
    if (frame.view === 'wide') {
      // Crane up and ease towards the formation while the lead keeps moving.
      const desired = this.target.set(0, 0, 0);
      if (wing) desired.subVectors(wing.centre, s.position);
      const response = cut ? 1 : ease(2.3, dt);
      this.offset.lerp(desired, response);
      this.look.add(this.offset);
      const outward = this.target.copy(f).multiplyScalar(-.86)
        .addScaledVector(right, side * (.64 - .38 * travel))
        .addScaledVector(up, .26 + .19 * travel).normalize();
      // Skim the actual planet, independent of its size, location and the
      // pilot's heading. Aim just above the limb through the formation,
      // with a short sideways arc rather than a pan across empty sky.
      if (frame.move==='limb' && shot.horizon) {
        const {centre,radius}=shot.horizon;
        const down=this.radial.subVectors(centre,this.look);
        const d=down.length();
        if (radius>0 && d>radius) {
          down.multiplyScalar(1/d);
          outward.addScaledVector(down,-outward.dot(down));
          if (outward.lengthSq()<1e-7) outward.crossVectors(down,Math.abs(down.y)<.95 ? WORLD_UP : FORWARD);
          const angle=Math.asin(radius/d)+radians(4.5);
          outward.normalize().applyAxisAngle(down,side*radians(14*(.5-travel)))
            .multiplyScalar(Math.sin(angle)).addScaledVector(down,-Math.cos(angle));
          // Local vertical makes curved horizons legible on a tilted orbit.
          this.up.copy(down).negate().addScaledVector(outward,down.dot(outward)).normalize();
        }
      }
      // Start level behind the formation with open space ahead. Climb until
      // the lens looks down the line of advance and the world fills the frame
      // behind every hull. The planet is wherever this location puts it.
      if (frame.move==='reveal' && shot.horizon) {
        const down=this.radial.subVectors(shot.horizon.centre,this.look).normalize();
        const level=this.cross.copy(f).addScaledVector(down,-f.dot(down));
        if (level.lengthSq()<1e-6) level.crossVectors(down,Math.abs(down.y)<.95 ? WORLD_UP : FORWARD);
        level.normalize();
        // The climb is over at two thirds of the shot. The rest holds the world.
        const rise=smoothstep(t,0,.68);
        const lift=radians(7+53*rise);
        outward.copy(level).multiplyScalar(-Math.cos(lift)).addScaledVector(down,-Math.sin(lift))
          .applyAxisAngle(down,side*radians(19-23*rise-4*t));
        this.up.copy(down).negate().addScaledVector(outward,down.dot(outward)).normalize();
      }
      if(frame.move==='approach'){
        // From just inside the exit lane, watch a formation unstack in depth.
        outward.copy(f).multiplyScalar(.83).addScaledVector(right,side*(.54-.21*travel))
          .addScaledVector(up,-.16+.29*travel).normalize();
      }
      // Fit spheres to the actual lens edges. Using a sphere around the
      // whole formation makes a horizontal line tiny on wide screens.
      const x = this.horizontal.crossVectors(up, outward).normalize();
      const y = this.vertical.crossVectors(outward, x);
      const tanY = Math.tan(radians(25)) * .84, tanX = tanY * Math.max(.25, aspect);
      let back = (wing ? 1.91 : 4.9) * size / fit;
      if (wing) for (const hull of wing.hulls) {
        const delta = this.cross.subVectors(hull.centre, this.look);
        const width = Math.abs(x.dot(delta)) / tanX + hull.radius * Math.hypot(1, 1 / tanX);
        const height = Math.abs(y.dot(delta)) / tanY + hull.radius * Math.hypot(1, 1 / tanY);
        back = Math.max(back, delta.dot(outward) + Math.max(width, height));
      }
      this.radius = MathUtils.lerp(this.radius, back, response);
      this.position.copy(this.look).addScaledVector(outward, this.radius * (1.18 - .15 * travel));
    } else if (frame.view==='track' && frame.move==='bow') {
      // Keep the wake behind the ship as the camera passes under its bow.
      // A shallow crane across the waterline reveals the illuminated spine.
      this.position.addScaledVector(f,size*(1.96-.78*travel)/fit)
        .addScaledVector(right,side*size*(.52+.54*travel)/fit)
        .addScaledVector(up,size*(-.23+.48*travel));
      this.look.addScaledVector(f,size*.07).addScaledVector(right,-side*.09*size);
    } else if (frame.view==='track' && frame.move==='landmark') {
      // Frame a real, world-anchored landmark above the foreground hull.
      this.position.addScaledVector(f,-size*(3.85-.7*travel)/fit)
        .addScaledVector(right,side*size*(.65+.5*travel))
        .addScaledVector(up,.24*size);
      this.look.addScaledVector(f,size*1.1).addScaledVector(up,.45*size)
        .addScaledVector(right,-side*.25*size);
    } else if (frame.view === 'track' && frame.move==='crane') {
      // Clear the upper decks while the nose turns through the foreground.
      // Keep the lateral component non-zero even at the top of the crane.
      const angle = radians(16+49*travel);
      const distance = size*(1.42+.24*travel)/fit;
      this.position.addScaledVector(f, size*(.55-.92*travel))
        .addScaledVector(right, side*distance*Math.cos(angle))
        .addScaledVector(up, distance*Math.sin(angle));
      this.look.addScaledVector(f, size*(.13-.18*travel));
    } else if (frame.view === 'track' && frame.move==='crossing') {
      // A low reverse pass with the broadside filling the middle of the frame.
      const angle = radians(105*(.5-travel));
      const distance = size*(1.27+.18*Math.abs(2*travel-1))/fit;
      this.position.addScaledVector(f,-distance*Math.sin(angle))
        .addScaledVector(right,side*distance*Math.cos(angle))
        .addScaledVector(up,size*(-.31+.14*travel));
      this.look.addScaledVector(f,size*(.04+.06*travel));
    } else if (frame.view === 'track') {
      // A close three-quarter bow pass, skimming down the flank to the stern.
      const angle = (travel - .5) * radians(122);
      const distance = size * (1.11 + .34 * Math.abs(2 * travel - 1)) / fit;
      this.position.addScaledVector(f, -distance * Math.sin(angle))
        .addScaledVector(right, side * distance * Math.cos(angle))
        .addScaledVector(up, size * (.39 - .27 * travel));
      this.look.addScaledVector(f, size * (.09 - .105 * travel));
    } else if (frame.view === 'reverse') {
      // A shoulder in the foreground and a clear lane to the other hull.
      this.position.addScaledVector(f, -size * (1.81 - .28 * travel) / fit)
        .addScaledVector(right, side * size * (.8 - .16 * travel))
        .addScaledVector(up, size * (.42 - .11 * travel));
      this.look.addScaledVector(f, size * 1.43);
    } else if (frame.view==='chase' && frame.move==='outrigger') {
      // Wingman's camera. Slide out from the wake to reveal the flight path.
      this.position.addScaledVector(f,-size*(1.98-.56*travel)/fit)
        .addScaledVector(right,side*size*(.34+.53*travel))
        .addScaledVector(up,size*(.33-.18*travel));
      this.look.addScaledVector(f,size*.92);
    } else {
      // Draw in behind the tail with a shallow crossing drift. The path
      // stays clear of drives rather than looking directly into the plume.
      this.position.addScaledVector(f, -size * (2.39 - .47 * travel) / fit)
        .addScaledVector(right, side * size * (.46 - .63 * travel))
        .addScaledVector(up, size * (.54 - .23 * travel));
      this.look.addScaledVector(f, size * 1.6);
    }
  }
}

const IDENTITY = new Quaternion();
const FORWARD = new Vector3(0, 0, 1);
