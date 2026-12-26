import * as THREE from 'three';
import { ALLIANCE_EXPANSION_SHIPS } from '@/data/allianceExpansion';
import { zCylinder } from '../geometry';
import { assemble, newParts, type Parts } from './alliance';
import { buildFighter, type FighterSpec } from './fighterKit';
import { loft, type LoftStation } from './loft';
import type { BuiltShip } from './types';

/**
 * Models for the classes in data/allianceExpansion.ts, by class id. Merged into the model registry (ships/index.ts).
 *
 * None of these seven has a canon shape. The owner's atlas says so of the one canon type among them (ME-013, the
 * interceptor: "canon role; separate design unresolved") and the rest are the simulator's inventions. Every hull
 * here is therefore the simulator's own shape, a labelled adaptation, drawn from no picture: nothing in the atlas
 * was used for them but its written guidance (Javelin racks are "paired or grouped tubes" whose "launch positions"
 * are "attached to actual geometry"; radiators and sensors are given "a functional location"). They are in the
 * navy's colours and manner as this project already draws it: pale slab armour with its edges cut off over dark
 * structure, a spinal gun run out ahead of the bow, blue flashes, blue drives.
 *
 * Hulls are laid out in metres (x across, y up, z forward, the bow at +z) and scaled to render units at the end.
 * Each turret, torpedo rack, tube cluster, gun house and GARDIAN blister is drawn at the offset of its hardpoint
 * in the class's data, read from there: `fit` walks the hardpoints and draws the mount each one is.
 */
type Layer = keyof Parts;
type P3 = readonly [number, number, number];

/** Metres to render units. */
const UNIT = 0.01;
const rad = (degrees: number): number => degrees * Math.PI / 180;

/** Where a hull is put together: geometry is handed over in metres and kept in render units. */
interface Yard { parts: Parts; add: (layer: Layer, ...gs: THREE.BufferGeometry[]) => void }
const yard = (): Yard => {
  const parts = newParts();
  return { parts, add: (layer, ...gs) => { for (const g of gs) parts[layer].push(g.scale(UNIT, UNIT, UNIT)); } };
};

/** A slab of armour through stations along z, its four long edges cut off. */
const slab = (stations: LoftStation[], chamfer = 0.3): THREE.BufferGeometry => loft(stations, { section: 'chamfer', chamfer });
const box = (w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
/** A cylinder along z from `z0` to `z1`, of radius `rBack` at `z0` and `rFront` at `z1`. */
const tube = (rFront: number, rBack: number, z0: number, z1: number, x = 0, y = 0, sides = 10, open = false): THREE.BufferGeometry =>
  zCylinder(rFront, rBack, z1 - z0, sides, open).translate(x, y, (z0 + z1) / 2);
/** An upright drum from `y0` to `y1`, of radius `rBottom` at `y0` and `rTop` at `y1`. */
const drum = (rTop: number, rBottom: number, y0: number, y1: number, x = 0, z = 0, sides = 16): THREE.BufferGeometry =>
  new THREE.CylinderGeometry(rTop, rBottom, y1 - y0, sides).translate(x, (y0 + y1) / 2, z);
/** A girder of rectangular section from one point to another. */
function strut(a: P3, b: P3, width: number, height: number): THREE.BufferGeometry {
  const way = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), length = way.length();
  const g = new THREE.BoxGeometry(width, height, length);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), way.normalize()));
  return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}
/** A flat plate from an outline in plan (x across, z along), its upper face at `yTop`. */
function planPlate(points: readonly (readonly [number, number])[], yTop: number, thickness: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z)));
  // The shape's y becomes the hull's z; the plate is extruded downward from its upper face.
  return new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 1 }).rotateX(Math.PI / 2).translate(0, yTop, 0);
}
/** A flat ring about the vertical axis, of `sides` straight faces, one of them square to each axis. */
function annulus(rInner: number, rOuter: number, y0: number, y1: number, sides = 16): THREE.BufferGeometry {
  const polygon = (r: number): THREE.Vector2[] => Array.from({ length: sides }, (_, i) => { const a = (i + 0.5) / sides * Math.PI * 2; return new THREE.Vector2(Math.sin(a) * r, Math.cos(a) * r); });
  const shape = new THREE.Shape(polygon(rOuter));
  shape.holes.push(new THREE.Path(polygon(rInner)));
  return new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 }).rotateX(Math.PI / 2).translate(0, y1, 0);
}
/** Let a wing hang: every vertex further out than `from` drops by `fall` for each metre beyond it. */
function droop(g: THREE.BufferGeometry, from: number, fall: number): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - fall * Math.max(0, Math.abs(p.getX(i)) - from));
  p.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}
/** A row of small lit ports from one point to another, each lying along the row. */
function ports(y: Yard, from: P3, to: P3, count: number, size = 1): void {
  const yaw = Math.atan2(to[0] - from[0], to[2] - from[2]);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    y.add('windows', new THREE.BoxGeometry(0.9 * size, 1.1 * size, 2.6 * size).rotateY(yaw)
      .translate(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t));
  }
}
/** A thin flash of the navy's blue along a flank that runs from (`x0`, `z0`) to (`x1`, `z1`) at height `yMid`. */
const flash = (side: number, x0: number, z0: number, x1: number, z1: number, yMid: number, height: number): THREE.BufferGeometry =>
  slab([{ z: z0, w: 0.35, top: height / 2, bottom: height / 2, x: side * x0, y: yMid }, { z: z1, w: 0.35, top: height / 2, bottom: height / 2, x: side * x1, y: yMid }], 0.1);

// ---------------------------------------------------------------------------------------------------- the mounts

/**
 * A twin turret: a round barbette, an armoured house and two long barrels with collared muzzles. `at` is the
 * middle of its foot on the deck. It stands on a deck above the hull's middle line and hangs from one below it,
 * and its barrels lie along its hardpoint's facing.
 */
function turret(y: Yard, at: P3, facing: number, s: number): void {
  const place = (g: THREE.BufferGeometry): THREE.BufferGeometry => (at[1] < 0 ? g.rotateZ(Math.PI) : g).rotateY(rad(facing)).translate(at[0], at[1], at[2]);
  y.add('hullDark', place(new THREE.CylinderGeometry(s * 0.62, s * 0.74, s * 0.5, 12).translate(0, s * 0.25, 0)));
  y.add('hull', place(slab([{ z: -s * 0.75, w: s * 0.5, top: s * 0.24, bottom: s * 0.26 }, { z: s * 0.25, w: s * 0.52, top: s * 0.26, bottom: s * 0.26 }, { z: s * 0.9, w: s * 0.34, top: s * 0.16, bottom: s * 0.26 }]).translate(0, s * 0.76, 0)));
  for (const side of [-1, 1]) {
    y.add('hullDark', place(tube(s * 0.08, s * 0.11, s * 0.7, s * 3.5, side * s * 0.22, s * 0.72, 6)));
    y.add('accent', place(tube(s * 0.125, s * 0.125, s * 3.3, s * 3.5, side * s * 0.22, s * 0.72, 6)));
  }
}

/** Tubes to a Javelin rack, as the weapon's magazine has them. */
const RACK_TUBES = 12;

