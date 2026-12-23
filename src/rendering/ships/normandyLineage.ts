import * as T from 'three';
import { assemble, newParts, type Parts } from './alliance';
import { loft } from './loft';
import type { BuiltShip } from './types';

/**
 * The named reconnaissance ships. Atlas MEIMG-012/022/053–056 and 065–069
 * show the original's arched deck, open bow, dropped engines and forked
 * forward pod rails. The two successors are original Alliance AU hulls.
 * Coordinates below are thousandths of overall length, stern at -500.
 */
type Station = [z: number, halfBeam: number, crown: number, keel: number, beltY: number, x?: number];
type Drive = [x: number, y: number, z: number, tip: number, radius: number, halfHeight: number];
export interface Lineage {
  version: 2 | 3 | 4;
  name: string;
  length: number;
  hull: Station[];
  drives: [Drive, Drive];
  sweep: number;
}

export const normandyPlans: Readonly<Record<string, Lineage>> = {
  normandy_sr2: {
    name: 'SSV Normandy SR-2',
    version: 2,
    length: 2.16,
    sweep: 0.36,
    hull: [
      [-441, 25, 14, 12, 1],
      [-378, 46, 25, 20, 9],
      [-308, 53, 36, 27, 12],
      [-209, 57, 44, 32, 12],
      [-85, 55, 46, 36, 10],
      [30, 50, 42, 32, 6],
      [140, 44, 37, 26, 1],
      [250, 38, 29, 22, -5],
      [333, 32, 23, 18, -11],
      [382, 26, 16, 14, -15],
      [417, 22, 13, 11, -17],
      [438, 19, 9, 9, -18],
    ],
    drives: [
      [118, -42, -461, 87, 33, 22],
      [209, -76, -500, -105, 30, 22],
    ],
  },
  normandy_sr3: {
    name: 'SSV Normandy SR-3',
    version: 3,
    length: 6.4,
    sweep: 0.23,
    hull: [
      [-445, 22, 12, 17, 6],
      [-382, 41, 31, 25, 7],
      [-307, 61, 47, 37, 12],
      [-246, 70, 53, 46, 16],
      [-122, 66, 51, 47, 13],
      [-65, 61, 50, 50, 11],
      [44, 49, 41, 41, 7],
      [136, 44, 33, 34, 5],
      [274, 31, 22, 23, 1],
      [336, 29, 17, 20, -4],
      [417, 20, 14, 11, -8],
      [466, 13, 8, 8, -12],
    ],
    drives: [
      [104, -24, -500, 211, 30, 28],
      [183, -42, -447, -22, 26, 20],
    ],
  },
  utah_sr4: {
    name: 'SSV Utah SR-4',
    version: 4,
    length: 10.4,
    sweep: 0.29,
    hull: [
      [-465, 42, 34, 29, 4],
      [-405, 61, 52, 44, 6],
      [-312, 75, 57, 60, 8],
      [-240, 78, 64, 64, 9],
      [-161, 76, 63, 65, 9],
      [-77, 69, 60, 60, 8],
      [55, 59, 49, 44, 9],
      [126, 54, 43, 41, 10],
      [200, 48, 34, 31, 11],
      [292, 37, 28, 23, 10],
      [365, 31, 22, 18, 7],
      [411, 25, 17, 15, 5],
    ],
    drives: [
      [122, -33, -472, 164, 40, 40],
      [199, -55, -500, 73, 31, 26],
    ],
  },
};

const ring = 24;
// Each transverse interval spans fifteen degrees. Both the skin and the
// close-range registration markings sample these same triangle vertices.
function section(plan: Lineage, index: number, edge: number, side: number) {
  const [z, width, top, bottom, y] = plan.hull[index];
  const angle = (edge * Math.PI) / 12,
    sn = Math.sin(angle);
  const profile = (x: number) =>
    Math.sign(x) * Math.pow(Math.abs(x) < 1e-9 ? 0 : Math.abs(x), plan.version === 4 ? 0.67 : 0.88);
  return new T.Vector3(side * width * profile(Math.cos(angle)), y + (sn < 0 ? bottom : top) * profile(sn), z);
}

