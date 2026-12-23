import * as THREE from 'three';
import { at, zCylinder } from '../geometry';
import { assemble, newParts, type Parts } from './alliance';
import { loft, type LoftStation } from './loft';
import type { BuiltShip } from './types';
import { conversionPlates } from './cerberus';
import { buildApexCapital } from './apexCapitals';

/**
 * The human line of battle: the Alliance cruiser and dreadnought, and the Cerberus ships built on the same yards'
 * drawings. Rebuilt on 4 Dec 2026 against the owner's reference atlas (`docs/apex/REFERENCE_ATLAS_2026-12-04.md`
 * lists the pictures used for each and what is reconstruction).
 *
 * The references show one way of building a warship at every size. A narrow spine carries the main gun, whose
 * rails run out ahead of the bow as long needles. Either side of it lies a side hull, tipped so that its outboard
 * edge hangs low: from ahead the ship is a shallow chevron. The side hulls are slabs of pale armour with their
 * edges cut off, parted from the spine by a dark seam, and the drives sit in dark blocks at their after ends.
 * Blue (or Cerberus orange) is carried in long diagonal flashes on the flanks.
 *
 * Everything is laid out in shares of the hull's length, +z the bow, and scaled to the length at the end.
 * Original procedural geometry: stations and boxes written here.
 */

type Layer = keyof Parts;
type P3 = readonly [number, number, number];

/** A slab of armour through stations, its four long edges cut off. */
const slab = (stations: LoftStation[], chamfer = 0.3): THREE.BufferGeometry => loft(stations, { section: 'chamfer', chamfer });

/**
 * A side hull's frame: everything built in it is tipped about a fore-and-aft axis through (`x0`, `y0`) so that the
 * outboard side hangs lower by `angle`, on whichever side it is.
 */
interface Cant { side: 1 | -1; x0: number; y0: number; angle: number }
const tip = (g: THREE.BufferGeometry, c: Cant): THREE.BufferGeometry => g.translate(-c.side * c.x0, -c.y0, 0).rotateZ(-c.side * c.angle).translate(c.side * c.x0, c.y0, 0);
const tipPoint = (p: P3, c: Cant): THREE.Vector3 => new THREE.Vector3(p[0] - c.side * c.x0, p[1] - c.y0, p[2]).applyAxisAngle(new THREE.Vector3(0, 0, 1), -c.side * c.angle).add(new THREE.Vector3(c.side * c.x0, c.y0, 0));

