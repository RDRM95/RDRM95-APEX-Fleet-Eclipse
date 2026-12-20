import { describe, expect, it } from 'vitest';
import { Mesh } from 'three';
import { getShipTemplate } from '../src/rendering/ships';
import { inlay } from '../src/rendering/ships/haloCovenant';

describe('crossover armour and insignia', () => {
  it('winds shell inlays out on either side, including ventral markings', () => {
    const sections = [{ z: -0.5, top: 0.25, w: 0.5 }, { z: 0.5, top: 0.25, w: 0.5 }];
    for (const under of [true, false]) for (const side of [-1, 1]) {
      const g = inlay(sections, 2, side, under)([[0.05, 0.3], [0.23, 0], [0.11, -0.35]], 0.02, 12);
      const normals = g.getAttribute('normal');
      for (let i = 0; i < normals.count; i++) expect(normals.getY(i) * (under ? -1 : 1)).toBeGreaterThan(0.8);
    }
  });

  // Previous hardpoint coordinates divided by length. Adding armour beyond
  // either end of a hull must not shift the projected effects.
  const anchors: [string, number, number, number][] = [
    ['unsc_marathon', -0.023788, 0.476163, -0.494757],
    ['unsc_infinity', -0.017597, 0.489945, -0.495475],
    ['covenant_ccs', -0.038313, 0.160352, -0.495967],
    ['covenant_cas', -0.067116, 0.310000, -0.455000],
    ['imperium_lunar', -0.105405, 0.478378, -0.492629],
    ['imperium_retribution', -0.129361, 0.478378, -0.492629],
    ['chaos_murder', -0.062637, 0.424528, -0.492484],
    ['chaos_desolator', -0.075165, 0.424528, -0.492484],
  ];

  it.each(anchors)('%s keeps its firing and primary drive origins', (id, y, z, driveZ) => {
    const t = getShipTemplate(id);
    expect(t.muzzle!.y / t.lengthUnits).toBeCloseTo(y, 5);
    expect(t.muzzle!.z / t.lengthUnits).toBeCloseTo(z, 5);
    expect(t.engineNodes[0].z / t.lengthUnits).toBeCloseTo(driveZ, 5);
  });

  it('distinguishes the capital prows and wing profiles at equal projected length', () => {
    function profile(id: string) {
      const { group, lengthUnits: L } = getShipTemplate(id);
      let prow = 0, beam = 0, triangles = 0;
      for (const mesh of group.children as Mesh[]) {
        const pos = mesh.geometry.getAttribute('position');
        triangles += (mesh.geometry.index?.count ?? pos.count) / 3;
        for (let i = 0; i < pos.count; i++) {
          const half = Math.abs(pos.getX(i)) / L;
          if (pos.getZ(i) > 0.32 * L) prow = Math.max(prow, half);
          beam = Math.max(beam, half);
        }
      }
      expect(triangles, id).toBeLessThan(5000);
      return { prow, beam };
    }
    expect(profile('imperium_retribution').prow).toBeGreaterThan(profile('imperium_lunar').prow * 1.7);
    const raider = profile('chaos_murder'), capital = profile('chaos_desolator');
    expect(capital.beam).toBeGreaterThan(raider.beam * 1.25);
    expect(capital.prow).toBeGreaterThan(raider.prow * 1.35);
  });
});