export function lineageSurface(plan: Lineage, z: number, edge: number, side: number, offset: number): T.Vector3 {
  let i = 0;
  while (i < plan.hull.length - 2 && z > plan.hull[i + 1][0]) i++;
  const j = Math.floor(edge);
  const u = (z - plan.hull[i][0]) / (plan.hull[i + 1][0] - plan.hull[i][0]),
    v = edge - j;
  const a = section(plan, i, j, side),
    b = section(plan, i, j + 1, side);
  const c = section(plan, i + 1, j, side),
    d = section(plan, i + 1, j + 1, side);
  const position = a.clone().lerp(c, u).addScaledVector(b.clone().sub(a), v);
  if (u + v > 1) position.addScaledVector(d.add(a).sub(b).sub(c), u + v - 1);
  const t = (edge * Math.PI) / 12;
  return position.add(new T.Vector3(side * Math.cos(t) * offset, Math.sin(t) * offset, 0));
}

function body(plan: Lineage, p: Parts) {
  const pos: number[] = [],
    faces: number[] = [];
  const paint: ('hull' | 'accent' | 'hullDark')[] = [];
  for (let i = 0; i < plan.hull.length; i++) for (let j = 0; j < ring; j++) pos.push(...section(plan, i, j, 1).toArray());
  for (let i = 0; i < plan.hull.length - 1; i++)
    for (let j = 0; j < ring; j++) {
      const a = i * ring + j,
        b = i * ring + ((j + 1) % ring);
      faces.push(a, b, a + ring, b, b + ring, a + ring);
      const band = Math.round((Math.asin(Math.sin(((j + 0.5) * Math.PI) / 12)) * 12) / Math.PI - 0.5);
      const z = plan.hull[i][0],
        v = plan.version;
      const stripe =
        v === 2
          ? band === 5 || (band === 4 && z < 140 && z > -380)
          : v === 3
            ? band === 3 || (band === 4 && z < 44 && z > -382)
            : band === 4 || band === -4;
      const belt = band < 1 && band >= (v === 4 ? -3 : -2);
      const colour = belt || (z < -308 && band < 4) || (band < -4 && v !== 2) ? 'hullDark' : stripe ? 'accent' : 'hull';
      paint.push(colour, colour);
    }
  const hull = new T.BufferGeometry();
  hull.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  hull.setIndex(faces);
  hull.computeVertexNormals();
  for (const colour of ['hull', 'hullDark', 'accent'] as const) {
    const skin = hull.clone();
    skin.setIndex(faces.filter((_, i) => paint[Math.floor(i / 3)] === colour));
    p[colour].push(skin);
  }
  // Independent cap normals keep the tail and cockpit faces sharp.
  for (const fore of [false, true]) {
    const fan: number[] = [];
    const i = fore ? plan.hull.length - 1 : 0;
    for (let j = 0; j < ring; j++) {
      fan.push(0, plan.hull[i][4], plan.hull[i][0]);
      for (const n of fore ? [j, j + 1] : [j + 1, j]) fan.push(...section(plan, i, n, 1).toArray());
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(fan, 3));
    g.computeVertexNormals();
    p.hullDark.push(g);
  }
}

export function shell(rows: Station[], side = 1, bevel = 0.42) {
  return loft(
    rows.map(([z, w, top, bottom, y, x = 0]) => ({ z, w, top, bottom, y, x: side * x })),
    { section: 'chamfer', chamfer: bevel },
  );
}

/** Wing planforms are cut on an inclined plane through both drive axes. */
export function plane(plan: Lineage, side: number, path: number[][], lift: number, depth: number) {
  const shape = new T.Shape(path.map(([x, z]) => new T.Vector2(side * x, z)));
  const g = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
  g.rotateX(Math.PI / 2);
  const p = g.getAttribute('position'),
    [x0, y0] = plan.drives[0];
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + lift + y0 - (Math.abs(p.getX(i)) - x0) * plan.sweep);
  g.computeVertexNormals();
  return g;
}

