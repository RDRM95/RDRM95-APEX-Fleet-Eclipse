import * as THREE from 'three';
import { SIM_DT } from '@/simulation/battle';
import type { ShipState } from '@/simulation/types';
/** Match the Reaper beam emitter only; this is never weapon control. */
const primaryGunneryMount = (ship: ShipState) =>
  ship.weapons.find(w => w.def.kind === 'reaper_beam' && !w.def.antiSmall) ??
  ship.weapons.find(w => !w.def.antiSmall) ?? ship.weapons[0];

/** Only articulated, rigid subassemblies move. No mesh skin stretching,
 * ship transform changes, hitbox changes, or simulation RNG consumption.
 */
export interface ReaperRig {
  shoulders: THREE.Group[];
  elbows: THREE.Group[];
  mandibles: THREE.Group[];
  shutters: THREE.Group[];
  staticMeshes: THREE.Object3D[];
  emitter?: THREE.Object3D;
  headlight?: THREE.Object3D;
  phase: number;
  /** Per-limb stance, 0 = travel (limbs gathered), 1 = combat (limbs splayed, claws curled in). Render state only. */
  stance: number[];
  /** Actuator lag, battle visuals only. Positive steering gathers the +x limbs. */
  steering?: number;
  flare?: number;
}

/**
 * Limb stances. A Reaper under way carries its limbs gathered and swept forward; in a fight it opens them and
 * curls the claws inward around the emitter. Angles are about each limb's own hinge (radians; negative opens the
 * shoulder outward, positive curls the lower limb in). The change is slow and each limb runs on its own clock, so
 * a two-kilometre hull takes the better part of ten seconds to open: heavy, never twitchy.
 */
export const REAPER_STANCE = {
  capital: { travelShoulder: 0.05, combatShoulder: -0.326, travelElbow: -0.04, combatElbow: 0.36, seconds: 7.5, fireFlare: -0.05 },
  destroyer: { travelShoulder: 0.04, combatShoulder: -0.2, travelElbow: -0.03, combatElbow: 0.27, seconds: 2.8, fireFlare: -0.06 },
} as const;
export const REAPER_SHUTTER = { idle: .11, charging: .78, firing: 1 } as const;
const HINGE = new THREE.Vector3();
const STANCE_Q = new THREE.Quaternion();
/** Deterministic per-limb variation in [−1, 1] from the rig's phase and the limb's index (no RNG). */
const limbVariation = (rig: ReaperRig, i: number, salt: number): number => Math.sin(rig.phase * 7.3 + i * 2.39996 + salt);
/** Rotates a pivot about its limb hinge by `angle`, on top of the small servo wobble already set on it. */
function applyHinge(part: THREE.Object3D, angle: number): void {
  const hinge = part.userData.hinge as number[] | undefined;
  if (!hinge) return;
  part.quaternion.premultiply(STANCE_Q.setFromAxisAngle(HINGE.fromArray(hinge), angle));
}
const TAU = Math.PI * 2;

/** Hulls in the Reapers' fleet that the Reapers did not build: no limbs, and seams that do not run red when hurt. */
export const NOT_REAPER_BUILT: ReadonlySet<string> = new Set(['collector_cruiser']);
export function isArticulatedReaper(ship: Pick<ShipState,'role'|'faction'> & { classId?: string }): boolean {
  if (ship.classId !== undefined && NOT_REAPER_BUILT.has(ship.classId)) return false;
  return ship.faction === 'reaper' || String(ship.faction) === 'axiom_guard' ||
    ship.role === 'reaper_capital' || ship.role === 'reaper_destroyer';
}

export function captureReaperRig(root: THREE.Group, shipId: string): ReaperRig {
  const rig: ReaperRig = { shoulders:[], elbows:[], mandibles:[], shutters:[], staticMeshes:[], phase:0, stance:[] };
  let hash = 2166136261;
  for (let i=0;i<shipId.length;i++) hash=Math.imul(hash^shipId.charCodeAt(i),16777619);
  rig.phase=(hash>>>0)/4294967296*TAU;
  root.traverse(o=>{
    const part=o.userData.reaperRig as string | undefined;
    if(part==='shoulder')rig.shoulders.push(o as THREE.Group);
    else if(part==='elbow')rig.elbows.push(o as THREE.Group);
    else if(part==='mandible')rig.mandibles.push(o as THREE.Group);
    else if(part==='shutter')rig.shutters.push(o as THREE.Group);
    if(o.name==='reaper-static-arms'||o.name==='reaper-static-seams') rig.staticMeshes.push(o);
    if(o.name==='eye'){
      if(!rig.emitter)rig.emitter=o;
      else rig.headlight=o;
    }
  });
  return rig;
}

