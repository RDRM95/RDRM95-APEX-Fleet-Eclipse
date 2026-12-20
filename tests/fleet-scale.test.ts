import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { InstancedFleet } from '@/rendering/instancedFleet';
import { fleetThreshold, inspectSelection } from '@/rendering/fleetScale';
import { SHIP_CLASSES } from '@/data/ships';
import type { ShipState } from '@/simulation/types';

function ship(classId: string, i: number): ShipState {
  const def = SHIP_CLASSES[classId];
  return {
    id: 'test-' + i,
    classId,
    role: def.role,
    faction: def.faction,
    alive: true,
    escaped: false,
    prevPos: { x: i, y: 0, z: 0 },
    pos: { x: i + 1, y: 0, z: 0 },
    prevHeading: { x: 0, y: 0, z: 1 },
    heading: { x: 0, y: 0, z: 1 },
  } as ShipState;
}

function measure(fleet: InstancedFleet) {
  let triangles = 0,
    calls = 0,
    count = 0;
  for (const mesh of fleet.group.children as THREE.InstancedMesh[]) {
    if (!mesh.visible) continue;
    triangles += (mesh.count * (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count)) / 3;
    calls++;
    count += mesh.count;
  }
  return { triangles, calls, count };
}

describe('Fleet-scale rendering', () => {
  it('preserves small battles, fine detail controls and individual inspections', () => {
    expect(fleetThreshold(150, 'low', true)).toBe(0);
    expect(fleetThreshold(8000, 'ultra', false)).toBe(0);
    expect(fleetThreshold(8000, 'ultra', true)).toBeLessThan(fleetThreshold(8000, 'low', true));
    expect(fleetThreshold(512, 'high', true)).toBeLessThan(fleetThreshold(8192, 'high', true));
    expect(inspectSelection(1)).toBe(true);
    expect(inspectSelection(12)).toBe(true);
    expect(inspectSelection(2048)).toBe(false);
  });

  it('submits every distant ship with one draw per class, fewer triangles and no simulation writes', () => {
    const fleet = new InstancedFleet();
    const roster = {
      alliance_dreadnought: 144,
      alliance_cruiser: 432,
      alliance_frigate: 720,
      reaper_capital: 192,
      reaper_destroyer: 720,
    };
    const ships = Object.entries(roster).flatMap(([id, n]) =>
      Array.from({ length: n }, (_, i) => Object.freeze(ship(id, i))),
    );
    const draw = (distant: boolean) => {
      fleet.begin(ships);
      for (const s of ships) fleet.add(s, 0.5, 'reduced', distant);
      fleet.end();
      return measure(fleet);
    };
    const source = draw(false);
    const compact = draw(true);
    expect(compact.count).toBe(2208);
    expect(compact.calls).toBe(5);
    expect(compact.triangles).toBeLessThan(source.triangles / 3);
    expect(draw(false)).toEqual(source);
    fleet.dispose();
    expect(fleet.group.children).toHaveLength(0);
  }, 30000);

  it('shares matrix uploads only where hull and trim have identical visibility', () => {
    const fleet = new InstancedFleet();
    const ships = Array.from({ length: 4 }, (_, i) => ship('alliance_dreadnought', i));
    fleet.begin(ships);
    fleet.add(ships[0], 0.25, 'full');
    fleet.add(ships[1], 0.25, 'reduced');
    fleet.add(ships[2], 0.25, 'full');
    fleet.add(ships[3], 0.25, 'reduced', true);
    fleet.end();
    const parts = fleet.group.children as THREE.InstancedMesh[];
    const streams = new Set(parts.map((m) => m.instanceMatrix));
    expect(streams.size).toBe(3);
    expect(new Set(parts.map((m) => m.count))).toEqual(new Set([1, 2, 3]));
    for (const mesh of parts) {
      expect(mesh.instanceMatrix.updateRanges).toEqual([{ start: 0, count: mesh.count * 16 }]);
      const at = new THREE.Matrix4();
      mesh.getMatrixAt(mesh.count - 1, at);
      expect(at.elements[12]).toBeCloseTo(mesh.count === 1 ? 32.5 : 22.5, 3);
    }
    fleet.begin(ships);
    fleet.end();
    expect(measure(fleet).calls).toBe(0);
    fleet.dispose();
  }, 30000);
});
