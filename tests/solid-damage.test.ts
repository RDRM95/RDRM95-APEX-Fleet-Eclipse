import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { FragmentBatch } from '@/rendering/effectBatches';
import { addWound, copyHullDamage, createHullDamage, MAX_WOUNDS, patchHullMaterial } from '@/rendering/hullDamage';
import { spallMaterial, tornFragments } from '@/rendering/spall';

describe('solid armour and torn plating', () => {
  it.each([true, false])('never changes coverage in an intact section, organic = %s', organic => {
    const live = createHullDamage(20, organic);
    for (let i = 0; i < MAX_WOUNDS + 4; i++) addWound(live, new T.Vector3(0, 0, 1.4 * i - 8), 3, 1);
    const copy = createHullDamage(20);
    copyHullDamage(live, copy);
    const surface = patchHullMaterial(new T.MeshStandardMaterial(), copy);
    expect(surface.transparent).toBe(false);
    expect(surface.depthWrite).toBe(true);
    const shader = { ...T.ShaderLib.standard, uniforms: {} } as Parameters<typeof surface.onBeforeCompile>[0];
    surface.onBeforeCompile(shader, {} as T.WebGLRenderer);
    expect(shader.uniforms.uOrganic.value).toBe(Number(organic));
    expect(shader.uniforms.uCutA.value.lengthSq()).toBe(0);
    expect(shader.uniforms.uCutB.value.lengthSq()).toBe(0);
    // Only a real separation plane may remove fragments. A dormant plane
    // returns before the sign test even for overlapping maximum-heat scars.
    expect(shader.fragmentShader.match(/\bdiscard\s*;/g)).toHaveLength(1);
    expect(shader.fragmentShader).toMatch(/float hdCut\([^}]+return 0\.0;[^}]+if \(side < 0\.0\) discard;/);
    expect(shader.fragmentShader).not.toMatch(/diffuseColor\.a\s*[*+/-]?=/);
    surface.dispose();
  });

  it('every fragment is a closed oriented volume with its own outline', () => {
    const lengths = new Set<number>();
    for (const g of tornFragments()) {
      const p = g.getAttribute('position');
      const id = (n: number) => [p.getX(n), p.getY(n), p.getZ(n)].join(',');
      const edges = new Set<string>();
      for (let k = 0; k < p.count; k += 3) {
        for (let j = 0; j < 3; j++) {
          const a = id(k + j), b = id(k + (j + 1) % 3);
          expect(a).not.toBe(b);
          if (!edges.delete(b + ':' + a)) {
            expect(edges.has(a + ':' + b)).toBe(false);
            edges.add(a + ':' + b);
          }
        }
      }
      expect(edges.size).toBe(0);
      g.computeBoundingBox();
      lengths.add(g.boundingBox!.getSize(new T.Vector3()).z);
      g.dispose();
    }
    expect(lengths.size).toBe(3);
  });

  it('retains the cooling colour of each piece when a burst grows the batch', () => {
    const pieces = tornFragments(), material = spallMaterial(), parent = new T.Group();
    const batch = new FragmentBatch(pieces[0], material, parent, 1);
    const output = new T.Color();
    batch.begin();
    for (let i = 0; i < 9; i++) batch.push(new T.Matrix4(), new T.Color(i / 8, .2, .15));
    batch.commit();
    expect(parent.children).toHaveLength(1);
    for (let i = 0; i < 9; i++) {
      batch.mesh.getColorAt(i, output);
      expect(output.r).toBeCloseTo(i / 8);
    }
    batch.dispose();
    material.dispose();
    pieces.forEach(p => p.dispose());
  });
});
