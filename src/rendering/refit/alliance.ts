import * as THREE from 'three';
import { SHIP_CLASSES } from '@/data/ships';
import type { BuiltShip } from '../ships/types';
import { apexPlan, type CapitalPlan } from '../ships/apexCapitals';
import type { RefitKit } from './kit';

/**
 * Alliance yard, line series. Coordinates are thousandths of the individual
 * hull's length, measured on the existing slabs in ships/humanLine.ts.
 * +Z is forward. Attach details in the local frame of the plate they sit on,
 * including the different deck angles of the cruiser and capital keels.
 */
type Point = readonly [number, number, number];
type Surface = (across: number, z: number, relief: number) => Point;
type Section = readonly (readonly [number, number])[];
const soot = 0x0b1422,
  seam = 0x1b293a,
  steel = 0x45576d,
  alloy = 0x788a9b;
const frost = 0xa3b2c2,
  snow = 0xd6e0e5,
  blue = 0x2155a0,
  navy = 0x133469;
const water = 0x194862,
  ice = 0x68d4f6,
  white = 0xb8e6fb,
  gold = 0xffb762;

function sample(rows: Section, z: number): number {
  let i = 0;
  while (i < rows.length - 2 && z > rows[i + 1][0]) i++;
  const [z0, a] = rows[i],
    [z1, b] = rows[i + 1];
  return a + ((b - a) * (z - z0)) / (z1 - z0);
}

const deck =
  (profile: Section): Surface =>
  (x, z, h) => [x, sample(profile, z) + h, z];
const flank =
  (side: number, profile: Section): Surface =>
  (y, z, h) => [side * (sample(profile, z) + h), y, z];
const flat =
  (y: number): Surface =>
  (x, z, h) => [x, y + h, z];

// Keep the local drawings as plates and small faces, then hand a single
// non-indexed buffer per pigment to the parent kit. No mesh per porthole.
class Relief {
  private groups = new Map<number, number[]>();

  private sheet(s: Surface, colour: number, outline: Point[], lit = false) {
    const key = colour + (lit ? 0x1000000 : 0);
    let out = this.groups.get(key);
    if (!out) this.groups.set(key, (out = []));
    const p = outline.map(([x, z, h]) => s(x, z, h));
    const [a, b, c] = p;
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    // Positive relief is outward on both mirrored sides, above and below.
    const [u, v, h] = outline[0],
      test = s(u, v, h + 1);
    const flip = nx * (test[0] - a[0]) + ny * (test[1] - a[1]) < 0;
    for (let i = 1; i < p.length - 1; i++) {
      const q = p[i],
        r = p[i + 1];
      if (flip) out.push(...a, ...r, ...q);
      else out.push(...a, ...q, ...r);
    }
  }

  // A flat decal, vitreous strip or inset liner. Skew moves the far edge
  // along the ship; its four corners still lie on the chosen face.
  strip(s: Surface, c: number, a: number, b: number, from: number, to: number, h: number, skew = 0, lit = false) {
    this.sheet(
      s,
      c,
      [
        [a, from, h],
        [b, from + skew, h],
        [b, to + skew, h],
        [a, to, h],
      ],
      lit,
    );
  }

  panel(s: Surface, c: number, a: number, b: number, from: number, to: number, h: number, base = -0.15) {
    const edge = Math.min((b - a) * 0.2, (to - from) * 0.18);
    const bevel = Math.min((h - base) * 0.68, edge * 0.78);
    const ring = (i: number, y: number): Point[] => [
      [a + i, from + edge, y],
      [a + edge, from + i, y],
      [b - edge, from + i, y],
      [b - i, from + edge, y],
      [b - i, to - edge, y],
      [b - edge, to - i, y],
      [a + edge, to - i, y],
      [a + i, to - edge, y],
    ];
    const low = ring(0, base),
      top = ring(bevel, h);
    this.sheet(s, c, top);
    for (let j = 0; j < 8; j++) {
      const n = (j + 1) % 8;
      this.sheet(s, c, [low[j], low[n], top[n], top[j]]);
    }
  }

  // Graphite surrounds stand just proud of the original lit ports. An
  // interrupted inner line and short panes keep the outer runs legible.
  gallery(s: Surface, y: number, start: number, end: number, h = 2.6, height = 7.6, pitch = 7) {
    const b = height / 2,
      margin = Math.min(3, (end - start) * 0.08);
    this.panel(s, steel, y - b - 0.8, y + b + 0.8, start - 1, end + 1, h - 0.38);
    this.panel(s, soot, y - b, y + b, start, end, h, h - 0.46);
    this.strip(s, water, y - b * 0.67, y + b * 0.42, start + margin, end - margin, h + 0.12);
    this.strip(s, seam, y - b * 0.53, y + b * 0.26, start + margin, end - margin, h + 0.23);
    const count = Math.floor((end - start - margin * 2) / pitch);
    const step = (end - start - margin * 2) / count;
    for (let i = 0; i < count; i++) {
      const z = start + margin + i * step;
      this.strip(s, soot, y - b * 0.72, y + b * 0.63, z, z + 0.72, h + 0.36);
      if (i % 11 === 5 || i % 17 === 8) continue;
      const colour = i % 13 === 3 ? gold : i % 5 === 0 ? white : ice;
      this.strip(s, colour, y - b * 0.34, y + b * 0.18, z + step * 0.22, z + step * 0.77, h + 0.52, 0, true);
    }
  }

  exchanger(s: Surface, x: number, width: number, start: number, end: number, h: number, n: number) {
    const a = x - width / 2,
      b = x + width / 2;
    this.panel(s, steel, a - 1, b + 1, start - 1, end + 1, h);
    this.strip(s, soot, a, b, start, end, h + 0.18);
    const span = (end - start - 4) / n;
    for (let j = 0; j < n; j++) {
      const z = start + 2 + span * j;
      this.strip(s, alloy, a + 0.8, b - 0.8, z, z + span * 0.56, h + 0.36);
      this.strip(s, frost, a + 1, b - 1, z, z + span * 0.13, h + 0.53);
      this.strip(s, steel, a + 1, b - 1, z + span * 0.31, z + span * 0.58, h + 0.54);
    }
  }