/**
 * Javelin racks: each a casing of twelve tubes, their mouths forward. `at` is the middle of the bank; where a
 * hardpoint is more than one rack they are stacked one above another about it. `columns` tubes across.
 */
function racks(y: Yard, at: P3, count: number, pitch: number, columns: 3 | 4 = 3): void {
  const rows = RACK_TUBES / columns, w = columns * pitch + pitch * 0.6, h = rows * pitch + pitch * 0.6, length = pitch * 8, gap = pitch * 0.5;
  for (let r = 0; r < count; r++) {
    const cy = at[1] + (r - (count - 1) / 2) * (h + gap), face = at[2] + length / 2;
    y.add('hull', slab([{ z: at[2] - length / 2, w: w / 2, top: h / 2, bottom: h / 2, x: at[0], y: cy }, { z: face - pitch * 0.5, w: w / 2, top: h / 2, bottom: h / 2, x: at[0], y: cy }], 0.12));
    // A band of the navy's blue round the casing, and the dark plate the tubes stand in.
    y.add('accent', box(w + pitch * 0.12, h + pitch * 0.12, pitch * 0.8, at[0], cy, at[2] - length * 0.22));
    y.add('hullDark', box(w * 0.94, h * 0.94, pitch * 0.5, at[0], cy, face - pitch * 0.3));
    for (let c = 0; c < columns; c++) for (let row = 0; row < rows; row++) {
      const tx = at[0] + (c - (columns - 1) / 2) * pitch, ty = cy + (row - (rows - 1) / 2) * pitch;
      // A pale tube standing out of the plate with a dark mouth.
      y.add('hull', tube(pitch * 0.4, pitch * 0.4, face - pitch * 0.3, face + pitch * 0.35, tx, ty, 6));
      y.add('hullDark', tube(pitch * 0.27, pitch * 0.27, face + pitch * 0.3, face + pitch * 0.42, tx, ty, 6));
    }
  }
}

/**
 * GARDIAN blisters: a dark collar, a pale dome and a lit lens, standing on the surface at `at` (hanging from it
 * below the hull's middle line). A hardpoint of several is a row of them, along the hull or across it.
 */
function gardian(y: Yard, at: P3, count: number, r: number, across = false): void {
  const up = at[1] < 0 ? -1 : 1;
  for (let i = 0; i < count; i++) {
    const d = (i - (count - 1) / 2) * r * 3.4, x = at[0] + (across ? d : 0), z = at[2] + (across ? 0 : d);
    y.add('hullDark', new THREE.CylinderGeometry(r * 1.15, r * 1.3, r * 0.7, 8).translate(x, at[1] + up * r * 0.35, z));
    y.add('hull', new THREE.SphereGeometry(r, 8, 6).translate(x, at[1] + up * r * 0.8, z));
    y.add('windows', new THREE.SphereGeometry(r * 0.36, 6, 4).translate(x, at[1] + up * r * 1.72, z));
  }
}

/** A cluster of long torpedo tubes, two by two, their mouths at `at` and their length running aft of it. */
function torpedoTubes(y: Yard, at: P3, count: number, r: number, length: number): void {
  const pitch = r * 2.7;
  for (let i = 0; i < count; i++) {
    const x = at[0] + ((i % 2) - 0.5) * pitch, cy = at[1] + (Math.floor(i / 2) - (Math.ceil(count / 2) - 1) / 2) * pitch;
    y.add('hullDark', tube(r, r, at[2] - length, at[2], x, cy, 8));
    y.add('accent', tube(r * 1.2, r * 1.2, at[2] - r * 1.4, at[2] - r * 0.4, x, cy, 8));
  }
}

/** A broadside gun house on a flank: an armoured housing and a short barrel pointing where its hardpoint faces. */
function gunHouse(y: Yard, at: P3, facing: number, s: number): void {
  const place = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.rotateY(rad(facing)).translate(at[0], at[1], at[2]);
  y.add('hull', place(slab([{ z: -s * 0.5, w: s * 1.3, top: s * 0.5, bottom: s * 0.5 }, { z: s * 0.35, w: s * 1.0, top: s * 0.38, bottom: s * 0.38 }])));
  y.add('hullDark', place(tube(s * 0.13, s * 0.17, s * 0.2, s * 1.5, 0, 0, 6)));
  y.add('accent', place(tube(s * 0.2, s * 0.2, s * 1.3, s * 1.5, 0, 0, 6)));
}

/** A hangar's mouth: a dark opening with a strip of light on its sill and a pale frame, facing `yaw` off the bow. */
function hangarMouth(y: Yard, at: P3, yaw: number, w: number, h: number): void {
  const place = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.rotateY(yaw).translate(at[0], at[1], at[2]);
  y.add('hull', place(box(w * 1.16, h * 1.3, 2.4, 0, 0, 0)));
  y.add('hullDark', place(box(w, h, 3.2, 0, 0, 0.2)));
  y.add('windows', place(box(w * 0.86, h * 0.12, 3.6, 0, -h * 0.36, 0.2)));
  y.add('accent', place(box(w * 0.1, h, 3.5, 0, 0, 0.2)));
}

interface MountSizes { turret?: number; rack?: number; rackColumns?: 3 | 4; gardian?: number; gardianAcross?: boolean; tubes?: readonly [radius: number, length: number]; gunHouse?: number }

/**
 * Draw every mount the class's hardpoints give, where they give it. A spinal gun is part of its hull and is drawn
 * by the hull's builder, with its muzzle at the hardpoint.
 */
function fit(y: Yard, classId: string, size: MountSizes): void {
  for (const h of ALLIANCE_EXPANSION_SHIPS[classId].hardpoints) {
    switch (h.weaponId) {
      case 'alliance_dorsal_turret': turret(y, h.offset, h.facing, size.turret ?? 18); break;
      case 'javelin_rack': racks(y, h.offset, h.count, size.rack ?? 3.2, size.rackColumns ?? 3); break;
      case 'gardian':
      case 'alliance_station_gardian': gardian(y, h.offset, h.count, size.gardian ?? 3, size.gardianAcross ?? false); break;
      case 'alliance_platform_torpedo': torpedoTubes(y, h.offset, h.count, size.tubes?.[0] ?? 5, size.tubes?.[1] ?? 60); break;
      case 'alliance_broadside': gunHouse(y, h.offset, h.facing, size.gunHouse ?? 10); break;
      default: break;
    }
  }
}

/** Where a class's first hardpoint of a weapon is, in render units: the muzzle of its main gun. */
function muzzleOf(classId: string, weaponId: string): THREE.Vector3 {
  const h = ALLIANCE_EXPANSION_SHIPS[classId].hardpoints.find((p) => p.weaponId === weaponId)!;
  return new THREE.Vector3(h.offset[0], h.offset[1], h.offset[2]).multiplyScalar(UNIT);
}

/** A drive or thruster: a dark bell with a lit disc in it, its exhaust at z = `z`. Returns the exhaust's place. */
function nozzle(y: Yard, x: number, cy: number, z: number, r: number): THREE.Vector3 {
  y.add('hullDark', tube(r, r * 1.2, z, z + r * 1.4, x, cy, 12, true));
  y.add('engine', tube(r * 0.78, r * 0.86, z + r * 0.25, z + r * 0.45, x, cy, 12));
  return new THREE.Vector3(x, cy, z).multiplyScalar(UNIT);
}