/** Canted alloy tail made from a swept YZ section. The two flanks retain
 * the same winding. The base of each fin penetrates its mounting shoulder. */
export function fin(side: number, yz: number[][], half: number, x0: number, cant: number) {
  const path = new T.Shape(yz.map(([y, z]) => new T.Vector2(-z, y)));
  const g = new T.ExtrudeGeometry(path, { depth: 2 * half, bevelEnabled: false, steps: 1 });
  g.translate(0, 0, -half).rotateY(Math.PI / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + side * (x0 + p.getY(i) * cant));
  g.computeVertexNormals();
  return g;
}

function tail(plan: Lineage, p: Parts, s: number) {
  if (plan.version === 2) {
    // Twin high fins and short transverse stabilisers at the stern.
    p.hullDark.push(
      shell(
        [
          [-435, 4, 5, 3, 10, 22],
          [-381, 8, 11, 8, 22, 29],
          [-327, 4, 7, 5, 29, 31],
        ],
        s,
      ),
    );
    p.hull.push(
      fin(
        s,
        [
          [21, -399],
          [51, -415],
          [106, -466],
          [108, -460],
          [106, -438],
          [61, -380],
          [35, -339],
          [18, -346],
        ],
        4,
        24,
        0.183,
      ),
    );
    p.accent.push(
      fin(
        s,
        [
          [88, -449],
          [96, -456],
          [96, -425],
          [88, -415],
        ],
        4.4,
        24,
        0.183,
      ),
    );
    p.hull.push(
      shell(
        [
          [-426, 12, 1, 2, 8, 51],
          [-411, 26, 3, 4, 10, 47],
          [-375, 4, 2, 3, 13, 30],
        ],
        s,
      ),
    );
  } else if (plan.version === 3) {
    // A single pair of wide raked stabilisers, backed by swept lower fins.
    p.hull.push(
      fin(
        s,
        [
          [18, -346],
          [26, -380],
          [89, -482],
          [92, -462],
          [64, -366],
          [32, -283],
        ],
        5,
        31,
        0.55,
      ),
    );
    p.accent.push(
      fin(
        s,
        [
          [69, -447],
          [78, -460],
          [80, -425],
          [70, -392],
        ],
        5.2,
        31,
        0.55,
      ),
    );
    p.hullDark.push(
      fin(
        s,
        [
          [-6, -339],
          [-20, -305],
          [-67, -411],
          [-67, -438],
          [-20, -375],
        ],
        4.5,
        33,
        -0.27,
      ),
    );
  } else {
    // Dreadnought cooling vanes set into a heavy split stern.
    p.hull.push(
      fin(
        s,
        [
          [40, -354],
          [51, -408],
          [104, -457],
          [104, -434],
          [84, -371],
          [52, -279],
        ],
        6,
        27,
        0.273,
      ),
    );
    p.hullDark.push(
      fin(
        s,
        [
          [42, -314],
          [51, -339],
          [89, -372],
          [89, -355],
          [55, -256],
        ],
        5,
        29,
        0.273,
      ),
    );
    p.accent.push(
      fin(
        s,
        [
          [85, -436],
          [94, -447],
          [94, -404],
          [85, -377],
        ],
        6.4,
        27,
        0.273,
      ),
    );
    p.hullDark.push(
      fin(
        s,
        [
          [-22, -349],
          [-43, -310],
          [-90, -408],
          [-92, -461],
          [-33, -421],
        ],
        7,
        30,
        -0.335,
      ),
    );
  }
}