  // A deeply framed bay, shutters, tracer strips and pairs of amber beacons.
  bay(s: Surface, y: number, start: number, end: number, height: number, h: number) {
    const a = y - height / 2,
      b = y + height / 2;
    this.panel(s, alloy, a - 1, b + 1, start - 2, end + 2, h - 0.82);
    this.panel(s, seam, a, b, start, end, h, h - 1);
    this.strip(s, soot, a + 1, b - 1, start + 2, end - 2, h + 0.18);
    const step = (end - start - 14) / 8;
    for (let i = 0; i < 8; i++) {
      const z = start + 7 + i * step;
      this.strip(s, i === 3 || i === 4 ? water : seam, a + 2, b - 2, z + 0.6, z + step - 0.6, h + 0.35);
    }
    for (const u of [a + 2, b - 3]) {
      this.strip(s, ice, u, u + 0.9, start + 9, end - 9, h + 0.51, 0, true);
      for (const z of [start + 4, end - 6]) this.strip(s, gold, u - 0.25, u + 1.25, z, z + 2, h + 0.56, 0, true);
    }
    this.strip(s, alloy, a + 2, b - 2, (start + end) / 2 - 0.5, (start + end) / 2 + 0.5, h + 0.48);
  }

  emit(k: RefitKit, unit: number, livery?: Map<number, number>) {
    for (const [key, batch] of this.groups) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(batch, 3));
      g.scale(unit, unit, unit);
      g.computeVertexNormals();
      const paint = key & 0xffffff;
      k.part(g, livery?.get(paint) ?? paint, key > 0xffffff);
    }
  }
}

function bowMark(r: Relief, s: Surface, wide: number, aft: number, fore: number) {
  // Flush sapphire stripe, silver key lines, swept chevron and three bars.
  for (const sign of [-1, 1]) {
    const half: Surface = (x, z, h) => s(sign * x, z, h);
    r.strip(half, navy, 0, wide, aft, fore, 0.44, -wide * 0.52);
    r.strip(half, blue, 1, wide - 1.4, aft + 1.3, fore - 1.4, 0.63, -wide * 0.52);
    r.strip(half, snow, 0, wide * 0.76, fore - wide * 1.7, fore - wide * 1.46, 0.89, -wide * 0.61);
    r.strip(half, snow, wide + 1.6, wide + 2.6, aft + 3, fore - wide, 0.62);
    for (let j = 0; j < 3; j++) {
      const z = aft + 8 + j * 4;
      r.strip(half, snow, 2, wide * 0.79, z, z + 1.7, 0.88, -2);
    }
  }
}

// Trim the existing ventral armour in place. Each panel has a different
// slope, so its service doors and runners share that panel's local datum.
function ventral(r: Relief, plates: readonly [number, number, number, number, number][]) {
  for (const [a, b, ya, yb, width] of plates) {
    const s: Surface = (x, z, h) => [x, ya + ((yb - ya) * (z - a)) / (b - a) - h, z];
    const middle = (a + b) / 2;
    r.bay(s, 0, a + 11, middle + 8, width * 0.68, 1.53);
    r.exchanger(s, 0, width * 0.52, middle + 17, b - 9, 1.28, 10);
    for (const sign of [-1, 1]) {
      const lane: Surface = (x, z, h) => s(sign * x, z, h);
      r.panel(lane, frost, width * 0.47, width * 0.74, a + 6, b - 7, 0.84);
      r.strip(lane, navy, width * 0.51, width * 0.63, a + 11, b - 15, 1.16, 2);
      for (let i = 0; i < 3; i++) {
        const z = b - 42 + i * 6;
        r.strip(lane, snow, width * 0.5, width * 0.67, z, z + 2, 1.46, 2);
      }
    }
  }
}

// References to the canted hull frames, not a second copy of their geometry.
function cant(side: number, root: number, y: number, angle: number) {
  const a = Math.cos(angle),
    b = Math.sin(angle);
  return (x: number, rise: number, z: number): Point => [
    side * (root + (x - root) * a + rise * b),
    y + rise * a - (x - root) * b,
    z,
  ];
}

