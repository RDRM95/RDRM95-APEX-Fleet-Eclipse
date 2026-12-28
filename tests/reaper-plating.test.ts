import * as T from 'three';
import { describe, expect, it } from 'vitest';
import {
  addWound, copyHullDamage, coolWounds, createHullDamage, MAX_WOUNDS,
  patchHullMaterial, woundCount,
} from '@/rendering/hullDamage';

const front = new T.Vector3(0,0,1), back = new T.Vector3(0,0,-1);
const point = (x:number, z=.1) => new T.Vector3(x,0,z);

describe('Reaper armour under concentrated fire', () => {
  it('keeps nearby hits separate and limits the growth of a single scar', () => {
    const d = createHullDamage(10,true);
    for (let i=0;i<40;i++) addWound(d,point(0),1.3,1,back,2,front);
    expect(woundCount(d)).toBe(1);
    expect(d.uniforms.uWounds.value[0].w).toBeCloseTo(.68);
    expect(addWound(d,point(.85),1.3,1,back,2,front)).toBe(1);
    expect(addWound(d,point(.85,-.1),1.3,1,front,2,back)).toBe(2);
    const other = createHullDamage(10);
    addWound(other,point(0),1.3);
    expect(other.uniforms.uWounds.value[0].w).toBe(1.3);
  });

  it('preserves both faces and the original puncture when the rim takes another burst', () => {
    const d = createHullDamage(10,true);
    const entry = addWound(d,point(0),1.17,1,back,2,front,-1);
    const exit = addWound(d,point(0,-.1),1.31,1,back,1,back,1,entry);
    const original = d.uniforms.uWoundWay.value[entry].clone();
    expect(d.uniforms.uWounds.value[exit].w).toBeGreaterThan(d.uniforms.uWounds.value[entry].w);
    const slant = new T.Vector3(.15,0,1).normalize();
    expect(addWound(d,point(.11),1.17,1,slant,2,slant,-1)).toBe(entry);
    expect(addWound(d,point(.08),.6,1,slant,1,slant)).toBe(entry);
    for(let i=1;i<=MAX_WOUNDS;i++) addWound(d,point(i-4.5),.81);
    expect(woundCount(d)).toBe(MAX_WOUNDS);
    coolWounds(d,10);
    const wreck = createHullDamage(10);
    copyHullDamage(d,wreck);
    const u = wreck.uniforms;
    expect(u.uWoundFace.value[entry].toArray()).toEqual([0,0,1,-1]);
    expect(u.uWoundFace.value[exit].toArray()).toEqual([0,0,-1,1]);
    expect(u.uWounds.value[entry].w).toBeLessThan(u.uWounds.value[exit].w);
    expect(u.uWoundWay.value[entry].equals(original)).toBe(true);
    expect(u.uWounds.value[entry].x).toBe(0);
    expect(u.uWounds.value[exit].z).toBe(-.1);
    expect(u.uWoundHeat.value[entry]).toBeLessThan(.01);
  });

  it('gives a narrow penetration priority over larger surface dents in a full pool', () => {
    const d = createHullDamage(10,true);
    for (let i=0;i<MAX_WOUNDS;i++) addWound(d,point(i-4),1.2);
    const entry = addWound(d,point(4),.28,1,back,1,front,-1);
    const exit = addWound(d,point(4,-.1),.32,1,back,.1,back,1,entry);
    expect(woundCount(d)).toBe(MAX_WOUNDS);
    expect(d.uniforms.uWoundFace.value[entry].w).toBe(-1);
    expect(d.uniforms.uWoundFace.value[exit].w).toBe(1);
  });

  it('keeps the same vertex positions, opaque coverage and program across both hull families', () => {
    const materials = [true,false].map(organic =>
      patchHullMaterial(new T.MeshStandardMaterial(),createHullDamage(20,organic)));
    expect(materials[0].customProgramCacheKey()).toBe(materials[1].customProgramCacheKey());
    for (const m of materials) {
      const shader = {...T.ShaderLib.standard,uniforms:{}} as T.WebGLProgramParametersWithUniforms;
      m.onBeforeCompile(shader,{} as T.WebGLRenderer);
      expect(shader.vertexShader).not.toMatch(/transformed\s*[-+*/]?=/);
      expect(shader.fragmentShader.match(/\bdiscard\s*;/g)).toHaveLength(1);
      expect(m.depthWrite).toBe(true);
      m.dispose();
    }
  });
});