function scout(plan: Lineage, p: Parts, s: number) {
  // The pair of white sensor blades leave a clear sightline ahead of the bridge.
  p.hull.push(
    shell(
      [
        [371, 4, 7, 6, -15, 19],
        [413, 6, 7, 12, -16, 25],
        [448, 6, 6, 10, -21, 26],
        [484, 4, 3, 6, -26, 27],
        [500, 1, 1, 1, -27, 27],
      ],
      s,
    ),
  );
  p.hullDark.push(
    shell(
      [
        [397, 5, 4, 4, -15, 19],
        [425, 5, 4, 5, -16, 23],
        [454, 3, 2, 2, -22, 26],
      ],
      s,
    ),
  );
  p.hullDark.push(
    fin(
      s,
      [
        [-19, 383],
        [-32, 419],
        [-42, 445],
        [-42, 413],
        [-30, 383],
      ],
      3.5,
      16,
      -0.04,
    ),
  );
  p.hull.push(
    fin(
      s,
      [
        [-18, 388],
        [-35, 414],
        [-43, 443],
        [-43, 404],
        [-27, 381],
      ],
      2.5,
      19,
      -0.04,
    ),
  );
  p.hull.push(
    plane(
      plan,
      s,
      [
        [37, 45],
        [56, 44],
        [121, -54],
        [145, -133],
        [138, -296],
        [107, -309],
        [38, -247],
      ],
      15,
      13,
    ),
  );
  p.accent.push(
    plane(
      plan,
      s,
      [
        [40, 33],
        [53, 29],
        [122, -66],
        [134, -113],
        [128, -258],
        [115, -267],
        [116, -92],
      ],
      16,
      5,
    ),
  );
  p.hullDark.push(
    plane(
      plan,
      s,
      [
        [40, 97],
        [66, 97],
        [74, 88],
        [111, -35],
        [106, -69],
        [41, 37],
      ],
      0,
      15,
    ),
  );
  p.hullDark.push(
    plane(
      plan,
      s,
      [
        [123, -88],
        [181, -100],
        [199, -138],
        [199, -244],
        [144, -211],
      ],
      6,
      14,
    ),
  );
  p.accent.push(
    plane(
      plan,
      s,
      [
        [145, -137],
        [205, -199],
        [205, -215],
        [145, -155],
      ],
      7,
      4,
    ),
  );
  // A bulged instrument fairing under each shoulder, behind the hull lettering.
  p.hullDark.push(
    shell(
      [
        [-372, 3, 3, 4, 4, 44],
        [-293, 10, 9, 12, 1, 49],
        [-189, 9, 7, 9, 1, 51],
        [-49, 4, 5, 8, 0, 54],
        [96, 3, 4, 7, -2, 45],
      ],
      s,
    ),
  );
}

