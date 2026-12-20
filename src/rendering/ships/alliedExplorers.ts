// Expedition fleet. Each drawing spans about 1,000 divisions from stern to bow.
// All five layers share a single transform, including the exhaust and bow lights.
import * as THREE from 'three';
import { at, merge, zCylinder } from '../geometry';
import { parts, type Parts } from './crossover';
import { loft } from './loft';
import type { BuiltShip } from './types';

type Layer = keyof Parts;
type Paint = Record<Layer, THREE.MeshStandardMaterial>;
type Point = [x: number, y: number, z: number];
type Section = [z: number, x: number, y: number, radius: number, height: number];
const sides = [-1, 1] as const;
const alloy = (color: number, metalness: number, roughness: number) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness });
const lit = (color: number, emissiveIntensity: number) =>
  new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity, roughness: 0.32, metalness: 0.24 });

const pearl: Paint = {
  hull: alloy(0xdde6ed, 0.36, 0.35), hullDark: alloy(0x445875, 0.54, 0.38),
  accent: lit(0xc71c36, 0.63), engine: lit(0x299eff, 2.3), windows: lit(0xfff3d8, 1.4),
};
const nacre: Paint = {
  hull: alloy(0x369d9f, 0.55, 0.27), hullDark: alloy(0x202341, 0.44, 0.34),
  accent: alloy(0x9172c9, 0.5, 0.24), engine: lit(0xac76ff, 2.6), windows: lit(0x4cffe7, 1.45),
};

class Yard {
  private readonly layers = parts();
  private readonly drives: THREE.Vector3[] = [];
  private readonly scales: number[] = [];

  add(layer: Layer, geometry: THREE.BufferGeometry) {
    this.layers[layer].push(geometry);
  }

  // Either a fore/aft shell, or a wing with stations measured out from the keel.
  skin(layer: Layer, stations: Section[], side = 1, facets = 12, power = 2.2, wing = false) {
    const rows = stations.map(([z, x, y, w, top]) =>
      wing ? { z: side * z, x: -x, y, w, top } : { z, x: side * x, y, w, top });
    const g = loft(rows, { sides: facets, power });
    this.add(layer, wing ? g.rotateY(Math.PI / 2) : g);
  }

  oval(layer: Layer, centre: Point, radii: Point, detail = 10) {
    this.add(layer, at(new THREE.SphereGeometry(1, detail, 6).scale(...radii), ...centre));
  }

  exhaust(x: number, y: number, z: number, radius: number, scale: number) {
    this.add('hullDark', at(zCylinder(radius * 1.22, radius, 23, 12, true).scale(1, 0.65, 1), x, y, z + 9));
    this.add('engine', at(zCylinder(radius * 0.84, radius * 0.84, 4, 12).scale(1, 0.65, 1), x, y, z));
    this.drives.push(new THREE.Vector3(x, y, z - 2));
    this.scales.push(scale);
  }

  finish(paint: Paint, metres: number, muzzle: Point): BuiltShip {
    const group = new THREE.Group();
    const bounds = new THREE.Box3();
    for (const layer of Object.keys(this.layers) as Layer[]) {
      const mesh = new THREE.Mesh(merge(this.layers[layer]), paint[layer]);
      mesh.name = layer;
      bounds.expandByObject(mesh);
      group.add(mesh);
    }
    const centre = bounds.getCenter(new THREE.Vector3());
    const lengthUnits = metres / 100;
    const k = lengthUnits / (bounds.max.z - bounds.min.z);
    const normalize = (p: THREE.Vector3) => p.sub(centre).multiplyScalar(k);
    for (const obj of group.children) {
      const g = (obj as THREE.Mesh).geometry;
      g.translate(-centre.x, -centre.y, -centre.z).scale(k, k, k);
      g.computeBoundingSphere();
    }
    return {
      group, lengthUnits, muzzle: normalize(new THREE.Vector3(...muzzle)),
      glowColor: paint.engine.emissive.getHex(), engineNodes: this.drives.map(normalize), glowScales: this.scales,
    };
  }
}

