import * as THREE from 'three';
import type { WeaponState } from '@/simulation/types';
import { KM } from './geometry';

/** Resolve the visible barrel for the mount that actually fired. Damage is
 * an effect-strength input, never evidence that a weapon is a spinal cannon. */
export function weaponFlashPose(group: THREE.Object3D, muzzle: THREE.Vector3 | undefined, weapon: WeaponState): {
  position: THREE.Vector3;
  direction: THREE.Vector3;
  spinal: boolean;
} {
  const spinal = weapon.def.kind === 'mass_accelerator' && weapon.def.antiCapital &&
    weapon.def.arc <= 20 && Math.cos(weapon.facing) > 0.999;
  const local = spinal && muzzle ? muzzle.clone() : new THREE.Vector3(weapon.offset.x, weapon.offset.y, weapon.offset.z).multiplyScalar(KM);
  const position = group.localToWorld(local);
  const direction = new THREE.Vector3(Math.sin(weapon.facing), 0, Math.cos(weapon.facing)).transformDirection(group.matrixWorld);
  return { position, direction, spinal };
}

/** Dedicated eyes/projectors are forward emitters. Turreted lance decks use
 * their physical hardpoint, including when a ship turns to fire broadsides. */
export function weaponBeamOrigin(group: THREE.Object3D, muzzle: THREE.Vector3 | undefined, weapon: WeaponState, reaperEye = false): THREE.Vector3 {
  const forwardProjector = weapon.def.kind === 'thanix' && weapon.def.arc <= 30 && Math.cos(weapon.facing) > 0.999;
  const local = muzzle && (reaperEye || forwardProjector) ? muzzle.clone()
    : new THREE.Vector3(weapon.offset.x, weapon.offset.y, weapon.offset.z).multiplyScalar(KM);
  return group.localToWorld(local);
}

/**
 * Where a mount's muzzle is in the world, written into `out`: the model's own muzzle for a gun built along the
 * keel (a spinal mass accelerator, a narrow forward projector), the hardpoint for any other. Makes nothing.
 */
export function weaponMuzzleInto(out: THREE.Vector3, group: THREE.Object3D, muzzle: THREE.Vector3 | undefined, weapon: WeaponState): THREE.Vector3 {
  const keel = (weapon.def.kind === 'mass_accelerator' && weapon.def.antiCapital && weapon.def.arc <= 20) || (weapon.def.kind === 'thanix' && weapon.def.arc <= 30);
  if (muzzle && keel && Math.cos(weapon.facing) > 0.999) out.copy(muzzle);
  else out.set(weapon.offset.x, weapon.offset.y, weapon.offset.z).multiplyScalar(KM);
  return group.localToWorld(out);
}