/** Inputs shared by the battle and the isolated Shipyard. The pose solver
 * only sees mechanical state. It never needs a simulation or a target. */
export interface ReaperPose {
  small: boolean;
  drive: number;
  engaged: boolean;
  fire: boolean;
  charging: boolean;
  /** A static firing pose defaults to full extension. Live hulls ease into it. */
  flare?: number;
  steering?: number;
}

export function animateReaperRig(rig: ReaperRig, ship: ShipState, time: number, dt: number, engaged = false, gather = 0): void {
  const speed = Math.hypot(ship.vel.x, ship.vel.y, ship.vel.z);
  const primary = primaryGunneryMount(ship);
  const beam = primary?.def.kind === 'reaper_beam' || primary?.def.kind === 'thanix';
  const small = ship.role === 'reaper_destroyer';
  const underway = speed / Math.max(.1, ship.maxSpeed);
  const fire = ship.weapons.some(w => w.beamRemaining > 0 && w.def.kind === 'reaper_beam');
  const step = Math.min(.1, Math.max(0, dt));
  const ease = (prior: number, goal: number, rate: number) => prior + (goal - prior) * (1 - Math.exp(-step * rate));
  // The inside arms curl in during a turn and trail the hull as it levels.
  // The lens can brighten instantly, the shoulders need time to flare.
  const yaw = ship.prevHeading && ship.heading && ship.turnRate > 0
    ? (ship.prevHeading.z * ship.heading.x - ship.prevHeading.x * ship.heading.z) / (ship.turnRate * SIM_DT) : 0;
  rig.steering = ease(rig.steering ?? 0, THREE.MathUtils.clamp(yaw, -1, 1) * Math.min(1, underway * 2), small ? 2.4 : 1.2);
  rig.flare = ease(rig.flare ?? 0, fire ? 1 : 0, (small ? 7 : 4) * (fire ? 1 : .45));
  applyReaperPose(rig, {
    small, fire, steering: rig.steering, flare: rig.flare,
    drive: Math.min(1.15, .62 + underway * .42),
    charging: beam && !!ship.targetId && (gather > .18 || primary!.cooldown < .9),
    engaged,
  }, time, dt);
}