// Concentric pressurised decks with a stepped lip. The observation gallery is
// open to both horizons. Narrow radial registration bands follow the deck slope.
function promenade(yard: Yard, y: number, z: number, width: number, depth: number, height: number) {
  // Draw the entire promenade on swept, heart-shaped waterlines. Deforming
  // the window quads with the same function keeps both shoulders in register.
  const sweep = (g: THREE.BufferGeometry) => {
    const pos = g.getAttribute('position'), normals = g.getAttribute('normal');
    const n = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), d = pos.getZ(i) - z;
      const a = 1 - 0.21 * d / depth, b = -0.21 * x / depth, c = -198 * x / (width * width);
      pos.setXYZ(i, x * a, pos.getY(i), z + d - 99 * (x / width) ** 2);
      // Inverse transpose of the sweep, so the coincident seam and poles
      // retain the smooth normals from the undeformed lathe.
      n.fromBufferAttribute(normals, i);
      n.set(n.x - c * n.z, (a - b * c) * n.y, a * n.z - b * n.x).normalize();
      normals.setXYZ(i, n.x, n.y, n.z);
    }
    return g;
  };
  const ring = (layer: Layer, profile: [number, number][], segments = 48) => {
    const points = profile.map(([r, h]) => new THREE.Vector2(r, h));
    const surface = new THREE.LatheGeometry(points, segments).scale(width, height, depth);
    yard.add(layer, sweep(at(surface, 0, y, z)));
  };
  ring('hull', [[0, -1.24], [0.54, -0.87], [0.94, -0.38], [1, -0.22], [1, 0.22],
    [0.95, 0.35], [0.42, 0.89], [0.32, 1], [0, 1.06]]);
  ring('hullDark', [[0.62, -0.79], [0.69, -0.71]]);
  ring('hullDark', [[0.29, -1.07], [0.33, -1.04]]);
  ring('engine', [[0.21, -1.124], [0.25, -1.10]]);
  ring('hullDark', [[1.003, -0.16], [1.003, 0.16]]);
  ring('hullDark', [[0.81, 0.51], [0.79, 0.53]]);
  ring('accent', [[0.72, 0.60], [0.707, 0.614]]);
  ring('hullDark', [[0.44, 0.883], [0.39, 0.939]]);
  // Each cabin bank has a break at the bulkhead. Keep the quads on the same
  // chords as the underlying faceted gallery so they stay above the plating.
  for (let i = 0; i < 48; i++) {
    const a = i * Math.PI / 24, b = a + Math.PI / 24;
    for (let j = 0; j < 3; j++) {
      if (i % 4 === 0 && j === 0) continue;
      const t = 0.14 + j * 0.32;
      const dx = width * (Math.sin(b) - Math.sin(a)), dz = depth * (Math.cos(b) - Math.cos(a));
      const pane = new THREE.PlaneGeometry(Math.hypot(dx, dz) * (j === 0 ? 0.24 : 0.145), height * 0.105);
      pane.rotateY(Math.atan2(-dz, dx));
      yard.add('windows', sweep(at(pane, 1.006 * (width * Math.sin(a) + t * dx), y, z + 1.006 * (depth * Math.cos(a) + t * dz))));
    }
  }
  // Terraced observation dome and recess for the panoramic bridge glass.
  ring('hull', [[0.30, 0.96], [0.25, 1.22], [0.12, 1.37], [0, 1.38]], 24);
  ring('hullDark', [[0.159, 1.30], [0.154, 1.48], [0, 1.51]], 24);
  ring('windows', [[0.159, 1.38], [0.158, 1.43]], 24);
  yard.oval('hull', [0, y + height * 1.49, z], [width * 0.14, height * 0.24, depth * 0.14], 16);
}