const finish = (y: Yard, classId: string, nodes: THREE.Vector3[], muzzle?: THREE.Vector3, glowScales?: number[]): BuiltShip => {
  const built = assemble(y.parts, 'alliance', nodes, ALLIANCE_EXPANSION_SHIPS[classId].lengthM.value * UNIT, muzzle);
  built.group.name = `${ALLIANCE_EXPANSION_SHIPS[classId].name} (the simulator's own shape)`;
  if (glowScales) built.glowScales = glowScales;
  return built;
};

/** Emplacements are not ships of the line: heavy guns in dark gunmetal, with the navy's blue kept to a few flashes. */
const GUNMETAL = new THREE.MeshStandardMaterial({ color: 0x5b646d, metalness: .62, roughness: .46, envMapIntensity: .9 });
function gunmetal(built: BuiltShip): BuiltShip {
  (built.group.getObjectByName('hull') as THREE.Mesh).material = GUNMETAL;
  return built;
}

// ------------------------------------------------------------------------------------------------------ the hulls

/**
 * Alliance interceptor (the simulator's adaptation of a canon role; atlas ME-013 has no design for it). From the
 * fighter kit, and made unlike the Trident in outline: a plain delta where the Trident's wing is cranked and
 * carries booms, one drive where it has two, a six-sided fuselage, fins canted well out. Two long guns ahead of
 * the nose, which are its two gun mounts, and nothing slung beneath: it carries no torpedo. Drawn at twice its
 * length, as every piloted fighter is.
 */
export const ALLIANCE_INTERCEPTOR: FighterSpec = {
  faction: 'alliance', length: 0.3,
  body: { width: 0.14, height: 0.1, sides: 6 },
  wing: { span: 0.31, root: 0.52, tip: 0.06, sweep: 0.44, z: 0.16, rise: 0.02, stripe: true },
  engines: { count: 1, x: 0, radius: 0.064, length: 0.24 },
  fins: { count: 2, height: 0.12, root: 0.15, tip: 0.05, sweep: 0.1, x: 0.05, z: -0.25, cant: 0.6 },
  guns: { x: 0.04, y: -0.015, from: 0.2, to: 0.58, radius: 0.012 }, belly: true, flash: true, nozzles: true,
};
export const buildAllianceInterceptor = (): BuiltShip => buildFighter(ALLIANCE_INTERCEPTOR);

/**
 * Torpedo frigate (the simulator's own hull for a canon weapon; the racks follow the atlas's written guidance,
 * SYS-008). A lean chisel of a hull with a raised spine and a keel gun, and two short wings that hang a little
 * and exist to carry a twelve-tube Javelin rack each at their ends: from ahead the two blocks of tubes are the
 * ship. Two drives.
 */
export function buildAllianceTorpedoFrigate(): BuiltShip {
  const id = 'alliance_frigate_javelin', y = yard();
  y.add('hull', slab([{ z: -74, w: 10, top: 7, bottom: 6 }, { z: -30, w: 12, top: 8, bottom: 7 }, { z: 20, w: 9.5, top: 6.5, bottom: 6.5 }, { z: 60, w: 5, top: 3.5, bottom: 5 }, { z: 80, w: 1.6, top: 1.2, bottom: 3 }]));
  // Dark belly, and the keel gun in its housing under the bow.
  y.add('hullDark', slab([{ z: -70, w: 8.5, top: 2, bottom: 4, y: -8 }, { z: 30, w: 6, top: 2, bottom: 4, y: -8 }, { z: 56, w: 3, top: 1.5, bottom: 2.5, y: -7 }], 0.25));
  y.add('hullDark', tube(1.2, 1.7, 44, 87.5, 0, -5, 8));
  y.add('accent', tube(1.75, 1.75, 82, 85, 0, -5, 8));
  // Spine and bridge; the bridge's glass is a band on the spine's raked face.
  y.add('hull', slab([{ z: -62, w: 4, top: 3, bottom: 1, y: 7 }, { z: -44, w: 5.5, top: 6, bottom: 1, y: 7 }, { z: -18, w: 5.5, top: 6, bottom: 1, y: 7 }, { z: 4, w: 3.5, top: 1.5, bottom: 1, y: 7 }]));
  y.add('windows', new THREE.BoxGeometry(5.6, 0.6, 4).rotateX(0.2).translate(0, 11.15, -7.5));
  y.add('hullDark', slab([{ z: -72, w: 0.8, top: 13, bottom: 0, y: 8 }, { z: -56, w: 0.8, top: 6, bottom: 0, y: 8 }, { z: -46, w: 0.6, top: 0.6, bottom: 0, y: 8 }], 0.2));
  for (const side of [-1, 1]) {
    // The wing: swept back at its leading edge and forward at its trailing edge, hanging toward the rack.
    y.add('hull', droop(planPlate([[side * 10, 26], [side * 36.4, 7], [side * 36.4, -22], [side * 10, -44]], -1, 3), 10, 0.16));
    y.add('accent', droop(planPlate([[side * 12, 23], [side * 34, 7.2], [side * 34, 2.4], [side * 12, 18]], -0.75, 0.5), 10, 0.16));
    y.add('hullDark', droop(planPlate([[side * 12, -38], [side * 35, -19], [side * 35, -22.4], [side * 12, -42.5]], -0.75, 3.5), 10, 0.16));
    y.add('accent', flash(side, 12.1, -28, 9.9, 14, 1.5, 3));
    ports(y, [side * 12.2, -2.5, -27], [side * 10, -2.5, 15], 8, 0.8);
    ports(y, [side * 5.9, 10.2, -42], [side * 5.9, 10.2, -22], 4, 0.7);
  }
  fit(y, id, { rack: 3.2, gardian: 1.9 });
  // Drive block and two drives.
  y.add('hullDark', slab([{ z: -84, w: 11, top: 7.5, bottom: 6.5 }, { z: -70, w: 11.5, top: 8, bottom: 7 }], 0.25));
  const nodes = [1, -1].map((side) => nozzle(y, side * 5.5, 0, -87.5, 3.6));
  return finish(y, id, nodes, muzzleOf(id, 'alliance_frigate_main'));
}

/**
 * Strike cruiser (the simulator's own design). A long hull in three layers, pale belt, dark waist and pale upper
 * deck, drawn to a ram of a bow with the spinal gun's rails ahead of it; a stepped citadel amidships; a twin
 * turret on the fore deck, one on the quarterdeck trained aft and one under the keel forward; and on each flank a
 * sponson carrying two Javelin racks, one above the other. Three drives. What tells it from the cruiser of the
 * line is all of that: the line cruiser is a dart with tipped side hulls and no turret or rack anywhere.
 */
