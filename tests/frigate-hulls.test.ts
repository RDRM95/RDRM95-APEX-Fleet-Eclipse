import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildGethFrigate } from '@/rendering/ships/geth';
import { buildCerberusFrigate } from '@/rendering/ships/cerberus';
import type { BuiltShip } from '@/rendering/ships/types';

/**
 * The geth and Cerberus frigates were the last frigates made of boxes. The Cerberus one was rebuilt from the
 * fighter kit in its file's design language, with what the simulation and effects read off it unchanged. The geth
 * one was rebuilt twice: on 12 Nov 2026 as a ribbed hull with the family's head between mandibles, and on 5 Dec as
 * the carapace design of the geth cruiser and dreadnought at its smallest, when the owner asked for every hull in
 * its template's likeness.
 */
const meshes = (ship: BuiltShip) => ship.group.children.filter((c): c is THREE.Mesh<THREE.BufferGeometry> => (c as THREE.Mesh).isMesh);
const points = (mesh: THREE.Mesh<THREE.BufferGeometry>) => (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry).getAttribute('position');
const part = (ship: BuiltShip, name: string) => points(ship.group.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry>);
const volume = (mesh: THREE.Mesh<THREE.BufferGeometry>): number => {
  const p = points(mesh), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let v = 0;
  for (let i = 0; i < p.count; i += 3) v += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2))) / 6;
  return v;
};
/** Greatest and least distance from the centre line of a part's vertices between two stations. */
const reach = (p: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, from: number, to: number) => {
  let outer = 0, inner = Infinity;
  for (let i = 0; i < p.count; i++) if (p.getZ(i) >= from && p.getZ(i) <= to) { outer = Math.max(outer, Math.abs(p.getX(i))); inner = Math.min(inner, Math.abs(p.getX(i))); }
  return { outer, inner };
};

const EXPECTED = [
  { name: 'geth', build: buildGethFrigate, length: 1.5, muzzle: [0, -0.111, 0.732], engines: [[0.093, -0.09, -0.57], [-0.093, -0.09, -0.57]] },
  { name: 'Cerberus', build: buildCerberusFrigate, length: 1.8, muzzle: [0, 0, 0.9], engines: [[0.72, -0.05, -0.75], [-0.72, -0.05, -0.75]] },
] as const;

describe('geth and Cerberus frigates', () => {
  it.each(EXPECTED)('the $name frigate keeps its length, muzzle and engine nodes, with every surface facing outward', (expected) => {
    const ship = expected.build();
    expect(ship.lengthUnits).toBe(expected.length);
    expect(ship.muzzle!.toArray().map((v) => +v.toFixed(5))).toEqual(expected.muzzle);
    expect(ship.engineNodes.map((p) => p.toArray().map((v) => +v.toFixed(5)))).toEqual(expected.engines);
    expect(meshes(ship).map((m) => m.name).sort()).toEqual(['accent', 'engine', 'hull', 'hullDark', 'windows']);
    // The model reaches its own muzzle (the old geth frigate stopped 0.19 units short of it, the old Cerberus
    // one 0.13).
    expect(new THREE.Box3().setFromObject(ship.group).max.z).toBeCloseTo(expected.length / 2, 3);
    let triangles = 0;
    for (const mesh of meshes(ship)) {
      triangles += points(mesh).count / 3;
      expect(volume(mesh), mesh.name).toBeGreaterThan(0);
      expect(Array.from(points(mesh).array).every(Number.isFinite)).toBe(true);
    }
    // Measured: Cerberus 552 (was 280); the geth carapace is held under 1,000, as the Alliance frigate is under 900.
    expect(triangles).toBeLessThanOrEqual(expected.name === 'geth' ? 1000 : 700);
  });

  it('the geth frigate is the carapace design at its smallest: humped, gun pod below the bow, two wells in a flat tail', () => {
    const ship = buildGethFrigate(), L = ship.lengthUnits;
    const hull = part(ship, 'hull');
    // Humped forward of amidships; by the stern the back is far lower.
    let crest = -Infinity, crestZ = 0, sternTop = -Infinity;
    for (let i = 0; i < hull.count; i++) {
      if (Math.abs(hull.getX(i)) < L * 0.07 && hull.getY(i) > crest) { crest = hull.getY(i); crestZ = hull.getZ(i); }
      if (hull.getZ(i) < -L * 0.3) sternTop = Math.max(sternTop, hull.getY(i));
    }
    expect(crestZ / L).toBeGreaterThan(0.05);
    expect(crestZ / L).toBeLessThan(0.25);
    expect(crest - sternTop).toBeGreaterThan(L * 0.08);
    // The gun: at the bow, below the centre line, its bore ending at the muzzle; no mandibles stand wide of it.
    const dark = part(ship, 'hullDark');
    let bore = -Infinity;
    for (let i = 0; i < dark.count; i++) if (Math.hypot(dark.getX(i), dark.getY(i) - ship.muzzle!.y) < L * 0.011) bore = Math.max(bore, dark.getZ(i));
    expect(bore).toBeCloseTo(ship.muzzle!.z, 3);
    expect(reach(dark, L * 0.4, L * 0.5).outer).toBeLessThan(L * 0.03);
    // Two wells in the tail's back, each with a light at its centre.
    const lit = part(ship, 'windows'), wells = new Set<number>();
    for (let i = 0; i < lit.count; i++) if (lit.getZ(i) < -L * 0.2) wells.add(Math.sign(lit.getX(i)));
    expect([...wells].sort()).toEqual([-1, 1]);
    // In the family's pale plating, and far lighter than the cruiser it is modelled on.
    expect(part(ship, 'hull').count / 3).toBeGreaterThan(200);
  });

  it('the Cerberus frigate is a pointed hull with twin booms and its drives on the wing tips', () => {
    const ship = buildCerberusFrigate(), hull = part(ship, 'hull');
    // Drawn to a point at the muzzle.
    expect(reach(hull, 0.8, 0.9).outer).toBeLessThan(0.04);
    // Twin booms: pale structure well off the centre line forward of the wings, with nothing between them and
    // the hull's nose at their tips.
    const booms = reach(hull, 0.6, 0.63);
    expect(booms.outer).toBeGreaterThan(0.18);
    expect(booms.outer).toBeLessThan(0.23);
    // Nacelles on the wing tips, where the engine nodes are.
    expect(reach(hull, -0.74, -0.6).outer).toBeGreaterThan(0.75);
    const lit = part(ship, 'engine');
    for (let i = 0; i < lit.count; i++) expect(Math.abs(Math.abs(lit.getX(i)) - 0.72)).toBeLessThan(0.06);
    // The old model's bridge was a lit block 16 m across; the bridge is now dark glass with one thin lit band.
    expect(part(ship, 'windows').count / 3).toBe(12);
  });
});
