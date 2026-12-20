import * as T from 'three';
import { merge, zCylinder } from '../geometry';
import { parts, type Parts } from './crossover';
import { loft } from './loft';
import type { BuiltShip } from './types';

// The expedition's shipwrights use clipped, overhanging decks, a black belt
// under the sheer and narrow green galleries. Each plan is drawn on a
// 1,000-division longitudinal grid, increasing towards the bow.
type Layer = keyof Parts;
type Station = [z: number, left: number, right: number, bottom: number, top: number];
type Centre = [z: number, halfBeam: number, bottom: number, top: number];

const metal = (color: number, metalness: number, roughness: number) =>
  new T.MeshStandardMaterial({ color, metalness, roughness });
const lamp = (color: number, emissive: number, emissiveIntensity: number) =>
  new T.MeshStandardMaterial({ color, emissive, emissiveIntensity, roughness: 0.34 });
const palette: Record<Layer, T.MeshStandardMaterial> = {
  hull: metal(0xabb5bf, 0.36, 0.6),
  hullDark: metal(0x202934, 0.48, 0.51),
  accent: metal(0x657482, 0.54, 0.45),
  windows: lamp(0x014722, 0x04ff69, 1.36),
  engine: lamp(0x114378, 0x4faeff, 2.55),
};

class Yard {
  private readonly layers = parts();
  private readonly drives: T.Vector3[] = [];
  private readonly scales: number[] = [];
  private aperture!: T.Vector3;

