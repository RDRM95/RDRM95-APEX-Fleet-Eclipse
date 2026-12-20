import * as THREE from 'three';
import { M, at, zCylinder } from '../geometry';
import { assemble, newParts, type Parts } from './alliance';
import { loft, type LoftStation } from './loft';
import type { BuiltShip } from './types';

/**
 * Models for the classes in data/cerberusExpansion.ts, by class id. Merged into the model registry (ships/index.ts).
 *
 * All five are the simulator's own designs (AU). The owner's atlas has no Cerberus carrier, electronic-warfare
 * frigate, heavy cruiser or emplacement (its Cerberus entries are ME-019 to ME-024: the cruiser, the fighter and
 * liveries), so none of these is modelled from a picture and no reference is cited for their shapes: they are
 * original shapes in the livery the game's Cerberus hulls already wear (white plating, black structure, orange
 * lights; see cerberus.ts and the Cerberus fittings in humanLine.ts), drawn harder and more angular than the
 * Alliance's.
 *
 * Each hull is laid out in metres in the ship's own frame (x to starboard, y up, z ahead, the bow at +length/2), the
 * same frame and unit as a class's hardpoint offsets, so that a gun, tube or turret can be put where its hardpoint
 * says it is. The yard turns metres into render units as parts are added. Original procedural geometry.
 */
type Layer = keyof Parts;
interface Yard {
  parts: Parts;
  /** Add parts laid out in metres. */
  add: (layer: Layer, ...gs: THREE.BufferGeometry[]) => void;
}
function yard(): Yard {
  const parts = newParts();
  return { parts, add: (layer, ...gs) => { for (const g of gs) parts[layer].push(g.scale(M, M, M)); } };
}
/** A slab of armour through stations, its four long edges cut off. */
const slab = (stations: LoftStation[], chamfer = 0.3): THREE.BufferGeometry => loft(stations, { section: 'chamfer', chamfer });
const round = (stations: LoftStation[], sides = 12, power = 2.2): THREE.BufferGeometry => loft(stations, { section: 'round', sides, power });
const box = (w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry => at(new THREE.BoxGeometry(w, h, d), x, y, z);
/** A ring about the fore-and-aft axis. */
const ring = (radius: number, tube: number, x: number, y: number, z: number, sides = 16): THREE.BufferGeometry => at(new THREE.TorusGeometry(radius, tube, 6, sides), x, y, z);
const node = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x * M, y * M, z * M);
const GLOW = 0xffb060;

/**
 * Set down parts that were built standing on the plane y = 0. `roll` turns them about the fore-and-aft axis where
 * they stand (pi: hanging under a surface); `swing` then carries them round the hull's own axis, for things set in
 * a ring or a cross.
 */
function stand(y: Yard, made: [Layer, THREE.BufferGeometry][], x: number, yy: number, z: number, roll = 0, swing = 0): void {
  for (const [layer, g] of made) {
    if (roll) g.rotateZ(roll);
    g.translate(x, yy, z);
    if (swing) g.rotateZ(swing);
    y.add(layer, g);
  }
}

/**
 * A turret standing on a surface at (x, y, z): a dark barbette, a pale house, and barrels pointing ahead. A sentry
 * turret has two short barrels; a rapid light battery's are longer; both are small beside a ship's main gun.
 */
function turret(y: Yard, x: number, yy: number, z: number, size: number, reach = 2.4, roll = 0, swing = 0): void {
  const made: [Layer, THREE.BufferGeometry][] = [
    ['hullDark', at(new THREE.CylinderGeometry(size * 0.62, size * 0.74, size * 0.5, 10), 0, size * 0.25, 0)],
    ['hull', at(slab([{ z: -size * 0.7, w: size * 0.5, top: size * 0.26, bottom: size * 0.26 }, { z: size * 0.8, w: size * 0.36, top: size * 0.2, bottom: size * 0.26 }]), 0, size * 0.74, 0)],
    ['accent', at(new THREE.BoxGeometry(size * 0.5, size * 0.06, size * 0.5), 0, size * 1.0, -size * 0.2)],
  ];
  for (const side of [-1, 1]) made.push(['hullDark', at(zCylinder(size * 0.09, size * 0.12, size * reach, 6), side * size * 0.2, size * 0.74, size * (0.8 + reach / 2))]);
  stand(y, made, x, yy, z, roll, swing);
}

