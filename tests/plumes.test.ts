import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { boltGeometry } from '@/rendering/effects';
import { PLUME, buildPlume, plumeGeometry, plumeLight, plumeMaterial, plumeReach } from '@/rendering/plumes';

/**
 * Owner, 7 Dec 2026 ("yeah do it", of the plan's "better drive plumes and weapon effects").
 *
 * A drive was a lit disc and a round glow, the same at full thrust as standing still. Each drive now throws a
 * plume astern that is drawn out and brightened by thrust. A round in flight was a square stick; it is a bolt.
 */
describe('drive plumes', () => {
  const nodes = [new THREE.Vector3(1, 0.2, -5), new THREE.Vector3(-1, 0.2, -5), new THREE.Vector3(0, -0.5, -5.2)];

  it('one mesh for all of a ship’s drives: a cone astern of each, tapering to nothing', () => {
    const g = plumeGeometry(nodes, [2, 2, 1]);
    const p = g.getAttribute('position'), base = g.getAttribute('aBase'), along = g.getAttribute('aAlong');
    expect(p.count).toBe(3 * 5 * 8);
    expect(g.index!.count).toBe(3 * 4 * 8 * 6);
    for (let i = 0; i < p.count; i++) {
      const n = Math.floor(i / 40), size = [2, 2, 1][n], t = along.getX(i), across = Math.hypot(p.getX(i), p.getY(i));
      // Each vertex knows its drive, lies astern of it (never ahead), and is nearer the plume's axis the further along it is.
      expect([base.getX(i), base.getY(i), base.getZ(i)]).toEqual([nodes[n].x, nodes[n].y, nodes[n].z].map((v) => Math.fround(v)));
      expect(p.getZ(i)).toBeCloseTo(-t * size * PLUME.length, 5);
      expect(across).toBeCloseTo((1 - t) ** 1.4 * size * PLUME.radius, 5);
      for (const v of [p.getX(i), p.getY(i), p.getZ(i)]) expect(Number.isFinite(v)).toBe(true);
    }
    // At its end a plume is a point.
    expect(Math.hypot(p.getX(39), p.getY(39))).toBeCloseTo(0, 9);
  });

  it('is drawn out and brightened by thrust: a stub at idle, all of it at full, nearly nothing coasting', () => {
    expect(plumeReach(0)).toBeCloseTo(PLUME.idle, 9);
    expect(plumeReach(1)).toBe(1);
    expect(plumeReach(0.5)).toBeGreaterThan(plumeReach(0.2));
    expect(plumeLight(0)).toBeLessThan(0.1);
    expect(plumeLight(1)).toBe(1);
    expect(plumeLight(0.25)).toBeGreaterThan(0.5);
    // Out of range, held.
    expect(plumeReach(7)).toBe(1); expect(plumeReach(-3)).toBeCloseTo(PLUME.idle, 9);
    expect(plumeLight(7)).toBe(1); expect(plumeLight(Number.NEGATIVE_INFINITY)).toBeCloseTo(0.08, 9);
  });

  it('every ship of one colour shares one material: each mesh hands it its own thrust as it is drawn', () => {
    const material = plumeMaterial(0x5fb8ff, true), clock = { seconds: 12 };
    const a = buildPlume(nodes, [2, 2, 1], material, clock), b = buildPlume(nodes.slice(0, 1), [1], material, clock);
    expect(a.material).toBe(b.material);
    expect(a.frustumCulled).toBe(false);
    a.userData.thrust = 1; b.userData.thrust = 0; b.userData.fade = 0.5;
    const draw = (m: THREE.Mesh): void => (m.onBeforeRender as unknown as () => void)();
    draw(a);
    expect(material.uniforms.uReach.value).toBe(1);
    expect(material.uniforms.uLight.value).toBe(1);
    expect(material.uniforms.uTime.value).toBe(12);
    draw(b);
    expect(material.uniforms.uReach.value).toBeCloseTo(PLUME.idle, 9);
    expect(material.uniforms.uLight.value).toBeCloseTo(0.04, 9);
    // It adds its light and writes no depth: it is light, not a thing.
    expect(material.blending).toBe(THREE.AdditiveBlending);
    expect(material.depthWrite).toBe(false);
  });
});

describe('a round in flight', () => {
  it('is a bolt: one unit long, a tenth across, pointed ahead, its widest part near its point, its tail drawn to nothing', () => {
    const g = boltGeometry(), p = g.getAttribute('position');
    const box = new THREE.Box3().setFromBufferAttribute(p as THREE.BufferAttribute);
    expect(box.min.z).toBe(-0.5); expect(box.max.z).toBe(0.5);
    expect(box.max.x - box.min.x).toBeCloseTo(0.1, 6);
    expect(box.max.y - box.min.y).toBeCloseTo(0.1, 6);
    let widestAt = 0, widest = 0;
    for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getY(i)); if (r > widest) { widest = r; widestAt = p.getZ(i); } }
    expect(widestAt).toBeGreaterThan(0.2);
    expect(g.index!.count).toBe(24);
    // Closed, faces outward: its volume is positive.
    let volume = 0;
    const v = (i: number) => new THREE.Vector3().fromBufferAttribute(p as THREE.BufferAttribute, i);
    for (let i = 0; i < g.index!.count; i += 3) volume += v(g.index!.getX(i)).dot(v(g.index!.getX(i + 1)).cross(v(g.index!.getX(i + 2)))) / 6;
    expect(volume).toBeGreaterThan(0);
  });
});