/** The outline of a side hull in plan and depth at stations along it: inner and outer edge, height above and depth below its datum. */
type Rib = readonly [z: number, outer: number, top: number, bottom: number];
const ribAt = (ribs: readonly Rib[], z: number): Rib => {
  const o = [...ribs].sort((a, b) => a[0] - b[0]);
  let i = 0;
  while (i < o.length - 2 && z > o[i + 1][0]) i++;
  const a = o[i], b = o[i + 1], t = THREE.MathUtils.clamp((z - a[0]) / (b[0] - a[0]), 0, 1);
  return [z, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
};

export interface Builder {
  L: number;
  lineProfile?: boolean;
  grain: number;
  parts: Parts;
  add: (layer: Layer, ...gs: THREE.BufferGeometry[]) => void;
  /** A row of small lit ports between two points, each lying along the row. */
  ports: (from: THREE.Vector3, to: THREE.Vector3, count: number, flush?: 'flank' | 'belly') => void;
}

/**
 * `grain` is the size of the smallest things drawn, as a share of what it is on the 888 m dreadnought: a larger
 * hull is given a finer grain, so its ports and gun houses stay the size of ports and gun houses and there are
 * more of them. That, with the plating, is what tells a ship's size.
 */
function builder(L: number, grain = 1, lineProfile = false): Builder {
  const parts = newParts();
  const add = (layer: Layer, ...gs: THREE.BufferGeometry[]): void => { for (const g of gs) parts[layer].push(g.scale(L, L, L)); };
  const ports: Builder['ports'] = (from, to, count, flush) => {
    const yaw = Math.atan2(to.x - from.x, to.z - from.z), n = Math.round(count / grain);
    for (let i = 0; i < n; i++) {
      const p = from.clone().lerp(to, (i + 0.5) / n);
      if (lineProfile && flush) {
        // Windows are flush panes, with no hidden backs or sides. Spend
        // those triangles on the outer silhouette instead. The shorter
        // rows on the belly face down, the others out along their flank.
        const pane = new THREE.PlaneGeometry(0.0075 * grain, 0.0042 * grain);
        if (flush === 'belly') pane.rotateX(Math.PI / 2).rotateY(yaw + Math.PI / 2);
        else pane.rotateY(yaw + Math.sign(p.x * Math.cos(yaw)) * Math.PI / 2);
        add('windows', pane.translate(p.x, p.y, p.z));
        continue;
      }
      add('windows', at(new THREE.BoxGeometry(0.0022 * Math.sqrt(grain), 0.0042 * grain, 0.0075 * grain).rotateY(yaw), p.x, p.y, p.z));
    }
  };
  return { L, grain, parts, add, ports, lineProfile };
}

/** A drive: a dark bell and a lit disc in it, the exhaust at `node` (shares of the length). */
function drive(b: Builder, node: THREE.Vector3, r: number): THREE.Vector3 {
  b.add('hullDark', at(zCylinder(r * 1.25, r, 0.05, 12, true), node.x, node.y, node.z + 0.032));
  if (b.lineProfile) {
    // The bell already supplies the side walls. Only its luminous face is exposed.
    b.add('engine', at(new THREE.CircleGeometry(r * 0.86, 12).rotateY(Math.PI), node.x, node.y, node.z + 0.001));
  } else b.add('engine', at(zCylinder(r * 0.86, r * 0.75, 0.008, 12), node.x, node.y, node.z + 0.005));
  return node.clone().multiplyScalar(b.L);
}

/**
 * One side hull: a slab between a straight inner edge and the outline given, tipped; with a long flash of colour
 * laid on its outer face, ports along that face, and whatever `fit` adds in the hull's own frame.
 */
function sideHull(b: Builder, c: Cant, inner: number, ribs: readonly Rib[], fit?: (place: (layer: Layer, g: THREE.BufferGeometry) => void, sign: 1 | -1) => void): void {
  const stations: LoftStation[] = ribs.map(([z, outer, top, bottom]) => ({ z, w: (outer - inner) / 2, x: c.side * (inner + outer) / 2, top, bottom, y: c.y0 }));
  const place = (layer: Layer, g: THREE.BufferGeometry): void => b.add(layer, tip(g, c));
  place('hull', slab(stations, 0.34));
  fit?.(place, c.side);
}

/** A diagonal flash on a side hull's outer face: a thin strip from one station to another, falling or rising between them. */
function flash(c: Cant, ribs: readonly Rib[], z0: number, y0: number, z1: number, y1: number, height: number, flush = false): THREE.BufferGeometry {
  const stations: LoftStation[] = [];
  for (let i = 0; i <= 2; i++) {
    const z = z0 + (z1 - z0) * i / 2;
    stations.push({ z, w: 0.0016, x: c.side * (ribAt(ribs, z)[1] + 0.0006), top: height / 2, bottom: height / 2, y: c.y0 + y0 + (y1 - y0) * i / 2 });
  }
  if (flush) {
    // Paint lies on the outside of the armour. No hidden side faces.
    const strip = new THREE.BufferGeometry();
    const points = stations.flatMap(({ x = 0, y = 0, z }) =>
      [x + c.side * 0.0016, y - height / 2, z, x + c.side * 0.0016, y + height / 2, z]);
    strip.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const indices = [0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5];
    strip.setIndex(c.side < 0 ? indices.reverse() : indices);
    strip.computeVertexNormals();
    return strip;
  }
  return loft(stations, { section: 'chamfer', chamfer: 0.1 });
}

/** The colour and a few fittings that tell an Alliance hull from a Cerberus one built on the same drawings. */
export interface LineLivery {
  palette: string;
  glow: number;
  /** Cerberus hulls carry a second, darker armour layer and outboard fins. */
  cerberus: boolean;
}
const ALLIANCE: LineLivery = { palette: 'alliance', glow: 0x4fb8ff, cerberus: false };
const CERBERUS: LineLivery = { palette: 'cerberus', glow: 0xffb060, cerberus: true };

/** Atlas line ships. Station dimensions are thousandths of the catalogue
 * length, mirrored about the centreline. Each rail has a changing section,
 * so its corner bevel follows the sweep of the original cheek or keel. */
type RailStation = [z: number, x: number, y: number, halfWidth: number, halfHeight: number];
function rails(b: Builder, side: number) {
  // Flat inboard face against the carrier plate, raked exposed edge.
  // Four edges instead of eight keep the line hulls within
  // their original geometry budgets, even on the broadest fairings.
  return (layer: Layer, ...profile: RailStation[]) => {
    const points: number[] = [], faces: number[] = [];
    profile.sort((a, b) => a[0] - b[0]);
    for (const [z, x, y, w, h] of profile) {
      const start = points.length / 3;
      for (const [u, v] of [[-1, -1], [1, -1], [0.63, 1], [-1, 1]]) {
        points.push(side * (x + u * w) / 1000, (y + v * h) / 1000, z / 1000);
      }
      if (!start) continue;
      for (let j = 0; j < 4; j++) {
        const a = start + j, next = start + (j + 1) % 4;
        faces.push(a - 4, next - 4, a, next - 4, next, a);
      }
    }
    const end = points.length / 3 - 4;
    for (let j = 1; j < 3; j++) faces.push(0, j + 1, j, end, end + j, end + j + 1);
    if (side < 0) faces.reverse();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    g.setIndex(faces);
    const plate = g.toNonIndexed();
    plate.computeVertexNormals();
    b.add(layer, plate);
  };
}

/** York. The two outriggers carry the ship's weight low and aft. Tapered
 * inner shoes stop short of the drive pods, exposing dark structural webs. */
function york(b: Builder) {
  for (const side of [-1, 1]) {
    const rail = rails(b, side);
    // Split tail. The swept fins grow into the upper housing, leaving
    // the transom and a recessed trailing sensor strip visible between.
    rail('hull', [-368, 20, 64, 4, 3], [-431, 21, 71, 4, 12], [-474, 21, 75, 2, 16]);
    rail('hull', [-393, 25, 7, 6, 19], [-466, 26, 3, 8, 30], [-486, 22, 11, 4, 9]);
    rail('accent', [-386, 30, 14, 2, 6], [-456, 33, 9, 2, 4]);
    // A sharp inner leading edge continues the sweep right into the prow.
    rail('hull', [172, 48, 0, 10, 6], [311, 42, -3, 7, 5], [435, 34, -8, 2, 2]);
    // The recessed gallery under each flank runs into the prow, leaving
    // the fine tips of the twin upper rails free of the side armour.
    rail('hullDark', [348, 43, -11, 5, 2], [204, 51, -15, 12, 7],
      [-55, 76, -31, 23, 11], [-318, 91, -36, 29, 10], [-438, 88, -37, 15, 6]);
    rail('hull', [428, 35, -9, 2, 2], [394, 39, -10, 3, 3], [262, 49, -20, 9, 5],
      [-48, 72, -40, 17, 7], [-198, 84, -44, 18, 6], [-302, 88, -43, 12, 4]);
    rail('accent', [206, 55, -29, 3, 1], [-72, 73, -47, 8, 1.4], [-186, 83, -50, 6, 1.4]);
    // A raised inboard rim makes the exposed drive slot readable in plan.
    rail('hull', [-237, 66, -3, 5, 4], [-323, 62, -2, 17, 14],
      [-403, 64, -6, 11, 15], [-479, 64, -9, 10, 11]);
    rail('accent', [-310, 70, 12, 4, 1], [-370, 66, 11, 6, 1.4], [-435, 63, 6, 3, 1]);
    rail('hullDark', [-322, 87, -4, 4, 5], [-405, 83, -8, 6, 9], [-469, 77, -10, 6, 11]);
    rail('hull', [-326, 122, -15, 6, 5], [-416, 126, -14, 8, 10], [-466, 129, -19, 5, 8]);
    // Faceted command cheeks frame a dark clerestory above the long spine.
    rail('hullDark', [189, 19, 25, 3, 7], [114, 25, 22, 8, 9],
      [-36, 29, 20, 7, 9], [-145, 31, 19, 4, 5]);
    rail('hull', [196, 21, 28, 3, 3], [130, 29, 30, 6, 4],
      [-53, 33, 28, 5, 3], [-139, 33, 22, 3, 2]);
  }
  // Support the aerial over the dorsal grille.
  b.add('hullDark', at(new THREE.BoxGeometry(0.007, 0.016, 0.017), 0, 0.048, -0.12));
}

/** Kilimanjaro. Two deep keel shoes, undercut at each end, hang below
 * the dorsal blade. The upper and lower drives have independent fairings. */
function kilimanjaro(b: Builder) {
  for (const side of [-1, 1]) {
    const rail = rails(b, side);
    // Keel returns wrap around the dark maintenance well. The upper
    // taper passes between both banks of drives without covering a bell.
    rail('hull', [-369, 54, -25, 9, 21], [-429, 53, -23, 11, 25],
      [-471, 48, -17, 6, 17], [-481, 45, -14, 3, 8]);
    rail('accent', [-408, 61, -31, 3, 7], [-438, 57, -26, 3, 7], [-465, 50, -19, 2, 5]);
    rail('hullDark', [-421, 28, -17, 20, 24], [-447, 32, -13, 16, 20],
      [-457, 37, -11, 10, 9]);
    rail('hull', [-418, 24, -43, 15, 6], [-437, 24, -42, 17, 5], [-452, 32, -31, 9, 3]);
    // Wrap the midships cladding into a low angular arch above each
    // nacelle. A strip of blue follows its rise and falls away at the tip.
    rail('hull', [-164, 43, 53, 3, 7], [-264, 49, 52, 10, 16],
      [-336, 48, 54, 8, 19], [-408, 44, 62, 6, 9], [-454, 40, 67, 2, 4]);
    rail('accent', [-213, 51, 55, 2, 3], [-288, 57, 49, 3, 5],
      [-353, 55, 50, 2, 4], [-395, 51, 57, 1.8, 2]);
    // Low, swept returns on the dorsal blade continue the rails toward
    // the visor without moving the main hull or obscuring its windows.
    rail('hullDark', [44, 45, 81, 4, 2], [136, 34, 78, 7, 4],
      [248, 29, 74, 6, 4], [391, 20, 70, 3, 2]);
    rail('accent', [102, 38, 81, 2, 1], [226, 30, 78, 2, 1], [352, 23, 73, 1.4, 1]);
    // The forward cap frames a dark, inset sensor band. An embedded
    // centre strip turns the deck overhang into a pair of trailing blades.
    rail('hullDark', [442, 9, 41, 6, 7], [429, 11, 43, 11, 11], [400, 16, 48, 12, 13]);
    rail('hull', [449, 6, 46, 3, 3], [436, 12, 51, 10, 6],
      [391, 16, 65, 14, 9], [310, 21, 68, 9, 5]);
    rail('accent', [438, 18, 47, 1.5, 3], [403, 28, 54, 2, 6], [387, 29, 58, 2, 4]);
    b.add('windows', at(new THREE.BoxGeometry(0.007, 0.002, 0.002), side * 0.009, 0.041, 0.442));
    rail('hull', [-224, 42, 61, 3, 8], [-290, 43, 57, 8, 18],
      [-383, 39, 59, 8, 16], [-449, 34, 66, 5, 9], [-484, 27, 78, 3, 3]);
    rail('accent', [-258, 48, 65, 1.4, 3], [-308, 51, 61, 1.3, 6],
      [-398, 46, 56, 1.2, 3]);
    rail('hull', [-317, 16, 41, 4, 6], [-369, 17, 31, 10, 8],
      [-440, 20, 31, 7, 6], [-464, 20, 36, 3, 3]);
    rail('accent', [-293, 29, 75, 13, 3], [-375, 27, 71, 12, 6], [-438, 24, 71, 9, 6]);
    // An exposed dark footing beneath the four upper hull galleries.
    rail('hullDark', [382, 27, 20, 4, 6], [236, 33, 19, 5, 7],
      [-39, 39, 17, 6, 8], [-270, 41, 18, 5, 6]);
    rail('hull', [323, 35, 15, 2, 2], [204, 40, 14, 4, 3],
      [-157, 44, 10, 5, 4], [-294, 43, 16, 3, 3]);
    // Split stern. The outboard spur closes over a recessed service channel
    // while the drive aperture at the centre of the pod stays unobstructed.
    rail('accent', [-267, 129, -11, 2, 3], [-327, 130, -14, 2, 5],
      [-413, 125, -26, 1.5, 4], [-456, 120, -29, 1.5, 3]);
    rail('hull', [-249, 125, -19, 6, 7], [-325, 123, -24, 9, 14],
      [-408, 119, -26, 7, 14], [-476, 114, -24, 4, 10]);
    rail('hullDark', [-238, 115, -9, 6, 3], [-342, 112, -9, 6, 5],
      [-434, 106, -12, 5, 5]);
    rail('hull', [320, 72, -20, 5, 3], [94, 93, -41, 20, 7],
      [-83, 101, -56, 23, 7], [-241, 98, -59, 22, 8],
      [-336, 96, -54, 17, 6], [-432, 90, -44, 10, 4]);
    rail('accent', [170, 93, -40, 4, 2], [-90, 108, -63, 7, 2],
      [-222, 105, -67, 6, 1.5], [-321, 102, -61, 2, 1]);
    // A slanted inboard cheek joins the pale nose of each keel to the
    // middle hull. Leave a shadow gap above it beneath the bridge.
    rail('hullDark', [361, 59, -11, 5, 3], [250, 53, -10, 10, 9],
      [73, 55, -8, 10, 11], [-184, 58, -8, 9, 11]);
    rail('hull', [388, 64, -13, 4, 3], [255, 61, -7, 7, 6],
      [142, 57, -6, 6, 6], [58, 56, -8, 4, 3]);
  }
}

/**
 * The cruiser of the line (the references' York class, 707 m in them). A dart: a pointed bow, the side hulls
 * widening aft to the drives at their ends, a low superstructure on the spine that steps up to a tail block, two
 * gun rails ahead of the bow, glazed galleries along the side hulls' backs.
 */
export function buildLineCruiser(L: number, livery: LineLivery = ALLIANCE, yorkProfile = false): BuiltShip {
  const b = builder(L, 1, yorkProfile || livery.cerberus);
  if (yorkProfile) york(b);
  const { add } = b;
  // The spine, and the dark structure under it that shows in the seams and from below.
  add('hull', slab([
    { z: -0.47, w: 0.03, top: 0.03, bottom: 0.03 }, { z: -0.2, w: 0.032, top: 0.03, bottom: 0.03 }, { z: 0.2, w: 0.026, top: 0.022, bottom: 0.026, y: -0.004 },
    { z: 0.36, w: 0.016, top: 0.012, bottom: 0.018, y: -0.008 }, { z: 0.405, w: 0.004, top: 0.004, bottom: 0.008, y: -0.012 },
  ]));
  add('hullDark', slab([
    { z: -0.455, w: yorkProfile ? 0.024 : 0.058, top: 0.004, bottom: 0.022, y: -0.022 },
    ...(yorkProfile ? [{ z: -0.326, w: 0.06, top: 0.004, bottom: 0.023, y: -0.022 }] : []),
    { z: -0.1, w: 0.06, top: 0.004, bottom: 0.024, y: -0.022 }, { z: 0.24, w: 0.04, top: 0.004, bottom: 0.014, y: -0.02 },
    { z: 0.34, w: 0.02, top: 0.003, bottom: 0.008, y: -0.018 },
  ], 0.2));
  // The underside: two plates of pale armour along the keel structure, a lit bay between them, ventral lights.
  for (const [from, to, w, y] of [[-0.4, -0.16, 0.03, -0.0455], [-0.1, 0.2, 0.026, -0.0445]] as const) {
    add('hull', slab([{ z: from, w, top: 0.002, bottom: 0.003, y }, { z: to, w: w * 0.8, top: 0.002, bottom: 0.003, y: to > 0 ? -0.036 : y }], 0.3));
    for (const side of [-1, 1]) b.ports(new THREE.Vector3(side * (w + 0.007), y - 0.001, from + 0.01), new THREE.Vector3(side * (w * 0.8 + 0.007), (to > 0 ? -0.036 : y) - 0.001, to - 0.01), 3, livery.cerberus ? 'belly' : undefined);
  }
  add('windows', at(new THREE.BoxGeometry(0.036, 0.002, 0.01), 0, -0.047, -0.13));
  // The main gun: two rails either side of the muzzle, running out ahead of the bow.
  const muzzle = new THREE.Vector3(0, -0.009 * L, 0.48 * L);
  for (const side of [-1, 1]) {
    add('hullDark', slab([{ z: 0.26, w: 0.005, top: 0.005, bottom: 0.005, x: side * 0.012, y: -0.009 }, { z: 0.5, w: 0.0018, top: 0.002, bottom: 0.002, x: side * 0.009, y: -0.009 }], 0.2));
  }
  add('hullDark', at(zCylinder(0.006, 0.008, 0.1, 8), 0, -0.009, 0.38));
  // Superstructure: a fore block with a raked face, a low deck, and the tail block the references show highest.
  add('hull', slab([
    { z: 0.225, w: 0.01, top: 0.003, bottom: 0.003, y: 0.024 }, { z: 0.17, w: 0.022, top: 0.022, bottom: 0.004, y: 0.028 }, { z: -0.02, w: 0.025, top: 0.024, bottom: 0.004, y: 0.028 },
    { z: -0.05, w: 0.022, top: 0.014, bottom: 0.004, y: 0.028 },
  ]));
  add('hullDark', slab([{ z: -0.04, w: 0.021, top: 0.012, bottom: 0.004, y: 0.028 }, { z: -0.3, w: 0.022, top: 0.012, bottom: 0.004, y: 0.028 }], 0.25));
  add('hull', slab([
    { z: -0.27, w: 0.018, top: 0.012, bottom: 0.004, y: 0.028 }, { z: -0.32, w: 0.028, top: 0.036, bottom: 0.004, y: 0.028 }, { z: -0.45, w: 0.028, top: 0.038, bottom: 0.004, y: 0.028 },
    { z: -0.478, w: 0.022, top: 0.028, bottom: 0.004, y: 0.028 },
  ]));
  add('windows', at(new THREE.BoxGeometry(0.03, 0.004, 0.003).rotateX(-0.38), 0, 0.043, 0.198));
  add('windows', at(new THREE.BoxGeometry(0.04, 0.004, 0.003), 0, 0.056, -0.3215));
  if (!livery.cerberus) add('hullDark', at(new THREE.BoxGeometry(0.003, 0.03, 0.004), 0, 0.068, -0.12));
  for (const side of [-1, 1] as const) {
    // The mark's panel on the fore block's flank, and the fins on the tail block.
    add('accent', at(new THREE.BoxGeometry(0.0016, 0.014, 0.03), side * 0.0252, 0.04, 0.09));
    if (!yorkProfile) add('hull', at(slab([{ z: -0.47, w: 0.0025, top: 0.03, bottom: 0.0, y: 0.06 }, { z: -0.4, w: 0.0025, top: 0.012, bottom: 0.0, y: 0.06 }, { z: -0.36, w: 0.002, top: 0.002, bottom: 0.0, y: 0.06 }], 0.2), side * 0.02, 0, 0));
    b.ports(new THREE.Vector3(side * 0.0262, 0.036, 0.14), new THREE.Vector3(side * 0.0262, 0.036, 0.0), 6, livery.cerberus ? 'flank' : undefined);
    b.ports(new THREE.Vector3(side * 0.0292, 0.044, -0.34), new THREE.Vector3(side * 0.0292, 0.044, -0.44), 4, 'flank');
    // The side hull.
    const c: Cant = { side, x0: 0.038, y0: -0.006, angle: 0.23 };
    const ribs: Rib[] = [
      [0.385, 0.045, 0.005, 0.007], [0.25, 0.068, 0.01, 0.012], [0.05, 0.1, 0.014, 0.016], [-0.15, 0.124, 0.017, 0.019], [-0.3, 0.134, 0.018, 0.02],
      [-0.42, 0.134, 0.018, 0.02], [-0.468, 0.124, 0.015, 0.018],
    ];
    if (yorkProfile) {
      // The dorsal fairing ends ahead of the engines. A real gap between
      // spine and pod remains visible when the detail meshes fall away.
      ribs.splice(-2, 2, [-0.345, 0.134, 0.018, 0.02], [-0.37, 0.104, 0.012, 0.018],
        [-0.394, 0.061, 0.008, 0.014]);
    }
    sideHull(b, c, 0.038, ribs, (place, sign) => {
      // A glazed gallery with a faceted armour runner inboard of it.
      const gallery: LoftStation[] = [];
      for (const [z, f, w] of [[0.15, 0.62, 0.003], [0.09, 0.62, 0.011], [-0.04, 0.66, 0.015], [-0.12, 0.7, 0.012], [-0.15, 0.72, 0.004]] as const) {
        const r = ribAt(ribs, z);
        gallery.push({ z, w, x: sign * (0.038 + (r[1] - 0.038) * f), top: 0.0028, bottom: 0.002, y: c.y0 + r[2] });
      }
      place('accent', slab(gallery, 0.3));
      // The old domed blister sat directly in the dorsal service strip.
      // Key the primary armour to the tilted wing. A black Cerberus insert
      // and the narrower Alliance shoulder have different sweeps.
      const runner = livery.cerberus
        ? [[0.052, 0.057, 0.003, 0.003], [-0.072, 0.061, 0.010, 0.007],
          [-0.178, 0.066, 0.012, 0.010], [-0.243, 0.068, 0.004, 0.003]]
        : [[0.008, 0.059, 0.002, 0.002], [-0.043, 0.061, 0.008, 0.006],
          [-0.175, 0.063, 0.009, 0.008], [-0.213, 0.063, 0.004, 0.003]];
      place(livery.cerberus ? 'hullDark' : 'hull', slab(runner.map(([z, x, w, top]) =>
        ({ z, w, x: sign * x, top, bottom: 0.004, y: c.y0 + ribAt(ribs, z)[2] })), 0.63));
      // The drive housings at the after end: a large one outboard, a lesser one inboard.
      place('hullDark', slab([{ z: -0.36, w: 0.024, top: 0.02, bottom: 0.027, x: sign * 0.106, y: c.y0 - 0.003 }, { z: -0.485, w: 0.022, top: 0.018, bottom: 0.025, x: sign * 0.106, y: c.y0 - 0.003 }], 0.25));
      place('hullDark', slab([{ z: -0.4, w: 0.013, top: 0.014, bottom: 0.02, x: sign * 0.062, y: c.y0 - 0.002 }, { z: -0.478, w: 0.012, top: 0.012, bottom: 0.018, x: sign * 0.062, y: c.y0 - 0.002 }], 0.25));
      place('hullDark', new THREE.BoxGeometry(0.0016, 0.0016, 0.3).translate(sign * 0.086, c.y0 + 0.0178, -0.24));
      if (livery.cerberus) {
        // Cerberus: a dark outer strake along the side hull's edge and a fin at its after corner.
        place('hullDark', slab([{ z: 0.2, w: 0.004, top: 0.006, bottom: 0.01, x: sign * (ribAt(ribs, 0.2)[1] + 0.003), y: c.y0 }, { z: -0.1, w: 0.006, top: 0.008, bottom: 0.014, x: sign * (ribAt(ribs, -0.1)[1] + 0.004), y: c.y0 },
          { z: -0.36, w: 0.006, top: 0.008, bottom: 0.014, x: sign * 0.139, y: c.y0 }], 0.2));
        place('hullDark', slab([{ z: -0.47, w: 0.003, top: 0.04, bottom: 0, x: sign * 0.128, y: c.y0 + 0.016 }, { z: -0.4, w: 0.003, top: 0.02, bottom: 0, x: sign * 0.128, y: c.y0 + 0.016 }, { z: -0.33, w: 0.002, top: 0.002, bottom: 0, x: sign * 0.128, y: c.y0 + 0.016 }], 0.2));
      }
    });
    add('accent', tip(flash(c, ribs, 0.2, -0.002, -0.02, -0.004, 0.008, b.lineProfile), c));
    add('accent', tip(flash(c, ribs, -0.2, -0.004, -0.34, -0.004, 0.007, b.lineProfile), c));
    const flank = (z: number, y: number): THREE.Vector3 => tipPoint([side * (ribAt(ribs, z)[1] + 0.0012), c.y0 + y, z], c);
    b.ports(flank(0.24, 0.004), flank(-0.02, 0.006), 10, livery.cerberus ? 'flank' : undefined);
    b.ports(flank(-0.04, -0.008), flank(-0.34, -0.008), 10, 'flank');
  }
  if (livery.cerberus) for (const side of [-1, 1]) {
    // Low swept strike vanes under the outer white armour.
    add('hullDark', slab([
      { z: 0.30, w: 0.006, top: 0.004, bottom: 0.006, x: side * 0.071, y: -0.01 },
      { z: 0.13, w: 0.019, top: 0.014, bottom: 0.018, x: side * 0.119, y: -0.015 },
      { z: -0.09, w: 0.029, top: 0.014, bottom: 0.021, x: side * 0.155, y: -0.025 },
      { z: -0.31, w: 0.02, top: 0.008, bottom: 0.012, x: side * 0.158, y: -0.031 },
      { z: -0.43, w: 0.005, top: 0.004, bottom: 0.005, x: side * 0.175, y: -0.032 },
    ], 0.32));
  }
  if (livery.cerberus) {
    conversionPlates(add, false);
    for (const side of [-1, 1]) {
      const plate = rails(b, side);
      // The black outboard shoe has a pale leading edge and a narrow
      // amber lip. It steps away from the white plating towards the tail.
      plate('hull', [246, 90, -11, 3, 3], [110, 131, -10, 9, 6],
        [-84, 171, -16, 10, 7], [-294, 170, -25, 4, 4]);
      plate('accent', [142, 125, -6, 1, 2], [-81, 175, -11, 3, 3],
        [-206, 173, -19, 1.5, 2]);
    }
  }
  // The drives, in the outboard housings.
  const nodes: THREE.Vector3[] = [];
  for (const side of [1, -1] as const) {
    const c: Cant = { side, x0: 0.038, y0: -0.006, angle: 0.23 };
    nodes.push(drive(b, tipPoint([side * 0.106, c.y0 - 0.006, -0.5], c), 0.019));
  }
  return assemble(b.parts, livery.palette, nodes, L, muzzle, livery.glow);
}

/**
 * Optional configuration for derivatives of the line dreadnought, including the rail ship.
 */
export interface CapitalFit {
  kilimanjaroProfile?: boolean;
  /** The smallest things' size against the 888 m dreadnought's (see `builder`). */
  grain?: number;
  /** The keel hulls' breadth and depth against the dreadnought's. */
  beam?: number;
  depth?: number;
  /** The main gun: its bore, where its exposed barrel begins, and whether its muzzle carries a bright collar. */
  gun?: { radius: number; from: number; collar?: boolean };
  /** Drives a side: under the deck's after blade, and in the keel's block. */
  drives?: { high: 1 | 2; low: 1 | 2 | 3 };
  /** Gun houses a side along the deck. */
  gunHouses?: number;
  /** Casemates a side along the keel's flank: a housing and a stub barrel each. */
  casemates?: number;
  tower?: 'bridge' | 'command' | 'citadel';
  /** An armour belt standing off the upper hull's flanks. */
  belt?: boolean;
  /** The keels' gun rails drawn as heavy lance rails with lit tips. */
  lance?: boolean;
  /** The structure between the keels cut back to frames, so that the gun shows along its length. */
  yokes?: number;
  /** Twin-barrelled turrets on the upper hull's back, at these stations. */
  turrets?: readonly number[];
  /** Anything else, added in shares of the length. */
  extra?: (b: Builder) => void;
  name?: string;
}

/** A turret on a deck: a round barbette, a house, two long barrels pointing forward. */
export function turret(b: Pick<Builder, 'add'>, x: number, y: number, z: number, size: number): void {
  b.add('hullDark', at(new THREE.CylinderGeometry(size * 0.62, size * 0.72, size * 0.5, 12), x, y + size * 0.25, z));
  b.add('hull', at(slab([{ z: -size * 0.7, w: size * 0.5, top: size * 0.25, bottom: size * 0.25 }, { z: size * 0.8, w: size * 0.36, top: size * 0.2, bottom: size * 0.25 }], 0.3), x, y + size * 0.72, z));
  for (const side of [-1, 1]) {
    b.add('hullDark', at(zCylinder(size * 0.085, size * 0.11, size * 3.2, 6), x + side * size * 0.22, y + size * 0.72, z + size * 2.2));
    b.add('accent', at(zCylinder(size * 0.13, size * 0.13, size * 0.2, 6), x + side * size * 0.22, y + size * 0.72, z + size * 3.75));
  }
}

/**
 * The dreadnought of the line (the references' Kilimanjaro and Everest classes). An upper hull, a long pale slab
 * with a raked bow face, under a thin deck that overhangs it and runs on aft as a blade; below and either side, two
 * keel hulls, each a deep wedge that rises to the bow and ends in a gun rail; black structure between them with
 * the main gun in it; the drives in stepped blocks at the stern, high and low.
 */
export function buildLineDreadnought(L: number, livery: LineLivery = ALLIANCE, fit: CapitalFit = {}): BuiltShip {
  const b = builder(L, fit.grain ?? 1, fit.kilimanjaroProfile || livery.cerberus);
  if (fit.kilimanjaroProfile) kilimanjaro(b);
  const { add } = b;
  const g = b.grain, beam = fit.beam ?? 1, depth = fit.depth ?? 1;
  const drives = fit.drives ?? { high: 1, low: 1 };
  // The upper hull and the deck over it.
  add('hull', slab([
    { z: 0.435, w: 0.018, top: 0.01, bottom: 0.014, y: 0.04 }, { z: 0.395, w: 0.03, top: 0.027, bottom: 0.03, y: 0.044 }, { z: 0.1, w: 0.04, top: 0.03, bottom: 0.034, y: 0.046 },
    { z: -0.25, w: 0.044, top: 0.03, bottom: 0.034, y: 0.046 }, { z: -0.295, w: 0.038, top: 0.022, bottom: 0.03, y: 0.046 },
  ]));
  add(livery.cerberus ? 'hullDark' : 'hull', slab([
    { z: -0.475, w: 0.024, top: 0.003, bottom: 0.004, y: 0.079 }, { z: -0.3, w: 0.052, top: 0.004, bottom: 0.005, y: 0.08 }, { z: 0.04, w: 0.049, top: 0.004, bottom: 0.005, y: 0.08 },
    { z: 0.14, w: 0.032, top: 0.003, bottom: 0.004, y: 0.079 },
  ], 0.2));
  // A dark trench down the deck's middle, and gun houses along its edges.
  add('hullDark', at(new THREE.BoxGeometry(0.012, 0.002, 0.34), 0, 0.0845, -0.22));
  const houses = fit.gunHouses ?? 4;
  for (const side of [-1, 1]) for (let i = 0; i < houses; i++) {
    if (fit.kilimanjaroProfile || livery.cerberus) {
      // Sloped shoulders replace the square blocks along the blade.
      const z = -360 + 90 * i;
      rails(b, side)(livery.cerberus ? 'hull' : 'hullDark', [z - 17, 34, 84, 6, 1], [z - 8, 34, 86, 8, 3],
        [z + 8, 34, 86, 8, 3], [z + 18, 34, 84, 6, 1]);
      continue;
    }
    add('hullDark', at(new THREE.BoxGeometry(0.012 * Math.sqrt(g), 0.005 * g, 0.02 * g), side * 0.034, 0.084 + 0.0025 * g, -0.36 + 0.27 * i / Math.max(1, houses - 1)));
  }
  // Cerberus: a black blade raked forward over the bow.
  if (livery.cerberus) add('hullDark', slab([{ z: 0.14, w: 0.03, top: 0.004, bottom: 0.004, y: 0.079 }, { z: 0.3, w: 0.02, top: 0.004, bottom: 0.004, y: 0.082 }, { z: 0.47, w: 0.004, top: 0.002, bottom: 0.002, y: 0.088 }], 0.2));
  // The armour belt of the heavier ships: a slab standing off each flank of the upper hull.
  if (fit.belt) for (const side of [-1, 1]) {
    add('hull', slab([{ z: 0.3, w: 0.003, top: 0.014, bottom: 0.016, x: side * 0.041, y: 0.046 }, { z: 0.1, w: 0.004, top: 0.02, bottom: 0.022, x: side * 0.047, y: 0.046 }, { z: -0.22, w: 0.004, top: 0.02, bottom: 0.022, x: side * 0.051, y: 0.046 }], 0.25));
    for (const z of [0.2, 0.0, -0.2]) add('hullDark', at(new THREE.BoxGeometry(0.0016, 0.036, 0.003), side * 0.0548, 0.046, z));
  }
  // The tower.
  const tower = fit.tower ?? 'bridge';
  if (tower === 'bridge') {
    add('hull', slab([{ z: 0.13, w: 0.008, top: 0.004, bottom: 0.004, y: 0.088 }, { z: 0.1, w: 0.014, top: 0.014, bottom: 0.006, y: 0.09 }, { z: 0.03, w: 0.014, top: 0.014, bottom: 0.006, y: 0.09 }, { z: 0.0, w: 0.01, top: 0.006, bottom: 0.006, y: 0.09 }]));
    add('windows', at(new THREE.BoxGeometry(0.02, 0.003, 0.003).rotateX(-0.3), 0, 0.097, 0.112));
    for (const x of [-0.006, 0.006]) add('hullDark', at(new THREE.BoxGeometry(0.002, 0.006, 0.002), x, 0.1055, 0.04));
  } else if (tower === 'command') {
    // A flagship's bridge: broad, two tiers, a wide band of glass, and a raised spine running aft from it.
    add('hull', slab([{ z: 0.17, w: 0.012, top: 0.004, bottom: 0.004, y: 0.088 }, { z: 0.135, w: 0.024, top: 0.013, bottom: 0.006, y: 0.09 }, { z: 0.02, w: 0.026, top: 0.013, bottom: 0.006, y: 0.09 }, { z: -0.02, w: 0.018, top: 0.006, bottom: 0.006, y: 0.09 }]));
    add('hull', slab([{ z: 0.12, w: 0.012, top: 0.004, bottom: 0.002, y: 0.104 }, { z: 0.1, w: 0.016, top: 0.009, bottom: 0.002, y: 0.104 }, { z: 0.035, w: 0.016, top: 0.009, bottom: 0.002, y: 0.104 }, { z: 0.01, w: 0.01, top: 0.003, bottom: 0.002, y: 0.104 }]));
    add('windows', at(new THREE.BoxGeometry(0.04, 0.003, 0.003).rotateX(-0.3), 0, 0.097, 0.15));
    add('windows', at(new THREE.BoxGeometry(0.026, 0.0026, 0.003).rotateX(-0.3), 0, 0.109, 0.111));
    add('hull', slab([{ z: -0.02, w: 0.01, top: 0.009, bottom: 0.002, y: 0.086 }, { z: -0.38, w: 0.008, top: 0.007, bottom: 0.002, y: 0.086 }, { z: -0.44, w: 0.004, top: 0.002, bottom: 0.002, y: 0.086 }], 0.3));
    for (const [x, z, h] of [[-0.012, 0.06, 0.012], [0.012, 0.06, 0.012], [0, 0.04, 0.018], [0, -0.1, 0.01]] as const) add('hullDark', at(new THREE.BoxGeometry(0.0016, h, 0.0016), x, 0.113 + h / 2 - (x === 0 && z < 0 ? 0.018 : 0), z));
  } else {
    // A citadel: three stepped tiers aft of amidships.
    add('hull', slab([{ z: -0.06, w: 0.016, top: 0.004, bottom: 0.004, y: 0.088 }, { z: -0.095, w: 0.03, top: 0.012, bottom: 0.006, y: 0.09 }, { z: -0.26, w: 0.032, top: 0.012, bottom: 0.006, y: 0.09 }, { z: -0.29, w: 0.024, top: 0.006, bottom: 0.006, y: 0.09 }]));
    add('hull', slab([{ z: -0.11, w: 0.014, top: 0.003, bottom: 0.002, y: 0.103 }, { z: -0.13, w: 0.021, top: 0.01, bottom: 0.002, y: 0.103 }, { z: -0.235, w: 0.021, top: 0.01, bottom: 0.002, y: 0.103 }, { z: -0.255, w: 0.014, top: 0.003, bottom: 0.002, y: 0.103 }]));
    add('hullDark', slab([{ z: -0.15, w: 0.012, top: 0.006, bottom: 0.001, y: 0.114 }, { z: -0.215, w: 0.012, top: 0.006, bottom: 0.001, y: 0.114 }], 0.3));
    add('windows', at(new THREE.BoxGeometry(0.05, 0.0026, 0.003).rotateX(-0.3), 0, 0.097, -0.0775));
    add('windows', at(new THREE.BoxGeometry(0.03, 0.0024, 0.003), 0, 0.108, -0.1285));
    for (const [x, h] of [[-0.008, 0.012], [0.008, 0.008]] as const) add('hullDark', at(new THREE.BoxGeometry(0.0016, h, 0.0016), x, 0.12 + h / 2, -0.2));
  }
  for (const z of fit.turrets ?? []) turret(b, 0, 0.084, z, 0.011);
  // The black structure between the keel hulls, and the main gun in it.
  if (fit.yokes) {
    add('hullDark', slab([{ z: -0.43, w: 0.026, top: 0.022, bottom: 0.012, y: 0.0 }, { z: 0.3, w: 0.024, top: 0.02, bottom: 0.01, y: 0.0 }, { z: 0.365, w: 0.016, top: 0.012, bottom: 0.008, y: 0.0 }], 0.22));
    for (let i = 0; i < fit.yokes; i++) {
      const z = -0.36 + 0.66 * i / Math.max(1, fit.yokes - 1);
      add('hullDark', at(new THREE.BoxGeometry(0.124, 0.03, 0.012), 0, -0.016, z));
      add('hull', at(new THREE.BoxGeometry(0.03, 0.004, 0.018), 0, -0.034, z));
    }
  } else {
    add('hullDark', slab([
      { z: -0.43, w: 0.062, top: 0.022, bottom: 0.04, y: -0.006 }, { z: -0.1, w: 0.064, top: 0.022, bottom: 0.046, y: -0.006 }, { z: 0.26, w: 0.05, top: 0.02, bottom: 0.026, y: -0.004 },
      { z: 0.365, w: 0.03, top: 0.012, bottom: 0.014, y: -0.004 },
    ], 0.22));
    // The underside: three plates of pale armour along the keel structure, parted by dark gaps, ventral lights
    // beside them and a lit bay between the after pair. (The references' sheets show the underside worked, not bare.)
    const under = (z: number): number => (z < -0.1 ? -0.046 - 0.006 * (z + 0.43) / 0.33 : -0.052 + 0.022 * (z + 0.1) / 0.36);
    for (const [from, to, w] of [[-0.4, -0.25, 0.034], [-0.21, -0.02, 0.036], [0.02, 0.24, 0.028]] as const) {
      add('hull', slab([{ z: from, w, top: 0.002, bottom: 0.004, y: under(from) }, { z: to, w: w * 0.9, top: 0.002, bottom: 0.004, y: under(to) }], 0.3));
      for (const side of [-1, 1]) b.ports(new THREE.Vector3(side * (w + 0.008), under(from) - 0.0016, from + 0.01), new THREE.Vector3(side * (w * 0.9 + 0.008), under(to) - 0.0016, to - 0.01), 3, 'belly');
    }
    add('windows', at(new THREE.BoxGeometry(0.04, 0.002, 0.012), 0, under(-0.23) - 0.0012, -0.23));
    add('hullDark', at(new THREE.BoxGeometry(0.0016, 0.012, 0.0016), 0, under(0.1) - 0.012, 0.1));
  }
  const gun = fit.gun ?? { radius: 0.013, from: 0.28 }, gunY = fit.yokes ? -0.022 : -0.009, tipZ = 0.48;
  const muzzle = new THREE.Vector3(0, gunY * L, tipZ * L);
  add('hullDark', at(zCylinder(gun.radius * 0.7, gun.radius, tipZ - gun.from, 10), 0, gunY, (tipZ + gun.from) / 2));
  add('hullDark', at(zCylinder(gun.radius, gun.radius, 0.012, 10), 0, gunY, 0.44));
  if (gun.collar) add('accent', at(zCylinder(gun.radius * 0.95, gun.radius * 0.95, 0.006, 10), 0, gunY, tipZ - 0.004));
  const nodes: THREE.Vector3[] = [];
  for (const side of [1, -1] as const) {
    // The mark's panel on the bow face, a flash along the upper hull, ports in two rows.
    add('accent', at(new THREE.BoxGeometry(0.0016, 0.02, 0.026), side * 0.0312, 0.052, 0.375));
    add('accent', at(new THREE.BoxGeometry(0.0016, 0.007, 0.2).rotateX(0.05), side * (fit.belt ? 0.0558 : 0.0432), 0.05, -0.04));
    b.ports(new THREE.Vector3(side * (fit.belt ? 0.0562 : 0.0452), 0.062, -0.24), new THREE.Vector3(side * (fit.belt ? 0.0522 : 0.0412), 0.062, 0.09), 16, livery.cerberus ? 'flank' : undefined);
    b.ports(new THREE.Vector3(side * 0.0402, 0.03, 0.12), new THREE.Vector3(side * 0.0318, 0.03, 0.38), 10, 'flank');
    // The keel hull.
    const inner = 0.06;
    const c: Cant = { side, x0: inner, y0: -0.012, angle: 0.17 };
    const ribs: Rib[] = ([
      [0.37, 0.068, 0.008, 0.006], [0.2, 0.098, 0.012, 0.022], [-0.05, 0.128, 0.012, 0.037], [-0.22, 0.136, 0.012, 0.043], [-0.34, 0.132, 0.012, 0.039], [-0.44, 0.114, 0.012, 0.028],
    ] as const).map(([z, outer, top, bottom]) => [z, inner + (outer - inner) * beam, top, bottom * depth] as const);
    /** A point across the keel's breadth at a station: 0 its inner edge, 1 its outer. */
    const across = (z: number, f: number): number => inner + (ribAt(ribs, z)[1] - inner) * f;
    const lows = drives.low === 1 ? [0.5] : drives.low === 2 ? [0.27, 0.75] : [0.18, 0.5, 0.82];
    const lowW = drives.low === 1 ? 0.024 : drives.low === 2 ? 0.014 : 0.0095, lowR = drives.low === 1 ? 0.018 : drives.low === 2 ? 0.0125 : 0.009;
    sideHull(b, c, inner, ribs, (place, sign) => {
      // The gun rail the keel ends in; a lance rail on the ships that carry one.
      if (fit.lance) {
        place('hullDark', slab([{ z: 0.22, w: 0.008, top: 0.007, bottom: 0.007, x: sign * across(0.22, 0.3), y: c.y0 }, { z: 0.5, w: 0.004, top: 0.004, bottom: 0.004, x: sign * across(0.34, 0.3), y: c.y0 }], 0.25));
        place('accent', slab([{ z: 0.484, w: 0.0048, top: 0.0048, bottom: 0.0048, x: sign * across(0.34, 0.3), y: c.y0 }, { z: 0.49, w: 0.0048, top: 0.0048, bottom: 0.0048, x: sign * across(0.34, 0.3), y: c.y0 }], 0.25));
      } else {
        place('hullDark', slab([{ z: 0.34, w: 0.004, top: 0.004, bottom: 0.004, x: sign * across(0.34, 0.3), y: c.y0 }, { z: 0.5, w: 0.0014, top: 0.0016, bottom: 0.0016, x: sign * (across(0.34, 0.3) - 0.002), y: c.y0 }], 0.2));
      }
      // A step of darker armour let into the keel's upper edge aft, and the low drive blocks it ends in.
      place('hullDark', slab([{ z: -0.2, w: 0.03 * beam, top: 0.006, bottom: 0.004, x: sign * across(-0.2, 0.49), y: c.y0 + 0.012 }, { z: -0.44, w: 0.024 * beam, top: 0.006, bottom: 0.004, x: sign * across(-0.44, 0.52), y: c.y0 + 0.012 }], 0.2));
      // A long inlay of colour on the keel's back, forward of it.
      place('accent', slab([{ z: 0.2, w: 0.004, top: 0.0022, bottom: 0.002, x: sign * across(0.2, 0.47), y: c.y0 + 0.012 }, { z: 0.12, w: 0.012 * beam, top: 0.0022, bottom: 0.002, x: sign * across(0.12, 0.48), y: c.y0 + 0.012 },
        { z: -0.12, w: 0.016 * beam, top: 0.0022, bottom: 0.002, x: sign * across(-0.12, 0.55), y: c.y0 + 0.012 }, { z: -0.18, w: 0.006, top: 0.0022, bottom: 0.002, x: sign * across(-0.18, 0.64), y: c.y0 + 0.012 }], 0.3));
      for (const f of lows) {
        place('hullDark', slab([{ z: -0.4, w: lowW * beam, top: 0.014, bottom: 0.026 * depth, x: sign * across(-0.44, f), y: c.y0 - 0.008 }, { z: -0.488, w: lowW * beam * 0.92, top: 0.012, bottom: 0.022 * depth, x: sign * across(-0.44, f), y: c.y0 - 0.008 }], 0.25));
      }
      if (livery.cerberus) {
        // Cerberus: a dark outer strake down the keel's edge and a fin at its after corner.
        place('hullDark', slab([{ z: 0.22, w: 0.004, top: 0.008, bottom: 0.02 * depth, x: sign * (ribAt(ribs, 0.22)[1] + 0.003), y: c.y0 }, { z: -0.05, w: 0.006, top: 0.01, bottom: 0.03 * depth, x: sign * (ribAt(ribs, -0.05)[1] + 0.004), y: c.y0 },
          { z: -0.34, w: 0.006, top: 0.01, bottom: 0.03 * depth, x: sign * (ribAt(ribs, -0.34)[1] + 0.005), y: c.y0 }], 0.2));
        const finX = across(-0.4, 0.86);
        place('hullDark', slab([{ z: -0.46, w: 0.003, top: 0.05, bottom: 0, x: sign * finX, y: c.y0 + 0.01 }, { z: -0.38, w: 0.003, top: 0.024, bottom: 0, x: sign * finX, y: c.y0 + 0.01 }, { z: -0.3, w: 0.002, top: 0.002, bottom: 0, x: sign * finX, y: c.y0 + 0.01 }], 0.2));
      }
      // Casemates along the flank's upper edge: a housing and a stub barrel pointing outboard.
      for (let i = 0; i < (fit.casemates ?? 0); i++) {
        const z = -0.3 + 0.44 * i / Math.max(1, (fit.casemates ?? 1) - 1), x = ribAt(ribs, z)[1];
        place('hullDark', new THREE.BoxGeometry(0.01 * Math.sqrt(g), 0.008 * Math.sqrt(g), 0.02 * Math.sqrt(g)).translate(sign * (x - 0.003), c.y0 + 0.014, z));
        place('hullDark', new THREE.CylinderGeometry(0.0012, 0.0012, 0.012, 6).rotateZ(Math.PI / 2).translate(sign * (x + 0.005), c.y0 + 0.015, z));
      }
    });
    add('accent', tip(flash(c, ribs, 0.26, 0.004, -0.04, -0.022 * depth, 0.016, b.lineProfile), c));
    add('accent', tip(flash(c, ribs, -0.22, -0.01 * depth, -0.38, -0.026 * depth, 0.015, b.lineProfile), c));
    const flank = (z: number, y: number): THREE.Vector3 => tipPoint([side * (ribAt(ribs, z)[1] + 0.0012), c.y0 + y, z], c);
    b.ports(flank(0.3, 0.007), flank(0.0, 0.007), 10, 'flank');
    b.ports(flank(-0.04, 0.007), flank(-0.38, 0.007), 12, 'flank');
    b.ports(flank(-0.06, -0.027 * depth), flank(-0.2, -0.029 * depth), 6, 'flank');
    // Drives: high under the deck's after blade, low in the keel's blocks.
    const highs = drives.high === 1 ? [0.026] : [0.014, 0.037], highW = drives.high === 1 ? 0.02 : 0.0105, highR = drives.high === 1 ? 0.015 : 0.009;
    for (const x of highs) {
      add('hullDark', slab([{ z: -0.28, w: highW, top: 0.018, bottom: 0.022, x: side * x, y: 0.048 }, { z: -0.44, w: highW * 0.9, top: 0.016, bottom: 0.02, x: side * x, y: 0.048 }], 0.25));
      nodes.push(drive(b, new THREE.Vector3(side * x, 0.048, -0.455), highR));
    }
    for (const f of lows) nodes.push(drive(b, tipPoint([side * across(-0.44, f), c.y0 - 0.008 - 0.006 * depth, -0.5], c), lowR));
  }
  if (livery.cerberus) for (const side of [-1, 1]) {
    // Heavy forward armour shoulders and an independent ventral spine,
    // distinct from the Alliance's open twin-keel station plan.
    add('hullDark', slab([
      { z: 0.42, w: 0.009, top: 0.009, bottom: 0.012, x: side * 0.067, y: -0.012 },
      { z: 0.29, w: 0.031, top: 0.027, bottom: 0.034, x: side * 0.093, y: -0.018 },
      { z: 0.12, w: 0.043, top: 0.032, bottom: 0.038, x: side * 0.123, y: -0.025 },
      { z: -0.07, w: 0.038, top: 0.028, bottom: 0.034, x: side * 0.145, y: -0.021 },
      { z: -0.24, w: 0.008, top: 0.012, bottom: 0.016, x: side * 0.153, y: -0.02 },
    ], 0.36));
    add('hull', slab([
      { z: 0.34, w: 0.012, top: 0.008, bottom: 0.004, x: side * 0.086, y: 0.007 },
      { z: 0.18, w: 0.026, top: 0.013, bottom: 0.005, x: side * 0.116, y: 0.008 },
      { z: -0.045, w: 0.025, top: 0.012, bottom: 0.005, x: side * 0.142, y: 0.009 },
      { z: -0.17, w: 0.007, top: 0.005, bottom: 0.004, x: side * 0.147, y: 0.006 },
    ], 0.3));
  }
  if (livery.cerberus) add('hullDark', slab([
    { z: 0.30, w: 0.013, top: 0.015, bottom: 0.019, y: -0.043 },
    { z: 0.12, w: 0.019, top: 0.02, bottom: 0.038, y: -0.06 },
    { z: -0.18, w: 0.021, top: 0.024, bottom: 0.045, y: -0.06 },
    { z: -0.32, w: 0.012, top: 0.014, bottom: 0.02, y: -0.045 },
  ], 0.32));
  if (livery.cerberus) {
    conversionPlates(add, true);
    for (const side of [-1, 1]) {
      const plate = rails(b, side);
      // A long black chine sweeps down to the twin forward shoes. Seat
      // the orange blade inside the chine instead of stacking white pods.
      plate('hullDark', [-179, 152, 3, 6, 6], [-56, 160, 8, 11, 8],
        [116, 141, 9, 10, 7], [289, 104, 5, 7, 5], [405, 70, -4, 3, 3]);
      plate('accent', [-88, 164, 13, 2, 2], [116, 145, 14, 3, 3],
        [287, 106, 9, 2, 2], [368, 81, 1, 1, 1]);
    }
  }
  fit.extra?.(b);
  const built = assemble(b.parts, livery.palette, nodes, L, muzzle, livery.glow);
  if (fit.name) built.group.name = fit.name;
  return built;
}

export const buildAllianceCruiser = (): BuiltShip => buildLineCruiser(5.2, ALLIANCE, true);
export const buildAllianceDreadnought = (): BuiltShip => buildLineDreadnought(8.88, ALLIANCE, { kilimanjaroProfile: true });
/** The Cerberus cruiser of the war: the references show the Alliance cruiser's hull in white, black and orange, with dark strakes and fins added. */
export const buildCerberusCruiser = (): BuiltShip => buildLineCruiser(5.6, CERBERUS);
/** Cerberus dreadnought. An original Black Fleet extension of the cruiser conversion seen in the atlas. */
export const buildCerberusDreadnought = (): BuiltShip => buildLineDreadnought(9.0, CERBERUS);

// AU capital classes now have original station plans and silhouettes.
export const buildAllianceOmaha = (): BuiltShip => buildApexCapital('omaha');
export const buildAllianceAegis = (): BuiltShip => buildApexCapital('aegis');
export const buildAllianceValkyrie = (): BuiltShip => buildApexCapital('valkyrie');
export const buildAllianceTitan = (): BuiltShip => buildApexCapital('titan');

/**
 * Agincourt-class rail ship, 1,450 m (AU): a gun with a ship behind it. The line dreadnought's hull made lean (the
 * keels narrow and shallow, the structure between them cut back to frames), and ahead of it the ARTEMIS long rail:
 * two open rails run out past the bow for a third of the ship's length, braced by rings, with the coils that
 * charge them lit between, a lit collar at the muzzle, and the capacitor drums that feed it along the keels.
 */
export const buildAllianceAgincourt = (): BuiltShip => buildLineDreadnought(14.5, ALLIANCE, {
  grain: 0.6, beam: 0.72, depth: 0.84, yokes: 6, tower: 'bridge', gunHouses: 3, casemates: 2, drives: { high: 1, low: 2 },
  gun: { radius: 0.013, from: -0.34 },
  extra: (b) => {
    const y = -0.012, from = 0.2, to = 0.82;
    for (const side of [-1, 1]) {
      // A rail, deep and narrow, tapering to the muzzle; and a dark liner on its inner face.
      b.add('hull', slab([{ z: from, w: 0.005, top: 0.013, bottom: 0.013, x: side * 0.016, y }, { z: to - 0.06, w: 0.0045, top: 0.01, bottom: 0.01, x: side * 0.016, y }, { z: to, w: 0.003, top: 0.006, bottom: 0.006, x: side * 0.016, y }], 0.25));
      b.add('hullDark', at(new THREE.BoxGeometry(0.0016, 0.012, to - from - 0.04), side * 0.0105, y, (from + to) / 2));
      // Capacitor drums along the keel's flank, banded.
      for (const z of [-0.16, -0.05, 0.06]) {
        b.add('hullDark', at(zCylinder(0.017, 0.017, 0.085, 12), side * 0.074, 0.03, z));
        b.add('accent', at(zCylinder(0.0178, 0.0178, 0.006, 12), side * 0.074, 0.03, z + 0.03));
      }
    }
    // Bracing rings along the rails, the charging coils lit between them, and the collar at the muzzle.
    const rings = 9;
    for (let i = 0; i < rings; i++) {
      const z = from + 0.03 + (to - from - 0.07) * i / (rings - 1);
      b.add('hullDark', at(new THREE.TorusGeometry(0.026, 0.0034, 6, 18), 0, y, z));
      if (i < rings - 1) b.add('windows', at(new THREE.BoxGeometry(0.019, 0.0028, 0.03), 0, y, z + 0.035));
    }
    b.add('accent', at(new THREE.TorusGeometry(0.02, 0.003, 6, 18), 0, y, to - 0.004));
  },
  name: 'Agincourt-class rail ship - Systems Alliance / APEX',
});

/** An independently designed Black Fleet AU hull, not an Alliance palette swap. */
export const buildCerberusOmaha = (): BuiltShip => buildApexCapital('black');