function capital(r: Relief) {
  const fore = deck([
    [100, 76],
    [395, 71],
  ]);
  const back = flat(84);
  const width: Section = [
    [-440, 114],
    [-340, 132],
    [-220, 136],
    [-50, 128],
    [200, 98],
    [370, 68],
  ];
  const outer = (z: number) => sample(width, z);
  bowMark(r, fore, 16, 149, 365);
  ventral(r, [
    [-400, -250, -50.55, -53.27, 34],
    [-210, -20, -54, -51.11, 36],
    [20, 240, -48.67, -35.22, 28],
  ]);
  // Each cooling fin has a visible raised shoulder, even when the paint is
  // washed out on a sunward pass.
  const slots = [
    [-292, -236],
    [-207, -150],
    [-126, -68],
  ];
  for (const [a, b] of slots) {
    r.exchanger(back, 0, 10, a, b, 2.05, 12);
  }
  for (const side of [-1, 1]) {
    const cheek = flank(side, [
      [100, 40],
      [395, 30],
    ]);
    const wall = flank(side, [
      [-250, 44],
      [100, 40],
    ]);
    const upper: Surface = (x, z, h) => back(x * side, z, h);
    const prow: Surface = (x, z, h) => fore(x * side, z, h);
    // The white shoulder reveals bracket the service windows above the
    // existing blue flank flash.
    for (const [a, b] of [
      [-239, -151],
      [-139, -17],
      [-6, 88],
    ])
      r.gallery(wall, 61.3, a, b, 2.85);
    r.gallery(wall, 32, -228, -158, 1.6, 7);
    r.bay(wall, 33, -142, -43, 16, 1.8);
    r.gallery(wall, 32, -30, 80, 1.65, 6);
    // Two narrow silver lines follow the angle of the existing flank stripe.
    const stripe: Surface = (y, z, h) => [side * (44 + h), y - 0.05 * (z + 40), z];
    for (let i = 0; i < 3; i++) r.strip(stripe, snow, 47, 53, -129 + 5 * i, -127 + 5 * i, 0.23, 3);
    r.gallery(cheek, 30.7, 123, 231, 2.7);
    r.gallery(cheek, 30.7, 243, 378, 2.7);
    r.panel(cheek, frost, 40, 58, 315, 354, 1.1);
    r.exchanger(cheek, 50, 10, 320, 347, 1.42, 8);
    r.strip(cheek, blue, 55, 63, 116, 302, 0.75, 8);
    r.panel(cheek, frost, 38, 51, 145, 233, 1.02);
    for (let j = 0; j < 12; j++) r.strip(cheek, steel, 40, 44, 149 + 6.7 * j, 151 + 6.7 * j, 1.3);
    // The sight line along the upper blade stays open between the original
    // houses.
    for (const z of [-292, -188, -84]) {
      r.panel(upper, frost, 8, 26, z, z + 89, 1.24);
      r.exchanger(upper, 17, 11, z + 6, z + 58, 1.76, 11);
      r.strip(upper, blue, 10, 23, z + 64, z + 82, 1.51, -2);
    }
    r.gallery(
      flank(side, [
        [30, 14],
        [100, 14],
      ]),
      94,
      33,
      98,
      1.05,
      5,
      4.5,
    );
    r.strip(flat(104), frost, side * 2, side * 7, 53, 94, 0.68);
    for (let j = 0; j < 4; j++) {
      const z = -334 + j * 83;
      r.strip(upper, blue, 41, 45, z, z + 70, 0.68, 4);
    }
    r.strip(prow, steel, 21, 23, 158, 325, 0.47, -4);
    for (let j = 0; j < 5; j++) r.strip(prow, frost, 24, 27, 166 + 23 * j, 186 + 23 * j, 0.56);
    // Segmented shoulder skin and flush identification bars on the nose.
    for (let j = 0; j < 3; j++) {
      const z = 363 + j * 6;
      r.strip(
        flank(side, [
          [362, 32],
          [388, 32],
        ]),
        snow,
        47,
        57,
        z,
        z + 2.3,
        0.27,
        5,
      );
    }
    const shoulder: Surface = (u, z, h) => [
      side *
        (sample(
          [
            [100, 40],
            [395, 30],
          ],
          z,
        ) -
          u +
          h),
      sample(
        [
          [100, 66.4],
          [395, 62.45],
        ],
        z,
      ) +
        u +
        h,
      z,
    ];
    for (let j = 0; j < 5; j++) {
      const z = 127 + j * 46;
      r.panel(shoulder, j % 3 === 1 ? alloy : frost, 1, 7, z, z + 43, 0.51);
      r.strip(shoulder, steel, 1, 5, z + 4, z + 5, 0.68);
    }
    // Lower keels. Match the original 0.17 rad roll about (60,-12),
    // leaving the pointed nose, stern and existing outermost edge untouched.
    const at = cant(side, 60, -12, 0.17);
    const floor: Surface = (x, z, h) => at(x, 12 + h, z);
    const flankPlate: Surface = (y, z, h) => at(outer(z) + h, y, z);
    const service: Surface = (x, z, h) => at(x, 18 + h, z);
    const mid = 93;
    r.panel(service, steel, mid - 20, mid + 18, -364, -219, 1.28);
    r.exchanger(service, mid + 6, 15, -353, -273, 1.8, 16);
    r.exchanger(service, mid + 6, 15, -263, -228, 1.8, 7);
    r.panel(service, seam, mid - 17, mid - 5, -353, -231, 1.88);
    r.strip(service, alloy, mid - 14, mid - 11, -346, -239, 2.18);
    for (let j = 0; j < 4; j++)
      r.strip(service, j === 2 ? gold : ice, mid - 9, mid - 7, -344 + 28 * j, -336 + 28 * j, 2.15, 0, true);
    // Layered runners along the inboard seam frame the blue keel inlay.
    r.panel(floor, steel, 65, 76, -186, -57, 1.44);
    r.exchanger(floor, 70, 7, -174, -78, 1.93, 16);
    r.panel(floor, frost, 65, 74, -49, 83, 1.17);
    r.strip(floor, navy, 67, 70, -45, 78, 1.56);
    r.strip(floor, snow, 71, 72, -40, 69, 1.76);
    r.strip(floor, snow, mid - 5, mid + 9, -100, -96, 2.56, -5);
    r.strip(floor, snow, mid - 5, mid + 9, -91, -89, 2.56, -5);
    r.bay(flankPlate, -13, -168, -74, 18, 1.93);
    r.gallery(flankPlate, -26, -161, -79, 1.95, 5.2);
    r.gallery(flankPlate, -7, -36, 60, 2.95, 6);
    r.gallery(flankPlate, -12, 78, 184, 2.95, 5.7);
    r.gallery(flankPlate, -3, -336, -262, 1.53, 5.2);
    // Struts and illuminated couplings seen through the gap below the deck.
    const trunk = flank(side, [
      [-430, 62],
      [-100, 64],
      [260, 50],
    ]);
    for (let j = 0; j < 17; j++) {
      const z = -279 + 28 * j;
      r.panel(trunk, soot, 0.1, 13, z, z + 22, 0.65, -4.1);
      r.panel(trunk, steel, 0.8, 12.6, z + 1, z + 7, 1.58, -3.3);
      r.strip(trunk, j % 5 === 0 ? gold : ice, 5, 6.6, z + 10, z + 18, 1.04, 0, true);
    }
  }
}

