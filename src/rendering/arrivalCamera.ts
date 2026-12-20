import * as THREE from 'three';
import type { BattleLike } from '@/simulation/battleLike';
import type { BattleEvent } from '@/simulation/types';
import type { CameraRig } from './cameras';
import { KM } from './geometry';

export type Jump = Extract<BattleEvent, { type: 'ftl_arrival' }>;

/** One framing decision for an entire batch, even if several formations jumped in different directions. */
export function frameJump(rig: CameraRig, sim: BattleLike, jumps: readonly Jump[], trackedId?: string): void {
  if (rig.mode === 'free' || rig.mode === 'cinematic' || rig.mode === 'projectile') return;
  const offset = new THREE.Vector3();
  if (rig.mode !== 'tactical' && rig.mode !== 'command') {
    const ride = trackedId && jumps.find(j => j.shipIds.includes(trackedId));
    if (ride) rig.translateFrame(offset.copy(ride.delta).multiplyScalar(KM));
    return;
  }

  const own = jumps.filter(j => j.side === sim.config.perspectiveSide && sim.fleets.get(j.fleetId)?.spec.playerControlled);
  if (!own.length) return;
  const camera = rig.camera;
  const lens = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const bounds = new THREE.Sphere();
  // Leave a view of surviving hulls (including static defences and hostiles) exactly as the player set it.
  for (const s of sim.ships) {
    if (!s.alive || s.escaped) continue;
    bounds.center.copy(s.pos).multiplyScalar(KM);
    bounds.radius = s.lengthKm * KM * .6;
    if (lens.intersectsSphere(bounds)) return;
  }

  // A deliberately empty patch of space is also a valid point of interest. Only carry a frame that
  // actually contained a departing ship, favouring the former formation nearest to the map focus.
  let best: Jump | undefined;
  let distance = Infinity;
  for (const jump of own) {
    const d = offset.copy(jump.origin).multiplyScalar(KM).distanceToSquared(rig.focus);
    if (d >= distance) continue;
    for (const id of jump.shipIds) {
      const s = sim.getShip(id);
      if (!s || !s.alive || s.escaped) continue;
      bounds.center.copy(s.prevPos).sub(jump.delta).multiplyScalar(KM);
      bounds.radius = s.lengthKm * KM * .6;
      if (!lens.intersectsSphere(bounds)) continue;
      best = jump;
      distance = d;
      break;
    }
  }
  if (best) rig.translateFrame(offset.copy(best.delta).multiplyScalar(KM));
}