  // Mirror the stations instead of reflecting a mesh, so normals still
  // point out of the port hull. The decks can also bank down towards the rim.
  plate(layer: Layer, side: number, stations: Station[], bank = 0) {
    const g = loft(stations.map(([z, a, b, low, high]) => ({
      z, x: side * (a + b) / 2, y: (low + high) / 2, w: (b - a) / 2, top: (high - low) / 2,
    })), { section: 'chamfer', chamfer: 0.57 });
    if (bank) {
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - bank * side * p.getX(i));
      g.computeVertexNormals();
    }
    this.layers[layer].push(g);
  }

  spine(layer: Layer, ...rows: Centre[]) {
    this.plate(layer, 1, rows.map(([z, w, a, b]) => [z, -w, w, a, b]));
  }

  block(layer: Layer, x: number, y: number, z: number, width: number, height: number, length: number, yaw = 0) {
    this.layers[layer].push(new T.BoxGeometry(width, height, length).rotateY(yaw).translate(x, y, z));
  }

  /** Gallery along a slanting wall. Alternate bright ports, narrow expansion
   * joints and deeper projecting buttresses in the black belt. */
  gallery(side: number, x0: number, z0: number, x1: number, z1: number, y: number, count: number) {
    const yaw = side * Math.atan2(x1 - x0, z1 - z0);
    const pitch = Math.hypot(x1 - x0, z1 - z0) / count;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count, x = side * (x0 + t * (x1 - x0)), z = z0 + t * (z1 - z0);
      if (i % 4 === 0) {
        this.block('accent', x, y, z, 11, 18, pitch * 0.36, yaw);
        this.block('hull', x + side * 4, y + 3, z, 6, 10, pitch * 0.17, yaw);
      } else {
        this.block('windows', x, y + 1, z, 2.4, 2.5, pitch * (i % 3 === 1 ? 0.78 : 0.34), yaw);
      }
    }
  }

  /** Recessed banks of vanes, laid flush with a deck or an inverted keel. */
  grille(x: number, y: number, z: number, width: number, length: number, count: number, down = false) {
    const sign = down ? -1 : 1;
    this.block('hullDark', x, y, z, width, 4, length);
    const step = length / count;
    for (let i = 0; i < count; i++) {
      this.block('accent', x, y + sign * 2, z + (i + 0.5) * step - length / 2, width * 0.89, 4, step * 0.58);
    }
    this.block('windows', x, y + sign * 4, z + length / 2 - step * 0.5, width * 0.6, 1.5, 2);
  }

  /** Low faceted conning galleries with a cantilevered sunshade. */
  crown(x: number, y: number, z: number, s: number) {
    const step = (layer: Layer, w: number, l: number, lift: number, h: number, rake: number) => {
      this.plate(layer, 1, [
        [z - l * s, x - s * w * 0.68, x + s * w * 0.68, y + s * lift, y + s * (lift + h)],
        [z - l * s * 0.48, x - s * w, x + s * w, y + s * lift, y + s * (lift + h)],
        [z + l * s * rake, x - s * w * 0.83, x + s * w * 0.83, y + s * lift, y + s * (lift + h)],
      ]);
    };
    step('accent', 36, 55, -7, 24, 1);
    step('hull', 32, 51, 13, 26, 0.45);
    step('hullDark', 44, 36, 35, 18, 1);
    step('hull', 50, 41, 51, 9, 1.13);
    step('accent', 24, 33, 59, 6, 0.4);
    this.block('hullDark', x, y + 64 * s, z - 7 * s, 26 * s, 5 * s, 28 * s);
    for (let i = 0; i < 4; i++)
      this.block('hull', x, y + 68 * s, z + (i * 7 - 18) * s, (25 - i * 2) * s, 4 * s, 3 * s);
    for (const side of [-1, 1]) {
      this.block('windows', x + side * s * 18, y + 45 * s, z + 36 * s, 31 * s, 5 * s, 3 * s);
      this.block('windows', x + side * s * 41, y + 45 * s, z + 3 * s, 4 * s, 4 * s, 33 * s, -side * 0.14);
      this.block('accent', x + side * s * 27, y + 27 * s, z - 6 * s, 13 * s, 21 * s, 34 * s, -side * 0.05);
      this.block('hullDark', x + side * s * 32, y + 28 * s, z - 6 * s, 5 * s, 12 * s, 18 * s);
      const tip = side < 0 ? 89 : 77;
      this.block('hullDark', x + side * s * 24, y + s * (59 + tip) / 2, z - 18 * s, s * 3, (tip - 59) * s, s * 3);
      this.block('windows', x + side * s * 24, y + tip * s, z - 18 * s, s * 3.5, s * 2, s * 3.5);
    }
  }

  // Three concentric surfaces read as one recessed blue drive even from
  // astern. The sprite anchor is on the visible face, inside the rim.
  drive(x: number, y: number, back: number, r: number) {
    const n = r >= 25 ? 14 : 10;
    this.layers.hullDark.push(zCylinder(r * 1.24, r, 44, n, true).translate(x, y, back + 22));
    this.layers.accent.push(zCylinder(r * 1.15, r * 1.24, 8, n, true).translate(x, y, back + 27));
    this.layers.hull.push(new T.RingGeometry(r * 0.82, r * 1.01, n, 1, Math.PI / 2).rotateY(Math.PI).translate(x, y, back));
    this.layers.hullDark.push(new T.RingGeometry(r * 0.68, r * 0.83, n, 1, Math.PI / 2).rotateY(Math.PI).translate(x, y, back + 1));
    this.layers.engine.push(new T.CircleGeometry(r * 0.72, n).rotateY(Math.PI).translate(x, y, back + 2));
    this.layers.hullDark.push(new T.RingGeometry(r * 0.41, r * 0.49, n).rotateY(Math.PI).translate(x, y, back + 0.5));
    this.drives.push(new T.Vector3(x, y, back + 2));
    this.scales.push(r / 42);
  }

  bow(y: number, z: number, width: number) {
    this.block('hullDark', 0, y, z - 6, width + 6, 10, 10);
    this.block('windows', 0, y, z - 1, width, 3.5, 2);
    this.aperture = new T.Vector3(0, y, z);
  }

  launch(metres: number): BuiltShip {
    const group = new T.Group();
    const lengthUnits = metres / 100, scale = lengthUnits / 1000;
    for (const key of Object.keys(this.layers) as Layer[]) {
      const g = merge(this.layers[key]).scale(scale, scale, scale);
      const mesh = new T.Mesh(g, palette[key]);
      mesh.name = key;
      group.add(mesh);
    }
    return { group, lengthUnits, glowColor: 0x85daff, glowScales: this.scales,
      engineNodes: this.drives.map(p => p.multiplyScalar(scale)), muzzle: this.aperture.multiplyScalar(scale) };
  }
}

/** Meridian. The centre of the broad delta carries a descending flight of
 * terraces. Two black rifts isolate the outboard shoulders as they sweep
 * forward from the split stern. Shorter shield plates line the underside. */
