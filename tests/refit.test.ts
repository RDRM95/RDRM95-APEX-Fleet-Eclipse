import { describe, it, expect } from 'vitest';
import { Box3, Mesh, Vector3 } from 'three';
import { createRefit } from '@/rendering/refit';
import { MODELLED_CLASS_IDS, getShipTemplate, instantiateShip } from '@/rendering/ships';

describe('shipyard and close camera finish', () => {
  it('respects authored hull extents and never modifies the source template or its attachment markers', () => {
    let triangles = 0;
    for (const id of MODELLED_CLASS_IDS) {
      const base = getShipTemplate(id);
      const count = base.group.children.length;
      const bounds = new Box3().setFromObject(base.group, true).expandByScalar(1e-5);
      const anchors = base.engineNodes.map((p) => p.toArray());
      const muzzle = base.muzzle?.toArray();
      const view = instantiateShip(id);
      const layer = createRefit(id);
      expect(layer.children.length, id).toBeGreaterThan(0);
      expect(layer.children.length, id).toBeLessThanOrEqual(2);
      view.group.add(layer);
      const extent = new Box3().setFromObject(view.group, true);
      expect(bounds.containsBox(extent), id).toBe(true);
      expect(base.group.children.length, id).toBe(count);
      expect(
        base.engineNodes.map((p) => p.toArray()),
        id,
      ).toEqual(anchors);
      expect(base.muzzle?.toArray(), id).toEqual(muzzle);
      const tmp = new Vector3();
      let size = 0;
      for (const part of layer.children) {
        if (!(part instanceof Mesh)) throw Error(id + ' non-mesh refit');
        const g = part.geometry,
          p = g.getAttribute('position'),
          n = g.getAttribute('normal');
        expect(n.count, id).toBe(p.count);
        expect(g.getAttribute('color').count, id).toBe(p.count);
        for (let j = 0; j < p.count; j++) {
          if (
            !Number.isFinite(tmp.fromBufferAttribute(p, j).lengthSq()) ||
            !(Math.abs(tmp.fromBufferAttribute(n, j).lengthSq() - 1) < 0.001)
          ) {
            throw Error(id + ' invalid vertex ' + j);
          }
        }
        size += p.count / 3;
      }
      expect(size, id).toBeGreaterThan(0);
      expect(size, id).toBeLessThan(20000);
      triangles += size;
    }
    console.log(MODELLED_CLASS_IDS.length, 'classes,', triangles, 'additional triangles across the class library');
  }, 120000);
  it('shares class geometry while keeping camera visibility per ship', () => {
    const first = createRefit('alliance_dreadnought');
    const second = createRefit('alliance_dreadnought');
    first.visible = false;
    expect(second.visible).toBe(true);
    expect((first.children[0] as Mesh).geometry).toBe((second.children[0] as Mesh).geometry);
  });
});
