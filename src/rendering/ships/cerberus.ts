import * as THREE from 'three';
import { at, taperedBox, wedge, zCylinder } from '../geometry';
import { assemble, engineBlock, newParts, type Parts } from './alliance';
import { buildFighter, cornerSolid, finPanel, mirrorX, spindle, wingPanel, type FighterSpec } from './fighterKit';
import type { BuiltShip } from './types';

/**
 * Cerberus hull family. Design language: white hulls with black panels and
 * orange identification stripes; sleek, forward-raked, technologically
 * experimental (twin forward booms, raised bridges). Original fan models.
 * The frigate and fighter are here; the cruiser and dreadnought are built in `humanLine.ts` on the Alliance
 * line's drawings, as the owner's references show them.
 */

const GLOW = 0xffb060;

function stripes(parts: Parts, x: number, y: number, z: number, length: number, count = 2): void {
  for (let i = 0; i < count; i++) parts.accent.push(at(new THREE.BoxGeometry(0.08, 0.025, length), x + i * 0.14, y, z));
}

/**
 * Cerberus frigate: 180 m, raked and experimental. A flattened six-sided hull drawn to a point at the muzzle, a
 * dark raised bridge, twin forward booms, swept wings with black root panels and orange stripes, and the drives in
 * nacelles on the wing tips under canted fins. Original procedural geometry in this file's language. It replaces a
 * model of a few boxes with two flat plates for wings. Length, muzzle and engine nodes are those of the model it
 * replaces.
 */
export function buildCerberusFrigate(): BuiltShip {
  const L = 1.8;
  const parts = newParts();
  parts.hull.push(spindle([{ z: -0.86, r: 0 }, { z: -0.86, r: 0.07 }, { z: -0.55, r: 0.14 }, { z: -0.1, r: 0.15 }, { z: 0.4, r: 0.1 }, { z: 0.75, r: 0.04 }, { z: 0.9, r: 0 }], 6, 0.7));
  // Raised bridge: dark glass with a thin lit band at its front.
  parts.hullDark.push(at(spindle([{ z: -0.2, r: 0 }, { z: -0.12, r: 0.055 }, { z: 0.1, r: 0.06 }, { z: 0.24, r: 0 }], 6, 0.8), 0, 0.085, 0.2));
  parts.windows.push(at(new THREE.BoxGeometry(0.07, 0.008, 0.01), 0, 0.1, 0.415));
  const wing = at(wingPanel(0.58, 0.6, 0.22, 0.34, 0.04, -0.03), 0.12, -0.02, 0.1);
  parts.hull.push(wing, mirrorX(wing));
  // Black panel across each wing root and an orange stripe outboard of it.
  const panel = at(wingPanel(0.16, 0.5, 0.42, 0.094, 0.046, -0.008), 0.16, -0.022, 0.03);
  parts.hullDark.push(panel, mirrorX(panel));
  const stripe = at(wingPanel(0.05, 0.36, 0.33, 0.03, 0.046, -0.003), 0.43, -0.036, -0.12);
  parts.accent.push(stripe, mirrorX(stripe));
  // Twin forward booms from the wing roots, each tipped with a gun.
  const boom = cornerSolid([
    [0.17, -0.04, 0.0], [0.19, -0.012, 0.62], [0.17, 0.02, 0.0], [0.19, 0.004, 0.62],
    [0.23, -0.04, 0.0], [0.212, -0.012, 0.62], [0.23, 0.02, 0.0], [0.212, 0.004, 0.62],
  ]);
  parts.hull.push(boom, mirrorX(boom));
  for (const side of [-1, 1]) {
    parts.hullDark.push(at(zCylinder(0.008, 0.011, 0.1, 6), side * 0.201, -0.004, 0.66));
    // Drive nacelle on the wing tip, with a dark intake band, under a canted fin.
    parts.hull.push(at(zCylinder(0.062, 0.078, 0.56, 10), side * 0.72, -0.05, -0.46));
    parts.hullDark.push(at(zCylinder(0.081, 0.081, 0.07, 10), side * 0.72, -0.05, -0.3));
    parts.engine.push(at(zCylinder(0.05, 0.04, 0.012, 10), side * 0.72, -0.05, -0.745));
    const fin = at(finPanel(0.16, 0.26, 0.1, 0.14, 0.03, 0.3), 0.72, 0.0, -0.36);
    parts.hull.push(side > 0 ? fin : mirrorX(fin));
  }
  stripes(parts, -0.07, 0.107, -0.25, 0.5);
  return assemble(parts, 'cerberus', [new THREE.Vector3(0.72, -0.05, -0.75), new THREE.Vector3(-0.72, -0.05, -0.75)], L, new THREE.Vector3(0, 0, L * 0.5), GLOW);
}

