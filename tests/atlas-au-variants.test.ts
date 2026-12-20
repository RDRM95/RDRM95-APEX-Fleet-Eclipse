import { Box3, type BufferGeometry, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { getShipTemplate } from '@/rendering/ships';

const variants = [
  ['axiom_ancient', 'reaper_capital'],
  ['axiom_warden', 'reaper_destroyer'],
  ['exile_ark', 'past_cycle_dreadnought'],
  ['exile_raider', 'past_cycle_cruiser'],
  ['compact_siege', 'alliance_dreadnought'],
  ['compact_gunship', 'alliance_cruiser'],
] as const;

describe('AU hull fittings', () => {
  it.each(variants)('%s keeps opaque armour, shared materials and a single scale for exhausts', (id, donor) => {
    const { group, lengthUnits, engineNodes, muzzle } = getShipTemplate(id);
    const original = getShipTemplate(donor);
    expect(group.scale.toArray()).toEqual([1, 1, 1]);
    const materials = new Set<MeshStandardMaterial>();
    group.traverse(mesh => {
      if (mesh instanceof Mesh && mesh.material instanceof MeshStandardMaterial) materials.add(mesh.material);
    });
    const articulated = id.startsWith('axiom');
    expect(materials.size).toBeLessThanOrEqual(articulated ? 8 : 5);
    expect([...materials].some(m => m.emissive.getHex() !== 0)).toBe(true);
    for (const name of ['hull', 'hullDark', articulated ? 'carapace' : 'accent']) {
      const plate = group.getObjectByName(name) as Mesh<BufferGeometry, MeshStandardMaterial>;
      expect(plate.material.emissive.getHex(), name).toBe(0);
      expect(plate.material).not.toBe((original.group.getObjectByName(name) as Mesh).material);
    }
    const size = new Box3().setFromObject(group).getSize(new Vector3());
    expect(size.z).toBeCloseTo(lengthUnits, 4);
    const ratio = lengthUnits / original.lengthUnits;
    const reference = [...original.engineNodes, original.muzzle!];
    expect(engineNodes.length).toEqual(original.engineNodes.length);
    [...engineNodes, muzzle!].forEach((v, i) => {
      expect(v.distanceTo(reference[i].clone().multiplyScalar(ratio)) / lengthUnits).toBeLessThan(0.001);
    });
    if (articulated) {
      const crest = group.getObjectByName('axiom_central_carapace_scute')!;
      const shell = new Box3().setFromObject(group.getObjectByName('carapace')!);
      const ridge = new Box3().setFromObject(crest);
      expect(shell.intersectsBox(ridge)).toBe(true);
      expect(ridge.max.y).toBeGreaterThan(shell.max.y);
    }
  });
});