function meridian(): BuiltShip {
  const d = new Yard();
  d.spine('hullDark', [-467, 122, -51, 46], [-298, 145, -53, 59], [-45, 110, -43, 55],
    [218, 67, -27, 29], [476, 16, -11, 11], [493, 12, -7, 7]);
  d.spine('hull', [-462, 118, 20, 46], [-381, 128, 30, 60], [-202, 88, 38, 69],
    [-100, 66, 33, 63], [187, 30, 19, 35], [464, 13, 5, 14], [494, 12, 4, 8]);
  d.spine('hull', [-455, 104, -58, -30], [-265, 117, -71, -39], [-196, 99, -67, -38],
    [13, 73, -56, -33], [236, 39, -28, -17], [491, 10, -9, -4]);
  d.spine('accent', [-399, 69, 55, 72], [-240, 79, 61, 83], [-85, 50, 54, 75], [80, 20, 44, 51]);
  d.spine('hull', [-365, 48, 69, 90], [-255, 58, 71, 100], [-142, 40, 68, 88], [-47, 23, 66, 73]);
  d.crown(0, 92, -278, 1.07);
  d.spine('hullDark', [-257, 38, -84, -59], [-152, 38, -79, -57], [-35, 25, -66, -48]);
  d.grille(0, -81, -194, 51, 80, 7, true);
  for (const s of [-1, 1]) {
    d.plate('hullDark', s, [[-435, 101, 227, -23, 25], [-349, 110, 289, -20, 23],
      [-238, 109, 260, -18, 20], [401, 15, 37, -9, 10], [474, 7, 14, -6, 7]]);
    // Separate broad sloping courses above and below the open equatorial gallery.
    d.plate('hull', s, [[-446, 126, 226, 12, 54], [-354, 149, 304, 11, 56],
      [-253, 132, 276, 12, 52], [-149, 105, 239, 14, 45]], 0.069);
    d.plate('hull', s, [[-140, 104, 236, 13, 45], [34, 82, 175, 11, 40], [219, 54, 107, 10, 30]], 0.07);
    d.plate('hull', s, [[226, 52, 104, 8, 29], [385, 22, 47, 7, 20], [467, 8, 18, 4, 11]], 0.068);
    d.plate('hull', s, [[-431, 109, 226, -43, -14], [-348, 125, 298, -47, -14],
      [-204, 87, 250, -46, -12], [87, 61, 148, -33, -11], [369, 28, 50, -19, -7]], -0.047);
    d.plate('accent', s, [[-429, 177, 218, 36, 47], [-348, 219, 277, 36, 48], [-319, 224, 264, 33, 44]]);
    d.plate('accent', s, [[-195, 172, 232, 30, 37], [-168, 194, 226, 29, 36]]);
    // A dark zig-zag full of alternating slits runs under the shoulder.
    d.plate('hullDark', s, [[-126, 171, 204, 40, 47], [-23, 127, 160, 35, 44],
      [42, 116, 149, 31, 43], [191, 66, 83, 26, 34]], 0.07);
    d.plate('accent', s, [[-119, 174, 197, 43, 50], [-51, 145, 168, 40, 48]], 0.07);
    d.plate('windows', s, [[-31, 139, 143, 41, 46], [43, 125, 129, 40, 45], [155, 86, 89, 34, 39]], 0.07);
    d.plate('accent', s, [[-311, 146, 240, -50, -41], [-289, 143, 233, -51, -41],
      [-247, 180, 217, -48, -38]], -0.047);
    d.plate('hullDark', s, [[-97, 95, 125, -46, -37], [136, 60, 68, -34, -27]], -0.047);
    d.gallery(s, 259, -235, 44, 380, 0, 25);
    d.gallery(s, 228, -433, 288, -351, 1, 6);
    // A long interleaved row of raised blocks and exposed access channels.
    for (let i = 0; i < 6; i++) {
      const z = -305 + i * 80, x = 106 - i * 11, y = 60 - i * 4;
      d.plate(i % 3 ? 'hull' : 'accent', s, [[z, x - 22, x + 21, y - 31, y + 6],
        [z + 34, x - 26, x + 18, y - 32, y + 9], [z + 62, x - 25, x + 8, y - 30, y + 3]]);
      d.block('hullDark', s * x, y + 7, z + 22, 21, 5, 29, -s * 0.13);
      d.block('windows', s * x, y + 10, z + 24, 11, 2, 3);
    }
    d.grille(s * 180, 41, -348, 43, 89, 8);
    d.grille(s * 78, -66, -228, 28, 91, 6, true);
    d.plate('hullDark', s, [[-453, 118, 194, -32, 29], [-398, 105, 199, -32, 28]]);
    for (let i = 0; i < 5; i++) {
      const z = -116 + i * 44, x = 66 - i * 6;
      d.block('accent', s * x, 56 - 4.25 * i, z, 8, 13, 31, -s * 0.14);
    }
    d.drive(s * 159, 0, -485, 27);
    d.drive(s * 76, 5, -500, 37);
    d.drive(s * 29, -27, -496, 17);
  }
  d.drive(0, 17, -500, 30);
  d.bow(0, 500, 13);
  return d.launch(1850);
}

/** Palisade. A squat transverse keep straddles two long prismatic bows.
 * A true opening runs between the independent hulls ahead of the keep.
 * Twin observation galleries echo the same separation above the deck. */