// A pearlescent fairing, ruby intake and two exposed ribbons of blue drive coils.
function nacelle(yard: Yard, x: number, y: number, aft: number, bow: number, r: number) {
  const l = bow - aft;
  const shell = (layer: Layer, profile: [number, number, number, number?][], side = 0, facets = 12) => {
    yard.skin(layer, profile.map(([t, w, h, shift = 0]) => [aft + t * l, x + r * shift * side, y, w * r, h * r]), 1, facets, 2.8);
  };
  shell('hull', [[0.02, 0.64, 0.56], [0.15, 0.78, 0.78], [0.65, 0.98, 1], [0.84, 1, 0.91], [0.92, 0.83, 0.72]]);
  shell('hullDark', [[0.83, 1.03, 0.96], [0.89, 0.96, 0.86], [0.94, 0.77, 0.67]]);
  shell('accent', [[0.90, 0.87, 0.78], [0.96, 0.72, 0.60], [0.995, 0.32, 0.28], [1, 0.12, 0.11]]);
  for (const s of sides) {
    shell('hullDark', [[0.10, 0.04, 0.11, 0.72], [0.32, 0.17, 0.48, 0.85], [0.77, 0.23, 0.47, 0.85], [0.82, 0.19, 0.22, 0.85]], s, 8);
    shell('engine', [[0.11, 0.02, 0.08, 0.76], [0.32, 0.11, 0.30, 0.94], [0.76, 0.16, 0.31, 0.94], [0.81, 0.10, 0.13, 0.94]], s, 8);
  }
  yard.exhaust(x, y, aft, r * 0.62, 0.7);
}

// Survey dish on the underside of the forebody and its central beacon.
function observatory(yard: Yard, y: number, z: number, r: number) {
  for (const [layer, size, shift] of [['hullDark', 1.25, -0.31], ['engine', 0.99, -0.14], ['hull', 0.64, -0.07]] as const) {
    yard.add(layer, at(zCylinder(r * size, r * size, r * 0.54, 16).scale(1, 0.65, 1), 0, y, z + r * shift));
  }
  yard.oval('engine', [0, y, z + r * 0.22], [r * 0.37, r * 0.23, r * 0.19]);
}

// Long-range hospital ship. The port and starboard booms leave a through bay
// for large rescue craft behind the swept receiving deck.
function odyssia(): BuiltShip {
  const yard = new Yard();
  promenade(yard, 39, 249, 289, 252, 37);
  yard.skin('hull', [[-326, 0, -52, 44, 23], [-262, 0, -52, 82, 42], [-63, 0, -35, 101, 69],
    [64, 0, -25, 95, 74], [147, 0, -30, 66, 55], [189, 0, -48, 44, 35]], 1, 20);
  yard.skin('hullDark', [[-337, 0, -52, 38, 17], [-287, 0, -50, 60, 27], [-240, 0, -44, 69, 31]], 1, 12, 4);
  for (const s of sides) {
    yard.skin('hull', [[-338, 234, 82, 14, 10], [-276, 209, 69, 28, 19], [-194, 153, 23, 42, 27],
      [-118, 84, 1, 46, 36], [56, 49, 20, 59, 45], [186, 34, 45, 34, 35]], s, 12, 3);
    yard.skin('hullDark', [[-306, 226, 82, 11, 8], [-259, 205, 81, 23, 14], [-185, 147, 43, 18, 8],
      [-125, 94, 33, 13, 7], [-4, 57, 57, 9, 5], [113, 39, 66, 4, 3]], s, 8);
    yard.skin('accent', [[-202, 160, 51, 4, 3], [-176, 137, 44, 5, 4], [-124, 84, 37, 5, 4],
      [-4, 45, 59, 5, 4], [116, 27, 69, 2, 2]], s, 6);
    // Raised evacuation corridors roof the receiving deck on either side.
    yard.skin('hullDark', [[-90, 83, 6, 11, 11], [51, 146, 37, 24, 25],
      [124, 171, 51, 27, 20], [193, 179, 57, 22, 15], [283, 175, 61, 11, 9]], s);
    yard.skin('hull', [[-88, 83, 11, 9, 10], [52, 146, 47, 23, 20],
      [129, 171, 61, 23, 16], [205, 178, 65, 18, 12], [295, 167, 59, 8, 6]], s);
    yard.skin('accent', [[-82, 85, 21, 2, 2], [52, 146, 66, 4, 3], [132, 171, 76, 5, 3],
      [209, 178, 76, 3, 3], [264, 172, 68, 2, 2]], s, 8);
    yard.skin('hullDark', [[-309, 44, -49, 12, 8], [-231, 85, -42, 12, 13], [-53, 98, -33, 12, 16],
      [64, 94, -28, 9, 16], [162, 59, -42, 5, 9]], s, 8);
    for (let i = 0; i < 11; i++) {
      yard.add('windows', at(new THREE.BoxGeometry(4, 4, 13), s * (95 + 1.6 * Math.min(9, i)), -42 + i, -227 + i * 19));
    }
    nacelle(yard, s * 234, 83, -499, -19, 36);
    for (let j = 0; j < 4; j++) {
      yard.add('windows', at(new THREE.BoxGeometry(13, 4, 4), s * 30, -63 + j * 7, -338));
    }
    yard.exhaust(s * 40, -47, -335, 12, 0.32);
  }
  observatory(yard, -49, 187, 43);
  return yard.finish(pearl, 760, [0, 39, 502]);
}