/** A GARDIAN laser's dome standing on a surface: a dark blister with a lit lens at its crown. */
function dome(y: Yard, x: number, yy: number, z: number, r: number, roll = 0, swing = 0): void {
  stand(y, [
    ['hullDark', new THREE.SphereGeometry(r, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2)],
    ['windows', at(new THREE.BoxGeometry(r * 0.5, r * 0.2, r * 0.5), 0, r * 0.98, 0)],
  ], x, yy, z, roll, swing);
}

/** A torpedo tube or cell: a dark barrel ending at `mouth`, with an orange rim round it. */
function tube(y: Yard, x: number, yy: number, mouth: number, r: number, length: number): void {
  y.add('hullDark', at(zCylinder(r, r, length, 10), x, yy, mouth - length / 2));
  y.add('accent', ring(r * 1.02, r * 0.16, x, yy, mouth, 12));
}

/** A drive: a dark bell whose lit disc ends at `stern`. Returns the exhaust's place for the glow. */
function drive(y: Yard, x: number, yy: number, stern: number, r: number): THREE.Vector3 {
  y.add('hullDark', at(zCylinder(r * 1.2, r, r * 1.4, 12, true), x, yy, stern + r * 0.9));
  y.add('engine', at(zCylinder(r * 0.86, r * 0.76, 1, 12), x, yy, stern + 0.5));
  return node(x, yy, stern);
}

/** A row of small lit ports between two points, each lying along the row. */
function ports(y: Yard, from: readonly [number, number, number], to: readonly [number, number, number], count: number, size = 1): void {
  const yaw = Math.atan2(to[0] - from[0], to[2] - from[2]);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    y.add('windows', at(new THREE.BoxGeometry(0.5 * size, 1.1 * size, 2.4 * size).rotateY(yaw), from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t));
  }
}

/** A fin: a thin blade standing `height` at its after end and swept away to nothing at its fore end. */
const fin = (aft: number, fore: number, height: number, thick = 0.8): THREE.BufferGeometry => slab([
  { z: aft, w: thick, top: height, bottom: 0 }, { z: aft + (fore - aft) * 0.42, w: thick, top: height * 0.5, bottom: 0 }, { z: fore, w: thick * 0.7, top: height * 0.05, bottom: 0 },
], 0.2);

/**
 * Nemesis-class electronic-warfare frigate, 230 m (AU). A slim hull that parts forward into two prongs, with the
 * jammer strung between them like the rungs of a ladder and the frigate gun under it; two overload tubes on the
 * outer flank of each prong; a fan of three aerial blades on the after hull and two fins canted down from the
 * quarters; two drives. Its own shape: the Cerberus frigate carries its drives on wing tips, and the Phantom is a
 * flat delta.
 */
