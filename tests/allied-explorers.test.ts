import { describe, expect, it } from 'vitest';
import { Box3, Mesh, Vector3 } from 'three';
import { EXPLORER_BUILDERS } from '@/rendering/ships/alliedExplorers';
import { DETAIL_MESH_NAMES } from '@/rendering/lod';

const drawings = [
  ['sf_odyssia', 760], ['sf_wayfarer', 435], ['sf_kestrel', 192],
  ['sos_dawn', 1830], ['sos_vigil', 720], ['sos_talon', 280],
] as const;

describe('original expedition fleet geometry', () => {
  it.each(drawings)('%s has five hull layers, a full reduced silhouette and aligned markers', (id, metres) => {
    const ship = EXPLORER_BUILDERS[id]();
    const bounds = new Box3().setFromObject(ship.group), length = metres / 100;
    expect(ship.lengthUnits).toBe(length);
    expect(bounds.getSize(new Vector3()).z).toBeCloseTo(length, 5);
    expect(bounds.getCenter(new Vector3()).length()).toBeLessThan(1e-5);
    expect(ship.engineNodes.length).toBe(ship.glowScales?.length);
    expect(ship.engineNodes.length).toBeGreaterThanOrEqual(3);
    for (const node of ship.engineNodes) expect(node.z).toBeLessThan(-0.25 * length);
    expect(ship.muzzle!.z).toBeGreaterThan(0.4 * length);
    for (const node of [...ship.engineNodes, ship.muzzle!]) expect(bounds.distanceToPoint(node)).toBeLessThan(0.005 * length);
    expect(ship.group.children.map(mesh => mesh.name)).toEqual(['hull', 'hullDark', 'accent', 'engine', 'windows']);
    let triangles = 0;
    const reduced = new Box3(), normal = new Vector3();
    for (const object of ship.group.children) {
      const mesh = object as Mesh;
      const { position, normal: normals } = mesh.geometry.attributes;
      let error = 0;
      for (let i = 0; i < normals.count; i++) {
        error = Math.max(error, Math.abs(normal.fromBufferAttribute(normals, i).lengthSq() - 1));
      }
      expect(error).toBeLessThan(1e-5);
      triangles += position.count / 3;
      if (!DETAIL_MESH_NAMES.has(mesh.name)) reduced.expandByObject(mesh);
    }
    expect(triangles).toBeLessThanOrEqual(6000);
    expect(reduced.getSize(new Vector3()).z).toBeGreaterThan(0.96 * length);
  });
});
