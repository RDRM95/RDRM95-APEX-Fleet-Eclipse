import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { zCylinder } from '../geometry';
import { paletteFor } from '../materials';
import { newParts, type Parts } from './alliance';
import { loft } from './loft';
import type { BuiltShip } from './types';

export type Point = [x: number, y: number, z: number];
export type Section = [z: number, x: number, y: number, width: number, top: number, bottom?: number];
export const sides = [-1, 1] as const;

/** Draw on the starboard half-plane. Width and vertical reach are half-extents. */
export const plate = (rows: Section[], side = 1, facets = 10, power = 2.6) =>
  loft(rows.map(([z, x, y, w, top, bottom]) => ({ z, x: side * x, y, w, top, bottom })),
    facets === 0 ? { section: 'chamfer', chamfer: 0.44 } : { sides: facets, power });

/** A radial drawing starts above the spine. An azimuth of zero faces the dorsal surface. */
export const radial = (g: THREE.BufferGeometry, radius: number, angle: number) =>
  g.translate(0, radius, 0).rotateZ(angle);

/** Profile around the longitudinal axis, traced from aft to fore on the outside. */
export const collar = (profile: [radius: number, z: number][], segments = 20, arc = Math.PI * 2) =>
  new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), segments, Math.PI - arc / 2, arc)
    .rotateX(Math.PI / 2);

const optics = new THREE.MeshBasicMaterial({
  color: new THREE.Color(1.75, 1.75, 1.75), toneMapped: false, vertexColors: true,
});

/**
 * The close refits read the actual triangles of the 'hull' layer, in order.
 * Preserve those stations, with all secondary castings in the other four
 * batches. Pigments are baked at construction so every class still instances.
 */
export class AuxiliaryHull {
  private readonly parts = newParts();
  private readonly drives: THREE.Vector3[] = [];
  private readonly unit: number;

  constructor(
    private readonly family: 'collector' | 'reaper',
    private readonly length: number,
    divisions = 1000,
    private readonly refitPanels = true,
  ) {
    this.unit = length / divisions;
  }

  add(layer: keyof Parts, g: THREE.BufferGeometry, pigment?: number): void {
    // Preserve the original indexed surfaces for vertex reuse. Only the
    // refit's hull panels require consecutive, expanded triangle vertices.
    const expanded = layer === 'hull' && this.refitPanels;
    if (expanded && g.index) g = g.toNonIndexed();
    const count = g.getAttribute('position').count;
    if (!expanded && !g.index) g.setIndex(Array.from({ length: count }, (_, i) => i));
    g.deleteAttribute('uv');
    if (layer !== 'engine') {
      const colour = pigment === undefined ? paletteFor(this.family)[layer].color : new THREE.Color(pigment);
      const rgb = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) colour.toArray(rgb, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    }
    this.parts[layer].push(g);
  }

  /** Engine node sits on the rear face of the luminous disc. */
  drive([x, y, z]: Point, r: number): void {
    const g = (geometry: THREE.BufferGeometry) => geometry.translate(x, y, z);
    this.add('hullDark', g(collar([[r * 0.74, 0], [r * 1.07, 0], [r * 1.19, r * 0.6], [r * 1.12, r * 1.26]], 12)));
    this.add('accent', g(collar([[r * 0.88, 0.06 * r], [r * 0.97, 0.06 * r], [r, 0.17 * r]], 12)), 0x79797a);
    this.add('engine', g(zCylinder(r * 0.86, r * 0.77, r * 0.15, 12).translate(0, 0, r * 0.075)));
    this.drives.push(new THREE.Vector3(x, y, z).multiplyScalar(this.unit));
  }

  finish(name: string, tip: number, glowColor: number): BuiltShip {
    const group = new THREE.Group();
    group.name = name;
    const palette = paletteFor(this.family);
    for (const layer of Object.keys(this.parts) as (keyof Parts)[]) {
      const geometry = mergeGeometries(this.parts[layer]);
      if (!geometry) throw new Error('Incompatible ' + layer + ' surfaces for ' + name);
      geometry.scale(this.unit, this.unit, this.unit);
      let material: THREE.Material;
      if (layer === 'engine') {
        material = palette.engine;
      } else if (layer === 'windows') {
        material = optics;
      } else {
        const metal = palette[layer].clone();
        metal.color.set(0xffffff);
        metal.vertexColors = true;
        material = metal;
      }
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = layer;
      group.add(mesh);
    }
    return {
      group, lengthUnits: this.length, engineNodes: this.drives,
      muzzle: new THREE.Vector3(0, 0, tip * this.unit), glowColor,
    };
  }
}