export function buildAllianceStrikeCruiser(): BuiltShip {
  const id = 'alliance_strike_cruiser', y = yard();
  // The belt.
  y.add('hull', slab([
    { z: -262, w: 36, top: 16, bottom: 22, y: -6 }, { z: -150, w: 44, top: 18, bottom: 26, y: -6 }, { z: 20, w: 42, top: 18, bottom: 26, y: -6 },
    { z: 150, w: 26, top: 13, bottom: 18, y: -6 }, { z: 225, w: 10, top: 7, bottom: 10, y: -6 }, { z: 250, w: 4, top: 3.5, bottom: 6, y: -6 },
  ]));
  // The dark waist over it, and the upper deck the turrets stand on.
  y.add('hullDark', slab([{ z: -256, w: 32, top: 4, bottom: 3, y: 14 }, { z: -100, w: 37, top: 4, bottom: 3, y: 14 }, { z: 60, w: 34, top: 4, bottom: 3, y: 14 }, { z: 170, w: 16, top: 3, bottom: 3, y: 10 }, { z: 205, w: 7, top: 2, bottom: 2, y: 5 }], 0.2));
  y.add('hull', slab([{ z: -240, w: 28, top: 8, bottom: 8, y: 26 }, { z: -100, w: 33, top: 8, bottom: 8, y: 26 }, { z: 60, w: 30, top: 8, bottom: 8, y: 26 }, { z: 150, w: 17, top: 8, bottom: 8, y: 26 }, { z: 188, w: 6, top: 3, bottom: 6, y: 22 }]));
  // The keel: dark structure the keel turret hangs from, deepest amidships.
  y.add('hullDark', slab([{ z: -230, w: 20, top: 4, bottom: 4, y: -30 }, { z: -60, w: 24, top: 4, bottom: 4, y: -30 }, { z: 72, w: 22, top: 4, bottom: 2, y: -30 }, { z: 150, w: 10, top: 2, bottom: 2, y: -24 }], 0.25));
  // The main gun: two rails ahead of the ram and the muzzle between them.
  for (const side of [-1, 1]) y.add('hullDark', slab([{ z: 196, w: 3.2, top: 3, bottom: 3, x: side * 6.5, y: -4 }, { z: 280, w: 1.3, top: 1.4, bottom: 1.4, x: side * 5, y: -4 }], 0.2));
  y.add('hullDark', tube(3, 3.8, 222, 270, 0, -4, 8));
  y.add('accent', tube(4.1, 4.1, 262, 268, 0, -4, 8));
  // The citadel: two tiers and a mast, the bridge's glass across the face of each tier.
  y.add('hull', slab([{ z: -112, w: 19, top: 7, bottom: 7, y: 41 }, { z: -2, w: 19, top: 7, bottom: 7, y: 41 }, { z: 14, w: 13, top: 3, bottom: 7, y: 41 }]));
  y.add('hull', slab([{ z: -92, w: 13, top: 7, bottom: 7, y: 55 }, { z: -30, w: 13, top: 7, bottom: 7, y: 55 }, { z: -18, w: 9, top: 3, bottom: 7, y: 55 }]));
  y.add('hullDark', slab([{ z: -100, w: 15, top: 1.5, bottom: 1.5, y: 48 }, { z: -8, w: 15, top: 1.5, bottom: 1.5, y: 48 }], 0.2));
  y.add('windows', new THREE.BoxGeometry(22, 0.6, 5).rotateX(0.245).translate(0, 46.4, 6));
  y.add('windows', new THREE.BoxGeometry(14, 0.6, 4).rotateX(0.32).translate(0, 60.4, -24));
  y.add('hullDark', box(2.4, 26, 2.4, 0, 75, -82));
  y.add('hullDark', box(14, 1.6, 1.6, 0, 80, -82));
  y.add('accent', box(26.6, 5, 30, 0, 55, -62));
  // Barbette decks under the turrets, so that each stands on armour and not on the deck's edge.
  y.add('hullDark', new THREE.CylinderGeometry(18, 20, 3, 12).translate(0, 32.6, 118));
  y.add('hullDark', new THREE.CylinderGeometry(18, 20, 3, 12).translate(0, 32.6, -168));
  for (const side of [-1, 1]) {
    // The sponson: an armoured shelf out to the rack bank, braced above and below.
    y.add('hull', slab([{ z: -62, w: 4, top: 13, bottom: 15, x: side * 45, y: -2 }, { z: -42, w: 5, top: 16, bottom: 18, x: side * 46, y: -2 }, { z: -8, w: 5, top: 16, bottom: 18, x: side * 46, y: -2 }, { z: 14, w: 3, top: 11, bottom: 13, x: side * 44, y: -2 }]));
    y.add('hullDark', box(8, 30, 30, side * 47, -2, -32));
    y.add('accent', flash(side, 37.2, -250, 43.9, -156, -8, 5));
    y.add('accent', flash(side, 44.3, -150, 43.4, -70, -8, 5));
    y.add('accent', flash(side, 40.2, 40, 27.2, 145, -6, 4));
    ports(y, [side * 44.6, 2, -148], [side * 43.7, 2, -68], 8);
    ports(y, [side * 41.2, 2, 32], [side * 27.4, 2, 146], 12);
    ports(y, [side * 33.6, 27, -90], [side * 30.8, 27, 50], 12);
    ports(y, [side * 19.6, 42, -104], [side * 19.6, 42, -10], 8);
    // Fins either side of the quarterdeck.
    y.add('hullDark', slab([{ z: -252, w: 1.2, top: 22, bottom: 0, x: side * 25, y: 34 }, { z: -226, w: 1.2, top: 9, bottom: 0, x: side * 25, y: 34 }, { z: -208, w: 1, top: 1, bottom: 0, x: side * 25, y: 34 }], 0.2));
  }
  fit(y, id, { turret: 22, rack: 4.6, rackColumns: 4, gardian: 3.2 });
  // Drive block and three drives.
  y.add('hullDark', slab([{ z: -274, w: 34, top: 20, bottom: 22, y: -4 }, { z: -252, w: 38, top: 22, bottom: 24, y: -4 }], 0.25));
  const nodes = [nozzle(y, 20, -2, -280, 10), nozzle(y, -20, -2, -280, 10), nozzle(y, 0, -12, -280, 12)];
  return finish(y, id, nodes, muzzleOf(id, 'alliance_cruiser_main'));
}

/**
 * Escort carrier (the simulator's own design). A broad, flat hangar hull whose forward face is two launch mouths,
 * low on either bow, with a narrow prow running on ahead between them: its craft leave down the two lanes either
 * side of the prow. A narrow upper hull and a bridge tower stand on the hangar. A gun house on each flank, two
 * large drives and a small one. The mouths are where the simulation launches the wing from (carrierBays.ts gives
 * any carrier without its own entry a bay low on either flank, a little forward of amidships).
 */