function cruiser(r: Relief) {
  const prow = deck([
    [-20, 52],
    [170, 50],
  ]);
  const stern = deck([
    [-450, 66],
    [-320, 64],
  ]);
  bowMark(r, prow, 10, -10, 148);
  ventral(r, [
    [-400, -160, -48.5, -48.5, 30],
    [-100, 200, -47.5, -39, 26],
  ]);
  r.exchanger(stern, 0, 18, -428, -354, 1.7, 14);
  r.strip(stern, blue, -10, 10, -348, -331, 0.6, -3);
  const spine = flat(40);
  r.panel(spine, soot, -18, 18, -256, -54, 1.3);
  r.panel(spine, alloy, -3, 3, -246, -65, 2.15);
  const width: Section = [
    [-420, 134],
    [-300, 134],
    [-150, 124],
    [50, 100],
    [250, 68],
    [385, 45],
  ];
  const rise: Section = [
    [-420, 18],
    [-300, 18],
    [-150, 17],
    [50, 14],
    [250, 10],
    [385, 5],
  ];
  for (const side of [-1, 1]) {
    const upper = flank(side, [
      [-20, 25],
      [170, 22],
    ]);
    r.gallery(upper, 35.8, 0, 69, 4, 5.8);
    r.gallery(upper, 35.8, 108, 155, 5.1, 5.8);
    r.strip(upper, blue, 41, 43, 6, 68, 1.15, -3);
    const tail = flank(side, [
      [-450, 28],
      [-320, 28],
    ]);
    r.gallery(tail, 44, -439, -333, 2.85, 7);
    r.strip(tail, navy, 50, 55, -433, -358, 0.82, 7);
    r.exchanger(spine, side * 10, 10, -244, -142, 1.93, 17);
    r.exchanger(spine, side * 10, 10, -116, -64, 1.93, 9);
    const body = flank(side, [
      [-470, 30],
      [-200, 32],
      [200, 26],
      [360, 16],
    ]);
    for (const [a, b] of [
      [-391, -217],
      [-194, -58],
      [-42, 84],
      [102, 196],
    ]) {
      r.gallery(body, 8, a, b, 1.5, 6.8, 8);
      r.strip(body, blue, 15, 20, a, b - 8, 0.79, 5);
    }
    const at = cant(side, 38, -6, 0.23);
    const facet: Surface = (x, z, h) => at(x, sample(rise, z) + h, z);
    const wall: Surface = (y, z, h) => at(sample(width, z) + h, y, z);
    r.panel(facet, frost, 46, 80, -342, -228, 1.28);
    r.exchanger(facet, 63, 18, -332, -249, 1.69, 14);
    r.panel(facet, alloy, 91, 116, -337, -302, 1.24);
    r.strip(facet, blue, 92, 113, -329, -311, 1.65, -3);
    r.bay(facet, 101, -278, -173, 22, 1.6);
    r.panel(facet, seam, 46, 54, -209, -53, 1.4);
    r.gallery(facet, 48, 29, 119, 1.41, 5.2, 6.4);
    r.strip(facet, blue, 45, 53, 158, 231, 0.92, 8);
    r.strip(facet, snow, 46, 52, 167, 171, 1.31, 3);
    r.strip(facet, snow, 46, 52, 176, 178, 1.31, 3);
    r.bay(wall, 1, -226, -162, 15, 1.83);
    r.gallery(wall, -8, -147, -43, 1.95, 5.5);
    r.gallery(wall, 5, -27, 48, 2.25, 5.4);
    r.gallery(wall, 4, 56, 193, 2.46, 5);
  }
}

function cerberusStrakes(r: Relief, capital: boolean) {
  const lip: Section = capital
    ? [
        [-240, 161],
        [-70, 183],
        [120, 166],
        [290, 124],
        [420, 76],
      ]
    : [
        [-430, 180],
        [-310, 178],
        [-90, 184],
        [130, 138],
        [300, 77],
      ];
  const shape: Section = capital
    ? [
        [-240, -20],
        [-70, -21],
        [120, -25],
        [290, -18],
        [420, -12],
      ]
    : [
        [-430, -32],
        [-310, -31],
        [-90, -25],
        [130, -15],
        [300, -10],
      ];
  for (const side of [-1, 1]) {
    const edge = flank(side, lip);
    const panel: Surface = (y, z, h) => edge(y + sample(shape, z), z, h);
    for (let i = 1; i < lip.length; i++) {
      const a = lip[i - 1][0] + 12,
        b = lip[i][0] - 12,
        mid = (a + b) / 2;
      r.strip(panel, blue, -2, 2, a, b - 5, 0.48, 4);
      r.gallery(panel, 0, a, mid, 1.4, 4, 5);
      if (capital) {
        r.exchanger(panel, -7, 6, mid + 4, b - 4, 1.25, 11);
        r.strip(panel, alloy, 5, 7, a, b - 5, 0.4, 4);
      }
    }
  }
}

// AU yards. Hull surfaces come directly from the normalized lofts. Break a
// run at each change of slope so windows and cowls cannot span empty space.
function drawings(rows: CapitalPlan['spine']) {
  const measure = (f: (w: number, t: number, b: number, y: number, x: number) => number): Section =>
    rows.map(([z, w, t, b, y = 0, x = 0]) => [1000 * z, 1000 * f(w, t, b, y, x)] as const);
  const x = measure((_w, _t, _b, _y, x) => x),
    y = measure((_w, _t, _b, y) => y);
  const top = measure((_w, t, _b, y) => y + t),
    bottom = measure((_w, _t, b, y) => y - b);
  const width = measure((w) => w);
  const bounds = width.slice(1).map(([z, w], i) => [width[i][0] + 6, z - 6, Math.min(w, width[i][1])] as const);
  return {
    bounds,
    roof:
      (side: number): Surface =>
      (u, z, h) => [side * (sample(x, z) + u), sample(top, z) + h, z],
    belly:
      (side: number): Surface =>
      (u, z, h) => [side * (sample(x, z) + u), sample(bottom, z) - h, z],
    wall:
      (side: number): Surface =>
      (u, z, h) => [side * (sample(x, z) + sample(width, z) + h), sample(y, z) + u, z],
    width: (z: number) => sample(width, z),
  };
}

