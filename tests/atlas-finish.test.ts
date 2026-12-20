import { describe, expect, it } from 'vitest';
import {
  Mesh, MeshStandardMaterial, ShaderLib, type WebGLProgramParametersWithUniforms, type WebGLRenderer,
} from 'three';
import { instantiateShip } from '@/rendering/ships';
import { finishHull } from '@/rendering/finish';
import { createHullDamage, damageHull } from '@/rendering/hullDamage';

function compile(material: MeshStandardMaterial, instancing: boolean) {
  const shader = { ...ShaderLib.standard, uniforms: {}, instancing } as WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, undefined as unknown as WebGLRenderer);
  return shader;
}

describe('Atlas Reaper surface program variants', () => {
  it.each([false, true])('keeps the stages in sync on close and massed hulls (damage enabled: %s)', damaged => {
    const ship = instantiateShip('reaper_capital');
    finishHull(ship.group);
    if (damaged) damageHull(ship.group, createHullDamage(ship.lengthUnits));
    const material = (name: string) => (ship.group.getObjectByName(name) as Mesh).material as MeshStandardMaterial;
    const shell = material('carapace');
    const seam = material('seams');
    expect(shell.customProgramCacheKey()).not.toBe(seam.customProgramCacheKey());
    const hero = compile(shell, false);
    expect(hero.vertexShader).toContain('vScute = uv');
    expect(hero.fragmentShader).toContain('varying vec2 vScute');
    expect(hero.fragmentShader.includes('uWounds')).toBe(damaged);
    const fleet = compile(shell, true);
    expect(fleet.vertexShader).not.toContain('vScute');
    expect(fleet.fragmentShader).not.toContain('vScute');
    expect(compile(seam, false).fragmentShader).toContain('float strip =');
    expect(compile(seam, true).fragmentShader).not.toContain('float strip =');
  });

  it.each(['axiom_ancient', 'axiom_warden'])('%s keeps its enamel after cloning and damage', id => {
    // Warm the shared donor materials first. Their finish survives a Three material clone.
    const donor = instantiateShip(id === 'axiom_warden' ? 'reaper_destroyer' : 'reaper_capital');
    finishHull(donor.group);
    const ship = instantiateShip(id);
    finishHull(ship.group);
    const source = (donor.group.getObjectByName('carapace') as Mesh).material as MeshStandardMaterial;
    const check = () => {
      const shell = (ship.group.getObjectByName('carapace') as Mesh).material as MeshStandardMaterial;
      const shader = compile(shell, false);
      expect(shell.userData.atlasSurface).toBe('enamel');
      expect(shell.customProgramCacheKey()).not.toBe(source.customProgramCacheKey());
      expect(shader.fragmentShader).toContain('vScute');
      expect(shader.fragmentShader).not.toContain('vec3(0.42, 0.48, 0.56)');
      expect(compile(shell, true).fragmentShader).not.toContain('vScute');
    };
    check();
    damageHull(ship.group, createHullDamage(ship.lengthUnits));
    check();
    expect(source.userData.atlasSurface).toBe('carapace');
  });
});
