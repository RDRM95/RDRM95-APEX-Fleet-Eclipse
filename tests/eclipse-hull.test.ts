import { afterEach, describe, expect, it } from 'vitest';
import {
  Mesh, ShaderLib, type Material,
  type WebGLProgramParametersWithUniforms, type WebGLRenderer,
} from 'three';
import { configureEclipse } from '@/rendering/eclipse';
import { applyEclipseHull } from '@/rendering/eclipseHull';
import { finishHull } from '@/rendering/finish';
import { createHullDamage, damageHull } from '@/rendering/hullDamage';
import { instantiateShip } from '@/rendering/ships';

function compile(material: Material, instancing = false) {
  const shader = { ...ShaderLib.standard, uniforms: {}, instancing } as WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, undefined as unknown as WebGLRenderer);
  return shader;
}

describe('Eclipse ship surfaces', () => {
  afterEach(() => configureEclipse(false));

  it.each([
    ['alliance_titan', 'hull'],
    ['alliance_dreadnought', 'hullDark'],
    ['cerberus_cruiser', 'accent'],
    ['sovereign', 'carapace'],
    ['reaper_destroyer', 'carapace'],
    ['axiom_ancient', 'carapace'],
  ])('%s retains the geometry, material type and damage path on %s', (id, part) => {
    const { group, lengthUnits } = instantiateShip(id);
    finishHull(group);
    const mesh = group.getObjectByName(part) as Mesh;
    const source = mesh.material as Material;
    const geometry = mesh.geometry;
    const damage = createHullDamage(lengthUnits);
    const wounded = damageHull(group, damage).get(source)!;
    for (const m of [source, wounded]) {
      configureEclipse(false);
      const baseline = compile(m);
      const key = m.customProgramCacheKey();
      const fleet = compile(m, true);
      configureEclipse(true);
      const hero = compile(m);
      expect(m.customProgramCacheKey()).not.toBe(key);
      expect(hero.fragmentShader).toContain('ecCavity');
      expect(hero.vertexShader).toContain('vCoatingScale = length(modelViewMatrix');
      expect(hero.fragmentShader.includes('vScute')).toBe(part === 'carapace');
      expect(hero.fragmentShader.includes('uniform vec3 uPlating')).toBe(part.startsWith('hull'));
      expect(m.transparent).toBe(false);
      if (m === wounded) expect(hero.uniforms.uWounds).toBe(damage.uniforms.uWounds);
      expect(compile(m, true)).toEqual(fleet);
      configureEclipse(false);
      expect(compile(m)).toEqual(baseline);
      expect(m.customProgramCacheKey()).toBe(key);
    }
    expect(mesh.geometry).toBe(geometry);
  });

  it('leaves unlit optics alone', () => {
    const shader = { ...ShaderLib.basic };
    applyEclipseHull(shader, 'casting');
    expect(shader).toEqual(ShaderLib.basic);
  });
});
