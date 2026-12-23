import { describe, it, expect } from 'vitest';
import { BoxGeometry, Group, Mesh, Vector3 } from 'three';
import { Contours } from '@/rendering/refit/contours';
import { drawings } from '@/rendering/refit/skin';
import { wingTrim } from '@/rendering/refit/wings';
import { RefitKit } from '@/rendering/refit/kit';
import { MODELLED_CLASS_IDS } from '@/rendering/ships';

describe('surface-fitted refits', () => {
  it('assigns a complete three-view drawing to every class outside the lofted sets', () => {
    const drawn = new Set(Object.keys(drawings));
    const bespoke = [
      'normandy_sr2', 'normandy_sr3', 'utah_sr4',
      'alliance_cruiser',
      'alliance_dreadnought',
      'alliance_omaha',
      'alliance_valkyrie',
      'alliance_aegis_command',
      'alliance_titan',
      'cerberus_cruiser',
      'cerberus_dreadnought',
      'cerberus_omaha',
      'asari_frigate',
      'asari_cruiser',
      'asari_dreadnought',
      'turian_cruiser',
      'turian_dreadnought',
      'axiom_ancient',
      'axiom_warden',
      'reaper_capital',
      'sovereign',
      'reaper_oculus',
      'reaper_destroyer',
      'reaper_processor',
      'reaper_transport',
      'reaper_ascendant',
      'harbinger',
      'collector_cruiser',
    ];
    expect([...drawn, ...bespoke].sort()).toEqual([...MODELLED_CLASS_IDS].sort());
    for (const [deck, side, keel] of Object.values(drawings))
      for (const sequence of [deck, side, keel]) expect(sequence).toMatch(/^[GFSBTR]+$/);
  });
  it('respects the root scale and skips windows even when only one flank is obstructed', () => {
    const group = new Group();
    const shell = new Mesh(new BoxGeometry(1, 0.3, 2));
    shell.name = 'hull';
    group.add(shell);
    group.scale.setScalar(6);
    const ship = { group, lengthUnits: 12, engineNodes: [], glowColor: 0 };
    const [left, right] = new Contours(ship).fit('side', 0.5, 0.5, 32, 6, false);
    expect(left.vertex(0.5, 0.5, 0).x).toBeCloseTo(-0.5);
    expect(right.vertex(0.5, 0.5, 0).x).toBeCloseTo(0.5);
    const glass = new Mesh(new BoxGeometry(0.1, 0.3, 2));
    glass.position.x = 0.5;
    glass.name = 'windows';
    group.add(glass);
    expect(new Contours(ship).fit('side', 0.5, 0.5, 32, 6, false)).toEqual([]);
  });
  it('keeps Trident wing fittings outside the canopy and behind the pilot', () => {
    const k = new RefitKit();
    wingTrim('alliance_fighter', 1, 2, 3, 4)!.write(k);
    const group = k.build(),
      v = new Vector3();
    expect(group.children.length).toBe(2);
    for (const piece of group.children) {
      const p = (piece as Mesh).geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).divideScalar(0.36);
        if (Math.abs(v.x) < 0.09 || v.z > 0.08) throw Error('Fitting crosses sight line');
      }
    }
  });
});
