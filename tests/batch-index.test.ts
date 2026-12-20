import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { indexBatch } from '@/rendering/batchIndex';
import { fleetSurface } from '@/rendering/fleetScale';
import { InstancedFleet } from '@/rendering/instancedFleet';
import type { ShipState } from '@/simulation/types';

function repeated() {
  const geometry = new THREE.BufferGeometry();
  const position: number[] = [], normal: number[] = [], uv: number[] = [], color: number[] = [];
  for (let i = 0; i < 128; i++) {
    position.push(i % 5 ? 0 : 0.002, 0, 0, 1, 0, 0, 0, 1, 0);
    normal.push(0, 0, i % 2 ? 1 : -1, 0, 0, 1, 0, 0, 1);
    uv.push(0, 0, i % 2 ? -0 : +0, 1, 1, 0);
    color.push(i % 3 ? 0.4 : 0.7, 0.8, 0.5, 0, 1, 0, 1, 0, 0);
  }
  for (const [key, values] of Object.entries({ position, normal, uv, color })) {
    geometry.setAttribute(key, new THREE.Float32BufferAttribute(values, key === 'uv' ? 2 : 3));
  }
  return geometry;
}

describe('exact indexing of static fleet batches', () => {
  it('retains the word at every original corner, including seams, signed zero and NaN payloads', () => {
    const geometry = repeated();
    const labels = new Uint32Array(geometry.attributes.position.count);
    labels[0] = 0x7fc00001;
    labels[90] = 0x7fc00002;
    geometry.setAttribute('tag', new THREE.BufferAttribute(new Float32Array(labels.buffer), 1));
    const original = { ...geometry.attributes };
    expect(indexBatch(geometry)).toBe(true);
    expect(geometry.index!.array).toBeInstanceOf(Uint16Array);
    expect(geometry.index!.count).toBe(original.position.count);
    for (const [name, source] of Object.entries(original)) {
      const before = new Uint32Array(source.array.buffer);
      const after = new Uint32Array(geometry.attributes[name].array.buffer);
      const expanded = new Uint32Array(before.length);
      for (let i = 0; i < geometry.index!.count; i++) {
        const offset = geometry.index!.getX(i) * source.itemSize;
        expanded.set(after.subarray(offset, offset + source.itemSize), i * source.itemSize);
      }
      expect(expanded, name).toEqual(before);
    }
  });

  it('keeps original corner weights in the distant surface', () => {
    const geometry = repeated();
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true }), 1);
    const before = fleetSurface([mesh], 1)!;
    expect(indexBatch(geometry)).toBe(true);
    const after = fleetSurface([mesh], 1)!;
    for (const key of ['position', 'normal', 'color']) {
      expect(after.attributes[key].array).toEqual(before.attributes[key].array);
    }
    expect(after.index!.array).toEqual(before.index!.array);
  });

  it('skips existing indices, morphs, dynamic or unsupported storage and batches without savings', () => {
    const indexed = repeated(), morph = repeated(), mixed = repeated(), dynamic = repeated(), distinct = repeated();
    indexed.setIndex([2, 1, 0]);
    morph.morphAttributes.position = [morph.attributes.position.clone()];
    mixed.setAttribute('alpha', new THREE.Uint8BufferAttribute(new Uint8Array(mixed.attributes.position.count), 1, true));
    (dynamic.getAttribute('position') as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < distinct.attributes.position.count; i++) distinct.attributes.position.setX(i, i);
    for (const geometry of [indexed, morph, mixed, dynamic, distinct]) {
      const source = geometry.attributes.position, indices = geometry.index;
      expect(indexBatch(geometry)).toBe(false);
      expect(geometry.attributes.position).toBe(source);
      expect(geometry.index).toBe(indices);
    }
  });

  it('uses wide indices when the narrow restart index would be required', () => {
    const geometry = new THREE.BufferGeometry(), values = new Float32Array(65538 * 6);
    for (let i = 0; i < values.length; i += 3) values[i] = (i / 3) % 65538;
    geometry.setAttribute('position', new THREE.BufferAttribute(values, 3));
    expect(indexBatch(geometry)).toBe(true);
    expect(geometry.index!.array).toBeInstanceOf(Uint32Array);
    expect(geometry.index!.getX(65537)).toBe(65537);
    expect(geometry.index!.getX(65538)).toBe(0);
  });

  it('retains compacted hull and distant buffers while growing matrices', () => {
    const fleet = new InstancedFleet();
    const heading = { x: 0, y: 0, z: 1 }, pos = { x: 3, y: 0, z: 0 };
    const ship = { classId: 'geth_cruiser', role: 'cruiser', faction: 'geth', alive: true, escaped: false,
      pos, prevPos: pos, heading, prevHeading: heading } as ShipState;
    fleet.begin([ship]);
    fleet.add(ship, 0, 'full', true);
    fleet.end();
    const meshes = fleet.group.children as THREE.InstancedMesh[];
    const source = meshes.map(m => m.geometry);
    expect(source.some(g => g.index && g.index.count > g.attributes.position.count)).toBe(true);
    const larger = Array<ShipState>(70).fill(ship);
    fleet.begin(larger);
    larger.forEach((s, i) => fleet.add(s, 1, 'full', i === 0));
    fleet.end();
    expect(meshes).toHaveLength(source.length);
    meshes.forEach((m, i) => {
      expect(m.geometry).toBe(source[i]);
      expect(m.instanceMatrix.count).toBeGreaterThanOrEqual(larger.length);
      expect(m.count).toBe(m.name.startsWith('fleet-range-') ? 1 : 69);
      const matrix = new THREE.Matrix4();
      m.getMatrixAt(m.count - 1, matrix);
      expect(matrix.elements[12]).toBe(30);
    });
    fleet.dispose();
  });
});
