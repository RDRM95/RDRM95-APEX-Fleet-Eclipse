import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CameraRig } from '@/rendering/cameras';
import { FtlTransit } from '@/rendering/ftlTransit';
import { KM } from '@/rendering/geometry';
import { getShipTemplate } from '@/rendering/ships';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { FTL_SPOOL_SECONDS, FTL_TRANSIT_SECONDS } from '@/simulation/constants';

function setup(count = 2) {
  const config = buildCustomBattle({
    sideA: { name: 'Alliance', formation: 'line_abreast', faction: 'alliance', counts: { alliance_cruiser: count } },
    sideB: { name: 'Cerberus', formation: 'line_abreast', faction: 'cerberus', counts: { cerberus_cruiser: count } },
    theatreLayout: 'three_dimensional', seed: 52, rulesId: 'prime_apex', environment: 'earth_orbit',
    startingDistanceKm: 1200, ftlApproach: 'auto',
  });
  config.ftlTransit = true;
  const sim = new BattleSimulation(config);
  const rig = new CameraRig(1.75);
  const fx = new FtlTransit('low', true);
  const [wakes, corridor] = fx.group.children as THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>[];
  const step = (seconds: number) => {
    for (let k = 0; k < Math.round(seconds / SIM_DT); k++) sim.step();
  };
  return { sim, rig, fx, wakes, corridor, step, lead: sim.ships[0] };
}

describe('Real-time FTL passage', () => {
  it('draws the current position, follows the camera and stops on exit without leaving a duplicate hull', () => {
    const { sim, fx, rig, wakes, corridor, step, lead } = setup();
    rig.setMode('follow');
    step(FTL_SPOOL_SECONDS - SIM_DT);
    fx.update(sim, rig, 1, lead.id, 1);
    expect(fx.group.visible).toBe(false);
    step(SIM_DT);
    fx.update(sim, rig, 1, lead.id, 1);
    expect(fx.traversed(lead.fleetId)).toBe(true);
    expect(corridor.visible).toBe(true);
    const drives = getShipTemplate(lead.classId).engineNodes;
    expect(wakes.geometry.instanceCount).toBe(4 + drives.length);
    step(FTL_TRANSIT_SECONDS / 2);
    fx.update(sim, rig, .5, lead.id, .3);
    const at = new THREE.Vector3().copy(lead.prevPos).lerp(lead.pos, .5).multiplyScalar(KM);
    const p = wakes.geometry.getAttribute('aHull');
    const anchor = (i: number) => new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
    expect(anchor(drives.length).distanceTo(at)).toBeLessThan(.001);
    for (let i = 0; i < drives.length; i++) {
      expect(anchor(i).distanceTo(at)).toBeCloseTo(drives[i].length(), 3);
      expect(p.getW(i)).toBeLessThan(0);
    }
    expect(corridor.material.uniforms.uAxis.value.length()).toBeCloseTo(1);
    expect(corridor.material.uniforms.uFlash.value).toBe(.3);
    const clock = corridor.material.uniforms.uTime.value;
    rig.setMode('free');
    fx.update(sim, rig, .5, lead.id, 1);
    expect(corridor.visible).toBe(false);
    expect(wakes.visible).toBe(true);
    rig.setMode('cockpit');
    fx.update(sim, rig, .5, lead.id, 1);
    expect(corridor.material.uniforms.uTime.value).toBe(clock);
    expect(corridor.visible).toBe(true);
    step(FTL_TRANSIT_SECONDS / 2);
    fx.update(sim, rig, 1, lead.id, 1);
    expect(fx.group.visible).toBe(false);
    expect(wakes.geometry.instanceCount).toBe(0);
    expect(fx.traversed(lead.fleetId)).toBe(false);
    fx.dispose();
  });

  it('recovers the departure point and carries the map on a late first transit frame', () => {
    const { sim, fx, rig, step, lead, wakes } = setup();
    step(FTL_SPOOL_SECONDS);
    rig.setMode('tactical');
    const entry = new THREE.Vector3().copy(lead.pos).multiplyScalar(KM);
    rig.focus.copy(entry);
    rig.camera.position.copy(entry).add(new THREE.Vector3(0, 0, 24));
    rig.camera.lookAt(entry);
    rig.camera.updateMatrixWorld();
    // A worker, seek or backgrounded tab skipped the first half of the jump.
    step(FTL_TRANSIT_SECONDS / 2);
    const at = new THREE.Vector3().copy(lead.prevPos).lerp(lead.pos, .25).multiplyScalar(KM);
    fx.update(sim, rig, .25, undefined, 1);
    const origin = wakes.geometry.getAttribute('aEntry');
    expect(new THREE.Vector3().fromBufferAttribute(origin, 0).distanceTo(entry)).toBeLessThan(.001);
    expect(rig.focus.distanceTo(at)).toBeLessThan(.001);
    fx.update(sim, rig, .25, undefined, 1);
    expect(rig.focus.distanceTo(at)).toBeLessThan(.001);
    step(FTL_TRANSIT_SECONDS / 2);
    fx.update(sim, rig, 1, undefined, 1);
    expect(rig.focus.distanceTo(new THREE.Vector3().copy(lead.pos).multiplyScalar(KM))).toBeLessThan(.001);
    fx.dispose();
  });

  it('moves the occupied tactical frame once, bounds the effect and frees its geometry', () => {
    const { sim, fx, rig, wakes, corridor, step, lead } = setup(40);
    step(FTL_SPOOL_SECONDS);
    rig.setMode('tactical');
    rig.focus.copy(lead.prevPos).multiplyScalar(KM);
    rig.camera.position.copy(rig.focus).add(new THREE.Vector3(0,0,-300));
    rig.camera.lookAt(rig.focus);
    rig.camera.updateMatrixWorld();
    fx.update(sim, rig, 1, undefined, 1);
    step(FTL_TRANSIT_SECONDS / 2);
    fx.update(sim, rig, 1, undefined, 1);
    expect(rig.focus.distanceTo(new THREE.Vector3().copy(lead.pos).multiplyScalar(KM))).toBeLessThan(.001);
    expect(wakes.geometry.instanceCount).toBe(32);
    expect(corridor.visible).toBe(false);
    const position = rig.camera.position.clone();
    fx.update(sim, rig, 1, undefined, 1);
    expect(rig.camera.position).toEqual(position);
    let disposed = 0;
    for (const resource of [wakes.geometry, wakes.material, corridor.geometry, corridor.material])
      resource.addEventListener('dispose', () => disposed++);
    fx.dispose();
    expect(disposed).toBe(4);
  });
});