export function buildCerberusNemesis(): BuiltShip {
  const y = yard(), { add } = y;
  // The hull, and the dark yoke where the prongs leave it.
  add('hull', slab([{ z: -104, w: 13, top: 8, bottom: 7 }, { z: -70, w: 20, top: 10, bottom: 9 }, { z: -10, w: 19, top: 9, bottom: 8 }, { z: 36, w: 16, top: 6, bottom: 6 }]));
  add('hullDark', slab([{ z: 6, w: 30, top: 3.5, bottom: 4, y: -1.5 }, { z: 32, w: 30, top: 3, bottom: 4, y: -1.5 }], 0.25));
  add('hullDark', slab([{ z: -96, w: 15, top: 2, bottom: 4, y: -6.5 }, { z: -14, w: 15, top: 2, bottom: 4, y: -6 }], 0.25));
  for (const side of [-1, 1] as const) {
    // A prong, pale above with an orange line along its back.
    add('hull', slab([{ z: 8, w: 8, top: 6, bottom: 6, x: side * 22 }, { z: 60, w: 7, top: 5, bottom: 5, x: side * 22 }, { z: 100, w: 4, top: 3, bottom: 3.5, x: side * 21 }, { z: 115, w: 1.4, top: 1.2, bottom: 1.4, x: side * 20 }]));
    add('accent', box(1.2, 0.6, 46, side * 25.5, 5.3, 44));
    // The overload tubes: a housing on the prong's outer flank and two tubes, one over the other, standing out of it.
    add('hull', slab([{ z: 26, w: 4, top: 6.5, bottom: 8.5, x: side * 31, y: -1 }, { z: 60, w: 4, top: 6, bottom: 8, x: side * 31, y: -1 }], 0.25));
    for (const yy of [1.6, -5.2]) tube(y, side * 31, yy, 68, 2.5, 20);
    // A fin canted down and out from the quarter, with its edge lit.
    add('hull', at(fin(-102, -52, 28).rotateZ(side * (Math.PI - 0.95)), side * 15, -3, 0));
    add('accent', at(box(1.9, 1.4, 16, 0, 26.5, -94).rotateZ(side * (Math.PI - 0.95)), side * 15, -3, 0));
    add('accent', box(0.8, 3, 44, side * 19.7, 0.5, -42));
    ports(y, [side * 20.2, 4.2, -66], [side * 19.3, 3.8, -14], 7);
  }
  // The jammer between the prongs: a spine with rungs across the gap, lit nodes on the rungs.
  add('hullDark', slab([{ z: 34, w: 2.6, top: 2.4, bottom: 2.4 }, { z: 84, w: 2, top: 1.8, bottom: 1.8 }], 0.2));
  for (const [i, z] of [44, 54, 64, 74].entries()) {
    add('hullDark', box(28.5 - i * 0.4, 1.3, 1.8, 0, 0.6, z));
    for (const x of [-9, 9]) add('accent', box(2.2, 1.9, 2.4, x, 0.6, z));
  }
  add('windows', box(1.6, 0.7, 44, 0, 2.6, 58));
  // The frigate gun, under the spine.
  add('hullDark', at(zCylinder(1.5, 2.3, 50, 8), 0, -4, 54));
  // Bridge: a dark blister with a lit slit at its front.
  add('hullDark', round([{ z: -32, w: 1, top: 1, bottom: 1, y: 9 }, { z: -22, w: 6.5, top: 5.5, bottom: 2, y: 9 }, { z: 2, w: 6.5, top: 5, bottom: 2, y: 9 }, { z: 16, w: 1, top: 1, bottom: 1, y: 8.5 }], 8));
  add('windows', box(8, 0.9, 1, 0, 12.4, 6.5));
  // GARDIAN domes abaft the bridge.
  for (const x of [-7, 7]) dome(y, x, 9.6, -48, 2.8);
  // The aerials: three dark blades fanned on the after hull, orange at their tips.
  for (const lean of [-0.72, 0, 0.72]) {
    add('hullDark', at(fin(-100, -58, 34).rotateZ(lean), 0, 8.5, 0));
    add('accent', at(box(1.9, 1.6, 9, 0, 33, -96).rotateZ(lean), 0, 8.5, 0));
  }
  const nodes = [drive(y, 6.5, 0, -115, 4.8), drive(y, -6.5, 0, -115, 4.8)];
  const built = assemble(y.parts, 'cerberus', nodes, 2.3, node(0, -4, 79), GLOW);
  built.group.name = 'Nemesis-class electronic-warfare frigate - Cerberus (AU)';
  return built;
}

/**
 * Atlas-class heavy cruiser, 680 m (AU). A deep keel hull between two armoured shoulders that stand off it across a
 * dark seam; the spinal accelerator's twin rails on the bow's back and the Thanix cannon slung under the bow from a
 * keel fin; two rapid turrets on each shoulder's back; a stepped citadel aft with
 * the GARDIAN domes on its roof; four drives in a black stern block under two tall fins. Broad and blunt where the
 * cruiser of the line is a dart.
 */