// Each Thanix port is centred on its actual simulation mount. Follow
// the hull slope across the back of the housing. The lens is the luminous
// centre of the contact face, so a beam never originates in empty space.
function casemates(r: Relief, id: string, plan: CapitalPlan) {
  const ship = SHIP_CLASSES[id];
  const keel = drawings(plan.shoulder);
  for (const mount of ship.hardpoints) {
    if (mount.weaponId !== 'apex_thanix_casemate') continue;
    const [x, y, z] = mount.offset.map(n => n * 1000 / ship.lengthM.value);
    const side = Math.sign(x), wall = keel.wall(side);
    const [skin, mid] = wall(0, z, 0);
    const out = Math.abs(x - skin);
    const face: Surface = (u, v, h) => wall(y - mid + u, z + v, out + h);
    r.panel(face, alloy, -9, 9, -28, 22, -2, -out - 4);
    r.panel(face, seam, -8, 8, -25, 19, -1.2, -2.5);
    r.panel(face, soot, -5.7, 5.7, -11, 13, -0.85, -1.3);
    for (const a of [-6.9, 5.2]) {
      r.strip(face, blue, a, a + 1.7, -22, 13, -0.8, 3);
      r.strip(face, snow, a, a + 1.7, 6, 8, -0.55, 3);
    }
    for (let i = 0; i < 4; i++) r.strip(face, steel, -4, 4, -22 + 3*i, -20.4 + 3*i, -0.6, 1);
    r.panel(face, steel, -4.8, 4.8, -6, 6, -0.5, -1.3);
    r.strip(face, water, -3.5, 3.5, -4, 4, -0.35);
    r.strip(face, ice, -2.8, 2.8, -1, 1, -0.16, 0, true);
    r.strip(face, white, -1.1, 1.1, -0.6, 0.6, 0, 0, true);
  }
}

