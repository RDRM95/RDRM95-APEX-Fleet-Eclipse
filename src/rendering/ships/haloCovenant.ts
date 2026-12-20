import * as THREE from 'three';
import { loftSurface, type LoftStation } from './loft';
import type { BuiltShip } from './types';

/** Models for the classes in data/haloCovenant.ts, by class id. Merged into the model registry (ships/index.ts). */
export const COVENANT_EXPANSION_BUILDERS: Record<string, () => BuiltShip> = {};

type Point = [x: number, z: number];

/**
 * Narrow inlays follow a smooth path in plan, projected onto a superellipse's
 * skin. Edges are sampled separately so the metal banks with its host shell.
 * Lighting and tracery use the same five batches as the rest of the ship.
 */
export function inlay(stations: LoftStation[], power: number, side: number, under = false) {
  return (path: Point[], width: number, steps: number, clearance = 0.0011, endWidth = width * 0.25): THREE.BufferGeometry => {
    const spline = new THREE.CatmullRomCurve3(path.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const xyz: number[] = [], faces: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, pt = spline.getPoint(t), dir = spline.getTangent(t);
      const half = 0.5 * (width + t * (endWidth - width));
      for (const k of [-half, half]) {
        const x = side * (pt.x + dir.z * k), z = pt.z - dir.x * k;
        const y = loftSurface(stations, x, z, power, under);
        xyz.push(x, y + (under ? -clearance : clearance), z);
      }
      const a = 2 * i;
      if (i === steps) break;
      if ((side > 0) !== under) faces.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
      else faces.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    g.setIndex(faces);
    g.computeVertexNormals();
    return g;
  };
}