// Wayfarer's long spine carries an inclined annular telescope above two low
// drives. Spokes terminate on the inner rim, leaving the aperture open.
function wayfarer(): BuiltShip {
  const yard = new Yard();
  yard.skin('hull', [[-355, 0, 14, 27, 18], [-214, 0, 35, 61, 54], [-96, 0, 46, 73, 54],
    [87, 0, 8, 91, 64], [215, 0, 8, 137, 69], [337, 0, 12, 124, 57], [452, 0, 10, 66, 33],
    [488, 0, 8, 22, 15]], 1, 20);
  yard.skin('hullDark', [[-77, 0, 37, 44, 33], [85, 0, 49, 46, 35], [263, 0, 53, 80, 33],
    [361, 0, 18, 66, 53], [480, 0, 11, 9, 17]]);
  yard.oval('hull', [0, 79, 225], [59, 21, 107], 16);
  yard.oval('windows', [0, 95, 210], [37, 10, 54], 14);
  yard.oval('hull', [0, 101, 204], [33, 11, 52], 14);
  for (const s of sides) {
    yard.skin('hull', [[38, 88, 7, 148, 48], [105, 39, -21, 122, 31], [171, -94, -75, 89, 22],
      [218, -168, -86, 58, 18]], s, 12, 2.6, true);
    yard.skin('accent', [[76, 115, 25, 9, 12], [110, 75, 1, 11, 9], [173, -66, -58, 9, 6],
      [218, -146, -76, 8, 7]], s, 8, 2, true);
    nacelle(yard, s * 219, -89, -498, 19, 43);
    yard.skin('hull', [[28, -237, 73, 58, 24], [73, -246, 112, 28, 17],
      [119, -258, 142, 17, 12]], s, 10, 2.6, true);
    yard.skin('hullDark', [[68, 71, 17, 25, 15], [204, 130, 13, 24, 21],
      [330, 116, 13, 21, 18], [436, 70, 10, 13, 11], [465, 43, 8, 6, 7]], s, 10);
    yard.skin('windows', [[176, 143, 14, 4, 2], [215, 154, 14, 6, 4], [327, 134, 14, 7, 4],
      [419, 92, 14, 3, 2]], s, 8);
  }
  for (const [layer, r, h, d] of [['hull', 145, 18, 0], ['hullDark', 145, 14, 7],
    ['engine', 144, 8, 15], ['accent', 162, 3, 1]] as const) {
    const ring = new THREE.TorusGeometry(r, h, 8, 32).scale(1, 0.54, 1);
    yard.add(layer, at(ring.rotateX(-0.46), 0, 142, -257 + d));
  }
  for (const s of sides) {
    for (let i = 0; i < 7; i++) {
      const a = 0.18 + i * 0.17;
      const panel = new THREE.BoxGeometry(11, 10, 9).rotateZ(-s * a);
      yard.add('windows', panel.translate(s * 145 * Math.sin(a), 78 * Math.cos(a), 23)
        .rotateX(-0.46).translate(0, 142, -257));
    }
  }
  yard.exhaust(0, 14, -362, 22, 0.4);
  observatory(yard, 6, 487, 21);
  return yard.finish(pearl, 435, [0, 6, 495]);
}

