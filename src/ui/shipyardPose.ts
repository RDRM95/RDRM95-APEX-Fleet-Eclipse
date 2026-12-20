import { Group, Mesh, Vector3 } from 'three';
import type { ShipClassDef } from '@/data/types';
import {
  applyReaperPose, captureReaperRig, isArticulatedReaper, REAPER_SHUTTER, type ReaperRig,
} from '@/rendering/reaperMotion';

export type YardPose = 'static' | 'travel' | 'combat' | 'charge';

const smooth = (x: number) => {
  const f = Math.max(0, Math.min(1, x));
  return f * f * (3 - 2 * f);
};

/** Create only for a private ship instance with moving limbs. Several Reaper
 * support ships have the same faction and no joints at all. */
export function shipyardPose(group: Group, ship: ShipClassDef): ShipyardPose | undefined {
  if (!isArticulatedReaper({ classId: ship.id, role: ship.role, faction: ship.faction })) return;
  const rig = captureReaperRig(group, ship.id);
  if (!rig.shoulders.length || !rig.shutters.length || !rig.emitter) return;
  return new ShipyardPose(group, rig, ship.role === 'reaper_destroyer');
}

/** The catalogue starts in its authored pose, including each shutter's
 * initial orientation. Crossfade rigid joints from the actual displayed
 * state so changing the selection mid-transition never causes a jump. */
class ShipyardPose {
  private readonly joints;
  private mode: YardPose = 'static';
  private clock = 0;
  private progress = 1;
  private fromCharge = 0;
  private fromFrame = 0;
  charge = 0;
  framing = 0;
  envelope?: Float32Array;

  constructor(private readonly group: Group, readonly rig: ReaperRig, private readonly small: boolean) {
    this.joints = [
      ...rig.shoulders, ...rig.elbows, ...rig.mandibles, ...rig.shutters, rig.emitter!, rig.headlight,
    ].flatMap((part, i) => part ? [{
      part, rest: part.quaternion.clone(), scale: part.scale.clone(),
      start: part.quaternion.clone(), startScale: part.scale.clone(),
      lag: i < 2 * rig.shoulders.length ? (i % rig.shoulders.length) * .026 : 0,
    }] : []);
  }

  private pose(mode: Exclude<YardPose, 'static'>, time: number) {
    const charging = mode === 'charge', engaged = mode !== 'travel';
    for (let i = 0; i < this.rig.shoulders.length; i++) this.rig.stance[i] = engaged ? 1 : 0;
    for (const shutter of this.rig.shutters) {
      shutter.userData.open = charging ? REAPER_SHUTTER.charging : REAPER_SHUTTER.idle;
    }
    applyReaperPose(this.rig, { small: this.small, drive: engaged ? .62 : .97, engaged, fire: false, charging }, time, 0);
  }

  // Fit the same camera to both limb spreads. Measuring only on first use
  // keeps the static gallery path unchanged and prevents zoom with every breath.
  private measure() {
    const point = new Vector3(), vertices: number[] = [];
    for (const mode of ['travel', 'combat'] as const) {
      this.pose(mode, 0);
      this.group.updateWorldMatrix(true, true);
      for (const shoulder of this.rig.shoulders) shoulder.traverseVisible(node => {
        if (!(node instanceof Mesh)) return;
        const p = node.geometry.getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          point.fromBufferAttribute(p, i).applyMatrix4(node.matrixWorld);
          vertices.push(point.x, point.y, point.z);
        }
      });
    }
    this.envelope = Float32Array.from(vertices);
  }

  set(mode: YardPose) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.progress = 0;
    this.fromCharge = this.charge;
    this.fromFrame = this.framing;
    for (const j of this.joints) {
      j.start.copy(j.part.quaternion);
      j.startScale.copy(j.part.scale);
    }
    if (!this.envelope) this.measure();
    this.advance(0, false);
  }

  /** Return whether another frame is needed. Reduced motion shows a still
   * end pose, with no ongoing servo movement, light modulation or easing. */
  advance(dt: number, reduced: boolean): boolean {
    if (this.mode === 'static' && this.progress === 1) return false;
    const step = Math.max(0, Math.min(dt, .1));
    if (!reduced) this.clock += step;
    this.progress = reduced ? 1 : Math.min(1, this.progress + step / (this.small ? 1.1 : 1.85));
    // The shutter solver sets X and Y, leaving the authored clock angle on Z.
    for (const j of this.joints) {
      j.part.quaternion.copy(j.rest);
      j.part.scale.copy(j.scale);
    }
    if (this.mode !== 'static') this.pose(this.mode, reduced ? 0 : this.clock);
    if (this.progress < 1) {
      for (const j of this.joints) {
        const t = smooth((this.progress - j.lag) / (1 - j.lag));
        j.part.quaternion.slerp(j.start, 1 - t);
        j.part.scale.lerp(j.startScale, 1 - t);
      }
    }
    const amount = smooth(this.progress);
    this.charge = this.fromCharge + ((this.mode === 'charge' ? 1 : 0) - this.fromCharge) * amount;
    this.framing = this.fromFrame + ((this.mode === 'static' ? 0 : 1) - this.fromFrame) * amount;
    if (this.mode === 'static' && this.progress === 1) {
      this.clock = 0;
      this.rig.stance.length = 0;
      for (const shutter of this.rig.shutters) delete shutter.userData.open;
      return false;
    }
    return !reduced;
  }
}