function pathfinder(plan: Lineage, p: Parts, s: number) {
  // The dorsal heat reservoirs are separate vessels on a common shoe. Their
  // shadows define a split down the spine, with open air aft of the mounts.
  p.hullDark.push(
    shell(
      [
        [-372, 6, 4, 8, 47, 23],
        [-245, 26, 13, 19, 62, 30],
        [-125, 21, 13, 18, 63, 27],
        [90, 12, 8, 12, 41, 23],
        [195, 5, 5, 6, 30, 16],
      ],
      s,
    ),
  );
  p.hull.push(
    shell(
      [
        [-405, 7, 4, 8, 52, 20],
        [-299, 21, 9, 12, 70, 29],
        [-210, 24, 14, 14, 74, 32],
        [-76, 19, 10, 16, 68, 27],
        [57, 13, 6, 12, 50, 20],
        [209, 4, 2, 5, 29, 14],
      ],
      s,
    ),
  );
  p.accent.push(
    shell(
      [
        [-399, 3, 2, 4, 55, 23],
        [-299, 6, 5, 7, 77, 33],
        [-210, 7, 8, 6, 81, 38],
        [-76, 5, 6, 6, 73, 31],
        [57, 4, 4, 7, 52, 22],
        [165, 1, 1, 3, 36, 17],
      ],
      s,
    ),
  );
  p.hull.push(
    shell(
      [
        [304, 6, 10, 6, -2, 19],
        [378, 12, 10, 12, -6, 22],
        [433, 8, 9, 10, -9, 20],
        [500, 1, 1, 1, -12, 10],
      ],
      s,
    ),
  );
  // Canards lock into the hull at their blunt trailing edges.
  p.hullDark.push(
    plane(
      plan,
      s,
      [
        [23, 305],
        [32, 295],
        [65, 153],
        [42, 164],
        [25, 209],
      ],
      2,
      10,
    ),
  );
  p.hull.push(
    plane(
      plan,
      s,
      [
        [25, 292],
        [34, 276],
        [63, 157],
        [46, 163],
        [22, 229],
      ],
      4,
      8,
    ),
  );
  p.accent.push(
    plane(
      plan,
      s,
      [
        [37, 122],
        [49, 122],
        [116, -29],
        [123, -70],
        [115, -76],
        [67, 35],
      ],
      15,
      5,
    ),
  );
  p.hullDark.push(
    plane(
      plan,
      s,
      [
        [61, -170],
        [119, -231],
        [127, -352],
        [94, -344],
        [54, -222],
      ],
      7,
      12,
    ),
  );
  p.accent.push(
    plane(
      plan,
      s,
      [
        [126, -46],
        [168, -166],
        [184, -243],
        [156, -201],
        [123, -99],
      ],
      7,
      5,
    ),
  );
  // Winglet tips, swept outboard from the outside engine shoulder.
  p.hull.push(
    fin(
      s,
      [
        [-49, -348],
        [-13, -331],
        [11, -372],
        [15, -428],
        [-52, -392],
      ],
      4,
      203,
      0.6,
    ),
  );
  p.hullDark.push(
    shell(
      [
        [-401, 7, 5, 8, -22, 30],
        [-290, 19, 12, 13, -36, 34],
        [-127, 19, 14, 16, -37, 36],
        [83, 13, 9, 11, -25, 29],
        [239, 4, 3, 4, -16, 12],
      ],
      s,
    ),
  );
}