// Fast retrieval launch. The drives are faired into a broad lifting surface
// and a low clearance notch opens between the two trailing rescue skids.
function kestrel(): BuiltShip {
  const yard = new Yard();
  yard.skin('hull', [[-334, 0, -1, 62, 34], [-249, 0, 8, 120, 65], [-79, 0, 15, 153, 78],
    [114, 0, 7, 151, 61], [324, 0, 1, 96, 39], [464, 0, 2, 54, 29], [499, 0, 1, 20, 13]], 1, 16, 2.5);
  yard.skin('hullDark', [[-307, 0, 9, 69, 36], [-128, 0, 43, 97, 66], [50, 0, 53, 92, 63],
    [220, 0, 37, 64, 45], [422, 0, 19, 18, 12]], 1, 16);
  yard.skin('hull', [[-247, 0, 65, 48, 25], [-89, 0, 82, 73, 42], [98, 0, 81, 65, 44],
    [230, 0, 49, 42, 38], [318, 0, 39, 10, 11]], 1, 12);
  yard.oval('engine', [0, 88, 144], [48, 23, 77], 12);
  for (const s of sides) {
    yard.skin('hull', [[69, 22, 4, 315, 55], [179, -79, -4, 257, 44], [271, -234, -24, 191, 33],
      [348, -358, -26, 125, 19], [411, -453, 13, 36, 11]], s, 14, 2.6, true);
    yard.skin('accent', [[112, 216, 34, 23, 9], [178, 117, 24, 24, 7], [261, -76, -1, 21, 6],
      [345, -252, -14, 13, 6]], s, 8, 2.5, true);
    nacelle(yard, s * 224, 1, -498, -1, 55);
    yard.skin('hullDark', [[-444, 284, -8, 18, 15], [-312, 275, 24, 16, 94],
      [-247, 261, 41, 13, 105], [-76, 229, 23, 19, 23]], s, 8);
    yard.skin('accent', [[-319, 276, 110, 12, 9], [-248, 261, 138, 11, 11],
      [-202, 253, 107, 8, 6]], s, 8);
    for (let i = 0; i < 5; i++) {
      yard.add('windows', at(new THREE.BoxGeometry(9, 7, 19).rotateY(s * 0.22), s * (92 - i * 6), 74 - i * 2, 52 + i * 27));
    }
  }
  yard.skin('hullDark', [[-341, 0, -1, 49, 27], [-219, 0, -22, 81, 41],
    [-80, 0, -26, 106, 49], [210, 0, -15, 42, 37], [369, 0, -9, 12, 9]]);
  yard.exhaust(0, 1, -346, 35, 0.47);
  for (const s of sides) {
    yard.skin('hullDark', [[-159, 102, 0, 20, 51], [88, 118, 24, 9, 16],
      [191, 122, 12, 14, 15], [322, 89, 4, 11, 16], [436, 58, 2, 6, 9]], s, 8);
    yard.skin('windows', [[196, 134, 11, 3, 3], [321, 99, 3, 4, 4], [418, 70, 1, 3, 2]], s, 8);
    yard.skin('accent', [[301, 29, 39, 8, 6], [343, 21, 36, 12, 6], [448, 7, 28, 3, 2]], s, 8);
  }
  yard.add('engine', at(zCylinder(13, 15, 8, 12), 0, 1, 498));
  return yard.finish(pearl, 192, [0, 1, 502]);
}

