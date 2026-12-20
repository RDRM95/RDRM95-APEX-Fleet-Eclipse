import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { breachSize, BreachEffects } from '@/rendering/breach';
import { detonationTier, PENETRATION_DELAY } from '@/rendering/nuclear';

const camera = new THREE.PerspectiveCamera();
camera.position.z = 50;
const vessel = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 1, y: 0, z: 0 }, lengthKm: 2 };
const entry = new THREE.Vector3(0,0,2), contact = new THREE.Vector3(0,0,3);
const hit = {
  t: 1, type: 'projectile_impact', shipId: 'organic', targetId: 'capital', weaponId: 'apex_hyper_ma',
  pos: vessel.pos, damageType: 'kinetic', damage: 3200, payloadDamage: 1120, barrierDamage: 2080, hullDamage: 0,
} as const;
const internal = {
  t: 1, type: 'hades_detonation', shipId: 'organic', targetId: 'capital', weaponId: hit.weaponId,
  internalDamage: 970, payloadDamage: hit.payloadDamage, pos: vessel.pos,
} as const;

describe('heavy impact response', () => {
  it('reads shield failure from the event, and keeps stopped HADES rounds outside', () => {
    const fx = new BreachEffects();
    const g = fx.mesh.geometry;
    fx.impact(hit, entry, contact, undefined, vessel);
    fx.update(.08, camera);
    expect(g.instanceCount).toBe(1);
    expect(g.getAttribute('contact').getZ(0)).toBe(3);
    expect(g.getAttribute('style').getX(0)).toBe(0);
    fx.update(.55, camera);
    expect(fx.mesh.visible).toBe(false);
    fx.impact({ ...hit, barriersCollapsed: true }, entry, contact, undefined, vessel);
    fx.update(.05, camera);
    expect(g.instanceCount).toBe(1);
    expect(g.getAttribute('style').getX(0)).toBe(1);
    fx.dispose();
  });

  it('keeps torn fields and the delayed HADES vent distinct without adding a second plate impact', () => {
    const fx = new BreachEffects();
    const g = fx.mesh.geometry;
    fx.impact({ ...hit, hullDamage: 1510, internalDamage: 970, barriersCollapsed: true }, entry, contact, undefined, vessel);
    fx.internal(internal, entry, new THREE.Vector3(), vessel);
    fx.update(PENETRATION_DELAY[detonationTier(internal.payloadDamage)]-.001, camera);
    expect(g.instanceCount).toBe(1);
    fx.update(.002, camera);
    expect(g.instanceCount).toBe(2);
    expect(g.getAttribute('style').getX(1)).toBe(3);
    expect(g.getAttribute('contact').getZ(1)).toBe(2);
    expect(g.getAttribute('contact').getX(1)).toBeGreaterThan(0);
    fx.update(2, camera);
    expect(g.instanceCount).toBe(0);
    fx.dispose();
  });

  it('attaches a direct hull hit to the moving and rolling model in render units', () => {
    const fx = new BreachEffects();
    const frame = new THREE.Group();
    frame.scale.setScalar(10);
    fx.impact({ ...hit, barrierDamage: 0, hullDamage: 1000 }, entry, undefined, undefined, vessel, frame);
    frame.rotation.y = Math.PI / 2;
    frame.position.x = 12;
    fx.update(.1, camera);
    const g = fx.mesh.geometry;
    expect(g.instanceCount).toBe(1);
    expect(g.getAttribute('contact').getX(0)).toBeCloseTo(14);
    expect(g.getAttribute('normalAge').getX(0)).toBeCloseTo(1);
    expect(g.getAttribute('style').getX(0)).toBe(2);
    expect(entry.toArray()).toEqual([0,0,2]);
    fx.dispose();
  });

  it('keeps generic, glancing and dedicated rift effects out of the single bounded batch', () => {
    const fx = new BreachEffects();
    for (const event of [{ ...hit, damage: 70 }, { ...hit, glancing: true }, { ...hit, weaponId: 'klendagon_rift' }]) {
      fx.impact(event, entry, contact, undefined, vessel);
    }
    fx.update(.01, camera);
    expect(fx.mesh.visible).toBe(false);
    for (let i=0; i<500; i++) fx.impact(hit, entry, contact, undefined, vessel);
    fx.update(.1, camera, true);
    expect(fx.mesh.geometry.instanceCount).toBe(40);
    expect(fx.mesh.material.uniforms.flashScale.value).toBeLessThan(.4);
    expect(fx.mesh.material.forceSinglePass).toBe(true);
    expect(fx.mesh.material.depthWrite).toBe(false);
    expect(breachSize(145000,20)).toBeGreaterThan(breachSize(3500,20)*2);
    expect(breachSize(145000,1)).toBeLessThan(1);
    fx.clear();
    expect(fx.mesh.visible).toBe(false);
    fx.dispose();
  });
});