export function buildAllianceEscortCarrier(): BuiltShip {
  const id = 'alliance_escort_carrier', y = yard();
  // The hangar hull: widest forward of amidships, drawn in aft to the drives, ending forward in a flat face.
  y.add('hull', slab([{ z: -238, w: 42, top: 13, bottom: 15, y: -20 }, { z: -170, w: 57, top: 16, bottom: 18, y: -20 }, { z: -20, w: 62, top: 16, bottom: 18, y: -20 }, { z: 36, w: 60, top: 16, bottom: 18, y: -20 }, { z: 43, w: 57, top: 15, bottom: 17, y: -20 }], 0.3));
  // The keel under it: dark structure, deepest amidships.
  y.add('hullDark', slab([{ z: -226, w: 22, top: 3, bottom: 3, y: -38 }, { z: -120, w: 32, top: 3, bottom: 7, y: -38 }, { z: 10, w: 30, top: 3, bottom: 6, y: -38 }, { z: 40, w: 20, top: 2, bottom: 3, y: -37 }], 0.25));
  // The prow between the launch lanes: a deep wedge, not a spar.
  y.add('hull', slab([{ z: 20, w: 15, top: 14, bottom: 18, y: -16 }, { z: 130, w: 14, top: 12, bottom: 15, y: -16 }, { z: 220, w: 8, top: 7, bottom: 9, y: -15 }, { z: 262, w: 3, top: 3, bottom: 4, y: -14.5 }, { z: 270, w: 1.2, top: 1.2, bottom: 1.6, y: -14.5 }]));
  y.add('hullDark', slab([{ z: 30, w: 10, top: 2, bottom: 3, y: -34 }, { z: 210, w: 5, top: 2, bottom: 2, y: -25 }], 0.25));
  y.add('accent', box(28.6, 5, 40, 0, -10, 90));
  for (const side of [-1, 1]) {
    // The launch lane ahead of each mouth: a dark shelf between the prow and an outer boom, two guide lines down it.
    y.add('hullDark', slab([{ z: 38, w: 16, top: 1.4, bottom: 2.4, x: side * 32, y: -31 }, { z: 150, w: 15, top: 1.2, bottom: 2, x: side * 31, y: -30 }, { z: 176, w: 6, top: 1, bottom: 1.5, x: side * 22, y: -29 }], 0.2));
    for (const lane of [-6, 6]) y.add('accent', box(1.3, 0.5, 96, side * (32 + lane), -29.3, 92));
    y.add('hull', slab([{ z: 30, w: 6.5, top: 7, bottom: 9, x: side * 53.5, y: -24 }, { z: 150, w: 5, top: 5, bottom: 7, x: side * 52, y: -25 }, { z: 196, w: 2, top: 2, bottom: 3, x: side * 50, y: -26 }]));
    y.add('accent', box(1, 4, 50, side * 58.6, -24, 100).rotateY(side * -0.0125));
    y.add('windows', box(2.4, 2.4, 2.4, side * 50, -26, 197));
    hangarMouth(y, [side * 32.4, -21.6, 43.2], 0, 30, 15);
    // Flank: the navy's flash, ports, and the recovery door aft (a dark panel with a lit sill).
    y.add('accent', flash(side, 57.6, -168, 62.3, -22, -9, 4));
    ports(y, [side * 62.2, -15, -16], [side * 60.6, -15, 30], 6);
    y.add('hullDark', new THREE.BoxGeometry(1.6, 14, 50).rotateY(side * 0.033).translate(side * 60.3, -23, -96));
    y.add('windows', new THREE.BoxGeometry(1.8, 1.4, 46).rotateY(side * 0.033).translate(side * 60.5, -28.8, -96));
    // The recovery strip on the hangar's roof: a dark landing surface with two guide lines.
    y.add('hullDark', box(18, 0.8, 190, side * 40, -3.9, -100));
    for (const line of [-5, 5]) y.add('accent', box(1.2, 0.5, 176, side * (40 + line), -3.4, -100));
    ports(y, [side * 24.6, 7, -200], [side * 21.6, 7, 40], 16);
    ports(y, [side * 13.6, 30, -96], [side * 13.6, 30, -38], 6);
  }
  // The upper hull and the bridge tower on the hangar's roof.
  y.add('hull', slab([{ z: -226, w: 20, top: 8, bottom: 10, y: 6 }, { z: -160, w: 24, top: 10, bottom: 10, y: 6 }, { z: -40, w: 24, top: 10, bottom: 10, y: 6 }, { z: 50, w: 21, top: 10, bottom: 10, y: 6 }, { z: 78, w: 13, top: 4, bottom: 10, y: 6 }]));
  y.add('hull', slab([{ z: -108, w: 13, top: 14, bottom: 14, y: 30 }, { z: -34, w: 13, top: 14, bottom: 14, y: 30 }, { z: -20, w: 9, top: 6, bottom: 14, y: 30 }]));
  y.add('hullDark', slab([{ z: -150, w: 16, top: 5, bottom: 5, y: 21 }, { z: -110, w: 16, top: 5, bottom: 5, y: 21 }], 0.25));
  y.add('windows', new THREE.BoxGeometry(14, 0.6, 5).rotateX(0.52).translate(0, 40.5, -27));
  y.add('windows', box(18, 1.8, 1, 0, 5, 78.3));
  y.add('accent', box(26.6, 6, 26, 0, 24, -70));
  y.add('hullDark', box(2.2, 22, 2.2, 0, 55, -96));
  y.add('hullDark', box(12, 1.4, 1.4, 0, 60, -96));
  fit(y, id, { gunHouse: 11, gardian: 3.2 });
  // Drive block: two large drives low and a small one above.
  y.add('hullDark', slab([{ z: -264, w: 38, top: 15, bottom: 16, y: -19 }, { z: -234, w: 44, top: 16, bottom: 17, y: -19 }], 0.25));
  const nodes = [nozzle(y, 22, -20, -270, 11), nozzle(y, -22, -20, -270, 11), nozzle(y, 0, 4, -270, 6)];
  y.add('hullDark', slab([{ z: -262, w: 9, top: 8, bottom: 8, y: 4 }, { z: -224, w: 12, top: 9, bottom: 9, y: 5 }], 0.25));
  return finish(y, id, nodes);
}

/**
 * Orbital defence platform (the simulator's own design). A gun with a structure round it: the accelerator runs
 * the whole length, out through an eight-sided mantlet of armour; behind the mantlet an eight-sided body with
 * four capacitor drums let into it; from the body four arms, each ending in a pod with a station-keeping thruster
 * and a GARDIAN blister and a radiator outboard of it; aft, the reactor with four radiator fins and a sensor boom.
 * It has no drive: the four thrusters are all that moves it.
 */