// The Sanghelios shells grow overlapping plates along the flanks. Each vein
// follows the same loft sections as the parent, even as a blade curls inwards.
function carapace(yard: Yard, controls: Section[], side: number, crest = 1) {
  // Spend facets along the arc of a fluke. Interpolate the centreline and
  // radii together so the amethyst ridge follows a continuous taper.
  const curve = new THREE.CatmullRomCurve3(controls.map(([z, x, y]) => new THREE.Vector3(x, y, z)));
  const count = Math.floor(controls.length * 1.45) - 1;
  const spine: Section[] = curve.getPoints(count).map(({ x, y, z }, j) => {
    const u = j * (controls.length - 1) / count;
    const i = Math.min(controls.length - 2, Math.floor(u));
    const radius = (k: number) => THREE.MathUtils.lerp(controls[i][k], controls[i + 1][k], u - i);
    return [z, x, y, radius(3), radius(4)];
  });
  yard.skin('hull', spine, side, 12, 2);
  const ridge: Section[] = [];
  const vein: Section[] = [];
  for (let j = 0; j < spine.length; j++) {
    const [z, x, y, w, h] = spine[j];
    const t = j / (spine.length - 1), rise = Math.sin(t * Math.PI);
    const d = 0.11 + 0.28 * rise;
    ridge.push([z, x + w * d, y + crest * h * 0.77, w * rise * 0.43 + 1, h * 0.34]);
    vein.push([z, x + w * (d - 0.09), y + crest * h * 1.08, w * rise * 0.075 + 0.2, h * 0.064]);
  }
  yard.skin('accent', ridge, side, 8);
  yard.skin('windows', vein, side, 4);
}

// A run of chevron-shaped gills around a dorsal or ventral spine. The recess
// uses the same control points as the luminescent lane over it.
function gills(yard: Yard, side: number, from: Point, to: Point, width: number, count: number, crest = 1) {
  for (let j = 0; j < count; j++) {
    const t = j / (count - 1);
    const [x, y, z] = from.map((v, i) => v + t * (to[i] - v));
    const w = width * (1 - 0.36 * t);
    const rib: Section[] = [[z - w * 0.4, x + w, y - crest * w * 0.24, 2, 1],
      [z, x + w * 0.56, y - crest * w * 0.02, w * 0.19, w * 0.12],
      [z + w * 0.16, x, y, 6, 2]];
    yard.skin('hullDark', rib.map(([z, x, y, w, h]) =>
      [z, x, y - crest * 10, w, h + 10]), side, 6);
    yard.skin('windows', rib.map(([z, x, y, w, h]) => [z, x, y + h * 0.88 * crest, w * 0.44, h * 0.36]), side, 6);
  }
}

// Dawn. Split forward mantle around a luminous pearl, high dorsal sail and
// three swept, overlapping flukes on each flank of the broad capital hull.
function dawn(): BuiltShip {
  const yard = new Yard();
  yard.skin('hullDark', [[-478, 0, 2, 54, 34], [-412, 0, 6, 119, 59], [-299, 0, 33, 175, 84],
    [-105, 0, 31, 192, 110], [79, 0, 8, 126, 115], [178, 0, 4, 87, 81],
    [256, 0, -23, 78, 65], [347, 0, -35, 44, 46]], 1, 20);
  yard.skin('hull', [[-366, 0, 58, 44, 37], [-283, 0, 97, 81, 64], [-129, 0, 109, 125, 74],
    [-22, 0, 79, 112, 87], [140, 0, 44, 67, 59], [235, 0, 20, 35, 38], [291, 0, -7, 15, 18]], 1, 16);
  yard.skin('accent', [[-303, 0, 124, 21, 23], [-209, 0, 161, 51, 41], [-95, 0, 157, 48, 40],
    [76, 0, 106, 25, 20], [157, 0, 87, 6, 6]]);
  yard.skin('hull', [[-345, 0, -41, 32, 18], [-175, 0, -61, 83, 37], [-11, 0, -87, 111, 57],
    [94, 0, -101, 94, 53], [170, 0, -115, 44, 41], [213, 0, -131, 11, 13]], 1, 16);
  yard.oval('engine', [0, -31, 320], [54, 48, 85], 14);
  yard.oval('windows', [0, -30, 371], [27, 32, 46]);
  for (const s of sides) {
    carapace(yard, [[-274, 73, 75, 19, 25], [-94, 108, 64, 79, 74], [38, 124, 48, 75, 86],
      [126, 141, 20, 62, 69], [241, 174, -18, 50, 48], [319, 164, -41, 44, 33],
      [420, 111, -25, 31, 23], [503, 44, 20, 5, 6]], s);
    carapace(yard, [[-421, 296, 98, 5, 4], [-326, 280, 92, 49, 22], [-227, 239, 65, 77, 55],
      [-101, 192, 43, 93, 76], [16, 171, 32, 74, 66], [144, 148, 34, 28, 16]], s);
    carapace(yard, [[-476, 175, 2, 18, 13], [-387, 184, 18, 63, 38], [-278, 160, 41, 89, 65],
      [-165, 127, 48, 74, 66], [-39, 98, 46, 19, 16]], s, -1);
    yard.skin('hull', [[-317, 268, -109, 3, 3], [-253, 233, -93, 26, 22], [-133, 172, -52, 72, 45],
      [-30, 122, -38, 72, 56], [75, 96, -47, 41, 45], [168, 88, -73, 8, 12]], s);
    gills(yard, s, [29, 182, -131], [31, 131, 68], 62, 6);
    gills(yard, s, [14, -113, -107], [17, -154, 98], 52, 5, -1);
    yard.exhaust(s * 165, 2, -478, 21, 0.48);
    yard.exhaust(s * 77, 0, -456, 33, 0.65);
  }
  yard.exhaust(0, 1, -497, 53, 1.04);
  return yard.finish(nacre, 1830, [0, -30, 417]);
}