function dreadnought(plan: Lineage, p: Parts, s: number) {
  // Four deep drive banks and a stepped outrigged flying deck. With the
  // ship seen from above, unplated lanes lead out of the main deck batteries.
  p.hullDark.push(
    plane(
      plan,
      s,
      [
        [40, 254],
        [53, 228],
        [119, 46],
        [164, -130],
        [139, -414],
        [65, -419],
        [38, -312],
      ],
      12,
      32,
    ),
  );
  p.hull.push(
    plane(
      plan,
      s,
      [
        [40, 227],
        [58, 176],
        [123, 36],
        [134, -11],
        [126, -320],
        [64, -377],
        [43, -317],
      ],
      21,
      17,
    ),
  );
  p.accent.push(
    plane(
      plan,
      s,
      [
        [59, 148],
        [103, 54],
        [117, 5],
        [114, -266],
        [105, -312],
        [90, -298],
        [101, -11],
        [58, 113],
      ],
      22,
      5,
    ),
  );
  p.hull.push(
    plane(
      plan,
      s,
      [
        [132, 42],
        [166, -10],
        [212, -176],
        [211, -268],
        [144, -226],
      ],
      8,
      16,
    ),
  );
  // Split upper superstructure around the communications deck.
  p.hullDark.push(
    shell(
      [
        [-453, 10, 6, 10, 28, 31],
        [-354, 26, 16, 25, 57, 36],
        [-206, 27, 19, 22, 63, 34],
        [-46, 22, 13, 22, 62, 30],
        [122, 5, 6, 9, 48, 16],
      ],
      s,
    ),
  );
  p.hull.push(
    shell(
      [
        [-376, 7, 6, 12, 60, 37],
        [-294, 19, 13, 17, 73, 41],
        [-172, 19, 12, 19, 73, 39],
        [-73, 16, 8, 15, 67, 32],
        [45, 5, 2, 6, 55, 21],
      ],
      s,
    ),
  );
  p.accent.push(
    shell(
      [
        [-325, 5, 3, 4, 80, 43],
        [-293, 5, 4, 6, 84, 42],
        [-171, 5, 3, 5, 83, 40],
        [-36, 2, 1, 3, 67, 33],
      ],
      s,
    ),
  );
  p.hullDark.push(
    shell(
      [
        [-366, 14, 7, 14, 6, 63],
        [-150, 13, 12, 16, 13, 76],
        [204, 7, 5, 10, 9, 44],
        [377, 3, 3, 5, 6, 30],
      ],
      s,
    ),
  );
  p.hull.push(
    shell(
      [
        [-115, 5, 7, 8, 12, 72],
        [67, 10, 9, 14, 10, 62],
        [299, 7, 7, 11, 6, 41],
        [417, 8, 7, 10, 3, 29],
        [482, 5, 5, 6, 2, 22],
        [500, 2, 2, 3, 2, 18],
      ],
      s,
    ),
  );
  // Lower keel splays away from the central spindle then closes below
  // the armoured prow. Each rib ties it into the upper shell.
  p.hullDark.push(
    shell(
      [
        [-418, 13, 15, 20, -29, 24],
        [-232, 23, 21, 23, -54, 31],
        [90, 18, 11, 15, -65, 29],
        [273, 12, 9, 12, -52, 24],
        [420, 7, 8, 7, -27, 18],
      ],
      s,
    ),
  );
  p.hull.push(
    shell(
      [
        [-334, 8, 7, 6, -58, 34],
        [-224, 17, 10, 17, -68, 35],
        [106, 15, 8, 12, -73, 31],
        [275, 12, 9, 11, -58, 26],
        [416, 9, 7, 10, -32, 20],
        [456, 6, 6, 7, -23, 17],
      ],
      s,
    ),
  );
  for (let j = 0; j < 4; j++) {
    const z = 20 + j * 88,
      y = -30 + j * 2;
    p.hullDark.push(
      shell(
        [
          [z, 6, 14, 30, y, 25],
          [z + 16, 7, 21, 30, y, 25],
          [z + 48, 6, 19, 4, y + 4, 25],
        ],
        s,
      ),
    );
  }
  p.accent.push(
    shell(
      [
        [336, 7, 8, 7, -14, 26],
        [366, 7, 18, 18, -16, 27],
        [402, 8, 9, 15, -17, 22],
      ],
      s,
    ),
  );
  p.hull.push(
    shell(
      [
        [339, 5, 8, 4, -12, 25],
        [373, 7, 14, 19, -15, 28],
        [396, 6, 10, 16, -16, 24],
      ],
      s,
    ),
  );
}