// Titan has a raised dorsal hull separated from both drive keels. Fit the
// drawing to each member independently so the nine open frames stay visible.
function titanDrawings(r: Relief, plan: CapitalPlan) {
  const blade = drawings(plan.spine), keel = drawings(plan.shoulder);
  const tower = drawings(plan.bridge), trunk = drawings(plan.nose);
  const deck = blade.roof(1), under = trunk.belly(1);
  // The four dorsal housings use a common cross-section. The twin
  // slots in each cap run down the same slope as the white overhang.
  for (const z of [51, 145, 236, 323]) {
    const start = deck(0, z - 9, 6)[1], end = deck(0, z + 18, 5)[1];
    const cover: Surface = (x, v, h) => [x, start + (end - start) * (v + 9) / 27 + h, z + v];
    r.panel(cover, steel, -5, 5, -7, 16, 0.7);
    for (const a of [-3.9, 1]) {
      r.strip(cover, soot, a, a + 2.9, -5, 14, 0.9);
      r.strip(cover, ice, a + 1, a + 1.8, 6, 13.5, 1.08, 0, true);
      for (const v of [-4, -1, 2]) r.strip(cover, alloy, a, a + 2.9, v, v + 1, 1.2);
    }
  }
  bowMark(r, deck, 10, 363, 384);
  bowMark(r, deck, 8, -433, -368);
  r.panel(deck, steel, -15, 15, -344, -300, 1.3);
  r.exchanger(deck, 0, 20, -340, -309, 2.3, 7);
  const crown: Surface = (x, z, h) => [x, 118 - 9 * (z + 248) / 89 + h, z];
  r.panel(crown, alloy, -13, 13, -236, -163, 1.5);
  r.exchanger(crown, 0, 17, -230, -178, 2.5, 11);
  for (const [a, b, w] of trunk.bounds) {
    const n = Math.ceil((b - a) / 88);
    for (let i = 0; i < n; i++) {
      const z = a + (b - a) * i / n, end = z + (b - a) / n;
      r.panel(under, steel, -w * 0.49, w * 0.49, z, end - 4, 1.7);
      r.exchanger(under, 0, w * 0.57, z + 5, end - 11, 2.6, 9);
      r.strip(under, ice, -w * 0.29, w * 0.29, end - 9, end - 8, 2.8, 0, true);
    }
  }
  for (const side of [-1, 1]) {
    const flank = blade.wall(side), balcony = tower.wall(side);
    for (const [a, b, w] of tower.bounds) {
      if (b - a > 52) r.gallery(balcony, 0, a, b, 1.4, 5.4, 3);
      if (w >= 30) {
        r.panel(balcony, frost, 5, 13, a, b, 1.4);
        r.strip(balcony, navy, 6, 11, a + 6, b - 9, 1.65, -4);
      }
    }
    for (const [a, b, w] of blade.bounds) {
      if (w < 22 || b - a < 32) continue;
      const mid = (a + b) / 2;
      if (w >= 32) {
        r.gallery(flank, -7, a + 14, b - 10, 1.2, 4.6, 3.4);
        // The diagonals follow the direction of the bow flash. Short
        // pairs of witness marks give the long chamfer a scale reference.
        const bevel: Surface = (u, z, h) => {
          const [x] = flank(0, z, 0);
          const y = blade.roof(side)(0, z, 0)[1];
          const cut = 0.48 * (y - blade.belly(side)(0, z, 0)[1]) / 2;
          return [x - side * (u * cut - h), y - (1 - u) * cut + h, z];
        };
        r.strip(bevel, alloy, 0.05, 0.94, a, a + 2, 0.35, 10);
        r.strip(bevel, snow, 0.08, 0.89, a + 7, mid - 9, 0.48, 10);
        r.strip(bevel, steel, 0.09, 0.32, mid, b - 8, 0.3, 4);
        for (let i = 0; i < 3; ++i)
          r.strip(bevel, navy, 0.18, 0.9, mid + i * 5, mid + i * 5 + 2.4, 0.56, 9);
        if (a > -350 && b < 250) {
          r.strip(bevel, blue, 0.38, 0.88, mid + 16, b - 14, 0.5, 7);
        }
        // Sloping butt straps over the joins between two armour courses.
        r.strip(flank, seam, -10, 10, a + 1, a + 13, 1.45, 12);
        r.strip(flank, frost, -10, 10, a + 4, a + 11, 1.8, 12);
        if (a < 0) {
          if (a < -400) r.exchanger(flank, 4, 10, a + 22, b - 6, 2.4, 13);
          else r.bay(flank, 5, a + 25, mid - 4, 10, 2.4);
          if (a < -400) continue;
          r.panel(flank, frost, -1, 13, mid + 1, b, 2.2);
          r.strip(flank, blue, 2, 10, mid + 5, b - 10, 2.6, 6);
          for (let i = 0; i < 3; ++i)
            r.strip(flank, snow, 2, 10, mid + 11 + i * 4, mid + 13 + i * 4, 2.9, 6);
        } else {
          r.panel(flank, frost, -1, 11, a + 21, b, 1.2);
          r.strip(flank, navy, 0, 9, a + 26, b - 4, 1.6, 2);
          r.strip(flank, steel, 1, 8, a + 29, b - 6, 2.0, 2);
          r.exchanger(flank, 4, 6, a + 30, mid - 3, 2.6, 8);
          r.strip(flank, blue, 0, 9, mid, b - 9, 2.5, 7);
          for (const z of [mid + 5, mid + 10]) r.strip(flank, snow, 0, 9, z, z + 2, 2.8, 7);
        }
      } else {
        r.strip(flank, navy, -5, 6, a, b - 8, 1, 7);
        r.strip(flank, blue, -4, 5, a + 2, b - 10, 1.2, 7);
        r.strip(flank, ice, -5, -3.9, a + 2, b - 12, 1.4, 0, true);
      }
      // Paired shoulder panels run outboard of the central deck housings.
      const edge = blade.roof(side);
      const stripe: Surface = (u, z, h) => edge(blade.width(z) * u, z, h);
      if (w > 33) {
        r.strip(stripe, steel, 0.595, 0.703, a, b - 5, 0.55, -3);
        r.strip(stripe, frost, 0.615, 0.689, a + 3, b - 9, 0.85, -3);
        for (const z of [a + 13, mid, b - 18]) r.strip(stripe, seam, 0.6, 0.7, z, z + 1.6, 1.12, -3);
      }
    }
    // Uninterrupted cooling banks and feed lines beside the main drives.
    const cheek: Surface = (y, z, h) => [side * (148 + (z + 394) / 99 + h), -14 + (z + 394) / 99 + y, z];
    r.exchanger(cheek, 0, 11, -386, -302, 1.3, 16);
    r.strip(cheek, ice, -8, -7, -378, -318, 1.45, 0, true);
    const pod: Surface = (x, z, h) => [x, 9 + (z + 393) * 3 / 106 + h, z];
    r.panel(pod, navy, side * 115 - 14, side * 115 + 14, -388, -292, 1);
    r.exchanger(pod, side * 115, 18, -379, -316, 2.3, 13);
    for (const z of [-310, -305]) r.strip(pod, snow, side * 115 - 9, side * 115 + 9, z, z + 2.4, 1.4);
    // Raked command deck. The lighted slit sits on the dark interdeck.
    const visor: Surface = (y, z, h) => [side * (25 + h), 106 - (z + 250) / 16 + y, z];
    r.gallery(visor, 2, -245, -161, 0.85, 3, 3);
    r.strip(visor, gold, 1, 3.3, -164, -161, 1.5, 0, true);
    const belt = keel.wall(side), roof = keel.roof(side), sole = keel.belly(side);
    // Stagger the segments so the keel remains a continuous blue blade
    // at fleet distance. Each inset follows its own section of the loft.
    const cells: Surface = (u, z, h) => roof(keel.width(z) * u, z, h);
    for (const start of [-160, -23, 114]) {
      for (let j = 0; j < 4; ++j) {
        const z = start + 9 + j * 26;
        r.strip(cells, steel, 0.22, 0.38, z, z + 18, 3.35);
        r.strip(cells, ice, 0.26, 0.31, z + 4, z + 15, 3.57, 0, true);
        r.strip(cells, navy, 0.4, 0.58, z + 1, z + 4, 4.85, 2);
      }
    }
    for (const [a, b, w] of keel.bounds) {
      if (w < 10) continue;
      const mid = (a + b) / 2, width = Math.min(w * 0.48, 16);
      r.gallery(belt, w > 22 ? 8 : 5, a, b, 1.3, w > 22 ? 5.2 : 3.5, 3.3);
      // Break the cobalt band with a recessed dock and paired clearance bars.
      if (w > 18) {
        r.bay(belt, -3, mid - 22, mid + 17, 10, 3.3);
        for (const z of [mid - 32, mid - 27]) r.strip(belt, snow, -8, 1, z, z + 2, 2, -5);
        r.strip(belt, navy, -11, -10, a + 1, b - 6, 1.3, -3);
      }
      r.panel(sole, steel, -width, width, a, b - 2, 3.3);
      r.exchanger(sole, 0, width * 1.27, a + 10, mid - 5, 4.5, 9);
      r.strip(sole, navy, -width * 0.6, width * 0.6, mid + 4, b - 11, 3.8, 5);
      for (const z of [mid + 7, mid + 13]) r.strip(sole, snow, -width * 0.6, width * 0.6, z, z + 2.5, 4, 5);
      const returnSkin: Surface = (u, z, h) => {
        const [x] = belt(0, z, 0), y = sole(0, z, 0)[1];
        const cut = 0.44 * Math.min(keel.width(z), (roof(0, z, 0)[1] - y) / 2);
        return [x - side * (u * cut - h), y + (1 - u) * cut - h, z];
      };
      r.strip(returnSkin, navy, 0.07, 0.23, a, b - 4, 0.55, 2);
      r.strip(returnSkin, steel, 0.36, 0.65, a, mid, 0.47, 4);
      for (let k = 0; k < 5; ++k)
        r.strip(returnSkin, alloy, 0.33, 0.71, mid + 3 + k * 4, mid + 5 + k * 4, 0.56, 3);
      if (a > -160) {
        const rail: Surface = (u, z, h) => roof(keel.width(z) * (-0.18) + u, z, h);
        r.exchanger(rail, 0, width, a + 4, mid - 4, 3.9, 15);
        r.panel(rail, steel, -width / 2, width / 2, mid, b, 3.6);
        r.strip(rail, soot, -width * 0.34, width * 0.34, mid + 4, b - 3, 4.1);
        r.strip(rail, ice, -0.9, 0.9, mid + 8, b - 8, 4.5, 0, true);
      }
    }
  }
}