// Vigil. A long-necked survey vessel with two open crescent outriggers. The
// tail and the heel of each sickle are joined below the luminous dorsal keel.
function vigil(): BuiltShip {
  const yard = new Yard();
  yard.skin('hullDark', [[-447, 0, 41, 22, 18], [-372, 0, 47, 86, 44], [-248, 0, 86, 79, 71],
    [-152, 0, 94, 55, 62], [22, 0, 59, 36, 54], [167, 0, -6, 49, 61],
    [311, 0, -73, 103, 88], [423, 0, -86, 71, 61], [488, 0, -71, 19, 17]], 1, 16);
  yard.skin('hull', [[-448, 0, 50, 9, 7], [-328, 0, 111, 66, 48], [-220, 0, 142, 62, 46],
    [-96, 0, 137, 47, 30], [92, 0, 53, 28, 38], [293, 0, -19, 38, 31], [431, 0, -72, 22, 23]], 1, 16);
  yard.skin('windows', [[-364, 0, 129, 2, 4], [-321, 0, 158, 7, 6], [-219, 0, 187, 10, 7],
    [-93, 0, 166, 9, 5], [89, 0, 90, 5, 4], [288, 0, 13, 2, 2]]);
  for (const s of sides) {
    carapace(yard, [[-488, 103, 3, 24, 23], [-394, 122, 8, 62, 52], [-313, 182, 12, 58, 63],
      [-213, 244, 16, 47, 59], [-115, 260, 20, 42, 49], [-29, 238, 19, 32, 42],
      [68, 172, 7, 22, 25], [152, 61, -6, 14, 22]], s);
    yard.skin('hull', [[-478, 93, -6, 24, 14], [-398, 61, 37, 48, 54], [-335, 42, 62, 59, 49],
      [-264, 31, 86, 29, 27]], s);
    carapace(yard, [[-160, 285, -52, 6, 8], [-92, 269, -24, 20, 23], [-13, 232, -9, 27, 31],
      [66, 162, -15, 33, 37], [123, 90, -30, 43, 46], [176, 32, -24, 25, 22]], s, -1);
    carapace(yard, [[-73, 43, 127, 3, 5], [79, 44, 45, 23, 37], [196, 59, 5, 48, 44],
      [277, 68, -26, 73, 56], [353, 64, -43, 70, 57], [417, 46, -59, 48, 38],
      [494, 12, -71, 11, 9]], s);
    yard.skin('accent', [[143, 32, -50, 6, 12], [243, 47, -103, 32, 43], [305, 48, -132, 50, 52],
      [361, 43, -135, 43, 42], [453, 24, -96, 9, 9]], s);
    gills(yard, s, [21, 164, -283], [18, 170, -162], 37, 5);
    gills(yard, s, [10, -143, 255], [21, -175, 334], 44, 4, -1);
    yard.exhaust(s * 103, 3, -497, 27, 0.66);
  }
  yard.exhaust(0, 42, -454, 24, 0.52);
  yard.oval('engine', [0, -73, 477], [26, 23, 24]);
  yard.oval('windows', [0, -94, 417], [87, 34, 39], 16);
  return yard.finish(nacre, 720, [0, -73, 500]);
}

