import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { describe, expect, it } from 'vitest';
import { Rng } from '@/core/rng';
import { createHullDamage, damageHull } from '@/rendering/hullDamage';
import { buildRuptureFace, traceTears } from '@/rendering/ruptureFace';
import { finishHull } from '@/rendering/finish';
import { instantiateShip } from '@/rendering/ships';

const cross = { normal: [0,0,1] as [number,number,number], offset: 0 };
const cut = (pieces: T.BufferGeometry[]) => {
  const shell = new T.Mesh(mergeGeometries(pieces), new T.MeshStandardMaterial());
  shell.updateMatrixWorld(true);
  const traced = traceTears(shell, [cross], 4);
  const cap = buildRuptureFace(traced,[cross],4,createHullDamage(4),false,new Rng(71));
  return (x: number,y: number) => cap && new T.Raycaster(new T.Vector3(x,y,4),new T.Vector3(0,0,-1)).intersectObject(cap.mesh).length > 0;
};

describe('surviving decks and welded appendages', () => {
  const spar = () => new T.PlaneGeometry(1,2).rotateX(Math.PI / 2).translate(1.5,1,0);
  const body = () => new T.BoxGeometry(2,2,2);

  it.each([true,false])('a welded sheet cannot unseal the body (sheet first = %s)', first => {
    const covered = cut(first ? [spar(),body()] : [body(),spar()]);
    expect(covered(0,.2)).toBe(true);
    expect(covered(.84,.7)).toBe(true);
    expect(covered(1.65,.75)).toBe(false);
  });

  it('keeps adjacent sealed cells intact when their shared wall has a single outline', () => {
    const covered = cut([body(),body().translate(2,0,0)]);
    expect(covered(.14,-.1)).toBe(true);
    expect(covered(2.12,.4)).toBe(true);
  });

  it('keeps opaque depth for a damaged fitting without mutating the shared donor', () => {
    const donor = new T.MeshStandardMaterial({ depthWrite: false });
    const mesh = new T.Mesh(new T.BoxGeometry(), donor);
    const root = new T.Group().add(mesh);
    damageHull(root, createHullDamage(3));
    expect(mesh.material).not.toBe(donor);
    expect(mesh.material.depthWrite).toBe(true);
    expect(donor.depthWrite).toBe(false);
  });

  it.each(['alliance_titan','reaper_capital'])('all wound layers share the plated depth on %s', id => {
    const {group,lengthUnits} = instantiateShip(id);
    finishHull(group);
    const damage = createHullDamage(lengthUnits, id === 'reaper_capital');
    const before = group.children.length;
    const copies = damageHull(group,damage);
    expect(copies.size).toBeGreaterThan(0);
    expect(group.children.length).toBe(before);
    for (const material of copies.values()) {
      const shader = { ...T.ShaderLib.standard, uniforms:{} } as T.WebGLProgramParametersWithUniforms;
      material.onBeforeCompile(shader, {} as T.WebGLRenderer);
      expect(material.transparent).toBe(false);
      expect(material.depthWrite).toBe(true);
      expect(shader.fragmentShader.match(/\bdiscard\s*;/g)).toHaveLength(1);
      expect(shader.fragmentShader).not.toContain('gl_FragDepth');
      expect(shader.uniforms.uWoundFace).toBe(damage.uniforms.uWoundFace);
      expect(shader.vertexShader).toContain('varying vec3 vHullView;');
      expect(shader.fragmentShader).toContain('varying vec3 vHullView;');
      expect(shader.fragmentShader.indexOf('vec3 hdBed')).toBeGreaterThan(shader.fragmentShader.indexOf('#include <normal_fragment_begin>'));
    }
  });
});
