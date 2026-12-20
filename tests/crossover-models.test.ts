import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { getShipTemplate, hasModel, instantiateShip } from '@/rendering/ships';

const entries = [
  ['unsc_marathon', 11.92], ['unsc_infinity', 56.94], ['covenant_ccs', 17.82], ['covenant_cas', 53.47],
  ['imperium_lunar', 50], ['imperium_retribution', 80], ['chaos_murder', 50], ['chaos_desolator', 75],
] as const;

describe('original crossover hull stand-ins', () => {
  it.each(entries)('%s has a finite catalogue-sized hull and attached weapon/engine markers', (id, length) => {
    expect(hasModel(id)).toBe(true);
    const ship = getShipTemplate(id);
    const box = new THREE.Box3().setFromObject(ship.group), size = box.getSize(new THREE.Vector3());
    expect(ship.lengthUnits).toBe(length);
    expect(size.z).toBeCloseTo(length, 4);
    expect(size.x).toBeGreaterThan(length * 0.10); expect(size.x).toBeLessThan(length);
    expect(size.y).toBeGreaterThan(length * 0.04); expect(size.y).toBeLessThan(length * 0.5);
    expect(ship.group.children).toHaveLength(5);
    expect(ship.engineNodes.length).toBeGreaterThanOrEqual(3);
    const tolerance = length * 0.005;
    const markerBox = box.clone().expandByScalar(tolerance);
    for (const point of [...ship.engineNodes, ship.muzzle!]) {
      expect(Number.isFinite(point.x + point.y + point.z)).toBe(true);
      expect(markerBox.containsPoint(point)).toBe(true);
    }
    for (const engine of ship.engineNodes) expect(engine.z).toBeLessThan(-length * 0.25);
    ship.group.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const key of ['position', 'normal']) expect(Array.from(mesh.geometry.attributes[key].array).every(Number.isFinite)).toBe(true);
      expect(mesh.geometry.attributes.position.count).toBeLessThan(20000);
    });
  });

  it('families keep distinct broad/industrial/gothic/jagged silhouettes at the same viewing scale', () => {
    const shape = (id: string) => {
      const ship = getShipTemplate(id), size = new THREE.Box3().setFromObject(ship.group).getSize(new THREE.Vector3());
      return { width: size.x / size.z, height: size.y / size.z, engines: ship.engineNodes.length };
    };
    const unsc = shape('unsc_marathon'), covenant = shape('covenant_ccs'), imperial = shape('imperium_lunar'), chaos = shape('chaos_murder');
    expect(covenant.width).toBeGreaterThan(unsc.width * 1.5);
    expect(imperial.height).toBeGreaterThan(covenant.height * 1.8);
    expect(chaos.width).toBeGreaterThan(imperial.width * 1.2);
    expect(shape('unsc_infinity').engines).toBeGreaterThan(unsc.engines);
    expect(shape('imperium_retribution').engines).toBeGreaterThan(imperial.engines);
  });

  /**
   * The four Halo hulls were rebuilt on 3 Dec 2026 from the owner's reference atlas (docs/apex/REFERENCE_ATLAS_2026-12-03.md).
   * What is checked is what the references show of each plan and profile, in shares of the hull's length.
   */
  const profile = (id: string) => {
    const ship = getShipTemplate(id), L = ship.lengthUnits;
    ship.group.updateMatrixWorld(true);
    const points: THREE.Vector3[] = [], layers: Record<string, THREE.Vector3[]> = {};
    let triangles = 0;
    ship.group.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const p = mesh.geometry.attributes.position;
      triangles += (mesh.geometry.index ? mesh.geometry.index.count : p.count) / 3;
      for (let i = 0; i < p.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).divideScalar(L);
        points.push(v); (layers[mesh.name] ??= []).push(v);
      }
    });
    /** Greatest half-width and height, and least height, of everything between two stations. */
    const slice = (from: number, to: number, of = points) => {
      let half = 0, top = -Infinity, bottom = Infinity;
      for (const v of of) if (v.z >= from && v.z < to) { half = Math.max(half, Math.abs(v.x)); top = Math.max(top, v.y); bottom = Math.min(bottom, v.y); }
      return { half, top, bottom };
    };
    return { ship, L, triangles, slice, layers };
  };

  it('the Covenant cruiser is a bulbous head on a narrow neck, ahead of a broad shield and a squarer stern', () => {
    const { ship, L, triangles, slice } = profile('covenant_ccs');
    const head = slice(0.3, 0.5), neck = slice(0.14, 0.2), shield = slice(-0.15, 0.05), stern = slice(-0.5, -0.3);
    expect(neck.half).toBeLessThan(head.half * 0.75);
    expect(shield.half).toBeGreaterThan(head.half * 2.5);
    expect(shield.half).toBeGreaterThan(0.22);
    expect(stern.half).toBeLessThan(shield.half * 0.75);
    expect(stern.half).toBeGreaterThan(head.half * 1.5);
    // A shallow ship: nowhere a fifth as deep as it is long.
    expect(slice(-0.5, 0.5).top - slice(-0.5, 0.5).bottom).toBeLessThan(0.2);
    // The projector is under the shield, not at the bow.
    expect(ship.muzzle!.z / L).toBeLessThan(0.25);
    expect(ship.muzzle!.y).toBeLessThan(0);
    expect(triangles).toBeLessThan(7500);
  });

  it('the Covenant carrier is a long hooked fore body with its wings abaft amidships and a thin tail', () => {
    const { ship, L, triangles, slice } = profile('covenant_cas');
    const fore = slice(0.15, 0.45), wings = slice(-0.2, 0), tail = slice(-0.5, -0.35);
    expect(fore.half).toBeLessThan(0.08);
    expect(wings.half).toBeGreaterThan(fore.half * 2);
    expect(tail.half).toBeLessThan(wings.half * 0.4);
    // The jaw hangs below the fore body, and the hull behind it is shallower.
    expect(slice(0.25, 0.35).bottom).toBeLessThan(slice(-0.1, 0.05).bottom - 0.02);
    // Flat-backed: the back varies by little from wing to bow.
    expect(Math.abs(slice(0.2, 0.3).top - slice(-0.1, 0).top)).toBeLessThan(0.02);
    expect(ship.muzzle!.z / L).toBeGreaterThan(0.25);
    expect(ship.muzzle!.y).toBeLessThan(0);
    expect(triangles).toBeLessThan(9000);
  });

  it('the UNSC cruiser is slab-sided blocks, deeper than broad, with a stepped bow and a raised bridge aft', () => {
    const { ship, L, triangles, slice } = profile('unsc_marathon');
    const size = new THREE.Box3().setFromObject(ship.group).getSize(new THREE.Vector3());
    expect(size.y).toBeGreaterThan(size.x);
    const bow = slice(0.35, 0.5), waist = slice(-0.2, 0.1), stern = slice(-0.5, -0.3);
    expect(bow.half).toBeLessThan(waist.half * 0.6);
    expect(stern.top).toBeGreaterThan(bow.top + 0.05);
    expect(ship.engineNodes).toHaveLength(4);
    expect(ship.muzzle!.z / L).toBeGreaterThan(0.45);
    expect(triangles).toBeLessThan(2500);
  });

  it('the Infinity is a long narrow slab, far finer than the cruiser, on nine drives', () => {
    const { ship, triangles, slice } = profile('unsc_infinity');
    const marathon = profile('unsc_marathon');
    const size = (s: typeof ship) => new THREE.Box3().setFromObject(s.group).getSize(new THREE.Vector3());
    expect(size(ship).x / size(ship).z).toBeLessThan(size(marathon.ship).x / size(marathon.ship).z * 0.75);
    expect(slice(0.4, 0.5).half).toBeLessThan(slice(-0.4, -0.2).half * 0.6);
    expect(ship.engineNodes).toHaveLength(9);
    expect(triangles).toBeLessThan(3000);
  });

  it('instances share cached geometry while keeping transforms and marker vectors independent', () => {
    const a = instantiateShip('covenant_cas'), b = instantiateShip('covenant_cas');
    expect(a.group).not.toBe(b.group);
    expect((a.group.children[0] as THREE.Mesh).geometry).toBe((b.group.children[0] as THREE.Mesh).geometry);
    const before = b.engineNodes[0].clone(), muzzle = b.muzzle!.clone();
    a.engineNodes[0].set(100, 100, 100); a.muzzle!.set(100, 100, 100); a.group.position.set(50, 50, 50);
    expect(b.engineNodes[0]).toEqual(before); expect(b.muzzle).toEqual(muzzle); expect(b.group.position.length()).toBe(0);
  });
});