// Talon. A single drive between hooked, backswept fins. A pair of ventral
// feelers fans out under the slim, raised beak of the forward pressure hull.
function talon(): BuiltShip {
  const yard = new Yard();
  yard.skin('hullDark', [[-404, 0, 2, 52, 38], [-284, 0, 11, 98, 68], [-122, 0, 12, 134, 89],
    [18, 0, 29, 111, 87], [215, 0, 51, 63, 58], [389, 0, 69, 28, 23], [497, 0, 103, 7, 5]], 1, 16);
  yard.skin('hull', [[-351, 0, 31, 25, 22], [-170, 0, 77, 94, 57], [-48, 0, 98, 91, 61],
    [77, 0, 106, 68, 50], [189, 0, 92, 57, 36], [317, 0, 87, 36, 22],
    [422, 0, 93, 22, 17], [499, 0, 103, 5, 7]], 1, 16);
  yard.skin('accent', [[-299, 0, 53, 12, 23], [-147, 0, 122, 32, 36], [-49, 0, 136, 24, 40],
    [122, 0, 128, 12, 18], [231, 0, 114, 4, 5]]);
  yard.oval('engine', [0, 106, 484], [15, 11, 17]);
  yard.oval('engine', [0, 6, -23], [120, 75, 145], 16);
  for (const s of sides) {
    carapace(yard, [[-501, 351, -88, 4, 3], [-409, 392, -43, 26, 23], [-316, 398, -6, 48, 38],
      [-232, 358, 13, 66, 41], [-131, 258, 41, 93, 53], [-58, 157, 58, 106, 62],
      [38, 93, 64, 69, 49], [129, 58, 63, 27, 24]], s);
    carapace(yard, [[-412, 279, 119, 7, 5], [-331, 254, 83, 37, 31], [-232, 221, 44, 50, 47],
      [-91, 161, 14, 69, 57], [12, 108, -6, 57, 51], [102, 63, 10, 35, 31]], s, -1);
    carapace(yard, [[-209, 72, -44, 19, 23], [-92, 83, -62, 54, 55], [38, 104, -46, 62, 66],
      [149, 134, -26, 52, 43], [228, 162, -16, 38, 32], [327, 203, -14, 22, 22],
      [407, 253, 12, 6, 7]], s);
    yard.skin('accent', [[-467, 367, -69, 6, 4], [-376, 420, -15, 25, 17], [-310, 432, 10, 23, 19],
      [-229, 403, 28, 29, 25], [-152, 325, 59, 11, 13]], s);
    yard.skin('windows', [[118, 70, 68, 3, 4], [208, 56, 74, 11, 9],
      [315, 36, 86, 7, 6], [433, 18, 93, 3, 3]], s);
    yard.exhaust(s * 272, 105, -396, 13, 0.35);
    gills(yard, s, [27, 133, -133], [29, 154, 42], 55, 6);
  }
  yard.exhaust(0, 2, -411, 53, 1.12);
  return yard.finish(nacre, 280, [0, 106, 501]);
}

export const EXPLORER_BUILDERS: Record<string, () => BuiltShip> = {
  sf_odyssia: odyssia, sf_wayfarer: wayfarer, sf_kestrel: kestrel,
  sos_dawn: dawn, sos_vigil: vigil, sos_talon: talon,
};