/** Capitals move with heavy servo cycles. Destroyer joints run faster. */
export function applyReaperPose(rig: ReaperRig, input: ReaperPose, time: number, dt: number): void {
  const { small, drive, fire, charging, engaged } = input;
  const frequency = small ? .54 : .27;
  const shoulderAmplitude = small ? .038 : .022;
  const elbowAmplitude = small ? .063 : .034;
  const mandibleAmplitude = small ? .032 : .014;
  // Stance: every limb eases toward travel or combat on its own clock (±25 % in pace, ±12 % in reach), so the
  // limbs open one after another instead of as one rigid fan. Firing flares the shoulders a little further.
  const pose = small ? REAPER_STANCE.destroyer : REAPER_STANCE.capital;
  const step = Math.min(Math.max(dt, 0), .1);
  const goal = engaged || fire ? 1 : 0;
  for(let i=0;i<rig.shoulders.length;i++){
    const pace = 1 + .25 * limbVariation(rig, i, 0);
    const prior = rig.stance[i] ?? 0;
    rig.stance[i] = prior + (goal - prior) * (1 - Math.exp(-step * 2.2 * pace / pose.seconds));
  }
  // Smoothstep of the eased value: the limb starts and stops gently, like a mass on an actuator.
  const eased = (i: number): number => { const s = rig.stance[i] ?? 0; return s * s * (3 - 2 * s); };
  for(let i=0;i<rig.shoulders.length;i++){
    const part=rig.shoulders[i];
    const phase=time*frequency+rig.phase+i*1.46;
    const side=part.userData.side as number || 1;
    part.rotation.set(
      shoulderAmplitude*drive*Math.sin(phase*.83),
      side*shoulderAmplitude*drive*.75*Math.sin(phase+.43),
      side*shoulderAmplitude*.48*Math.cos(phase*.63));
    const reach = 1 + .12 * limbVariation(rig, i, 1.7);
    const s = eased(i);
    const tuck = Math.max(0, side * (input.steering ?? 0)) * (small ? .054 : .043);
    const flare = input.flare ?? (fire ? 1 : 0);
    applyHinge(part, pose.travelShoulder + (pose.combatShoulder * reach - pose.travelShoulder) * s + pose.fireFlare * s * flare + tuck);
  }
  for(let i=0;i<rig.elbows.length;i++){
    const part=rig.elbows[i];
    const phase=time*frequency+rig.phase+i*1.46;
    part.rotation.set(
      elbowAmplitude*drive*Math.sin(phase*.92+.8),
      (part.userData.side as number || 1)*elbowAmplitude*.22*Math.cos(phase*.71),
      0);
    const reach = 1 + .12 * limbVariation(rig, i, 4.1);
    const tuck = Math.max(0, (part.userData.side as number || 1) * (input.steering ?? 0));
    applyHinge(part, pose.travelElbow + (pose.combatElbow * reach - pose.travelElbow) * eased(i) + tuck * .03);
  }
  // Move the five rigid facial feelers down and apart as the shutters
  // retract. Match the damped shutter position rather than snapping on fire.
  const aperture = rig.shutters[0]?.userData.open ?? REAPER_SHUTTER.idle;
  const open = Math.max(0, (aperture - REAPER_SHUTTER.idle) / (REAPER_SHUTTER.firing - REAPER_SHUTTER.idle));
  for(let i=0;i<rig.mandibles.length;i++){
    const part=rig.mandibles[i];
    const phase=time*frequency+rig.phase+i*.85;
    const fan = (i - (rig.mandibles.length - 1) * 0.5) * 0.5;
    part.rotation.y=mandibleAmplitude*Math.sin(phase+.25) + fan * open * 0.14;
    part.rotation.x=mandibleAmplitude*.6*Math.cos(phase*.8) + (1 - 0.65 * Math.abs(fan)) * open * 0.16;
  }
  // The central beam is emitted from a rigid eye. Mechanical blast shutters
  // retract when a shot is imminent or an active beam is present.
  const openGoal = fire ? REAPER_SHUTTER.firing : charging ? REAPER_SHUTTER.charging : REAPER_SHUTTER.idle;
  const k=1-Math.exp(-Math.min(Math.max(dt,0),.1)*(small?6:3.7));
  for(let i=0;i<rig.shutters.length;i++){
    const part=rig.shutters[i];
    const prior = (part.userData.open as number | undefined) ?? REAPER_SHUTTER.idle;
    const open=prior+(openGoal-prior)*k;
    part.userData.open=open;
    part.rotation.y=open*(small?.58:.45);
    part.rotation.x=(i%2?1:-1)*open*.09;
  }
  // The rigid luminous lens barely shifts inside its armoured aperture.
  // No broad emissive wash is introduced into the dark cinematic scene.
  if(rig.emitter){
    const aperture=1+(fire?.06:charging?.025:0)+.007*Math.sin(time*(small?1:.55)+rig.phase);
    rig.emitter.scale.setScalar(aperture);
  }
  if(rig.headlight) rig.headlight.scale.setScalar(1+(fire?.05:0));
}

/** Switch between two merged static meshes and articulated mechanical parts.
 * The bulk fleet remains cheap; only a small number of hero ships animate.
 */
export function selectReaperRigDetail(rig:ReaperRig,articulated:boolean):void{
  for(const part of rig.shoulders)part.visible=articulated;
  for(const part of rig.mandibles)part.visible=articulated;
  for(const part of rig.shutters)part.visible=articulated;
  for(const mesh of rig.staticMeshes)mesh.visible=!articulated;
}