export function buildCerberusAtlas(): BuiltShip {
  const y = yard(), { add } = y;
  // The keel hull, and the dark structure that shows in the seams between it and the shoulders.
  add('hull', slab([
    { z: -300, w: 42, top: 34, bottom: 38 }, { z: -140, w: 48, top: 38, bottom: 42 }, { z: 80, w: 40, top: 32, bottom: 40 }, { z: 220, w: 26, top: 20, bottom: 32 },
    { z: 296, w: 12, top: 9, bottom: 18, y: -2 }, { z: 316, w: 5, top: 3, bottom: 8, y: -4 },
  ]));
  add('hullDark', slab([{ z: -160, w: 74, top: 16, bottom: 28, y: -4 }, { z: 60, w: 72, top: 14, bottom: 26, y: -4 }, { z: 214, w: 44, top: 8, bottom: 18, y: -4 }], 0.25));
  add('hullDark', slab([{ z: -280, w: 30, top: 3, bottom: 5, y: -42 }, { z: 60, w: 26, top: 3, bottom: 5, y: -41 }], 0.25));
  // The black brow on the bow's back, and an orange line down the hull's.
  add('hullDark', slab([{ z: 100, w: 20, top: 1, bottom: 0.6, y: 30.7 }, { z: 220, w: 14, top: 1, bottom: 0.6, y: 20.5 }, { z: 290, w: 6, top: 1, bottom: 0.6, y: 8.6 }], 0.1));
  add('accent', slab([{ z: -44, w: 3, top: 0.8, bottom: 0.4, y: 35.7 }, { z: 78, w: 3, top: 0.8, bottom: 0.4, y: 32.4 }], 0.1));
  /** A shoulder's outer face at a station along it. */
  const face = (z: number): number => (z > 20 ? 110 - (z - 20) / 150 * 4 : 110 + (z - 20) / 100 * 4);
  for (const side of [-1, 1] as const) {
    // A shoulder: pale armour standing off the keel hull, a black panel on its back between the turrets and a black
    // strake along its lower edge.
    add('hull', slab([
      { z: 236, w: 9, top: 12, bottom: 18, x: side * 68 }, { z: 170, w: 22, top: 30, bottom: 36, x: side * 84 }, { z: 20, w: 24, top: 34, bottom: 40, x: side * 86 },
      { z: -80, w: 22, top: 30, bottom: 36, x: side * 84 }, { z: -134, w: 12, top: 18, bottom: 22, x: side * 72 },
    ]));
    add('hullDark', slab([{ z: 46, w: 10, top: 0.9, bottom: 0.4, x: side * 85.6, y: 33.4 }, { z: -16, w: 10, top: 0.9, bottom: 0.4, x: side * 85.2, y: 32.7 }], 0.1));
    add('hullDark', slab([{ z: 180, w: 4, top: 5, bottom: 5, x: side * 103.5, y: -30 }, { z: 20, w: 4, top: 5, bottom: 5, x: side * 107.5, y: -34 }, { z: -80, w: 4, top: 5, bottom: 5, x: side * 103.5, y: -30 }], 0.25));
    // The flash along its outer face, and ports.
    add('accent', slab([{ z: 162, w: 0.6, top: 3.5, bottom: 3.5, x: side * (face(162) + 0.4), y: 17 }, { z: 24, w: 0.6, top: 3.5, bottom: 3.5, x: side * (face(24) + 0.4), y: 13 }], 0.1));
    add('accent', slab([{ z: 0, w: 0.6, top: 3, bottom: 3, x: side * (face(0) + 0.4), y: 13 }, { z: -74, w: 0.6, top: 3, bottom: 3, x: side * (face(-74) + 0.4), y: 9 }], 0.1));
    ports(y, [side * (face(150) + 0.4), -18, 150], [side * (face(30) + 0.4), -20, 30], 9, 1.6);
    ports(y, [side * (face(0) + 0.4), -20, 0], [side * (face(-70) + 0.4), -18, -70], 6, 1.6);
    turret(y, side * 84, 32.4, 70, 11, 3);
    turret(y, side * 84, 31.4, -40, 11, 3);
    // The quarter: an armour block over the outboard drives, a tall fin on it.
    add('hull', slab([{ z: -146, w: 15, top: 24, bottom: 28, x: side * 60 }, { z: -292, w: 17, top: 27, bottom: 31, x: side * 58 }]));
    add('hullDark', at(fin(-326, -200, 72, 1.6), side * 60, 25, 0));
    add('accent', box(3.6, 2.4, 26, side * 60, 95, -314));
    ports(y, [side * 75.4, 2, -160], [side * 75.4, 2, -280], 8, 1.6);
    ports(y, [side * 45.6, 12, 60], [side * 31.6, 8, 200], 8, 1.6);
    // A spinal rail.
    add('hullDark', slab([{ z: 190, w: 3, top: 3.5, bottom: 3.5, x: side * 6.5, y: 12 }, { z: 340, w: 1.5, top: 2, bottom: 2, x: side * 5, y: 12 }], 0.2));
    add('windows', box(0.8, 3, 110, side * 14.4, -44, 150));
  }
  add('hullDark', at(zCylinder(2.6, 3.6, 70, 8), 0, 12, 290));
  // The Thanix cannon: a housing under the keel, hung from a fin, its barrel ringed and its throat lit.
  add('hullDark', slab([{ z: 56, w: 14, top: 10, bottom: 10, y: -46 }, { z: 230, w: 12, top: 9, bottom: 9, y: -42 }, { z: 262, w: 8, top: 6, bottom: 6, y: -40 }]));
  add('hullDark', slab([{ z: 150, w: 5, top: 16, bottom: 2, y: -36 }, { z: 276, w: 3.5, top: 16, bottom: 2, y: -37 }], 0.2));
  add('hullDark', at(zCylinder(4, 5.6, 66, 10), 0, -40, 289));
  for (const z of [270, 288, 306]) add('accent', ring(5.4 - (z - 270) * 0.03, 1, 0, -40, z, 12));
  add('windows', at(zCylinder(2.8, 2.8, 1.2, 10), 0, -40, 322));
  // The citadel: two tiers, glass across the raked front of each, masts, and the GARDIAN domes on its roof.
  add('hull', slab([{ z: -70, w: 14, top: 6, bottom: 4, y: 38 }, { z: -100, w: 26, top: 22, bottom: 4, y: 38 }, { z: -230, w: 28, top: 22, bottom: 4, y: 38 }, { z: -262, w: 20, top: 8, bottom: 4, y: 38 }]));
  add('hullDark', slab([{ z: -122, w: 12, top: 4, bottom: 2, y: 61 }, { z: -140, w: 18, top: 12, bottom: 2, y: 61 }, { z: -206, w: 18, top: 12, bottom: 2, y: 61 }, { z: -222, w: 12, top: 4, bottom: 2, y: 61 }]));
  add('windows', at(new THREE.BoxGeometry(34, 2.8, 1.2).rotateX(-1.08), 0, 54.2, -88));
  add('windows', at(new THREE.BoxGeometry(24, 2.4, 1.2).rotateX(-1.15), 0, 69.6, -131));
  for (const [x, z] of [[0, -150], [-9, -172], [9, -172], [-9, -194], [9, -194]] as const) dome(y, x, 73, z, 3.4);
  for (const [x, h] of [[-13, 16], [13, 10]] as const) add('hullDark', box(1.4, h, 1.4, x, 73 + h / 2, -212));
  // The stern block and its four drives.
  add('hullDark', slab([{ z: -286, w: 64, top: 30, bottom: 36 }, { z: -332, w: 58, top: 26, bottom: 32 }], 0.25));
  const nodes = [18, -18, 46, -46].map((x) => drive(y, x, -3, -340, 11.5));
  const built = assemble(y.parts, 'cerberus', nodes, 6.8, node(0, 12, 340), GLOW);
  built.group.name = 'Atlas-class heavy cruiser - Cerberus (AU)';
  return built;
}

