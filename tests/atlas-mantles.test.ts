import { describe, expect, it } from 'vitest';
import { Box3, Mesh, Raycaster, Vector3 } from 'three';
import { captureReaperRig, selectReaperRigDetail } from '@/rendering/reaperMotion';
import { createRefit } from '@/rendering/refit';
import { instantiateShip } from '@/rendering/ships';

const hulls = [
  ['reaper_capital', 6, 20, 14_000],
  ['sovereign', 6, 20, 15_000],
  ['harbinger', 4, 24, 15_500],
  ['reaper_destroyer', 4, 1.6, 11_500],
  ['reaper_ascendant', 6, 300, 15_000],
] as const;

function face(id: string) {
  const ship = instantiateShip(id);
  const model = ship.group.getObjectByName('reaper-model-root')!;
  const eye = model.getObjectByName('eye')!.position;
  const radius = -eye.y / 0.85;
  const hit = (slope: number) => {
    ship.group.updateMatrixWorld(true);
    const direction = new Vector3(0, slope, -1).normalize();
    const origin = eye.clone().addScaledVector(new Vector3(0.075, 0.064, 0.164), radius)
      .addScaledVector(direction, -8 * radius).applyMatrix4(model.matrixWorld);
    return new Raycaster(origin, direction).intersectObject(ship.group, true)
      .find(({ object }) => object.visible)?.object.name;
  };
  return { hit, ship, model };
}

describe('Atlas articulated Reapers', () => {
  it.each(hulls)('%s exposes its aperture both with and without close fittings', (id) => {
    const { hit, ship } = face(id);
    expect(hit(0)).toBe('eye');
    ship.group.add(createRefit(id));
    expect(hit(0)).toBe('refit-optics');
    if (id === 'reaper_capital') expect(hit(0.15)).toBe('refit-optics');
  });

  it.each(hulls)('%s has the correct number of joints, scale and matching neutral silhouettes', (id, count, length, budget) => {
    const { ship } = face(id);
    const rig = captureReaperRig(ship.group, id);
    expect(rig.shoulders).toHaveLength(count);
    expect(rig.elbows).toHaveLength(count);
    expect(rig.mandibles).toHaveLength(5);
    expect(rig.shutters).toHaveLength(4);
    expect(ship.lengthUnits).toBe(length);
    let triangles = 0;
    ship.group.traverseVisible(part => {
      if (part instanceof Mesh) triangles += (part.geometry.index?.count ?? part.geometry.getAttribute('position').count) / 3;
    });
    expect(triangles).toBeLessThanOrEqual(budget);
    const limbs = new Box3();
    for (const joint of rig.shoulders) limbs.expandByObject(joint, true);
    selectReaperRigDetail(rig, false);
    const baked = new Box3();
    for (const part of rig.staticMeshes) baked.expandByObject(part, true);
    expect(baked.min.distanceTo(limbs.min)).toBeLessThan(0.000001 * length);
    expect(baked.max.distanceTo(limbs.max)).toBeLessThan(0.000001 * length);
  });

  it('keeps actual open space between the two tips of the destroyer crest', () => {
    const { model } = face('reaper_destroyer');
    const core = model.getObjectByName('hull') as Mesh;
    const box = new Box3().setFromObject(core, true);
    const { x, y, z } = box.getSize(new Vector3());
    const hits = (x0: number) => new Raycaster(
      new Vector3(x0, box.max.y + y, box.min.z + 0.10 * z), new Vector3(0, -1, 0),
    ).intersectObject(core, false);
    expect(hits(0)).toHaveLength(0);
    for (const side of [-1, 1]) expect(hits(side * x * 0.05).length).toBeGreaterThan(0);
  });
});