export function buildAllianceDefencePlatform(): BuiltShip {
  const id = 'alliance_defence_platform', y = yard();
  // The gun: two long armoured jaws closed on a dark accelerator, a lit line down each side of the slot between.
  y.add('hullDark', slab([{ z: 40, w: 7.5, top: 6, bottom: 6 }, { z: 196, w: 5, top: 4.4, bottom: 4.4 }], .2), tube(3.6, 4.4, 190, 210, 0, 0, 8));
  for (const up of [-1, 1]) {
    y.add('hull', slab([{ z: 44, w: 10.5, top: 5, bottom: 5, y: up * 10.4 }, { z: 118, w: 9.5, top: 4.4, bottom: 4.4, y: up * 9.6 },
      { z: up > 0 ? 200 : 178, w: 6, top: 2.4, bottom: 2.4, y: up * 6.8 }, { z: up > 0 ? 209 : 188, w: 3.4, top: 1, bottom: 1, y: up * 5.4 }], .34));
    y.add('accent', slab([{ z: 150, w: 8.4, top: .7, bottom: .7, y: up * 12.1 }, { z: 171, w: 7.6, top: .7, bottom: .7, y: up * 11 }], .2));
  }
  for (const side of [-1, 1]) y.add('windows', box(.5, .9, 96, side * 7, 0, 122));
  y.add('hullDark', slab([{ z: 92, w: 12, top: 11.5, bottom: 11.5 }, { z: 104, w: 11.5, top: 11, bottom: 11 }], .4),
    slab([{ z: 128, w: 10.6, top: 10.6, bottom: 10.6 }, { z: 137, w: 10.2, top: 10.2, bottom: 10.2 }], .4));
  y.add('accent', tube(5.2, 5.2, 201, 206, 0, 0, 8));
  // A sloped glacis over a long wedge of a body, its shoulders standing above the breech.
  y.add('hull', slab([{ z: -112, w: 27, top: 27, bottom: 24 }, { z: -78, w: 40, top: 35, bottom: 31 }, { z: 6, w: 43, top: 33, bottom: 31 }, { z: 48, w: 28, top: 22, bottom: 22 }, { z: 78, w: 14, top: 14.5, bottom: 14.5 }], .42));
  y.add('hullDark', slab([{ z: -52, w: 44.5, top: 36, bottom: 33 }, { z: -36, w: 45, top: 36, bottom: 33 }], .42));
  for (const sx of [-1, 1]) {
    // Shoulder plates, and the recoil sleds under them.
    y.add('hull', slab([{ z: -92, w: 9, top: 15, bottom: 15, x: sx * 46, y: 4 }, { z: 10, w: 7, top: 12, bottom: 13, x: sx * 46, y: 2 }, { z: 50, w: 2.4, top: 4, bottom: 5, x: sx * 33, y: 0 }], .5));
    y.add('accent', box(1, 3, 42, sx * 54.6, 5, -58));
    y.add('hullDark', tube(4.2, 4.2, -96, 58, sx * 24, 25, 8), tube(4.2, 4.2, -96, 58, sx * 24, -25, 8));
    for (const sy of [-1, 1]) {
      // The arm out to its pod, the pod, its thruster, and the radiator outboard of it.
      y.add('hullDark', strut([sx * 28, sy * 20, -50], [sx * 80, sy * 72, -40], 7, 13));
      y.add('hull', slab([{ z: -62, w: 9, top: 9, bottom: 9, x: sx * 84, y: sy * 75 }, { z: -24, w: 9, top: 9, bottom: 9, x: sx * 84, y: sy * 75 }, { z: 2, w: 2, top: 2, bottom: 2, x: sx * 84, y: sy * 75 }], .4));
      y.add('hullDark', box(1.6, 34, 64, sx * 94.6, sy * 70, -52));
      y.add('accent', box(2, 34, 3, sx * 94.6, sy * 70, -21.5));
    }
  }
  // The crew's quarters: a low armoured casemate, glazed along both sides.
  y.add('hull', slab([{ z: -96, w: 13, top: 5, bottom: 8, y: 36 }, { z: -58, w: 13, top: 6, bottom: 8, y: 36 }, { z: -18, w: 5, top: 0, bottom: 6, y: 34 }], .4));
  for (const side of [-1, 1]) ports(y, [side * 13.3, 36, -94], [side * 13.3, 36, -60], 6);
  // The reactor, its fins swept back, and the sensor boom that is the platform's after end.
  y.add('hullDark', slab([{ z: -186, w: 13, top: 13, bottom: 13 }, { z: -160, w: 25, top: 23, bottom: 23 }, { z: -110, w: 25, top: 23, bottom: 21 }], .4));
  for (const a of [0, 1, 2, 3]) y.add('hullDark', strut([0, 20, -118], [0, 62, -172], 2, 34).rotateZ(Math.PI / 4 + a * Math.PI / 2));
  y.add('hullDark', tube(2.4, 3.4, -210, -184, 0, 0, 6));
  y.add('accent', tube(9, 2.5, -204, -198, 0, 0, 10));
  fit(y, id, { gardian: 3 });
  const nodes: THREE.Vector3[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) nodes.push(nozzle(y, sx * 84, sy * 75, -68, 4.4));
  return gunmetal(finish(y, id, nodes, muzzleOf(id, 'alliance_platform_cannon'), nodes.map(() => 0.3)));
}

/**
 * Orbital torpedo platform (the simulator's own design). A frame of tubes: a spine that is a bundle of four long
 * tubes and their magazine, and from it two girders swept back like an arrowhead, each carrying four Javelin racks
 * on its leading face, every rack further aft and further out than the one before so that none fires over another.
 * A control tower stands through the frame aft, stayed to the girders above and below; thrusters and a radiator
 * are at its after end.
 */
export function buildAllianceTorpedoPlatform(): BuiltShip {
  const id = 'alliance_torpedo_platform', y = yard(), cls = ALLIANCE_EXPANSION_SHIPS[id];
  // The spine: clamps round the tubes, the magazine, and the keel beam back to the thrusters.
  for (const z of [36, 84, 128]) y.add('hull', slab([{ z: z - 7, w: 15, top: 15, bottom: 15 }, { z: z + 7, w: 15, top: 15, bottom: 15 }], 0.3));
  y.add('hull', new THREE.CylinderGeometry(24, 24, 64, 8).rotateX(Math.PI / 2).rotateZ(Math.PI / 8).translate(0, 0, -14));
  y.add('hullDark', new THREE.CylinderGeometry(25, 25, 10, 8).rotateX(Math.PI / 2).rotateZ(Math.PI / 8).translate(0, 0, -14));
  y.add('accent', new THREE.CylinderGeometry(24.6, 24.6, 4, 8).rotateX(Math.PI / 2).rotateZ(Math.PI / 8).translate(0, 0, 12));
  y.add('hullDark', slab([{ z: -132, w: 7, top: 7, bottom: 7 }, { z: -40, w: 9, top: 9, bottom: 9 }], 0.25));
  // The control tower through the frame, glazed round its head.
  y.add('hull', drum(13, 15, -30, 30, 0, -96, 10));
  y.add('hullDark', drum(15.6, 15.6, -4, 4, 0, -96, 10));
  y.add('windows', drum(13.9, 14.1, 20, 23, 0, -96, 10));
  for (const side of [-1, 1]) {
    // The leading girder, the trailing girder, and two braces between them.
    y.add('hull', strut([side * 8, 0, 103], [side * 142, 0, -98], 9, 9));
    y.add('hullDark', strut([side * 142, 0, -98], [side * 9, 0, -112], 6, 6));
    y.add('hullDark', strut([side * 52, 0, 37], [side * 48, 0, -108], 5, 5));
    y.add('hullDark', strut([side * 98, 0, -32], [side * 95, 0, -103], 5, 5));
    // Stays from the tower's head and foot out to the girder.
    for (const up of [-1, 1]) y.add('hullDark', strut([0, up * 27, -96], [side * 84, up * 2, -11], 2.2, 2.2));
    // A dark tip cap with a marker light.
    y.add('hullDark', box(8, 12, 16, side * 142, 0, -98));
    y.add('windows', box(2, 2, 2, side * 146.6, 0, -98));
  }
  // A cradle behind each rack, joining it to the girder.
  for (const h of cls.hardpoints) if (h.weaponId === 'javelin_rack') y.add('hullDark', box(10, 12, 12, h.offset[0], 0, h.offset[2] - 17));
  fit(y, id, { rack: 3.8, gardian: 2.8, gardianAcross: true, tubes: [5.2, 128] });
  // The after end: thruster block, four thrusters, a radiator above and below.
  y.add('hullDark', slab([{ z: -146, w: 13, top: 13, bottom: 13 }, { z: -128, w: 14, top: 14, bottom: 14 }], 0.25));
  for (const up of [-1, 1]) {
    y.add('hullDark', box(1.6, 30, 40, 0, up * 46, -122));
    y.add('accent', box(2, 30, 2.4, 0, up * 46, -103));
  }
  const nodes: THREE.Vector3[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) nodes.push(nozzle(y, sx * 6.5, sy * 6.5, -150, 3.6));
  return gunmetal(finish(y, id, nodes, muzzleOf(id, 'alliance_platform_torpedo'), nodes.map(() => 0.3)));
}