/**
 * Phantom-class stealth raider, 310 m (AU): built not to be seen. One flat faceted wedge of dark plating with no
 * raised works: a diamond-section body drawn to a chisel bow, a delta wing that is part of it, two fins canted far
 * outboard, the drives as flat slots let into the stern, six torpedo tubes under the bow, and thin orange edges.
 */
export function buildCerberusPhantom(): BuiltShip {
  const L = 3.1;
  const parts = newParts();
  parts.hull.push(spindle([{ z: -1.5, r: 0 }, { z: -1.5, r: 0.2 }, { z: -1.0, r: 0.34 }, { z: 0.1, r: 0.3 }, { z: 0.95, r: 0.14 }, { z: 1.5, r: 0.03 }, { z: 1.55, r: 0 }], 4, 0.42));
  // The bridge: a dark blister flush with the back, a lit slit at its front.
  parts.hullDark.push(at(spindle([{ z: -0.3, r: 0 }, { z: -0.2, r: 0.07 }, { z: 0.16, r: 0.075 }, { z: 0.36, r: 0 }], 4, 0.5), 0, 0.09, 0.2));
  parts.windows.push(at(new THREE.BoxGeometry(0.08, 0.006, 0.01), 0, 0.1, 0.5));
  // The delta: a broad wing swept from the shoulders to the stern, with a dark panel inboard and an orange edge.
  const wing = at(wingPanel(1.05, 1.9, 0.28, 1.5, 0.07, -0.05), 0.22, -0.015, 0.5);
  parts.hull.push(wing, mirrorX(wing));
  const panel = at(wingPanel(0.36, 1.5, 1.0, 0.52, 0.076, -0.017), 0.24, -0.016, 0.2);
  parts.hullDark.push(panel, mirrorX(panel));
  const edge = at(wingPanel(1.0, 0.05, 0.03, 1.44, 0.074, -0.048), 0.25, -0.016, 0.47);
  parts.accent.push(edge, mirrorX(edge));
  for (const side of [-1, 1]) {
    // A fin canted far outboard on the wing's back.
    const fin = at(finPanel(0.3, 0.46, 0.16, 0.3, 0.035, 0.75), 0.62, 0.0, -0.78);
    parts.hull.push(side > 0 ? fin : mirrorX(fin));
    // The drive: a flat slot let into the stern, dark-lipped.
    parts.hullDark.push(at(new THREE.BoxGeometry(0.3, 0.07, 0.1), side * 0.2, 0, -1.46));
    parts.engine.push(at(new THREE.BoxGeometry(0.26, 0.04, 0.012), side * 0.2, 0, -1.515));
    // Three torpedo tubes under the bow.
    for (let i = 0; i < 3; i++) parts.hullDark.push(at(zCylinder(0.02, 0.02, 0.22, 6), side * (0.06 + i * 0.055), -0.055, 0.82 - i * 0.12));
    parts.hullDark.push(at(zCylinder(0.008, 0.011, 0.16, 6), side * 0.035, 0.0, 1.5));
  }
  return assemble(parts, 'cerberus_stealth', [new THREE.Vector3(0.2, 0, -1.52), new THREE.Vector3(-0.2, 0, -1.52)], L, new THREE.Vector3(0, 0, L * 0.5), 0x65b9ff);
}

/** Cerberus strike fighter: a faceted delta with a diamond-section fuselage and outward-canted fins. */
export const CERBERUS_FIGHTER: FighterSpec = {
  faction: 'cerberus', length: 0.34, glowColor: GLOW,
  body: { width: 0.14, height: 0.09, sides: 4 },
  wing: { span: 0.34, root: 0.44, tip: 0.1, sweep: 0.3, z: 0.14, stripe: true },
  engines: { count: 2, x: 0.07, radius: 0.045, length: 0.18 },
  fins: { count: 2, height: 0.12, root: 0.16, tip: 0.05, sweep: 0.1, x: 0.12, z: -0.24, cant: 0.45 },
  guns: { x: 0.04, y: -0.016, from: 0.24, to: 0.57, radius: 0.01 }, belly: true, nozzles: true,
};
export function buildCerberusFighter(): BuiltShip {
  return buildFighter(CERBERUS_FIGHTER);
}
