import { Box3, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildKlendagon } from '@/rendering/ships/klendagon';

describe('Project Klendagon', () => {
  const { group, engineNodes, glowScales, muzzle, lengthUnits } = buildKlendagon();
  group.updateMatrixWorld(true);
  const trace = (origin: Vector3, direction: Vector3) =>
    new Raycaster(origin, direction).intersectObject(group, true)[0];

  it('keeps the 4.8 km hull opaque and merges the fittings into five surface batches', () => {
    const extent = new Box3().setFromObject(group).getSize(new Vector3());
    expect(extent.z).toBeCloseTo(lengthUnits, 4);
    expect(lengthUnits).toBe(48);
    expect(group.children.map(obj => obj.name)).toEqual(['hull', 'hullDark', 'accent', 'engine', 'windows']);
    let triangles = 0;
    for(const mesh of group.children) {
      if(!(mesh instanceof Mesh && mesh.material instanceof MeshStandardMaterial)) {
        throw new Error('A surface escaped its material batch');
      }
      expect(mesh.material.transparent).toBe(false);
      expect(mesh.material.opacity).toBe(1);
      const { position, normal } = mesh.geometry.attributes;
      expect(position.array.every(Number.isFinite)).toBe(true);
      expect(normal.array.every(Number.isFinite)).toBe(true);
      triangles += position.count / 3;
    }
    expect(triangles).toBeLessThan(15000);
  });

  it('leaves two light wells between the habitable hulls and the ancient spine', () => {
    const down = new Vector3(0,-1,0);
    for(const side of [-1,1]) {
      expect(trace(new Vector3(side*2.75,10,4), down)).toBeUndefined();
      expect(trace(new Vector3(side*5.1,10,4), down)).toBeDefined();
    }
    expect(trace(new Vector3(0,10,4), down)).toBeDefined();
  });

  it('keeps the bow aperture at the effects anchor and all six propulsion surfaces exposed', () => {
    const bow = trace(new Vector3(0,0,30),new Vector3(0,0,-1));
    expect(bow.object.name).toBe('windows');
    expect(bow.point.distanceTo(muzzle!)).toBeLessThan(.01);
    expect(engineNodes).toHaveLength(6);
    expect(glowScales).toHaveLength(engineNodes.length);
    for(const node of engineNodes) {
      const aft = trace(new Vector3(node.x,node.y,-30),new Vector3(0,0,1));
      expect(aft.object.name).toBe('engine');
      expect(aft.point.distanceTo(node)).toBeLessThan(.001);
    }
  });
});