/**
 * Orbital defence station (the simulator's own design). An armoured drum of a core, a command tower above it and a
 * reactor keel with radiator fins below; four arms from the core, fore, aft and to either side, carrying a flat
 * defence ring; beyond the ring fore and aft, a gun bastion with a turret above and one below; a turret on the
 * ring at each side arm, GARDIAN blisters at the ring's four diagonals and on the tower and the keel. The fore
 * arm is deeper than the others: it houses the station's two orbital defence guns, whose muzzles are in the fore
 * bastion's face under its torpedo tubes. Two hangar mouths in the core's forward quarters, either side of the
 * fore arm, are where its interceptors leave and return. Thrusters in the after bastion keep its station.
 */
export function buildAllianceOrbitalStation(): BuiltShip {
  const id = 'alliance_orbital_station', y = yard();
  // The core: drum, a dark band at its waist, lit decks above and below the band.
  y.add('hull', drum(112, 112, -70, 70));
  y.add('hullDark', drum(114, 114, -8, 8));
  for (const level of [-52, 30, 50]) y.add('windows', drum(112.5, 112.5, level - 1.2, level + 1.2));
  // The command tower.
  y.add('hullDark', drum(64, 96, 70, 112));
  y.add('hull', drum(46, 56, 112, 196, 0, 0, 12));
  for (const level of [136, 156, 176]) y.add('windows', drum(56.5 - (level - 112) * 0.119, 56.5 - (level - 112) * 0.119, level - 1.3, level + 1.3, 0, 0, 12));
  y.add('hullDark', drum(30, 44, 196, 236, 0, 0, 12));
  // A sensor head between the tower's two GARDIAN blisters.
  y.add('hull', drum(7, 9, 236, 252, 0, 0, 8));
  y.add('accent', drum(9.6, 9.6, 236, 239, 0, 0, 8));
  y.add('accent', drum(57.6, 57.6, 112, 118, 0, 0, 12));
  // The reactor keel and its four radiator fins.
  y.add('hullDark', drum(96, 60, -116, -70));
  y.add('hull', drum(52, 22, -250, -116, 0, 0, 12));
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2;
    y.add('hullDark', box(3, 110, 112, 0, -176, 90).rotateY(a));
    y.add('accent', box(3.6, 110, 4, 0, -176, 148).rotateY(a));
  }
  // The fore arm (the guns' housing), the after arm, and the two side arms.
  y.add('hull', slab([{ z: 100, w: 28, top: 22, bottom: 34, y: -4 }, { z: 380, w: 28, top: 20, bottom: 32, y: -4 }], 0.25));
  y.add('hullDark', slab([{ z: 110, w: 29, top: 5, bottom: 5, y: -16 }, { z: 376, w: 29, top: 5, bottom: 5, y: -16 }], 0.2));
  y.add('hull', slab([{ z: -380, w: 22, top: 20, bottom: 22 }, { z: -100, w: 26, top: 22, bottom: 24 }], 0.25));
  for (const side of [-1, 1]) {
    y.add('hull', slab([{ z: 100, w: 22, top: 20, bottom: 22 }, { z: 320, w: 20, top: 18, bottom: 20 }], 0.25).rotateY(side * Math.PI / 2));
    // A docking pier outboard of the ring, lit along its edge.
    y.add('hullDark', slab([{ z: 354, w: 16, top: 9, bottom: 11 }, { z: 420, w: 10, top: 6, bottom: 8 }], 0.25).rotateY(side * Math.PI / 2));
    ports(y, [side * 360, 10, 17], [side * 418, 7, 11], 6, 2.4);
    // The pad a ring turret stands on.
    y.add('hullDark', box(52, 10, 64, side * 338, 27, 0));
    ports(y, [side * 28.6, 6, 130], [side * 28.6, 6, 310], 12, 2.4);
    ports(y, [side * 26.2, 4, -130], [side * 23.6, 4, -310], 12, 2.4);
    for (const end of [-1, 1]) ports(y, [side * 130, 4, end * 22.3], [side * 310, 4, end * 20.7], 10, 2.4);
  }
  // The ring, a dark course along its outer face, and the pads its GARDIAN blisters stand on.
  y.add('hull', annulus(316, 362, -22, 22));
  y.add('hullDark', annulus(360, 364.5, -5, 5));
  y.add('accent', annulus(322, 328, 22, 23.2));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const up of [-1, 1]) y.add('hullDark', new THREE.BoxGeometry(34, 8, 60).rotateY(sx * sz * -Math.PI / 4).translate(sx * 240, up * 26, sz * 240));
  // The bastions: armour blocks beyond the ring, the fore one's face cut for the guns and tubes.
  for (const end of [1, -1]) {
    y.add('hull', slab([{ z: end * 366, w: 62, top: 40, bottom: 40 }, { z: end * 470, w: 58, top: 40, bottom: 40 }, { z: end * 522, w: 36, top: 26, bottom: 32 }], 0.25));
    y.add('hullDark', slab([{ z: end * 370, w: 64, top: 6, bottom: 6 }, { z: end * 466, w: 60, top: 6, bottom: 6 }], 0.2));
    y.add('accent', box(110, 3, 10, 0, 40.6, end * 376));
    for (const side of [-1, 1]) ports(y, [side * 62.4, 16, end * 376], [side * 58.8, 16, end * 462], 8, 2.4);
    // The snout beyond the armour: forward, the guns' and tubes' housing; aft, the thrusters'.
    y.add('hull', slab([{ z: end * 512, w: 24, top: 22, bottom: 26, y: -4 }, { z: end * 544, w: 24, top: 22, bottom: 26, y: -4 }], 0.2));
    y.add('hullDark', box(42, 42, 3, 0, -6, end * 545));
  }
  for (const side of [-1, 1]) {
    // The two guns' muzzles in the fore snout's face.
    y.add('hullDark', tube(5, 6.5, 520, 550, side * 9, -16, 8));
    y.add('accent', tube(7.2, 7.2, 541, 546.6, side * 9, -16, 8));
  }
  // Hangar mouths in the core's forward quarters, where carrierBays.ts launches a carrier's wing from by default.
  for (const side of [-1, 1]) hangarMouth(y, [side * 66, -44, 88], side * Math.atan2(66, 88), 44, 20);
  fit(y, id, { turret: 34, gardian: 8, tubes: [5, 70] });
  // The after bastion's face: four station-keeping thrusters.
  const nodes: THREE.Vector3[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) nodes.push(nozzle(y, sx * 11, -6 + sy * 11, -550, 6.5));
  return finish(y, id, nodes, muzzleOf(id, 'alliance_platform_cannon'), nodes.map(() => 0.3));
}

