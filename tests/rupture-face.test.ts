import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '@/core/rng';
import { collectLimbs } from '@/rendering/breakup';
import { destructionPlan, otherSide, type Cut } from '@/rendering/destruction';
import { createHullDamage, damageHull } from '@/rendering/hullDamage';
import { captureReaperRig, selectReaperRigDetail } from '@/rendering/reaperMotion';
import { buildRuptureFace, traceTears } from '@/rendering/ruptureFace';
import { instantiateShip } from '@/rendering/ships';
import { Wrecks, type WreckFx } from '@/rendering/wrecks';

const quiet: WreckFx = { ember() {}, fireball() {}, shard() {}, blast() {}, busy: () => 0 };
const cross: Cut = { normal: [0, 0, 1], offset: 0 };
const hit = (face: THREE.Mesh, x: number, y: number): boolean => {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 2), new THREE.Vector3(0, 0, -1));
  return ray.intersectObject(face).length > 0;
};

describe('opaque rupture faces', () => {
  it('seals individual sections of a transformed instanced hull without bridging their gaps or enclosing a glow', () => {
    const root = new THREE.Group();
    root.position.set(500, -201, 31);
    root.rotation.set(.1, .8, .2);
    const nacelles = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 2), new THREE.MeshStandardMaterial(), 2);
    nacelles.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-1, 0, 0));
    nacelles.setMatrixAt(1, new THREE.Matrix4().makeTranslation(1, 0, 0));
    const glow = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 3), new THREE.MeshBasicMaterial({ transparent: true }));
    const hidden = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4), new THREE.MeshStandardMaterial());
    hidden.visible = false;
    root.add(nacelles, glow, hidden);
    root.updateMatrixWorld(true);
    const reverse = otherSide(cross);
    const traced = traceTears(root, [cross, reverse], 2);
    expect(traced.get(cross)).toHaveLength(2);
    expect(traced.get(reverse)).toBe(traced.get(cross));
    const damage = createHullDamage(2);
    const face = buildRuptureFace(traced, [cross], 2, damage, false, new Rng(13))!.mesh;
    expect(face.material.transparent).toBe(false);
    expect(face.material.depthWrite).toBe(true);
    expect(face.material.uniforms.heat).toBe(damage.uniforms.uCutHeat);
    expect(face.material.uniforms.spent).toBe(damage.uniforms.uCrumble);
    expect(hit(face, -1, .1)).toBe(true);
    expect(hit(face, 1, -.1)).toBe(true);
    expect(hit(face, 0, .1)).toBe(false);
    expect(hit(face, 1.7, 0)).toBe(false);
  });

  it('stops an internal wall at a second tear and places sparks only on retained edges', () => {
    const root = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshStandardMaterial());
    root.updateMatrixWorld(true);
    const split: Cut = { normal: [1, 0, 0], offset: 0 };
    const cuts = [cross, split], traced = traceTears(root, cuts, 2);
    const result = buildRuptureFace(traced, cuts, 2, createHullDamage(2), false, new Rng(33))!;
    expect(hit(result.mesh, .5, .2)).toBe(true);
    expect(hit(result.mesh, -.5, .2)).toBe(false);
    expect(result.anchors.length).toBeGreaterThan(3);
    for (const at of result.anchors) {
      expect(at.x).toBeGreaterThanOrEqual(0);
      expect(at.z).toBeGreaterThanOrEqual(0);
      expect(Math.min(at.x, at.z)).toBe(0);
    }
  });

  it.each(['alliance_dreadnought', 'alliance_titan', 'reaper_capital', 'harbinger', 'reaper_destroyer', 'reaper_ascendant'])(
    'draws closed, cooling faces on both sides of a torn %s and disposes each exactly once', id => {
      const { group, lengthUnits } = instantiateShip(id);
      const reaper = id.startsWith('reaper') || id === 'harbinger';
      if (reaper) for (const limb of collectLimbs(group)) limb.removeFromParent();
      const bb = new THREE.Box3().setFromObject(group);
      const damage = createHullDamage(lengthUnits, reaper);
      damageHull(group, damage);
      const plan = destructionPlan(reaper ? 'reaper_capital' : 'cruiser', 'w',
        { cause: 'beam', at: [0, 0, -.085], dir: [-1, 0, 0] });
      const w = new Wrecks(quiet);
      const n = w.breakUp(group, damage, plan, lengthUnits,
        { min: bb.min.toArray(), max: bb.max.toArray() }, new THREE.Vector3(), reaper, id);
      expect(n).toBe(2);
      let freed = 0;
      const faces = w.group.children.map(o => {
        const face = o.getObjectByName(reaper ? 'ruptured-mantle' : 'ruptured-bulkhead') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
        expect(face).toBeDefined();
        expect(face.geometry.getAttribute('position').array.every(Number.isFinite)).toBe(true);
        expect(face.geometry.index!.count).toBeLessThan(3*5000);
        expect(face.material.uniforms.reaper.value).toBe(Number(reaper));
        expect(face.material.uniforms.heat.value).toBe(plan.edgeHeat);
        face.geometry.addEventListener('dispose', () => freed++);
        face.material.addEventListener('dispose', () => freed++);
        return face;
      });
      expect(faces[0].material).not.toBe(faces[1].material);
      w.update(.8);
      for (const face of faces) expect(face.material.uniforms.heat.value).toBeLessThan(plan.edgeHeat);
      w.clear();
      w.clear();
      expect(freed).toBe(4);
    });

  it('branches a blast fracture through one end, with different turning rates and lifetimes', () => {
    const [end, a, b] = destructionPlan('cruiser', 'fracture', { cause: 'blast' }).sections;
    expect(end.cuts).toHaveLength(1);
    expect(otherSide(end.cuts[0])).toEqual(a.cuts[0]);
    expect(b.cuts[0]).toEqual(a.cuts[0]);
    expect(otherSide(a.cuts[1])).toEqual(b.cuts[1]);
    expect(end.spin).not.toEqual(a.spin);
    expect(a.drift).not.toEqual(b.drift);
    expect(end.life).toBeGreaterThan(b.life);
  });

  it('keeps distant Reaper limb seams welded to the static model, with no loose sheets of light', () => {
    const { group } = instantiateShip('reaper_capital');
    selectReaperRigDetail(captureReaperRig(group, 'wreck'), false);
    expect(collectLimbs(group)).toHaveLength(0);
    expect(group.getObjectByName('reaper-static-arms')!.visible).toBe(true);
    expect(group.getObjectByName('reaper-static-seams')!.visible).toBe(true);
  });

  it('spins a detached limb about its own middle without orbiting the old pivot', () => {
    const arm = new THREE.Group();
    arm.position.set(4, 0, 0);
    const segment = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 4), new THREE.MeshStandardMaterial());
    segment.position.z = 2;
    arm.add(segment);
    const ghost = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ transparent: true }));
    arm.add(ghost);
    const wrecks = new Wrecks(quiet);
    wrecks.addPiece(arm, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, Math.PI, 0), 5, 4, true, 'arm');
    wrecks.update(1);
    expect(ghost.visible).toBe(false);
    const centre = segment.getWorldPosition(new THREE.Vector3());
    expect(centre.distanceTo(new THREE.Vector3(5, 0, 2))).toBeLessThan(1e-6);
    wrecks.clear();
  });
});