function palisade(): BuiltShip {
  const d = new Yard();
  d.spine('hullDark', [-464, 113, -45, 36], [-335, 151, -55, 57], [-275, 185, -62, 57],
    [-56, 172, -59, 49], [51, 92, -48, 44], [157, 39, -27, 25]);
  d.spine('hull', [-457, 108, 20, 51], [-353, 142, 34, 73], [-281, 130, 36, 82],
    [-90, 104, 40, 74], [16, 59, 34, 44]);
  d.spine('hull', [-455, 91, -58, -36], [-250, 121, -87, -44], [-100, 90, -84, -47], [139, 27, -33, -18]);
  d.spine('accent', [-322, 133, 57, 78], [-239, 148, 64, 99], [-181, 122, 57, 88]);
  d.spine('hullDark', [-93, 42, 59, 76], [38, 37, 35, 57], [165, 29, -24, 20]);
  d.spine('hull', [61, 34, 1, 45], [183, 25, -10, 24], [231, 19, -9, 11]);
  d.grille(0, 96, -233, 68, 85, 7);
  d.grille(0, -85, -187, 72, 98, 6, true);
  for (const s of [-1, 1]) {
    d.crown(s * 88, 94, -244, 0.82);
    d.plate('hullDark', s, [[-327, 100, 191, -44, 39], [-252, 106, 244, -48, 43],
      [-72, 59, 233, -48, 46], [59, 39, 194, -41, 43], [330, 55, 143, -29, 31],
      [481, 64, 110, -15, 16]]);
    // The side armour has a sawtooth plan. Deep transverse breaks expose
    // the black inner box girder at the step between each pair of leaves.
    for (const row of [
      [[-349, 113, 191, 17, 58], [-264, 122, 265, 14, 78], [-171, 119, 257, 17, 69]],
      [[-156, 112, 240, 16, 67], [-69, 66, 248, 15, 72], [37, 54, 218, 14, 62]],
      [[51, 42, 197, 12, 62], [177, 39, 186, 12, 62], [248, 46, 172, 11, 53]],
      [[260, 44, 154, 10, 49], [344, 51, 156, 9, 46], [462, 61, 124, 8, 31], [500, 63, 93, 4, 14]],
    ] as Station[][]) {
      d.plate('hull', s, row, 0.044);
      d.plate('hull', s, row.map(([z, a, b, low, top]) =>
        [z, a, b - 4, -top * 0.94, -low]), -0.037);
    }
    d.plate('accent', s, [[-130, 155, 216, 49, 63], [-64, 160, 217, 50, 69], [17, 144, 180, 39, 57]]);
    d.plate('hullDark', s, [[-125, 167, 192, 55, 66], [-80, 171, 200, 61, 72], [8, 149, 169, 49, 62]]);
    d.plate('windows', s, [[-91, 179, 184, 68, 73], [-74, 181, 186, 68, 74], [-8, 159, 164, 60, 66]]);
    d.plate('accent', s, [[78, 150, 191, 51, 60], [112, 153, 186, 49, 60], [183, 148, 161, 45, 57]]);
    d.plate('accent', s, [[-285, 147, 204, -71, -56], [-245, 146, 212, -72, -56],
      [-204, 169, 196, -63, -51]]);
    for (let i = 0; i < 4; i++) {
      d.block('accent', s * 34, 43 - 6 * i, 41 + 27 * i, 8, 23, 15);
      d.block('windows', s * 34, 55 - 6 * i, 41 + 27 * i, 6, 3, 7);
    }
    d.gallery(s, 244, -252, 233, -72, 0, 10);
    d.gallery(s, 194, 59, 143, 330, 0, 12);
    d.gallery(s, 143, 330, 110, 481, 0, 7);
    d.gallery(s, 55, 330, 64, 481, 0, 7);
    d.grille(s * 91, 57, 111, 57, 102, 7);
    d.grille(s * 91, -54, 111, 39, 94, 4, true);
    d.plate('hullDark', s, [[261, 69, 102, 40, 48], [335, 76, 108, 36, 45], [444, 79, 96, 24, 33]]);
    d.plate('windows', s, [[266, 78, 83, 45, 49], [332, 86, 91, 41, 46], [429, 86, 91, 30, 36]]);
    d.plate('hullDark', s, [[-418, 118, 180, -35, 27], [-307, 99, 189, -39, 38]]);
    d.plate('hull', s, [[-412, 116, 184, 7, 36], [-307, 123, 189, 24, 48]]);
    d.drive(s * 148, -4, -455, 25);
    d.drive(s * 66, 1, -500, 39);
  }
  d.drive(0, -20, -496, 19);
  d.bow(-1, 240, 26);
  return d.launch(710);
}

