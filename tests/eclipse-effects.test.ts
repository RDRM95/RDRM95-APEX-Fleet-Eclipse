import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { fieldReach, HullBarriers } from '@/rendering/barriers';
import { SparkBatch } from '@/rendering/effectBatches';
import { configureEclipse } from '@/rendering/eclipse';
import { MoltenStreams } from '@/rendering/moltenStream';
import { plumeMaterial } from '@/rendering/plumes';

afterEach(() => configureEclipse(false));

describe('Eclipse battle effects', () => {
  it('keeps two lights attached to the largest apparent contacts, including through a turn', () => {
    const barriers = new HullBarriers(true), scene = new THREE.Scene(), eye = new THREE.Vector3();
    const lights = barriers.illumination.children as THREE.PointLight[];
    expect(lights).toHaveLength(2);
    const hits = [200, 10, 60].map(z => {
      const ship = new THREE.Group();
      ship.position.z = z;
      scene.add(ship);
      const contact = barriers.hit(String(z), 'alliance_frigate', ship, new THREE.Vector3(1, 0, z), 500)!;
      return { ship, contact };
    });
    barriers.update(.04, eye);
    expect(barriers.activeCount).toBe(3);
    expect(lights[0].position).toEqual(hits[1].contact);
    expect(lights[1].position).toEqual(hits[2].contact);
    const patch = barriers.group.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    expect(lights[0].distance).toBeCloseTo(fieldReach(500, false) * patch.material.uniforms.extent.value, 6);
    const intensity = lights[0].intensity;
    expect(intensity).toBeGreaterThan(0);
    const { ship, contact } = hits[1];
    const surface = ship.worldToLocal(contact.clone());
    ship.position.x += 2;
    ship.rotation.y += .42;
    barriers.update(0, eye, .3);
    expect(lights[0].position.distanceTo(ship.localToWorld(surface))).toBeLessThan(1e-5);
    expect(lights[0].intensity).toBeCloseTo(intensity * .3, 6);
    barriers.exposed('10');
    barriers.update(0, eye);
    expect(lights[0].position).toEqual(hits[2].contact);
    barriers.update(.38, eye);
    expect(barriers.activeCount).toBe(0);
    expect(lights.every(light => light.intensity === 0)).toBe(true);
    expect(lights).toHaveLength(2);
    barriers.dispose();
  });

  it('limits the spark trail to the distance already travelled and anchors fire noise at birth', () => {
    const batch = new SparkBatch(new THREE.Texture(), true, 4, true);
    const velocity = new THREE.Vector3(20, 5, 0);
    batch.push(5, 0, 0, 1, 1, 1, 1, .9, velocity, .012);
    batch.push(6, 1.5, 0, 1, 1, 1, 1, .9, velocity, .3, 1, true);
    batch.push(8, 2, 0, 1, 1, 1, 1, .9, velocity, .4, 1, true);
    batch.commit();
    const motion = batch.mesh.geometry.getAttribute('motion');
    expect(motion.getX(0)).toBeCloseTo(.24);
    expect(motion.getY(0)).toBeCloseTo(.06);
    expect(motion.getW(0)).toBe(1);
    expect(motion.getW(1)).toBeCloseTo(-1.3);
    expect(motion.getW(2)).toBeCloseTo(-1.4);
    expect(motion.getX(1)).toBeCloseTo(motion.getX(2));
    expect(motion.getY(1)).toBeCloseTo(motion.getY(2));
    batch.begin();
    batch.push(0, 0, 0, 1, 1, 1, 1, 1);
    batch.commit();
    expect(motion.getW(0)).toBe(0);
    expect(batch.mesh.geometry.instanceCount).toBe(1);
    batch.dispose();
  });

  it.each([true, false])('selects the requested shader tier and preserves detached-tail geometry (Eclipse %s)', enabled => {
    configureEclipse(enabled);
    const barriers = new HullBarriers();
    const batch = new SparkBatch(new THREE.Texture());
    const stream = new MoltenStreams();
    const plume = plumeMaterial(0xabcdef, true);
    expect(barriers.illumination.children).toHaveLength(enabled ? 2 : 0);
    expect(batch.mesh.geometry.hasAttribute('motion')).toBe(enabled);
    expect('ECLIPSE_DRIVE' in plume.defines).toBe(enabled);
    expect('ECLIPSE_STREAM' in stream.mesh.material.defines).toBe(enabled);
    stream.begin(1, .7, true);
    stream.add(new THREE.Vector3(15, 3, 1), new THREE.Vector3(40, 3, 1), .45, true, false);
    stream.end();
    const geometry = stream.mesh.geometry;
    expect(geometry.getAttribute('originRadius').getX(0)).toBe(15);
    expect(geometry.getAttribute('tipFlags').getX(0)).toBe(40);
    expect(geometry.getAttribute('tipFlags').getW(0)).toBe(0);
    expect(stream.mesh.material.uniforms.strength.value).toBeLessThan(.5);
    barriers.dispose();
    batch.dispose();
    stream.dispose();
    plume.dispose();
  });
});