function capitalDrawings(r: Relief, plan: CapitalPlan, id: string) {
  const middle = drawings(plan.spine),
    pod = drawings(plan.shoulder),
    fairing = drawings(plan.fairing),
    tower = drawings(plan.bridge);
  const gap = 6;
  const [cz, cw, ct, , cy = 0] = plan.bridge[1];
  const zc = cz * 1000,
    top = flat((ct + cy) * 1000 + 6.5);
  r.panel(top, steel, -cw * 305, cw * 305, zc - 19, zc + 19, 2);
  r.exchanger(top, 0, cw * 370, zc - 15, zc + 14, 2.55, 7);
  const deck = middle.roof(1);
  if (id === 'alliance_aegis_command') {
    // The command hull carries an uninterrupted forward sensor vane,
    // set into the last flat of the bow ahead of the command gallery.
    bowMark(r, deck, 7.6, 326, 436);
    for (const sign of [-1, 1]) {
      const edge = middle.roof(sign);
      r.strip(edge, steel, 10, 14, 313, 396, 0.5, -10);
      r.strip(edge, water, 11, 13, 319, 391, 0.7, -6);
      r.strip(edge, ice, 11.5, 12.5, 336, 365, 0.91, 0, true);
    }
  } else if (id === 'alliance_valkyrie') {
    // NOVA's trunk is exposed through the split prow. Two interleaved
    // banks run out along its tapered top, between the white prongs.
    const channel = drawings(plan.nose);
    for (const sign of [-1, 1]) {
      const cap = channel.roof(sign);
      r.panel(cap, steel, 4, 19, 264, 385, 1.2);
      r.strip(cap, soot, 5, 18, 268, 381, 1.45);
      r.strip(cap, ice, 6, 7.1, 272, 375, 1.68, 0, true);
      for (let j = 0; j < 10; j++) {
        const z = 270 + 10.5 * j;
        r.strip(cap, j % 3 ? alloy : blue, 9, 17, z, z + 6, 1.77, 3);
        r.strip(cap, frost, 9, 17, z, z + 1, 1.93, 3);
      }
    }
  }
  const [from, to, width] = middle.bounds[middle.bounds.length - 2];
  const start = Math.max(from, plan.bridge.at(-1)![0] * 1000 + 11);
  if (to - start > 52) bowMark(r, deck, Math.min(15, width * 0.29), start + 9, to - 3);
  for (const [a, b, w] of middle.bounds) {
    const stern = Math.min(b, plan.bridge[0][0] * 1000 - 7);
    if (stern - a > 44) {
      r.panel(deck, frost, -w * 0.38, w * 0.38, a, stern, 1.75);
      r.exchanger(deck, 0, w * 0.48, a + 7, stern - 8, 2.3, Math.ceil((stern - a) / 6));
    }
    // Exposed cargo doors in the dark inset secondary keel.
    const base = middle.belly(1);
    const below: Surface = (x, z, h) => [x, base(0, z, 0)[1] * 1.05 - h, z];
    const end = Math.min(b, plan.nose[0][0] * 1000 - 5);
    if (end - a > 60) r.bay(below, 0, a + 4, end - 4, Math.min(w * 0.49, 36), 1.7);
  }
  for (const side of [-1, 1]) {
    // The Valkyrie's prongs, or the raised cheeks and banked vanes of its peers.
    for (const [a, b, w] of fairing.bounds) {
      const flank = fairing.wall(side);
      r.gallery(flank, 0, a, b, 1.1, w < 14 ? 3.6 : 5.2, 5.5);
      if (w >= 15) {
        const mid = (a + b) / 2;
        const cap = fairing.roof(side);
        r.strip(flank, blue, 4, 7, a, b - 7, 0.52, 5);
        for (let j = 0; j < 3; j++) r.strip(flank, snow, 4, 7, a + 7 + j * 4, a + 9 + j * 4, 0.86, 3);
        const shoulder: Surface = (u, z, h) => cap(u * fairing.width(z), z, h);
        r.strip(shoulder, seam, -0.54, -0.39, a, b - 3, 0.55, 2);
        r.strip(shoulder, frost, -0.49, -0.45, a + 4, b - 9, 0.84, 2);
        if (w > 23) {
          r.panel(cap, frost, -0.18 * w, 0.19 * w, a, mid, 6.6);
          r.exchanger(cap, 0, w * 0.22, a + 6, mid - 6, 7, 9);
        }
      }
    }
    const wall = tower.wall(side);
    for (const [a, b] of tower.bounds) {
      r.gallery(wall, 3, a, b, 1.75, 6.4, 5);
      if (b - a > 60) {
        r.strip(wall, blue, 7.8, 12, a, b - 5, 0.5, 4);
        for (let i = 0; i < 3; i++) r.strip(wall, snow, 7.8, 12, a + 5 + i * 4, a + 7 + i * 4, 0.8, 3);
      }
    }
    for (const [a, b, w] of middle.bounds) {
      if (w < 38) continue;
      const above = middle.roof(side);
      const x = w * 0.38;
      r.strip(above, steel, x, x + 1.6, a, b, 0.5);
      if (w > 60) {
        r.panel(above, frost, x - 10, x - 2, a, b, 1.7);
        for (let z = a + 8; z < b - 9; z += 14) r.strip(above, alloy, x - 9, x - 3, z, z + 1.5, 2);
      }
      r.gallery(middle.wall(side), -6, a, b, 1.4, 6, 6.2);
      // Tapered plates on the bevel between deck and flank. The corner
      // cut is .44 times the smaller radius at each of the two stations.
      const bevel: Surface = (u, z, h) => {
        const [x, y] = middle.wall(side)(0, z, 0);
        const top = above(0, z, 0)[1];
        const low = middle.belly(side)(0, z, 0)[1];
        const cut = 0.44 * Math.min(middle.width(z), (top - low) * 0.5);
        return [x + side * (h - u * cut), y + top - (1 - u) * cut + h, z];
      };
      r.strip(bevel, alloy, 0.18, 0.29, a, b - 7, 0.48, 4);
      r.strip(bevel, frost, 0.36, 0.88, a, b - 7, 0.59, 4);
      if (b - a > 85) {
        const mid = (a + b) / 2;
        r.strip(bevel, navy, 0.37, 0.78, a + 5, mid, 0.95, 5);
        r.strip(bevel, blue, 0.45, 0.74, a + 8, mid - 3, 1.2, 5);
        for (let j = 0; j < 4; j++) r.strip(bevel, steel, 0.42, 0.72, mid + 8 + j * 6, mid + 11 + j * 6, 0.92, 4);
      }
    }
    const belt = pod.wall(side),
      roof = pod.roof(side),
      belly = pod.belly(side);
    // The split shoulder has a dark recessed window deck and a second
    // tier of service hatches below the overhang of the white plating.
    for (const [a, b, w] of pod.bounds) {
      if (w < 16) continue;
      const mid = (a + b) / 2;
      const inset = 3;
      const glass: Surface = (u, z, h) => belt(u, z, h - inset);
      r.gallery(glass, 0, a, b, 1.15, 5, 5.5);
      const y = -gap - 8;
      r.panel(belt, frost, y - 6, y + 5, a, mid - 2, 1.2);
      r.strip(belt, blue, y - 4, y + 3, a + 4, mid - 10, 1.7, 4);
      if (w > 30) r.bay(belt, y, mid + 5, b - 3, 10, 2);
      else r.exchanger(belt, y, 6, mid + 4, b - 3, 1.65, 7);
      if (w > 28) {
        r.exchanger(belly, -w * 0.11, w * 0.25, a + 6, mid - 4, gap + 5.5, 12);
        r.panel(belly, frost, -w * 0.27, w * 0.02, mid + 2, b - 6, gap + 5);
        r.strip(belly, steel, -w * 0.23, -w * 0.16, mid + 8, b - 12, gap + 5.5, 2);
      }
      if (w > 28) {
        // Raised service deck above the long window run. Cut the stripe at
        // changing slopes, and pick out alternating metal catches.
        const top = gap + 8;
        r.panel(belt, frost, top - 4, top + 5, a, b, 1.2);
        r.strip(belt, seam, top - 2, top + 2, a + 3, b - 6, 1.58, 3);
        for (let z = a + 8; z < b - 6; z += 9)
          r.strip(belt, z < mid ? steel : blue, top - 3, top + 3, z, z + 4, 1.93, 2);
      }
      const w0 = pod.width(a),
        w1 = pod.width(b);
      const band: Surface = (u, z, h) => roof(u * pod.width(z), z, h);
      // Segment the long flanks into sloped armour panels. Leave clear
      // intervals of uninterrupted paint between service markings.
      if (w > 21 && b - a > 52) {
        const count = Math.ceil((b - a) / 109);
        for (let i = 0; i < count; i++) {
          const start = a + i * (b - a) / count + 4;
          const end = a + (i + 1) * (b - a) / count - 14;
          r.strip(band, steel, 0.38, 0.67, start, end, gap + 0.42, 8);
          r.strip(band, frost, 0.40, 0.66, start + 1, end - 1, gap + 0.73, 8);
          r.strip(band, alloy, 0.55, 0.61, start + 4, end - 8, gap + 1.05, 2);
          r.strip(band, blue, 0.4, 0.66, start + 3, start + 6, gap + 1.45, 8);
        }
      }
      if (w0 > 25 && w1 > 25) {
        r.strip(band, snow, 0.03, 0.18, a + 6, a + 9, gap + 5, 4);
        r.strip(band, snow, 0.03, 0.18, a + 12, a + 13.5, gap + 5, 4);
        r.strip(band, alloy, -0.34, -0.29, a + 4, b - 6, gap + 8.5);
        r.exchanger(roof, -w * 0.32, w * 0.14, a + 14, mid - 3, gap + 9, 10);
      }
    }
  }
}