/** Sabre. A tall single cutting edge, clipped chin and two canted tail
 * feathers. The black separation between the drive pods stays open aft. */
function sabre(): BuiltShip {
  const d = new Yard();
  d.spine('hullDark', [-382, 48, -31, 43], [-221, 68, -65, 60], [-54, 68, -57, 58],
    [338, 32, -22, 19], [493, 12, -10, 9]);
  d.spine('hull', [-337, 41, 24, 51], [-224, 56, 37, 79], [-162, 48, 35, 72], [63, 46, 29, 61],
    [346, 25, 5, 28], [497, 11, 4, 12]);
  d.spine('hull', [-291, 42, -68, -25], [-142, 54, -92, -37], [124, 37, -63, -29],
    [393, 24, -22, -4], [496, 12, -12, -5]);
  d.spine('accent', [-188, 21, -96, -65], [-91, 25, -109, -75], [142, 20, -57, -42]);
  d.crown(0, 72, -219, 0.69);
  d.grille(0, 66, -9, 40, 87, 6);
  d.spine('hullDark', [58, 20, 53, 64], [208, 17, 35, 47], [352, 10, 21, 30]);
  d.spine('accent', [63, 14, 61, 67], [136, 12, 53, 58], [254, 6, 40, 44]);
  d.spine('windows', [267, 3, 38, 42], [332, 2, 32, 35]);
  d.grille(0, -97, -124, 28, 67, 6, true);
  for (const s of [-1, 1]) {
    // Each outer fin slants up and outwards from the side of its drive.
    d.plate('hullDark', s, [[-463, 59, 142, -45, 31], [-350, 52, 143, -46, 37],
      [-218, 31, 115, -45, 43], [-42, 22, 78, -30, 28]]);
    d.plate('hull', s, [[-467, 67, 141, 7, 36], [-381, 56, 151, 9, 46],
      [-242, 45, 128, 8, 57], [-68, 57, 98, 9, 46], [83, 40, 63, 7, 28]]);
    d.plate('hull', s, [[-460, 64, 143, -49, -8], [-340, 53, 146, -69, -8],
      [-227, 54, 121, -62, -17], [-72, 41, 81, -49, -14]]);
    d.plate('accent', s, [[-455, 132, 154, -70, -5], [-343, 101, 125, -68, -21],
      [-201, 81, 98, -81, -58]], -0.75);
    d.plate('hull', s, [[-473, 176, 185, 2, 31], [-421, 129, 166, -60, 29],
      [-340, 104, 138, -73, -34], [-249, 89, 100, -64, -46]], -0.77);
    d.plate('hull', s, [[-55, 49, 74, 6, 48], [78, 36, 70, 5, 39],
      [255, 24, 53, 4, 31], [442, 11, 29, 4, 12]]);
    d.plate('accent', s, [[-44, 44, 79, -42, -12], [76, 40, 71, -41, -7],
      [249, 23, 49, -24, -7], [391, 14, 30, -12, -6]]);
    d.plate('hullDark', s, [[-452, 158, 176, -14, 0], [-419, 126, 166, -37, -18],
      [-348, 110, 141, -70, -53]], -0.77);
    d.plate('accent', s, [[-445, 147, 158, -28, -13], [-419, 126, 150, -50, -34],
      [-348, 108, 123, -75, -66]], -0.77);
    d.plate('windows', s, [[-438, 140, 165, -15, -10], [-423, 131, 166, -23, -18]], -0.77);
    d.plate('accent', s, [[-237, 67, 120, 47, 62], [-201, 75, 111, 47, 60],
      [-123, 67, 90, 34, 54]]);
    d.grille(s * 89, -67, -325, 26, 65, 5, true);
    d.gallery(s, 143, -347, 115, -218, 0, 8);
    d.gallery(s, 68, -54, 32, 337, -1, 14);
    d.grille(s * 89, 48, -323, 28, 72, 5);
    d.plate('hullDark', s, [[23, 53, 62, 31, 42], [270, 29, 36, 18, 31]]);
    d.plate('windows', s, [[30, 56, 60, 39, 43], [237, 34, 38, 29, 34]]);
    d.drive(s * 101, -6, -500, 35);
  }
  d.drive(0, 4, -415, 25);
  d.bow(0, 500, 13);
  return d.launch(320);
}

export const EMPIRE_BUILDERS: Record<string, () => BuiltShip> = {
  empire_meridian: meridian,
  empire_palisade: palisade,
  empire_sabre: sabre,
};
