import * as THREE from 'three';
import { M, merge, zCylinder } from '../geometry';
import { loft } from './loft';
import type { BuiltShip } from './types';

// Expedition yard. One station unit is a thousandth of the overall length.
// +Z points forward. Widths/heights on the loft drawings are half extents.
type Station = [z: number, radiusX: number, radiusY: number, x?: number, y?: number];
type Layer = 'hull' | 'hullDark' | 'accent' | 'windows' | 'engine';
const steel = (color: number, metalness: number, roughness: number) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness, vertexColors: true });
const lamp = (color: number, emissiveIntensity: number) =>
  new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity });
const materials = {
  hull: steel(0x646e79, 0.54, 0.47),
  hullDark: steel(0x303740, 0.56, 0.59),
  accent: steel(0xffb700, 0.35, 0.38),
  windows: lamp(0xc4edff, 1.55),
  engine: lamp(0xffd482, 3.2),
};
const sides = [-1, 1] as const;

function yard(metres: number) {
  const parts: Record<Layer, THREE.BufferGeometry[]> = {
    hull: [],
    hullDark: [],
    accent: [],
    windows: [],
    engine: [],
  };
  const engines: THREE.Vector3[] = [],
    scales: number[] = [];

  function section(layer: Layer, ...stations: Station[]) {
    parts[layer].push(
      loft(
        stations.map(([z, w, top, x, y]) => ({ z, w, top, x, y })),
        { section: 'chamfer', chamfer: 0.44 },
      ),
    );
  }
  function block(
    layer: Layer,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
    roll = 0,
  ) {
    parts[layer].push(new THREE.BoxGeometry(w, h, d).rotateY(yaw).rotateZ(roll).translate(x, y, z));
  }

  // The luminous disc sits within the bell. Its rim and the circular lip
  // remain readable to the generic close-up refit, even after merging.
  function drive(x: number, y: number, z: number, r: number) {
    const tube = (layer: Layer, near: number, far: number, depth: number, offset: number, open = true) =>
      parts[layer].push(zCylinder(near * r, far * r, depth * r, 12, open).translate(x, y, z + offset * r));
    tube('hullDark', 1.21, 0.91, 1.92, 0.96);
    tube('hull', 1.02, 1.09, 0.26, 0.13);
    tube('accent', 1.13, 1.07, 0.15, 0.91);
    tube('hullDark', 0.78, 1.07, 0.35, 0.175);
    tube('engine', 0.94, 0.94, 0.06, 0.13, false);
    engines.push(new THREE.Vector3(x, y, z + 0.1 * r));
    scales.push(r / 30);
  }

  // A recessed launch gallery. The walls separate landing lanes and run
  // past the doors into approach rails, with a floodlight over each gate.
  function bays(side: number, edge: number, y: number, z: number, lanes: number, pitch: number, h: number) {
    const x = side * edge,
      d = lanes * pitch;
    block('hullDark', x - side * 9, y, z, 22, h, d);
    block('hull', x + side * 2, y - h * 0.54, z, 39, h * 0.16, d + 5);
    block('hull', x, y + h * 0.54, z, 34, h * 0.16, d + 5);
    block('accent', x + side * 17, y + h * 0.54, z, 3, h * 0.115, d - 4);
    for (let i = 0; i <= lanes; i++) {
      const edgeZ = z - d / 2 + i * pitch;
      block('hull', x + side * 8, y, edgeZ, 24, h, 6);
      if (i === lanes) break;
      const mid = edgeZ + pitch / 2;
      block('windows', x + side * 4, y + 0.32 * h, mid, 5, h * 0.072, pitch * 0.57);
      block('accent', x + side * 20, y - h * 0.45, mid, 4, h * 0.072, pitch * 0.34);
      block('hullDark', x + side * 11, y - h * 0.42, mid, 17, h * 0.1, pitch * 0.25);
    }
  }

  // Circular recessed pod doors down the keel, with deck rails to either side.
  function pods(y: number, z: number, count: number, pitch: number) {
    const span = count * pitch,
      r = pitch * 0.33;
    block('hullDark', 0, y, z, r * 2.65, 18, span);
    for (const s of sides) {
      block('hull', s * r * 1.29, y - 7, z, 9, 13, span);
      block('accent', s * r * 1.29, y - 14, z, 5, 2, span - 18);
    }
    for (let i = 0; i < count; i++) {
      const mid = z + (i - (count - 1) * 0.5) * pitch;
      parts.hull.push(new THREE.CylinderGeometry(r, r, 6, 10).translate(0, y - 10, mid));
      block('hullDark', 0, y - 13, mid, 6, 3, r * 1.7);
      block('windows', -r * 0.62, y - 13, mid, 3, 3, r * 0.58);
    }
  }

  // A stepped signal bridge. The radar mast is deliberately off centre.
  function island(x: number, y: number, z: number, k: number) {
    const deck = (layer: Layer, dx: number, dy: number, dz: number, w: number, h: number, d: number) =>
      block(layer, x + dx * k, y + dy * k, z + dz * k, w * k, h * k, d * k);
    section(
      'hullDark',
      [z - 80 * k, 32 * k, 18 * k, x, y + 12 * k],
      [z - 54 * k, 40 * k, 32 * k, x, y + 22 * k],
      [z + 40 * k, 34 * k, 27 * k, x, y + 21 * k],
      [z + 91 * k, 16 * k, 10 * k, x, y + 3 * k],
    );
    deck('hull', 0, 52, -14, 50, 53, 74);
    deck('hullDark', 0, 73, -5, 105, 16, 64);
    deck('accent', 0, 84, -5, 106, 7, 67);
    deck('hull', 0, 91, -11, 76, 9, 45);
    for (let i = -3; i <= 3; i++) deck('windows', i * 13, 73, 27, 10, 5, 3);
    for (const s of sides) {
      deck('windows', s * 52, 73, -4, 3, 5, 39);
      deck('hullDark', s * 16, 113, -18, 5, 55, 9);
    }
    deck('hullDark', 7, 118, -28, 11, 70, 12);
    deck('hull', 7, 131, -28, 45, 7, 10);
    deck('windows', 7, 154, -28, 5, 4, 5);
  }

  // Emit five ordinary, opaque material batches. Slight panel-to-panel
  // differences in mill finish cost no extra draw calls or samplers.
  function finish(muzzle: THREE.Vector3): BuiltShip {
    const group = new THREE.Group();
    for (const layer of Object.keys(parts) as Layer[]) {
      const geometry = merge(parts[layer]);
      if (materials[layer].vertexColors) {
        const colours = new Float32Array(geometry.attributes.position.count * 3);
        let offset = 0;
        for (const [index, part] of parts[layer].entries()) {
          const end = offset + part.attributes.position.count * 3;
          colours.fill(0.68 + ((index * 31 + 7) % 17) * 0.029, offset, end);
          offset = end;
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
      }
      const mesh = new THREE.Mesh(geometry, materials[layer]);
      mesh.name = layer;
      group.add(mesh);
    }
    const bounds = new THREE.Box3().setFromObject(group);
    const centre = bounds.getCenter(new THREE.Vector3());
    const lengthUnits = metres * M,
      factor = lengthUnits / (bounds.max.z - bounds.min.z);
    for (const part of group.children) {
      const g = (part as THREE.Mesh).geometry;
      g.translate(-centre.x, -centre.y, -centre.z).scale(factor, factor, factor);
      g.computeBoundingBox();
      g.computeBoundingSphere();
    }
    const fit = (v: THREE.Vector3) => v.sub(centre).multiplyScalar(factor);
    return {
      group,
      engineNodes: engines.map(fit),
      glowScales: scales,
      glowColor: 0xffbb58,
      muzzle: fit(muzzle),
      lengthUnits,
    };
  }
  return { section, block, drive, bays, island, pods, finish };
}

// Bastion. The broad armoured bow shelters two recessed embarkation decks.
// A raised centre spine carries the flag bridge over a four-drive stern.
function bastion(): BuiltShip {
  const { section, block, drive, bays, island, pods, finish } = yard(930);
  section(
    'hullDark',
    [-446, 121, 70],
    [-366, 149, 91],
    [-207, 116, 76],
    [-153, 95, 71],
    [205, 95, 71],
    [267, 163, 82],
    [414, 155, 69],
    [496, 62, 47],
  );
  section(
    'hull',
    [-446, 84, 23, 0, 56],
    [-249, 86, 37, 0, 66],
    [-112, 64, 24, 0, 70],
    [195, 64, 24, 0, 70],
    [366, 80, 17, 0, 73],
    [461, 53, 9, 0, 47],
  );
  section('hull', [-378, 63, 24, 0, -69], [228, 61, 29, 0, -65], [392, 103, 18, 0, -60], [472, 71, 14, 0, -46]);
  island(0, 94, -248, 0.86);
  pods(-94, 0, 6, 72);
  block('hullDark', 0, 93, 67, 66, 10, 393);
  block('accent', 0, 99, 60, 12, 3, 411);
  for (const s of sides) {
    // Flared breakwater ends, with a black belt between the two armour courses.
    section(
      'hullDark',
      [193, 44, 47, s * 128],
      [287, 104, 68, s * 161],
      [377, 106, 68, s * 161],
      [456, 45, 53, s * 117],
    );
    for (const face of sides) {
      section(
        'hull',
        [195, 35, 16, s * 116, face * 45],
        [289, 102, 31, s * 171, face * 51],
        [370, 102, 31, s * 171, face * 51],
        [465, 42, 25, s * 115, face * 42],
      );
      section(
        'accent',
        [289, 11, 32, s * 227, face * 51],
        [370, 11, 32, s * 227, face * 51],
        [445, 11, 26, s * 140, face * 45],
      );
    }
    block('accent', s * 265, 0, 329, 10, 40, 73);
    block('windows', s * 271, 0, 331, 3, 5, 53);
    for (let i = 0; i < 4; i++) block('windows', s * (111 + 24 * i), 0, 458 - i * 14, 15, 4, 22);
    // District identifier on each shoulder with forward facing running lights.
    block('hullDark', s * 152, 82, 313, 86, 9, 91);
    for (let i = 0; i < 3; i++) {
      block('accent', s * (131 + i * 21), 88, 313, 11, 5, 57, s * 0.31);
      block('windows', s * 268, 13, 302 + i * 22, 6, 4, 14);
    }
    for (let i = 0; i < 6; i++) {
      const z = 11 + i * 24;
      block('hullDark', s * 47, 94, z, 17, 5, 18);
      block('windows', s * 47, 97, z, 8, 2, 5);
    }
    block('hullDark', s * 113, 78, 391, 37, 10, 49);
    block('accent', s * 113, 84, 391, 8, 5, 41);
    // Deep stern shoulder with stacked machinery covers.
    section(
      'hull',
      [-454, 63, 60, s * 110],
      [-401, 91, 79, s * 121],
      [-264, 83, 79, s * 118],
      [-161, 44, 64, s * 101],
    );
    section('accent', [-399, 13, 80, s * 132], [-264, 13, 80, s * 132], [-185, 9, 67, s * 122]);
    block('hullDark', s * 175, 74, -327, 36, 12, 100);
    for (let i = 0; i < 6; i++) block('hull', s * 175, 82, -369 + i * 16, 29, 7, 7);
    block('hullDark', s * 207, 0, -336, 18, 73, 113);
    block('accent', s * 217, 32, -336, 5, 14, 111);
    for (let i = 0; i < 7; i++) {
      block('hull', s * 217, -3, -381 + i * 15, 12, 47, 8, 0, s * 0.13);
      block('windows', s * 207, 42, -381 + i * 15, 8, 4, 8);
    }
    drive(s * 47, 0, -500, 36);
    drive(s * 131, 0, -491, 31);
    // Inboard transport spine above the gold door lintels.
    section('hull', [-194, 43, 31, s * 102, 33], [214, 43, 31, s * 102, 33]);
    bays(s, 131, -7, 11, 5, 73, 52);
    for (let i = 0; i < 5; i++) {
      const z = -135 + i * 73;
      block('hullDark', s * 103, 65, z, 61, 11, 67);
      block('hull', s * 103, 73, z, 54, 11, 52);
      block('accent', s * 122, 80, z, 9, 4, 49);
      block('windows', s * 146, 42, z, 5, 4, 31);
      block('hull', s * 72, -72, z, 36, 26, 55);
    }
    // Raked glacis around the central aperture.
    section('hull', [300, 35, 39, s * 57, 34], [402, 44, 39, s * 52, 34], [500, 25, 28, s * 39, 14]);
    block('accent', s * 39, 16, 500, 21, 40, 3);
    block('hullDark', s * 39, 16, 502, 8, 25, 2);
  }
  block('hullDark', 0, 0, 480, 36, 32, 45);
  block('windows', 0, 2, 503, 19, 5, 2);
  return finish(new THREE.Vector3(0, 2, 504));
}

// Vanguard. Twin slipways open into a deep slot down the bow. A single
// control island is displaced to port to leave the flight path clear.
function vanguard(): BuiltShip {
  const { section, block, drive, bays, island, pods, finish } = yard(380);
  section('hullDark', [-384, 64, 33], [-323, 166, 52], [-155, 165, 61], [58, 124, 47], [134, 76, 25]);
  section('hull', [-411, 54, 16, 0, -36], [-274, 102, 29, 0, -44], [87, 63, 17, 0, -34], [191, 30, 7, 0, -28]);
  section('hull', [-324, 47, 31, 0, 39], [-88, 65, 27, 0, 39], [74, 38, 16, 0, 35], [141, 24, 9, 0, 18]);
  block('hullDark', 0, 67, -185, 60, 12, 195);
  for (let i = 0; i < 9; i++) block('hull', 0, 75, -268 + i * 20, 46, 6, 11);
  island(-114, 60, -159, 0.74);
  pods(-69, -228, 3, 79);
  for (const s of sides) {
    // The exposed arresting rail runs right through each forward arm.
    section(
      'hullDark',
      [-387, 53, 54, s * 120],
      [-217, 68, 66, s * 118],
      [64, 55, 63, s * 108],
      [219, 52, 54, s * 100],
      [429, 45, 44, s * 89],
      [495, 32, 31, s * 77],
    );
    for (const face of sides) {
      section(
        'hull',
        [44, 58, 23, s * 111, face * 49],
        [239, 53, 23, s * 103, face * 44],
        [414, 45, 19, s * 92, face * 37],
        [498, 28, 17, s * 78, face * 23],
      );
      section(
        'accent',
        [60, 13, 24, s * 97, face * 49],
        [239, 13, 24, s * 90, face * 44],
        [414, 13, 20, s * 79, face * 37],
        [498, 11, 18, s * 73, face * 23],
      );
      block('hullDark', s * 104, face * 57, 251, 102, 22, 12);
      block('hullDark', s * 106, face * 63, 215, 108, 14, 7);
      block('hullDark', s * 133, face * 70, 132, 30, 10, 97);
      for (let i = 0; i < 5; i++) block('hull', s * 133, face * 75, 99 + i * 16, 26, 5, 8);
    }
    section('hull', [49, 10, 8, s * 161, -20], [217, 10, 8, s * 151, -19], [415, 8, 6, s * 134, -14]);
    section('accent', [55, 6, 5, s * 167, -18], [217, 6, 5, s * 157, -17], [408, 5, 4, s * 139, -12]);
    for (let i = 0; i < 10; i++) {
      const z = 74 + i * 35,
        x = 164 - i * 2.7;
      block('windows', s * x, 10, z, 9, 5, 19);
      if (i % 2 === 0) block('hull', s * x, 0, z + 17, 13, 52, 8, 0, s * 0.05);
    }
    section('hullDark', [294, 23, 7, s * 105, 60], [398, 19, 5, s * 100, 56]);
    for (let i = 0; i < 4; i++) block('accent', s * 104, 66 - i, 308 + 20 * i, 28, 5, 8, s * 0.3);
    block('hullDark', s * 75, 0, 496, 55, 43, 9);
    block('windows', s * 75, 0, 501, 33, 4, 2);
    for (let i = 0; i < 6; i++) block('windows', s * 53, 18, 87 + i * 46, 7, 4, 20);
    bays(s, 184, -3, -65, 3, 67, 44);
    // Swept-out stern sponsons, each with a paired drive.
    section('hullDark', [-453, 64, 42, s * 177], [-316, 71, 51, s * 176], [-224, 48, 47, s * 154]);
    section(
      'hull',
      [-462, 58, 36, s * 178, 19],
      [-338, 71, 49, s * 177, 29],
      [-266, 58, 44, s * 170, 26],
      [-178, 44, 27, s * 143, 22],
    );
    section('accent', [-451, 35, 12, s * 174, 49], [-335, 34, 12, s * 171, 68], [-274, 32, 9, s * 166, 63]);
    for (let i = 0; i < 4; i++) block('hullDark', s * 180, 76 - i * 3, -327 + i * 14, 79, 10, 7);
    block('windows', s * 245, 15, -340, 5, 5, 36);
    drive(s * 143, -8, -500, 29);
    drive(s * 208, -8, -485, 21);
    // Shoulder cranes on a diagonal truss over the ship's launch galleries.
    block('hull', s * 169, 37, -62, 31, 23, 237);
    for (let i = 0; i < 3; i++) {
      block('hull', s * 179, 55, -132 + 67 * i, 16, 44, 22, 0, s * 0.48);
      block('accent', s * 171, 75, -132 + 67 * i, 23, 7, 25);
      block('hullDark', s * 204, -6, -132 + 67 * i, 7, 30, 33);
    }
  }
  block('hull', 100, 66, -88, 73, 15, 178);
  for (let i = 0; i < 4; i++) {
    block('hullDark', 105, 76, -148 + i * 40, 56, 14, 35);
    block('accent', 105, 82, -148 + i * 40, 43, 7, 17);
  }
  return finish(new THREE.Vector3(75, 0, 502));
}

// Picket. The slender sensor bow clears a broad, swept pair of outrigger
// drives. Canted vertical stabilisers protect the swollen centre turbine.
function picket(): BuiltShip {
  const { section, block, drive, bays, island, pods, finish } = yard(185);
  section('hullDark', [-442, 86, 70], [-253, 99, 76], [-13, 75, 71], [198, 52, 47], [496, 24, 24]);
  section(
    'hull',
    [-426, 55, 28, 0, 50],
    [-193, 67, 36, 0, 54],
    [12, 59, 23, 0, 62],
    [226, 42, 16, 0, 38],
    [459, 22, 14, 0, 21],
  );
  section('hull', [-361, 64, 31, 0, -52], [-104, 95, 32, 0, -57], [182, 48, 21, 0, -32], [478, 21, 9, 0, -18]);
  section('accent', [-101, 14, 6, 0, 86], [12, 14, 6, 0, 82], [226, 13, 6, 0, 51], [457, 10, 6, 0, 32]);
  island(0, 78, -185, 0.63);
  pods(-88, -177, 4, 79);
  block('hullDark', 0, 74, -351, 63, 17, 130);
  for (let i = 0; i < 7; i++) block('hull', 0, 85, -397 + i * 16, 51, 8, 9);
  drive(0, -3, -500, 54);
  for (const s of sides) {
    // Swept delta leading edge, trailing shoulders and a dark air gap
    // separating the central drive casing from the outer engine booms.
    section(
      'hullDark',
      [-375, 42, 15, s * 209],
      [-273, 99, 32, s * 166],
      [-151, 100, 29, s * 128],
      [45, 48, 21, s * 57],
    );
    section(
      'hull',
      [-316, 39, 19, s * 222, 10],
      [-225, 70, 24, s * 160, 27],
      [-128, 75, 23, s * 116, 36],
      [64, 32, 19, s * 71, 22],
    );
    section('accent', [-296, 19, 24, s * 217, 11], [-157, 18, 25, s * 147, 35], [48, 14, 22, s * 83, 23]);
    section(
      'hullDark',
      [-422, 43, 43, s * 241],
      [-335, 55, 58, s * 240],
      [-221, 32, 45, s * 230],
      [-133, 17, 17, s * 215],
    );
    section(
      'hull',
      [-422, 43, 28, s * 241, 21],
      [-312, 51, 44, s * 240, 23],
      [-220, 29, 23, s * 233, 29],
      [-143, 15, 11, s * 218, 9],
    );
    section('accent', [-421, 14, 21, s * 243, 30], [-310, 16, 46, s * 241, 23], [-217, 12, 22, s * 234, 30]);
    drive(s * 240, -5, -467, 32);
    block('windows', s * 284, -8, -330, 23, 6, 51);
    for (let i = 0; i < 4; i++) block('hullDark', s * 241, 64 - i * 2, -326 + i * 18, 59, 7, 7);
    // A braced keel fin rises out of each aft shoulder.
    section(
      'hull',
      [-430, 8, 21, s * 126, 121],
      [-343, 15, 69, s * 113, 81],
      [-278, 15, 50, s * 110, 65],
      [-177, 8, 17, s * 96, 34],
    );
    block('hullDark', s * 113, 78, -344, 34, 14, 99);
    block('accent', s * 115, 134, -362, 22, 17, 76);
    block('windows', s * 121, 141, -377, 12, 8, 29);
    block('hull', s * 118, 32, -307, 29, 71, 61, 0, -s * 0.35);
    for (let i = 0; i < 4; i++) block('windows', s * 127, 81, -379 + i * 18, 10, 5, 9);
    block('hullDark', s * 124, 56, -172, 59, 12, 71);
    block('accent', s * 124, 63, -172, 48, 5, 61);
    for (let i = 0; i < 4; i++) block('hullDark', s * 124, 66, -191 + i * 12, 35 - i * 4, 3, 5);
    block('hullDark', s * 183, 36, -257, 19, 18, 47);
    for (let i = 0; i < 4; i++) block('windows', s * 53, 14, 178 + i * 17, 5, 4, 7);
    bays(s, 85, 0, 76, 2, 88, 43);
    section('hull', [157, 25, 44, s * 48], [238, 31, 38, s * 53], [343, 25, 31, s * 43], [474, 11, 19, s * 29]);
    section('accent', [221, 33, 42, s * 51], [262, 32, 39, s * 50]);
    for (let i = 0; i < 3; i++) {
      block('hullDark', s * (77 - i * 3), 4, 289 + i * 19, 7, 29, 8, 0, -s * 0.2);
      block('windows', s * (76 - i * 3), -6, 278 + i * 19, 6, 5, 9);
    }
    section('hullDark', [-414, 21, 48, s * 68], [-245, 36, 63, s * 76], [-127, 17, 46, s * 71]);
    block('hull', s * 68, 20, -320, 24, 34, 184);
    section('hullDark', [268, 18, 9, s * 43, 40], [377, 10, 9, s * 38, 31]);
    for (let i = 0; i < 5; i++) block('hull', s * (44 - i * 1.5), 49 - i * 2, 279 + i * 19, 22, 8, 8);
  }
  block('hull', 0, 0, 477, 41, 46, 45);
  block('hullDark', 0, 0, 498, 31, 27, 5);
  block('windows', 0, 0, 501, 18, 6, 3);
  return finish(new THREE.Vector3(0, 0, 502.5));
}

export const SUPER_EARTH_BUILDERS: Record<string, () => BuiltShip> = {
  se_bastion: bastion,
  se_vanguard: vanguard,
  se_picket: picket,
};