/**
 * Centurion-class strike carrier, 640 m (AU). A flat, broad upper hull drawn to a chisel bow, with a dark recovery
 * strip down its back and its bridge on the centre line aft; under each flank a black hangar pod whose mouth,
 * lit and rimmed in orange, opens forward a little ahead of amidships, where the simulator's fighters leave a
 * carrier of no special pattern (carrierBays.ts: a bay low on either flank). Sentry turrets along the deck's edges,
 * a rapid turret on each quarter, the GARDIAN domes round the bridge; three drives; two fins canted outboard.
 */
export function buildCerberusCarrier(): BuiltShip {
  const y = yard(), { add } = y;
  const deck: LoftStation[] = [
    { z: -300, w: 74, top: 16, bottom: 18, y: 8 }, { z: -80, w: 82, top: 18, bottom: 20, y: 8 }, { z: 120, w: 66, top: 16, bottom: 18, y: 8 }, { z: 250, w: 36, top: 10, bottom: 12, y: 6 },
    { z: 320, w: 9, top: 3, bottom: 5, y: 2 },
  ];
  add('hull', slab(deck));
  // The black cap on the bow.
  add('hullDark', slab([{ z: 262, w: 32, top: 9.6, bottom: 11.4, y: 5.4 }, { z: 320.4, w: 9.6, top: 3.5, bottom: 5.5, y: 2 }]));
  // The recovery strip, its centre line and its edge lights.
  const strip = (w: number, lift: number): LoftStation[] => [{ z: -70, w, top: lift, bottom: 0.4, y: 26.2 }, { z: 120, w: w * 0.92, top: lift, bottom: 0.4, y: 24.2 }, { z: 244, w: w * 0.56, top: lift, bottom: 0.4, y: 16.5 }];
  add('hullDark', slab(strip(24, 0.7), 0.1));
  add('accent', slab(strip(1.2, 1.1), 0.1));
  for (const side of [-1, 1] as const) {
    ports(y, [side * 20, 27.2, -60], [side * 18.4, 25.2, 116], 12, 1.5);
    // The black prow under the bow, and the keel between the pods.
    add('accent', slab([{ z: -260, w: 0.6, top: 2.2, bottom: 2.2, x: side * 78.6, y: 12 }, { z: -84, w: 0.6, top: 2.2, bottom: 2.2, x: side * 82.4, y: 12 }, { z: 110, w: 0.6, top: 2.2, bottom: 2.2, x: side * 67.4, y: 12 }], 0.1));
    ports(y, [side * 80.4, 4, -240], [side * 82.6, 4, -90], 10, 1.6);
    ports(y, [side * 81.6, 4, -70], [side * 68.6, 4, 100], 11, 1.6);
    // A hangar pod: black, a pale plate on its outer face, and its mouth.
    add('hullDark', slab([{ z: -250, w: 22, top: 13, bottom: 14, x: side * 44, y: -24 }, { z: 46, w: 22, top: 13, bottom: 14, x: side * 44, y: -24 }], 0.22));
    add('hull', slab([{ z: -236, w: 1.6, top: 13.5, bottom: 9, x: side * 66.4, y: -24 }, { z: 30, w: 1.6, top: 13.5, bottom: 9, x: side * 66.4, y: -24 }], 0.2));
    add('accent', box(1, 2, 180, side * 68.2, -20, -90));
    add('windows', box(32, 17, 1.6, side * 44, -24.5, 46.4));
    for (const [w, h, dx, dy] of [[38, 1.8, 0, 9.6], [38, 1.8, 0, -10.6], [1.8, 20, 19, -0.5], [1.8, 20, -19, -0.5]] as const) add('accent', box(w, h, 2.4, side * 44 + dx, -24 + dy, 47.2));
    // Guide lights under the hull ahead of the mouth, for craft coming out.
    for (let i = 0; i < 7; i++) add('windows', box(3, 0.7, 7, side * (44 - i * 1.2), -8.6 + i * 0.36, 64 + i * 19));
    // Sentry turrets along the deck's edge, a rapid turret on the quarter.
    for (const z of [-30, 30, 90]) turret(y, side * 62, 26.2 - (z + 30) * 0.008, z, 6.5);
    turret(y, side * 58, 24.2, -250, 9.5, 3);
    // A fin canted outboard, orange at its tip.
    add('hullDark', at(fin(-306, -214, 48, 1.5).rotateZ(-side * 0.36), side * 68, 23, 0));
    add('accent', at(box(3.4, 2.2, 22, 0, 47, -296).rotateZ(-side * 0.36), side * 68, 23, 0));
    for (const z of [-110, -150, -190]) dome(y, side * 29, 25.6, z, 3.2);
  }
  add('hullDark', slab([{ z: 196, w: 30, top: 3, bottom: 7, y: -7 }, { z: 318, w: 8, top: 2, bottom: 3, y: -3 }], 0.25));
  add('hullDark', slab([{ z: -284, w: 22, top: 10, bottom: 14, y: -14 }, { z: 100, w: 18, top: 8, bottom: 10, y: -12 }, { z: 204, w: 8, top: 4, bottom: 6, y: -8 }], 0.25));
  // The bridge: a block on the centre line aft, a smaller one on it, glass across the front of each, a mast.
  add('hull', slab([{ z: -88, w: 11, top: 6, bottom: 2, y: 26 }, { z: -112, w: 20, top: 22, bottom: 2, y: 26 }, { z: -190, w: 20, top: 22, bottom: 2, y: 26 }, { z: -214, w: 14, top: 10, bottom: 2, y: 26 }]));
  add('hullDark', slab([{ z: -128, w: 11, top: 9, bottom: 1, y: 49 }, { z: -176, w: 11, top: 9, bottom: 1, y: 49 }], 0.3));
  add('windows', at(new THREE.BoxGeometry(28, 2.6, 1.4).rotateX(-0.42), 0, 42, -105.5));
  add('windows', box(16, 2, 1.2, 0, 54.5, -127.6));
  add('hullDark', box(1.4, 18, 1.4, 0, 67, -168));
  // The stern block and its three drives.
  add('hullDark', slab([{ z: -292, w: 62, top: 14, bottom: 16, y: 6 }, { z: -314, w: 56, top: 12, bottom: 14, y: 6 }], 0.25));
  const nodes = [0, 36, -36].map((x) => drive(y, x, 6, -320, 10.5));
  const built = assemble(y.parts, 'cerberus', nodes, 6.4, undefined, GLOW);
  built.group.name = 'Centurion-class strike carrier - Cerberus (AU)';
  return built;
}