// The source line series uses the same stations for Cerberus and the Alliance.
// Keep the Black Fleet's dark strakes and its amber identification panels.
const cerberus = new Map([
  [blue, 0xcf641d],
  [navy, 0x7a401d],
  [ice, 0xffbd76],
  [white, 0xffe0bb],
  [water, 0x482e1f],
]);
const blackFleet = new Map([
  [blue, 0xc28a42],
  [navy, 0x654723],
  [frost, 0x686e79],
  [snow, 0xbbb7b0],
  [water, 0x233041],
  [ice, 0x9ed5fb],
]);

export function allianceRefit(id: string, ship: BuiltShip, k: RefitKit): boolean {
  const relief = new Relief();
  switch (id) {
    case 'alliance_cruiser':
    case 'cerberus_cruiser':
      cruiser(relief);
      if (id === 'cerberus_cruiser') cerberusStrakes(relief, false);
      break;
    case 'alliance_dreadnought':
    case 'cerberus_dreadnought':
      capital(relief);
      if (id === 'cerberus_dreadnought') cerberusStrakes(relief, true);
      break;
    default: {
      const plan = apexPlan(id);
      if (!plan) return false;
      casemates(relief, id, plan);
      if (id === 'alliance_titan') titanDrawings(relief, plan);
      else capitalDrawings(relief, plan, id);
    }
  }
  relief.emit(
    k,
    ship.lengthUnits / 1000,
    id === 'cerberus_omaha' ? blackFleet : id.startsWith('cerberus_') ? cerberus : undefined,
  );
  return true;
}