/**
 * The gun of a lunar surface battery: breech, cradle and a barrel of four rails held in rings, 8.4 km from end to
 * end. Its origin is the trunnion it elevates about. The crater, carriage and reactors are not part of the hull
 * (surfaceWorks.ts): they do not elevate with it.
 */
export function buildAllianceTeratonGun(): BuiltShip {
  const id = 'alliance_teraton_gun', y = yard();
  const back = -2410, mouth = 5990;
  // The barrel's bulk, all of it together.
  const heavy = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.scale(1.24, 1.24, 1);
  // The breech: one long wedge of armour, high shoulders falling away to the barrel.
  y.add('hull', slab([{ z: back, w: 560, top: 380, bottom: 420 }, { z: back + 330, w: 830, top: 720, bottom: 640 }, { z: -1180, w: 900, top: 800, bottom: 690 },
    { z: -420, w: 760, top: 640, bottom: 600 }, { z: 620, w: 540, top: 500, bottom: 500 }], .42));
  // Dark structure shows between the plates: a deep band, the loading gallery and the breech face.
  y.add('hullDark', slab([{ z: -1560, w: 925, top: 815, bottom: 712 }, { z: -1400, w: 935, top: 822, bottom: 716 }], .42),
    slab([{ z: -560, w: 812, top: 690, bottom: 640 }, { z: -430, w: 790, top: 672, bottom: 626 }], .42),
    slab([{ z: back - 0, w: 400, top: 250, bottom: 280 }, { z: back + 60, w: 600, top: 420, bottom: 450 }], .4));
  // A spine along the roof: rangefinder forward, heat rejection aft.
  y.add('hullDark', slab([{ z: -2020, w: 190, top: 150, bottom: 160, y: 800 }, { z: -760, w: 220, top: 170, bottom: 200, y: 760 }, { z: 260, w: 90, top: 30, bottom: 120, y: 560 }], .4));
  y.add('hull', slab([{ z: -980, w: 250, top: 120, bottom: 160, y: 900 }, { z: -560, w: 230, top: 110, bottom: 170, y: 870 }, { z: -330, w: 90, top: 20, bottom: 120, y: 790 }], .4));
  y.add('windows', box(300, 26, 20, 0, 872, -448));
  for (let i = 0; i < 7; i++) y.add('hullDark', strut([0, 820, -1960 + i * 120], [0, 1060, -2060 + i * 120], 520, 22));
  for (const side of [-1, 1]) {
    // Trunnions, and the armoured recoil sleds that run beside the barrel.
    y.add('hullDark', new THREE.CylinderGeometry(400, 400, 300, 12).rotateZ(Math.PI / 2).translate(side * 890, 0, 0));
    y.add('hullDark', slab([{ z: -900, w: 120, top: 210, bottom: 210, x: side * 720 }, { z: 1500, w: 105, top: 170, bottom: 170, x: side * 560 }, { z: 2250, w: 40, top: 50, bottom: 50, x: side * 430 }], .45));
    y.add('hull', slab([{ z: -380, w: 60, top: 150, bottom: 150, x: side * 830 }, { z: 1240, w: 56, top: 120, bottom: 120, x: side * 670 }, { z: 1620, w: 16, top: 40, bottom: 40, x: side * 610 }], .45));
    y.add('accent', slab([{ z: 330, w: 12, top: 34, bottom: 34, x: side * 803 }, { z: 1060, w: 12, top: 30, bottom: 30, x: side * 735 }], .3));
    ports(y, [side * 862, 330, -2030], [side * 902, 330, -1640], 9, 11);
    ports(y, [side * 902, 330, -1330], [side * 860, 330, -900], 9, 11);
    // The slot between the jaws: a thin live line, broken where the clamps cross it.
    for (let i = 0; i < 6; i++) y.add('windows', heavy(box(18, 26, 470, side * (268 - i * 17), 0, 2260 + i * 590)));
  }
  // The barrel: two great jaws of armour closed on the accelerator. The upper one runs on past the lower.
  y.add('hullDark', heavy(slab([{ z: 300, w: 300, top: 250, bottom: 250 }, { z: mouth - 420, w: 165, top: 150, bottom: 150 }], .25)), tube(120, 140, mouth - 480, mouth, 0, 0, 12));
  y.add('hull', heavy(slab([{ z: 480, w: 470, top: 250, bottom: 210, y: 300 }, { z: 2100, w: 400, top: 215, bottom: 175, y: 270 }, { z: 5150, w: 285, top: 150, bottom: 125, y: 205 },
    { z: mouth - 170, w: 230, top: 120, bottom: 60, y: 160 }, { z: mouth - 10, w: 130, top: 40, bottom: 10, y: 150 }], .4)));
  y.add('hull', heavy(slab([{ z: 480, w: 470, top: 210, bottom: 250, y: -300 }, { z: 2100, w: 400, top: 175, bottom: 215, y: -270 }, { z: 4850, w: 290, top: 128, bottom: 155, y: -210 },
    { z: mouth - 560, w: 235, top: 60, bottom: 110, y: -175 }, { z: mouth - 330, w: 130, top: 10, bottom: 40, y: -160 }], .4)));
  // Clamps: few and heavy. The last is the muzzle's own yoke.
  for (const [z, w, h, d] of [[1880, 470, 540, 260], [3080, 400, 470, 210], [4180, 350, 410, 190]] as const)
    y.add('hullDark', heavy(slab([{ z, w, top: h, bottom: h }, { z: z + d * .7, w: w * .99, top: h * .99, bottom: h * .99 }, { z: z + d, w: w * .86, top: h * .86, bottom: h * .86 }], .5)));
  y.add('hull', heavy(slab([{ z: 4960, w: 330, top: 385, bottom: 385 }, { z: 5210, w: 335, top: 380, bottom: 380 }, { z: 5400, w: 235, top: 285, bottom: 285 }], .5)));
  y.add('accent', heavy(slab([{ z: 5030, w: 336, top: 391, bottom: 391 }, { z: 5085, w: 337, top: 391, bottom: 391 }], .5)));
  y.add('accent', tube(150, 150, mouth - 60, mouth - 20, 0, 0, 12));
  fit(y, id, { gardian: 62 });
  return gunmetal(finish(y, id, [], muzzleOf(id, 'alliance_teraton_driver')));
}

export const ALLIANCE_EXPANSION_BUILDERS: Record<string, () => BuiltShip> = {
  alliance_teraton_gun: buildAllianceTeratonGun,
  alliance_interceptor: buildAllianceInterceptor,
  alliance_frigate_javelin: buildAllianceTorpedoFrigate,
  alliance_strike_cruiser: buildAllianceStrikeCruiser,
  alliance_escort_carrier: buildAllianceEscortCarrier,
  alliance_defence_platform: buildAllianceDefencePlatform,
  alliance_torpedo_platform: buildAllianceTorpedoPlatform,
  alliance_orbital_station: buildAllianceOrbitalStation,
};