/**
 * Guardian-class defence platform, 320 m (AU): a gun, and what a gun needs. The siege accelerator's two rails run
 * the length of it, braced by rings, with the coils lit between them; they pass through an eight-sided armoured
 * cradle from which four barrier vanes stand out in a cross; abaft the cradle is the reactor, ringed by the
 * GARDIAN domes, and one station-keeping thruster. A sentry turret stands on the cradle and one hangs under it.
 * It has no bow, bridge or drives to be taken for a ship's.
 */
export function buildCerberusDefencePlatform(): BuiltShip {
  const y = yard(), { add } = y;
  // The rails, the dark liner between them, and the coils along it.
  for (const side of [-1, 1]) add('hull', slab([{ z: -30, w: 5, top: 9, bottom: 9, x: side * 8 }, { z: 118, w: 4, top: 7, bottom: 7, x: side * 7 }, { z: 160, w: 2.4, top: 4.4, bottom: 4.4, x: side * 5.6 }], 0.25));
  add('hullDark', box(8, 11, 170, 0, 0, 62));
  for (const z of [22, 44, 66, 88, 110, 130]) for (const yy of [-5.9, 5.9]) add('windows', box(4.4, 0.8, 9, 0, yy, z));
  for (const [z, r] of [[26, 16.2], [64, 15.2], [100, 13.8], [134, 11]] as const) add('hullDark', ring(r, 2.2, 0, 0, z));
  add('accent', ring(7.6, 1.3, 0, 0, 157, 12));
  // The cradle: eight-sided, a dark collar at its fore face, an orange band round its after end.
  add('hull', slab([{ z: -80, w: 35, top: 35, bottom: 35 }, { z: -6, w: 35, top: 35, bottom: 35 }], 0.42));
  add('hullDark', slab([{ z: -8, w: 27, top: 27, bottom: 27 }, { z: 16, w: 16, top: 16, bottom: 16 }], 0.42));
  add('accent', slab([{ z: -74, w: 35.5, top: 35.5, bottom: 35.5 }, { z: -68, w: 35.5, top: 35.5, bottom: 35.5 }], 0.42));
  for (const side of [-1, 1]) ports(y, [side * 35.4, 4, -60], [side * 35.4, 4, -16], 6, 1.4);
  // The barrier vanes: four blades in a cross, pale with a dark panel let in and an orange edge at the tip.
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2;
    add('hull', slab([{ z: -72, w: 2.6, top: 62, bottom: 0, y: 30 }, { z: -26, w: 2.6, top: 62, bottom: 0, y: 30 }, { z: 6, w: 2, top: 24, bottom: 0, y: 30 }], 0.2).rotateZ(a));
    add('hullDark', box(6.4, 30, 34, 0, 62, -50).rotateZ(a));
    add('accent', box(6.8, 2.4, 44, 0, 91, -50).rotateZ(a));
  }
  turret(y, 0, 35, -30, 6.5);
  turret(y, 0, -35, -30, 6.5, 2.4, Math.PI);
  // The reactor, banded, with the GARDIAN domes round it; and the thruster that holds the platform's station.
  add('hullDark', round([{ z: -78, w: 20, top: 20 }, { z: -100, w: 27, top: 27 }, { z: -126, w: 22, top: 22 }, { z: -144, w: 9, top: 9 }], 12, 2));
  add('accent', ring(27.4, 1.3, 0, 0, -100));
  for (let i = 0; i < 4; i++) dome(y, 0, 25.4, -112, 3.6, 0, i * Math.PI / 2);
  add('hullDark', at(zCylinder(8, 10, 18, 10), 0, 0, -150));
  add('engine', at(zCylinder(5.6, 5, 1, 10), 0, 0, -159.5));
  const built = assemble(y.parts, 'cerberus', [node(0, 0, -160)], 3.2, node(0, 0, 160), GLOW);
  built.glowScales = [0.45];
  built.group.name = 'Guardian-class defence platform - Cerberus (AU)';
  return built;
}