function driveShell(plan: Lineage, p: Parts, side: number, data: Drive, outer: boolean) {
  const [x, y, z, end, w, h] = data;
  const v = plan.version;
  const cowl = (target: T.BufferGeometry[], stations: number[][], offset = 0) =>
    target.push(
      shell(
        stations.map(([a, b, c, d]) => [z + a, w * b, h * c, h * c, y + d * h, x + offset * w]),
        side,
      ),
    );
  // Long dark thermal throats held between armoured flanges.
  const cap = v === 2 ? 102 : v === 3 ? 143 : 182;
  cowl(p.hullDark, [
    [12, 1, 0.88, 0],
    [27, 1.05, 1, 0],
    [cap * 0.72, 1.05, 1, 0],
    [cap, 1, 0.84, 0],
  ]);
  for (const edge of [-1, 1]) {
    cowl(
      p.hullDark,
      [
        [0, 0.12, 0.72, 0],
        [28, 0.22, 0.93, 0],
        [cap * 0.67, 0.16, 0.9, 0],
        [cap * 1.18, 0.1, 0.52, 0],
      ],
      edge * 0.95,
    );
    cowl(
      v === 2 ? p.hullDark : p.hull,
      [
        [31, 0.11, 0.5, 0.45],
        [56, 0.21, 0.53, 0.55],
        [cap, 0.18, 0.39, 0.57],
        [cap * 1.7, 0.13, 0.16, 0.5],
      ],
      edge * 0.79,
    );
    if (v !== 2)
      cowl(
        p.accent,
        [
          [51, 0.08, 0.14, 0.92],
          [74, 0.09, 0.17, 0.92],
          [cap, 0.07, 0.13, 0.88],
          [cap * 1.37, 0.04, 0.05, 0.67],
        ],
        edge * 0.79,
      );
  }
  if (v === 2) {
    cowl(p.hullDark, [
      [20, 0.74, 0.08, 0.8],
      [42, 0.67, 0.13, 1],
      [95, 0.66, 0.13, 1],
      [151, 0.5, 0.09, 0.73],
    ]);
    cowl(p.hullDark, [
      [136, 0.91, 0.2, 0.69],
      [185, 0.8, 0.25, 0.74],
      [236, 0.72, 0.13, 0.65],
    ]);
  } else if (v === 3) {
    // The flying nacelles continue past the leading edge of the wing.
    p.hull.push(
      shell(
        [
          [z + 171, w * 0.72, 7, 6, y + 0.58 * h, x],
          [end - 187, w * 0.79, 10, 12, y + 0.71 * h, x],
          [end - 63, w * 0.49, 6, 10, y + 0.61 * h, x],
          [end + 22, 2, 2, 2, y, x],
        ],
        side,
      ),
    );
    p.accent.push(
      shell(
        [
          [z + 225, 4, 4, 5, y + 0.73 * h, x],
          [end - 186, 5, 5, 5, y + 0.95 * h, x],
          [end - 68, 3, 3, 3, y + 0.77 * h, x],
        ],
        side,
      ),
    );
  } else {
    // Utah has a stepped armoured trunk around each split chamber.
    cowl(p.hull, [
      [cap + 26, 0.83, 0.35, 0.72],
      [cap + 55, 0.82, 0.39, 0.76],
      [cap + 136, 0.73, 0.36, 0.77],
      [cap + 215, 0.55, 0.2, 0.6],
    ]);
    cowl(p.hullDark, [
      [cap, 0.97, 0.31, -0.59],
      [cap + 62, 0.89, 0.45, -0.72],
      [cap + 142, 0.75, 0.42, -0.68],
      [cap + 255, 0.56, 0.22, -0.5],
    ]);
    cowl(p.hull, [
      [cap + 21, 0.75, 0.28, -0.83],
      [cap + 74, 0.84, 0.3, -0.9],
      [cap + 142, 0.68, 0.24, -0.85],
      [cap + 202, 0.63, 0.17, -0.71],
    ]);
    const nose = end + (outer ? 32 : 56);
    p.hull.push(
      shell(
        [
          [z + cap + 145, w * 0.67, 8, 6, y + 0.66 * h, x],
          [end - 77, w * 0.68, 11, 11, y + 0.68 * h, x],
          [end - 28, w * 0.54, 9, 8, y + 0.52 * h, x],
          [nose, w * 0.16, 3, 4, y + 0.21 * h, x],
        ],
        side,
      ),
    );
  }
}

