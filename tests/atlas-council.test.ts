import { describe, expect, it } from 'vitest';
import { type Group, type InstancedMesh, Raycaster, Vector3 } from 'three';
import { SHIP_CLASSES } from '@/data/ships';
import { InstancedFleet } from '@/rendering/instancedFleet';
import { createRefit } from '@/rendering/refit';
import { getShipTemplate, instantiateShip } from '@/rendering/ships';
import type { ShipState } from '@/simulation/types';

const scout = 'salarian_frigate',
  cruiser = 'salarian_cruiser',
  flagship = 'salarian_dreadnought';

function inspect(id: string) {
  const ship = instantiateShip(id);
  ship.group.add(createRefit(id));
  ship.group.updateMatrixWorld(true);
  return ship;
}

function hits(group: Group, from: Vector3, direction: Vector3) {
  return new Raycaster(from, direction).intersectObject(group).length > 0;
}

describe('Atlas fleet silhouettes', () => {
  it('keeps the Ascension aperture open through the engine and inspection layers', () => {
    const { group, lengthUnits: L, muzzle, engineNodes } = inspect('destiny_ascension');
    const along = (x: number, y: number) => hits(group, new Vector3(x * L, y * L, L), new Vector3(0, 0, -1));
    for (const side of [-1, 1]) {
      expect(along(side * 0.062, 0)).toBe(false);
      expect(along(0, side * 0.019)).toBe(false);
      expect(along(side * 0.185, 0)).toBe(true);
      expect(along(0, side * 0.12)).toBe(true);
    }
    expect(muzzle!.z).toBeCloseTo((7.5 * L) / 13.7225, 5);
    expect(engineNodes[0].z).toBeCloseTo((-6.24 * L) / 13.7225, 5);
  });

  it.each([
    [scout, 1.595, 0.83, 0.3, -0.05, -0.65],
    [cruiser, 5.456, 2.8, 1, -0.15, -2.28],
    [flagship, 9.058, 4.6, 1.7, -0.25, -3.78],
  ] as const)('%s has an open centre with the original fitted mounts', (id, span, nose, x, y, z) => {
    const { group, lengthUnits: L, engineNodes, muzzle } = inspect(id);
    const down = (x: number, z: number) => hits(group, new Vector3(x * L, L, z * L), new Vector3(0, -1, 0));
    expect(down(0, 0)).toBe(false);
    expect(down(0, 0.1)).toBe(false);
    expect(down(0, 0.37)).toBe(true);
    expect(down(0, -0.34)).toBe(true);
    const side = id === scout ? 0.066 : id === cruiser ? 0.11 : 0.13;
    expect(down(side, 0.04)).toBe(true);
    expect(down(-side, 0.04)).toBe(true);
    const expected = [
      [0, 0, -L * 0.5],
      [-x, y, z],
      [x, y, z],
    ];
    if (id === flagship) expected.push([-1.15, 0.5, -2.864], [1.15, 0.5, -2.864]);
    const round = (v: Vector3) => v.toArray().map((n) => +n.toFixed(5));
    expect(engineNodes.map(round)).toEqual(
      expected.map(([x, y, z]) => round(new Vector3(x, y, z).multiplyScalar(L / span))),
    );
    expect(muzzle!.z).toBeCloseTo((nose * L) / span, 5);
    const vertical = id === scout ? -0.02 : id === cruiser ? -0.05 : -0.08;
    expect(muzzle!.y).toBeCloseTo((vertical * L) / span, 5);
  });

  it('distinguishes the twin agricultural wheels from a single cruiser ring', () => {
    for (const id of ['quarian_cruiser', 'quarian_liveship']) {
      const ship = getShipTemplate(id),
        L = ship.lengthUnits;
      const ring = (at: number) => hits(ship.group, new Vector3(-L, 0.125 * L, at * L), new Vector3(1, 0, 0));
      expect([ring(-0.28), ring(0.08), ring(0.265)]).toEqual(
        id === 'quarian_liveship' ? [true, false, true] : [false, true, false],
      );
    }
  });

  it('submits all five fleets with reversible full and distant geometry', () => {
    const ids = [
      'geth_dreadnought',
      'geth_cruiser',
      'geth_frigate',
      scout,
      cruiser,
      flagship,
      'destiny_ascension',
      'asari_frigate',
      'asari_cruiser',
      'asari_dreadnought',
      'quarian_liveship',
      'quarian_heavy',
      'quarian_cruiser',
      'quarian_frigate',
      'turian_cruiser',
      'turian_dreadnought',
      'turian_praetor',
      'turian_imperator',
    ];
    const ships = ids.map((classId, i) => {
      const { role, faction } = SHIP_CLASSES[classId],
        pos = { x: i, y: 0, z: 0 },
        heading = { x: 0, y: 0, z: 1 };
      return {
        classId,
        id: classId,
        role,
        faction,
        pos,
        prevPos: pos,
        heading,
        prevHeading: heading,
        alive: true,
        escaped: false,
      } as ShipState;
    });
    const fleet = new InstancedFleet();
    fleet.configure('low');
    function submit(far: boolean) {
      fleet.begin(ships);
      for (const ship of ships) fleet.add(ship, 0.5, far ? 'reduced' : 'full', far);
      fleet.end();
      const drawn = (fleet.group.children as InstancedMesh[]).filter((m) => m.visible);
      expect(drawn).toHaveLength(ids.length * (far ? 1 : 5));
      return drawn.reduce((sum, m) => {
        m.geometry.computeBoundingBox();
        const box = m.geometry.boundingBox!;
        expect(box.max.z - box.min.z).toBeGreaterThan(0);
        return sum + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3;
      }, 0);
    }
    const full = submit(false);
    expect(submit(true)).toBeLessThan(full / 3);
    expect(submit(false)).toBe(full);
    fleet.dispose();
  });
});