/**
 * Engineer-class sentry battery, 210 m (AU): weapons on a frame, and nothing that is not a weapon or the frame. A
 * spine of three longerons through six-sided rings; at its head a cross-beam with a block of two heavy torpedo
 * cells on each end; an overload tube on a strut above the spine and one below; amidships four outriggers in a
 * cross, a sentry turret on each of the upper pair and a rapid light turret on each of the lower; aft, a fire-control module with the GARDIAN domes, two radiator panels and one
 * station-keeping thruster.
 */
export function buildCerberusSentryBattery(): BuiltShip {
  const y = yard(), { add } = y;
  // The spine.
  for (const [x, yy] of [[0, 7], [-6.2, -3.8], [6.2, -3.8]] as const) add('hullDark', at(zCylinder(1.7, 1.7, 150, 6), x, yy, 15));
  for (const z of [-48, -20, 8, 36, 64, 86]) add('hullDark', at(new THREE.TorusGeometry(9.4, 1.3, 5, 6), 0, 0, z));
  // The head: a cross-beam, and a block of two cells on each end of it.
  add('hullDark', box(62, 5, 8, 0, 0, 66));
  for (const side of [-1, 1] as const) {
    add('hull', slab([{ z: 44, w: 13, top: 16, bottom: 16, x: side * 36 }, { z: 99, w: 12.4, top: 15.4, bottom: 15.4, x: side * 36 }], 0.2));
    add('hullDark', box(1, 20, 40, side * 49.3, 0, 70));
    add('accent', box(1.3, 2.4, 40, side * 49.4, 11, 70));
    for (const yy of [7.6, -7.6]) tube(y, side * 36, yy, 104, 5.4, 10);
    // A radiator panel on the module: pale, a dark face let in, an orange outer edge.
    add('hull', box(40, 1.4, 30, side * 32, 0, -76));
    add('hullDark', box(30, 1.9, 22, side * 34, 0, -76));
    add('accent', box(1.2, 2, 30, side * 52.2, 0, -76));
    ports(y, [side * 12.4, 3, -92], [side * 12.4, 3, -58], 5, 1.3);
  }
  // The overload tubes, on struts above and below the spine.
  for (const up of [-1, 1]) {
    add('hullDark', box(3.6, 22, 5, 0, up * 18, 40));
    add('hull', slab([{ z: 16, w: 6, top: 5, bottom: 5, y: up * 30 }, { z: 60, w: 5.4, top: 4.6, bottom: 4.6, y: up * 30 }], 0.3));
    tube(y, 0, up * 30, 68, 2.7, 16);
  }
  // The outriggers: four arms in a cross, a sentry turret standing on the end of each.
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2;
    add('hullDark', box(3.6, 32, 3.6, 0, 24, -20).rotateZ(a));
    add('hull', at(new THREE.CylinderGeometry(8.5, 8.5, 2.6, 8), 0, 40, -20).rotateZ(a));
    // The upper pair carry sentry turrets; the lower pair, rapid light turrets, larger and longer in the barrel.
    if (i < 2) turret(y, 0, 41.3, -20, 6.2, 2.4, 0, a); else turret(y, 0, 41.3, -20, 7.2, 3, 0, a);
  }
  // The fire-control module, its domes above and below, and the thruster.
  add('hull', slab([{ z: -96, w: 12, top: 12, bottom: 12 }, { z: -52, w: 12, top: 12, bottom: 12 }], 0.36));
  add('accent', slab([{ z: -60, w: 12.4, top: 12.4, bottom: 12.4 }, { z: -56, w: 12.4, top: 12.4, bottom: 12.4 }], 0.36));
  dome(y, 0, 12, -70, 3.2);
  dome(y, 0, -12, -70, 3.2, Math.PI);
  add('hullDark', at(zCylinder(5.6, 7, 9, 10), 0, 0, -100));
  add('engine', at(zCylinder(4.2, 3.8, 1, 10), 0, 0, -104.5));
  const built = assemble(y.parts, 'cerberus', [node(0, 0, -105)], 2.1, undefined, GLOW);
  built.glowScales = [0.4];
  built.group.name = 'Engineer-class sentry battery - Cerberus (AU)';
  return built;
}

export const CERBERUS_EXPANSION_BUILDERS: Record<string, () => BuiltShip> = {
  cerberus_nemesis: buildCerberusNemesis,
  cerberus_atlas: buildCerberusAtlas,
  cerberus_carrier: buildCerberusCarrier,
  cerberus_defence_platform: buildCerberusDefencePlatform,
  cerberus_sentry_battery: buildCerberusSentryBattery,
};