function build(plan: Lineage): BuiltShip {
  const p = newParts(),
    nodes: T.Vector3[] = [];
  body(plan, p);
  const length = plan.length,
    v = plan.version;
  for (const side of [-1, 1]) {
    tail(plan, p, side);
    if (v === 2) scout(plan, p, side);
    else if (v === 3) pathfinder(plan, p, side);
    else dreadnought(plan, p, side);
    const wing =
      v === 2
        ? [
            [29, 72],
            [109, -45],
            [149, -98],
            [149, -341],
            [111, -331],
            [43, -268],
          ]
        : v === 3
          ? [
              [31, 140],
              [118, -17],
              [137, -97],
              [128, -259],
              [94, -291],
              [45, -179],
            ]
          : [
              [43, 133],
              [121, 74],
              [154, -37],
              [154, -381],
              [51, -321],
            ];
    p.hull.push(plane(plan, side, wing, 13, v === 4 ? 24 : 18));
    const outer =
      v === 2
        ? [
            [123, -98],
            [201, -185],
            [206, -346],
            [126, -321],
          ]
        : v === 3
          ? [
              [119, 4],
              [173, -135],
              [200, -290],
              [186, -313],
              [116, -195],
            ]
          : [
              [140, -26],
              [209, -146],
              [217, -368],
              [140, -301],
            ];
    p.hull.push(plane(plan, side, outer, 5, 16));
    for (const [i, drive] of plan.drives.entries()) {
      const [x, y, z, end, w, h] = drive;
      driveShell(plan, p, side, drive, i === 1);
      p.hullDark.push(
        shell(
          [
            [z + 5, w * 0.87, h * 0.76, h * 0.76, y, x],
            [z + 38, w, h, h, y, x],
            [z + 91, w, h, h, y, x],
            [end - 109, w * 0.72, h * 0.67, h * 0.71, y, x],
            [end - 62, w * 0.54, h * 0.52, h * 0.52, y, x],
          ],
          side,
        ),
      );
      p.engine.push(
        shell(
          [
            [z, w * 0.66, h * 0.49, h * 0.49, y, x],
            [z + 8, w * 0.8, h * 0.55, h * 0.55, y, x],
          ],
          side,
        ),
      );
      nodes.push(new T.Vector3(side * x, y, z));
      for (const edge of [-1, 1]) {
        const rail = x + edge * w * 0.45;
        p.hullDark.push(
          shell(
            [
              [end - 80, w * 0.16, h * 0.47, h * 0.47, y, rail],
              [end - 23, w * 0.11, h * 0.28, h * 0.28, y, rail],
              [end, w * 0.09, h * 0.12, h * 0.12, y, rail],
            ],
            side,
          ),
        );
      }
      p.hullDark.push(
        shell(
          [
            [end - 10, w * 0.55, h * 0.19, h * 0.19, y, x],
            [end, w * 0.54, h * 0.14, h * 0.14, y, x],
          ],
          side,
        ),
      );
    }
    for (let i = 0; i < 12; i++) {
      const pt = lineageSurface(plan, -254 + i * 24, -0.45, side, 0.2);
      p.windows.push(new T.BoxGeometry(1.4, 2.1, 10).translate(pt.x, pt.y, pt.z));
    }
  }
  if (v === 4) {
    p.hullDark.push(
      shell([
        [-323, 13, 18, 12, 68],
        [-229, 15, 21, 21, 71],
        [-97, 10, 16, 16, 67],
        [130, 5, 6, 5, 47],
      ]),
    );
    p.hull.push(
      shell([
        [-317, 13, 6, 6, 81],
        [-259, 15, 9, 9, 91],
        [-214, 14, 7, 15, 89],
        [-131, 8, 3, 7, 80],
      ]),
    );
    p.hullDark.push(
      shell([
        [380, 16, 11, 17, 4],
        [420, 14, 11, 12, 4],
        [465, 8, 7, 8, 1],
      ]),
    );
    p.accent.push(
      shell([
        [441, 13, 9, 9, 2],
        [455, 13, 8, 8, 1],
      ]),
    );
  }
  const scale = length / 1000;
  for (const parts of Object.values(p) as T.BufferGeometry[][]) for (const g of parts) g.scale(scale, scale, scale);
  const muzzle = new T.Vector3(0, v === 2 ? -18 : v === 3 ? -12 : 1, v === 4 ? 465 : plan.hull.at(-1)![0]).multiplyScalar(
    scale,
  );
  const result = assemble(
    p,
    'alliance',
    nodes.map((n) => n.multiplyScalar(scale)),
    length,
    muzzle,
  );
  result.group.name = plan.name;
  result.glowScales = [0.68, 0.55, 0.68, 0.55];
  return result;
}

export const buildNormandyHero = () => build(normandyPlans.normandy_sr2);
export const buildNormandySR3 = () => build(normandyPlans.normandy_sr3);
export const buildUtahSR4 = () => build(normandyPlans.utah_sr4);
