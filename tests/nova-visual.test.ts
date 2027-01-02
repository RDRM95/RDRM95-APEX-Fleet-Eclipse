import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { NovaBurst } from '@/rendering/novaBurst';

it('anchors NOVA to the event and lets the combat clock freeze, dim and retire the field', () => {
  const fx = new NovaBurst(true);
  const { geometry, material } = fx.mesh;
  const at = new THREE.Vector3(-80, 2, 195);
  expect(fx.mesh.visible).toBe(false);
  fx.burst(at, 48);
  at.set(1, 2, 3);
  expect([...geometry.getAttribute('field').array.slice(0, 4)]).toEqual([-80, 2, 195, 48]);
  fx.update(.5, 1);
  const age = geometry.getAttribute('age');
  expect(age.getX(0)).toBe(.5);
  expect(material.uniforms.brightness.value).toBe(1);
  fx.update(0, .3);
  expect(age.getX(0)).toBe(.5);
  expect(material.uniforms.brightness.value).toBeLessThanOrEqual(.3);
  fx.update(3, .3);
  expect(fx.mesh.visible).toBe(false);
  expect(geometry.instanceCount).toBe(0);
  fx.dispose();
});

it('batches overlapping pulses, reuses bounded storage and disposes both GPU resources', () => {
  const fx = new NovaBurst();
  const scene = new THREE.Scene();
  scene.add(fx.mesh);
  const { geometry, material } = fx.mesh;
  const releaseGeometry = vi.spyOn(geometry, 'dispose');
  const releaseMaterial = vi.spyOn(material, 'dispose');
  const fields = geometry.getAttribute('field');
  expect(geometry.index!.count / 3).toBeLessThan(1000);
  expect(material.forceSinglePass).toBe(true);
  for (let i = 0; i < 10; i++) {
    fx.burst(new THREE.Vector3(i, 0, 0), 48);
    fx.update(.25, 1);
  }
  expect(geometry.instanceCount).toBe(4);
  expect(fields.getX(0)).toBe(6);
  expect(fields.getX(3)).toBe(9);
  fx.update(2.35, 1);
  expect(geometry.instanceCount).toBe(3);
  expect(fields.getX(0)).toBe(7);
  fx.update(1, 1);
  fx.burst(new THREE.Vector3(-1, 0, 0), 48);
  expect(geometry.instanceCount).toBe(1);
  expect(fields.getX(0)).toBe(-1);
  expect(geometry.getAttribute('age').getX(0)).toBe(0);
  expect(fx.mesh.visible).toBe(true);
  fx.dispose();
  expect(releaseGeometry).toHaveBeenCalledOnce();
  expect(releaseMaterial).toHaveBeenCalledOnce();
  expect(scene.children).toHaveLength(0);
});
