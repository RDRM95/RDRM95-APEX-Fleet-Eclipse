import * as THREE from 'three';
import { at, taperedBox, wedge, zCylinder } from '../geometry';
import { assemble, engineBlock, newParts, type Parts } from './alliance';
import { buildFighter, cornerSolid, finPanel, mirrorX, spindle, wingPanel, type FighterSpec } from './fighterKit';
import type { Builder } from './humanLine';
import { loft } from './loft';
import type { BuiltShip } from './types';

/**
 * Cerberus hull family. Design language: white hulls with black panels and
 * orange identification stripes; sleek, forward-raked, technologically
 * experimental (twin forward booms, raised bridges). Original fan models.
 * The frigate and fighter are here; the cruiser and dreadnought are built in `humanLine.ts` on the Alliance
 * line's drawings, as the owner's references show them.
 */

const GLOW = 0xffb060;

/**
 * The Cerberus conversion armour crosses the open join between the outer
 * vane and the canted keel. REF-009/010/012 have an angular white knuckle
 * around a black inset. The cruiser in REF-013 tucks back into its engines
 * earlier. Dimensions in thousandths of hull length (fore, out, up, width,
 * top, bottom). All of the parts use the existing five line materials.
 */
export function conversionPlates(add: Builder['add'], capital: boolean): void {
  type Rib = [number, number, number, number, number, number];
  for (const side of [-1, 1]) {
    const plate = (layer: keyof Parts, ribs: Rib[]) => add(layer, loft(
      ribs.map(([z, x, y, w, top, bottom]) =>
        ({z: z/1000, x: side*x/1000, y: y/1000, w: w/1000, top: top/1000, bottom: bottom/1000})),
      { section: 'chamfer', chamfer: .52 },
    ));
    if (capital) {
      // Tie both raised shoulders into the engine blocks. The inner
      // border steps down from the flight deck into the cooling throat.
      plate('hull', [
        [-367,102,-19,7,6,9], [-278,120,-16,17,12,11], [-128,147,-7,16,20,16],
        [-64,149,-5,17,22,21], [146,124,-8,14,23,19], [374,76,-10,5,8,9],
      ]);
      plate('hullDark', [
        [-344,104,-11,3,2,3], [-277,121,-5,9,4,4], [-117,144,14,10,8,9],
        [-51,145,18,13,7,7], [128,127,17,9,6,7], [334,83,9,4,4,7],
      ]);
      plate('accent', [
        [-299,116,-3,2,1,4], [-116,144,22,3,1,3], [-51,145,25,3,1,3],
        [128,127,23,3,1,3], [293,92,15,1,1,4],
      ]);
      // An elevated spine turns down into the forward armour. Support
      // the cantilever over the last thirty metres of the central deck.
      plate('hull', [
        [113,12,76,9,8,9], [183,14,83,13,13,14], [278,12,85,10,12,17],
        [338,9,82,7,8,18], [414,4,83,2,4,7],
      ]);
      plate('hullDark', [
        [131,10,81,4,6,5], [186,9,94,6,6,7], [276,6,95,5,6,7], [324,4,90,2,3,7],
      ]);
      // A real stem beneath the aft overhang. Keep both upper exhausts clear.
      plate('hullDark', [
        [-442,16,68,5,11,7], [-365,20,65,10,16,13], [-262,25,61,11,18,10],
      ]);
    } else {
      // The raked mast has a continuous foot extending into the dorsal
      // structure, with a swept collar each side of the cooling slot.
      plate('hullDark', [
        [-185,15,43,4,5,8], [-155,15,48,6,9,13], [-114,15,44,6,9,11], [-76,15,39,3,7,7],
      ]);
      plate('hull', [
        [-167,16,50,2,32,6], [-154,16,49,3,32,5], [-128,16,49,4,7,7],
      ]);
      plate('hull', [
        [-417,122,-24,4,7,8], [-296,132,-22,14,15,16], [-140,151,-19,22,11,16],
        [-88,149,-17,18,12,18], [131,111,-10,13,15,14], [253,82,-8,4,6,8],
      ]);
      plate('hullDark', [
        [-342,125,-12,2,4,4], [-295,133,-10,6,6,7], [-141,152,-10,12,6,8],
        [-89,150,-8,10,6,6], [132,112,2,7,5,5], [229,88,-1,2,5,6],
      ]);
      plate('accent', [
        [-292,134,-4,2,1,3], [-141,152,-4,3,1,3], [-89,150,-2,3,1,3],
        [132,112,7,2,1,3], [203,95,5,1,1,3],
      ]);
    }
  }
}

/**
 * Cerberus frigate: 180 m, raked and experimental. A flattened six-sided hull drawn to a point at the muzzle, a
 * dark raised bridge, twin forward booms, swept wings with black root panels and orange stripes, and the drives in
 * nacelles on the wing tips under canted fins. The new inset stripes and chamfered pods retain the original
 * length, muzzle and engine nodes.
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
  // Shallow registration insets sweep into the dark bridge apron.
  // They replace the two rectangular blocks floating over the spine.
  const rail = cornerSolid([
    [0.039,0.054,-0.64], [0.032,0.068,0.074], [0.039,0.087,-0.64], [0.032,0.094,0.074],
    [0.055,0.054,-0.64], [0.103,0.032,0.074], [0.055,0.082,-0.64], [0.103,0.056,0.074],
  ]);
  const paint = cornerSolid([
    [0.044,0.077,-0.57], [0.053,0.073,0.04], [0.044,0.09,-0.57], [0.053,0.089,0.04],
    [0.051,0.074,-0.57], [0.074,0.063,0.04], [0.051,0.086,-0.57], [0.074,0.077,0.04],
  ]);
  parts.hullDark.push(rail, mirrorX(rail));
  parts.accent.push(paint, mirrorX(paint));
  for (const side of [-1, 1]) {
    parts.hullDark.push(at(zCylinder(0.008, 0.011, 0.1, 6), side * 0.201, -0.004, 0.66));
    // The cowl roots into the wing instead of ending in a flat pipe.
    // Its aft station keeps the existing drive ring and plume centre.
    const pod = (x: number, z: number, w: number, top: number, bottom: number) =>
      ({ x: side * x, z, w, top, bottom, y: -0.05 });
    parts.hull.push(loft([
      pod(0.72, -0.74, 0.075, 0.067, 0.069),
      pod(0.72, -0.49, 0.084, 0.086, 0.067),
      pod(0.698, -0.267, 0.078, 0.066, 0.056),
      pod(0.663, -0.148, 0.030, 0.021, 0.022),
    ], { section: 'chamfer', chamfer: 0.55 }));
    parts.hullDark.push(loft([
      pod(0.72, -0.731, 0.082, 0.074, 0.076),
      pod(0.72, -0.65, 0.084, 0.080, 0.074),
    ], { section: 'chamfer', chamfer: 0.48 }));
    parts.engine.push(at(zCylinder(0.05, 0.04, 0.012, 10), side * 0.72, -0.05, -0.745));
    const fin = at(finPanel(0.16, 0.26, 0.1, 0.14, 0.03, 0.3), 0.72, 0.0, -0.36);
    parts.hull.push(side > 0 ? fin : mirrorX(fin));
  }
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
