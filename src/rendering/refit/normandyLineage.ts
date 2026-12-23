import * as T from 'three';
import { lineageSurface, normandyPlans, plane, shell, type Lineage } from '../ships/normandyLineage';
import type { BuiltShip } from '../ships/types';
import type { RefitKit } from './kit';

const navy = 0x112344,
  black = 0x101a2a,
  cobalt = 0x1a54ab,
  ice = 0x8cd9ff,
  silver = 0x94afc8,
  gold = 0xda922d;
type Put = (g: T.BufferGeometry, colour: number, lit?: boolean) => void;
type Mapping = (u: number, v: number) => T.Vector3;

// Wide-cut fleet lettering in ten-unit squares. Swept strokes, clipped
// corners and open counters keep the name readable at a shallow angle.
const marks: Record<string, number[][]> = {
  N: [[0, 0, 0, 10, 10, 0, 10, 10]],
  O: [[2, 0, 0, 2, 0, 8, 2, 10, 8, 10, 10, 8, 10, 2, 8, 0, 2, 0]],
  R: [
    [0, 0, 0, 10, 9, 10, 10, 9, 10, 6, 9, 5, 0, 5],
    [5, 5, 10, 0],
  ],
  M: [[0, 0, 0, 10, 5, 4, 10, 10, 10, 0]],
  A: [
    [0, 0, 5, 10, 10, 0],
    [2, 3, 8, 3],
  ],
  D: [[0, 0, 0, 10, 7, 10, 10, 7, 10, 3, 7, 0, 0, 0]],
  Y: [
    [0, 10, 5, 5, 10, 10],
    [5, 5, 5, 0],
  ],
  U: [[0, 10, 0, 2, 2, 0, 8, 0, 10, 2, 10, 10]],
  T: [
    [0, 10, 10, 10],
    [5, 10, 5, 0],
  ],
  H: [
    [0, 0, 0, 10],
    [0, 5, 10, 5],
    [10, 0, 10, 10],
  ],
  S: [[10, 10, 1, 10, 0, 9, 0, 6, 1, 5, 9, 5, 10, 4, 10, 1, 9, 0, 0, 0]],
  2: [[0, 10, 9, 10, 10, 9, 10, 6, 9, 5, 1, 5, 0, 4, 0, 0, 10, 0]],
  3: [
    [0, 10, 9, 10, 10, 9, 10, 1, 9, 0, 0, 0],
    [3, 5, 10, 5],
  ],
  4: [
    [0, 10, 0, 4, 10, 4],
    [8, 8, 8, 0],
  ],
};

function ink(put: Put, word: string, map: Mapping, colour: number, weight: number, curved = false) {
  const vertices: number[] = [];
  for (const [i, glyph] of Array.from(word).entries())
    for (const stroke of marks[glyph]) {
      const position = (x: number, y: number) => map((14 * i + x + y * 0.08) / (14 * word.length - 4), y / 10);
      for (let j = 2; j < stroke.length; j += 2) {
        const x = stroke[j - 2],
          y = stroke[j - 1],
          dx = stroke[j] - x,
          dy = stroke[j + 1] - y;
        const d = Math.hypot(dx, dy);
        const nx = (-dy / d) * weight,
          ny = (dx / d) * weight;
        const point = (t: number, s: number) => position(x + t * dx + s * nx, y + t * dy + s * ny).toArray();
        const n = curved ? Math.ceil(d / 3) : 1;
        for (let step = 0; step < n; step++) {
          const a = step === 0 && j !== 2 ? (-weight * 0.6) / d : step / n;
          const b = step === n - 1 && j !== stroke.length - 2 ? 1 + (weight * 0.6) / d : (step + 1) / n;
          vertices.push(...point(a, -1), ...point(b, -1), ...point(a, 1), ...point(b, -1), ...point(b, 1), ...point(a, 1));
        }
      }
    }
  put(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(vertices, 3)), colour);
}

/** Conform the paint, cut lines and window apertures to the lofted hull.
 * Split at the actual facet boundaries so they don't sink into the skin. */
function hullMarkings(put: Put, plan: Lineage, s: number) {
  const v = plan.version;
  const at = (z: number, e: number, offset = 0.42) => lineageSurface(plan, z, e, s, offset);
  function strip(colour: number, start: number, end: number, lo: number, hi: number, h = 0.28, lit = false) {
    const stations = plan.hull.map((row) => row[0]).filter((z) => z > start && z < end);
    const zs = [start, ...stations, end],
      edges = [lo];
    for (let j = Math.floor(lo) + 1; j < hi; j++) edges.push(j);
    edges.push(hi);
    const points: number[] = [];
    for (let j = 1; j < edges.length; j++)
      for (let i = 1; i < zs.length; i++) {
        const a = at(zs[i - 1], edges[j - 1], h).toArray(),
          b = at(zs[i - 1], edges[j], h).toArray();
        const c = at(zs[i], edges[j - 1], h).toArray(),
          d = at(zs[i], edges[j], h).toArray();
        if (s > 0) points.push(...a, ...b, ...c, ...c, ...b, ...d);
        else points.push(...a, ...c, ...b, ...c, ...d, ...b);
      }
    put(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(points, 3)), colour, lit);
  }

  const fore = plan.hull.at(-1)![0],
    collar = v === 4 ? -281 : -292;
  const upper = v === 3 ? 2.98 : 3.88;
  strip(navy, collar, 150, upper - 0.18, upper);
  strip(silver, collar, 150, upper, upper + 0.05);
  strip(black, collar - 11, collar, -4, 5.97);
  strip(navy, collar + 4, collar + 7, 1, upper);
  strip(silver, collar - 3, collar - 1.5, -2, 5.95, 0.55);
  strip(gold, collar + 5, collar + 14, 1.2, 1.77, 0.55);
  strip(black, collar, fore, 1, 1.13);
  const mark = v === 4 ? 'UTAH' : 'NORMANDY',
    rise = v === 2 ? 1.78 : v === 3 ? 1.1 : 1.36;
  const centre = v === 2 ? -101 : v === 3 ? -113 : -123;
  const span = v === 2 ? 276 : v === 3 ? 242 : 166;
  ink(put, mark, (u, b) => at(centre + span * s * (0.5 - u), 1.39 + b * rise, 0.69), navy, 0.81, true);

  // The cockpit is a black inset with a short band of luminous forward panes.
  const glass = v === 2 ? 355 : v === 3 ? 364 : 330;
  strip(black, glass - 23, glass + 34, 3, 5.99, 0.48);
  strip(navy, glass - 17, glass + 26, 3.32, 5.78, 0.72);
  strip(0x4588a5, glass + 15, glass + 22, 3.4, 5.72, 0.94, true);
  strip(ice, glass + 22, glass + 23.3, 4.2, 5.72, 1.05, true);
  strip(black, glass + 10, glass + 28, 4.51, 4.72, 1.2);
  for (const z of [
    -363,
    -319,
    -266,
    -204,
    -130,
    -52,
    17,
    66,
    104,
    139,
    177,
    213,
    248,
    280,
    309,
    glass - 27,
    glass + 37,
    fore - 8,
  ]) {
    if (z > fore - 1) continue;
    strip(0x485970, z, z + 1.3, z < 40 ? upper + 0.07 : 1.11, 5.99);
    strip(0x4c5a72, z, z + 1.1, -5.99, -2);
  }
  for (let i = 0; i < 5; i++) strip(silver, glass - 104 + 11 * i, glass - 98 + 11 * i, 1.34, 1.59);
  // The broad dark belt is broken by service doors, deck lights and
  // recessed escape launch slots. Scale down apertures on the larger ships.
  const pitch = v === 2 ? 33 : v === 3 ? 21 : 15;
  for (let z = collar + 9; z < 255; z += pitch) {
    const h = v === 2 ? 0.22 : v === 3 ? 0.13 : 0.092;
    strip(0x38516a, z, z + pitch * 0.82, 0.24, 0.82);
    strip(0x091525, z + 1, z + pitch * 0.8, 0.3, 0.76, 0.55);
    if (z > 137 || z < 42) strip(z % 3 === 0 ? 0xfcb865 : ice, z + 2, z + pitch * 0.48, 0.56 - h, 0.56, 0.78, true);
    if (v === 4) strip(0x72a6ca, z + 1, z + pitch * 0.53, 1.05, 1.13, 0.69, true);
  }
  // Parallel radiators on the dark underside.
  for (let z = -283; z < 41; z += 13) strip(0x43566a, z, z + 5, -5.38, -4.87);
}

function wingMarkings(put: Put, plan: Lineage, s: number) {
  const v = plan.version,
    [x0, y0] = plan.drives[0];
  const lift = v === 2 ? 15 : v === 3 ? 13 : 21;
  const axis = v === 2 ? 80 : v === 3 ? 76 : 87;
  const centre = v === 2 ? -149 : v === 3 ? -90 : -98;
  const size = v === 2 ? 20 : v === 3 ? 11 : 11;
  const height = (x: number) => y0 - (x - x0) * plan.sweep + lift;
  ink(
    put,
    'SR' + v,
    (u, b) => {
      const x = axis + (0.5 - b) * size;
      return new T.Vector3(x * s, height(x) + 0.67, centre + (0.5 - u) * s * size * 4.15);
    },
    cobalt,
    1,
  );
  const patch = (path: number[][], colour: number, h = 0.7) => put(plane(plan, s, path, lift + h, h + 1), colour);
  // Double swept chevrons on the flight deck, ahead of the registration.
  const z = centre + size * 2.47;
  for (const dz of [0, 7])
    patch(
      [
        [axis - size * 0.59, z + dz],
        [axis, z + dz + 8],
        [axis + size * 0.59, z + dz],
        [axis + size * 0.49, z + dz + 5],
        [axis, z + dz + 13],
        [axis - size * 0.49, z + dz + 5],
      ],
      cobalt,
    );
  const line = (x: number, z: number, w: number, d: number, colour: number) =>
    patch(
      [
        [x, z],
        [x + w, z],
        [x + w, z + d],
        [x, z + d],
      ],
      colour,
    );
  line(axis - size * 0.74, centre - size * 2.2, 1.7, size * 5.05, navy);
  line(axis + size * 0.7, centre - size * 2.2, 1.7, size * 5.05, navy);
  line(axis - size * 0.59, centre - size * 2.53, size * 1.18, 3.5, gold);
}

export function normandyLineageRefit(id: string, ship: BuiltShip, k: RefitKit): boolean {
  const plan = normandyPlans[id];
  if (!plan) return false;
  const scale = ship.lengthUnits / 1000;
  const put: Put = (g, colour, lit = false) => k.part(g.scale(scale, scale, scale), colour, lit);
  stern(put, plan);
  for (const s of [-1, 1]) {
    hullMarkings(put, plan, s);
    wingMarkings(put, plan, s);
    driveBanks(put, plan, s);
    deckEquipment(put, plan, s);
  }
  return true;
}

/** The four drive trunks share compressor details, dimensioned to each
 * drive's own opening. Leave the whole bright aperture at the tail clear. */
function driveBanks(put: Put, plan: Lineage, s: number) {
  const v = plan.version;
  for (const [i, [x, y, z, end, w, h]] of plan.drives.entries()) {
    const cap = v === 2 ? 102 : v === 3 ? 143 : 182;
    const bank = (colour: number, x1: number, y1: number, start: number, d: number, r: number, t: number, lit = false) => {
      const centre = x + x1 * w,
        cy = y + y1 * h;
      const a = w * r,
        b = h * t;
      put(
        shell(
          [
            [z + start, a, b, b, cy, centre],
            [z + start + d, a, b, b, cy, centre],
          ],
          s,
        ),
        colour,
        lit,
      );
    };
    const darkSteel = 0x304053;
    // Perforated lips above and below the exhaust, with a thin ceramic liner.
    for (const edge of [-1, 1]) {
      bank(darkSteel, 0, edge * 0.715, 0.45, 21, 0.75, 0.15);
      bank(0x459abd, 0, edge * 0.57, 0.24, 6, 0.54, 0.037, true);
      bank(0x587088, edge * 0.78, 0, 0.33, 16, 0.07, 0.54);
      for (let j = -2; j <= 2; j++) bank(black, j * 0.26, edge * 0.748, 0.08, 2, 0.096, 0.061);
    }
    // Curved vanes straddle a recessed centre strip. Set the intake point
    // well ahead of the emitter to leave the chamber's rear wall intact.
    const lift = v === 2 ? 1.135 : 1.02;
    bank(black, 0, lift - 0.055, 30, cap * 0.66, 0.49, 0.078);
    for (let j = 0; j < 4 + v; j++) {
      const t = (cap * 0.58) / (4 + v),
        a = 33 + j * t;
      put(
        shell(
          [
            [z + a, w * 0.435, 1.2, 2, y + h * lift, x],
            [z + a + t * 0.58, w * 0.46, 1.5, 3, y + h * lift + 1.5, x],
          ],
          s,
        ),
        j % 3 === 1 ? 0x526375 : darkSteel,
      );
    }
    for (const side of [-1, 1]) {
      const lane = side * (v === 2 ? 0.58 : 0.8);
      bank(darkSteel, lane, 1.04, 46, cap * 0.59, 0.045, 0.079);
      bank(0x65ccff, lane, 1.126, 51, cap * 0.31, 0.023, 0.018, true);
      // The side strips are recessed from the rail guards at either end.
      bank(0x405165, side * 1.082, 0.06, 29, cap * 0.53, 0.039, 0.45);
      bank(black, side * 1.116, 0.08, 32, cap * 0.47, 0.023, 0.37);
      for (let j = 0; j < 6; j++) bank(darkSteel, side * 1.14, 0.09, 33 + cap * 0.073 * j, cap * 0.044, 0.025, 0.28);
      bank(silver, side * 1.119, 0.06, 23, 4, 0.026, 0.37);
      // Tracking lights at each fork. The fore rail is a hollow frame.
      if (v === 2) {
        bank(0x697580, side * 0.45, 0, end - z - 38, 5, 0.134, 0.34);
        bank(ice, side * 0.45, 0, end - z - 0.4, 1, 0.055, 0.08, true);
      }
    }
    bank(gold, 0, lift + 0.034, 30, 2.1, 0.21, 0.02);
    if (v === 2) {
      put(
        shell(
          [
            [z + 139, 0.47 * w, 2, 3, y + 14, x],
            [z + 182, w * 0.49, 2, 3, y + 21, x],
            [z + 219, w * 0.39, 2, 2, y + 18, x],
          ],
          s,
        ),
        darkSteel,
      );
      bank(0x597892, 0, 0.92, 176, 7, 0.38, 0.1);
    } else if (v === 3) {
      // Flush shutters on the two raised blade housings.
      for (let j = 0; j < 4; j++) {
        const d = 28 + j * 10,
          top = y + h * 0.71 + 10 - (d * (0.1 * h + 4)) / 124;
        put(
          shell(
            [
              [end - 187 + d, 3, 1, 3, top, x + 11],
              [end - 184 + d, 3, 1, 3, top, x + 11],
            ],
            s,
          ),
          navy,
        );
      }
    } else {
      // Dreadnought nacelles have their own heat exchangers and
      // segmented white ceramic deck covers.
      const top = y + h * 1.15;
      put(
        shell(
          [
            [z + 244, w * 0.39, 0.7, 5, top, x],
            [z + 293, w * 0.44, 1, 5, top - 1, x],
          ],
          s,
        ),
        black,
      );
      for (let j = 0; j < 6; j++) {
        const a = z + 247 + j * 7;
        put(
          shell(
            [
              [a, w * 0.37, 0.9, 2, top + 0.6, x],
              [a + 3, w * 0.37, 1.3, 2, top + 0.6, x],
            ],
            s,
          ),
          darkSteel,
        );
      }
      put(
        shell(
          [
            [z + 332, 5, 2, 3, y + h * 0.66 + 8, x],
            [end - 76, 5, 2, 3, y + h * 0.68 + 11, x],
            [end - 31, 2, 2, 4, y + h * 0.52 + 9, x],
          ],
          s,
        ),
        cobalt,
      );
    }
    const marker = s > 0 ? 0x36edc4 : 0xf9413b;
    if (i === 1) bank(marker, 1.123, 0.18, 20, 4, 0.016, 0.14, true);
  }
}

function stern(put: Put, plan: Lineage) {
  const v = plan.version,
    [z, w, h, , y] = plan.hull[0];
  const hatch = (colour: number, x: number, cy: number, a: number, b: number, back: number, lit = false) =>
    put(
      shell([
        [z - back, a, b, b, cy, x],
        [z + 3, a, b, b, cy, x],
      ]),
      colour,
      lit,
    );
  // Recessed hangar gate between the twin fins. The Utah's two launch
  // decks share a backstop but have independent rollout sills.
  hatch(0x56697e, 0, y, w * 0.84, h * 0.75, 4);
  hatch(black, 0, y, w * 0.77, h * 0.64, 6);
  for (const deck of v === 4 ? [-1, 1] : [0]) {
    const cy = y + deck * 10;
    for (let i = -1; i <= 1; i++) hatch(0x25374a, 0, cy + i * 3.2, w * 0.61, 1.15, 6.6);
    hatch(0x6e8194, 0, cy - 6, w * 0.65, 0.9, 10);
    for (const sign of [-1, 1]) {
      hatch(ice, sign * w * 0.64, cy, 1, 4.7, 7, true);
      hatch(0xf19848, sign * w * 0.59, cy - 5.5, 0.85, 0.8, 10.3, true);
    }
  }
}

function deckEquipment(put: Put, plan: Lineage, s: number) {
  const v = plan.version;
  // Each bank follows the slope of its own mounting platform. The scout
  // has flush service panels. The larger ships carry elevated deckhouses.
  if (v === 2) {
    put(
      shell(
        [
          [-418, 3, 2, 2, 17, 6],
          [-367, 6, 4, 5, 36, 8],
          [-312, 6, 2, 5, 46, 8],
        ],
        s,
      ),
      black,
    );
    for (let i = 0; i < 5; i++) {
      const z = -368 + i * 9,
        y = 40 + i * 1.37;
      put(
        shell(
          [
            [z, 4.6, 1, 2, y, 8],
            [z + 4, 4.6, 1.6, 2, y, 8],
          ],
          s,
        ),
        0x60738a,
      );
    }
    // Shoulder doors and a flush blue light rail under the long black band.
    put(
      shell(
        [
          [-287, 3, 4, 4, 0, 58],
          [-213, 3, 6, 6, 0, 60],
          [-152, 2, 5, 6, 0, 58],
        ],
        s,
      ),
      0x465469,
    );
    put(
      shell(
        [
          [-279, 1.2, 1, 1, 1.8, 60],
          [-213, 1.2, 1, 1, 1.8, 62],
          [-161, 1, 1, 1, 1.8, 59],
        ],
        s,
      ),
      black,
    );
    for (let j = 0; j < 5; j++) {
      const z = -275 + j * 12;
      put(
        shell(
          [
            [z, 1, 3, 3, -0.5, 60 + j * 0.4],
            [z + 4, 1, 3, 3, -0.5, 60 + j * 0.4],
          ],
          s,
        ),
        black,
      );
    }
    put(
      shell(
        [
          [397, 2.5, 1, 6, -8, 24],
          [414, 3, 1, 5, -8, 25],
          [444, 1, 1, 3, -14, 26],
        ],
        s,
      ),
      navy,
    );
    put(
      shell(
        [
          [404, 1.1, 1, 3, -7, 25],
          [418, 1.1, 1, 3, -7, 25],
        ],
        s,
      ),
      ice,
      true,
    );
  } else if (v === 3) {
    // Contrast the long split thermal reservoirs with a dark paired
    // radiator slot and individual shutters on each inner shoulder.
    put(
      shell(
        [
          [-289, 4, 1, 6, 80, 21],
          [-212, 7, 1, 6, 88, 21],
          [-127, 4, 1, 7, 85, 19],
        ],
        s,
      ),
      black,
    );
    for (let j = 0; j < 11; j++) {
      const z = -272 + 12 * j,
        y = 89 + (z < -212 ? (z + 212) * 0.1 : -(z + 212) * 0.035);
      put(
        shell(
          [
            [z, 4, 1, 3, y, 21],
            [z + 7, 4, 1.3, 4, y, 21],
          ],
          s,
        ),
        j % 3 === 2 ? 0x395978 : 0x637487,
      );
    }
    put(
      shell(
        [
          [-291, 1, 2, 2, 70, 49],
          [-208, 1.5, 3, 3, 73, 56],
          [-103, 1, 2, 2, 68, 48],
        ],
        s,
      ),
      navy,
    );
    put(
      shell(
        [
          [-260, 1, 1, 1, 71, 52],
          [-208, 1.5, 1, 1, 73, 57],
          [-144, 1, 1, 1, 70, 52],
        ],
        s,
      ),
      0x598fab,
      true,
    );
    put(
      shell(
        [
          [159, 1.2, 2, 3, -8, 55],
          [184, 2, 2, 3, -7.7, 52],
          [250, 1, 1, 2, -5, 40],
        ],
        s,
      ),
      cobalt,
    );
  } else {
    put(
      shell(
        [
          [-316, 6, 3, 7, 74, 11],
          [-226, 9, 5, 11, 85, 11],
          [-111, 6, 2, 11, 77, 10],
          [-59, 2, 1, 5, 71, 8],
        ],
        s,
      ),
      0x314458,
    );
    // Paired galleries, a staggered command island and a narrow signal mast.
    put(
      shell(
        [
          [-285, 4, 3, 6, 91, 11],
          [-245, 9, 6, 8, 94, 10],
          [-194, 7, 3, 5, 92, 8],
        ],
        s,
      ),
      navy,
    );
    put(
      shell(
        [
          [-276, 6, 2, 3, 94, 10],
          [-244, 10, 3, 4, 97, 10],
          [-200, 6, 2, 4, 94, 8],
        ],
        s,
      ),
      0xd3dcea,
    );
    for (let j = 0; j < 7; j++) {
      const z = -272 + j * 10;
      const x = 19.4 - Math.abs(z + 245) * 0.109,
        y = 92.7 - Math.abs(z + 245) * 0.055;
      put(
        shell(
          [
            [z, 1.1, 0.83, 0.83, y, x],
            [z + 6, 1.1, 0.83, 0.83, y, x],
          ],
          s,
        ),
        ice,
        true,
      );
    }
    put(
      shell(
        [
          [-268, 3, 7, 2, 95, 9],
          [-264, 3, 7, 4, 95, 9],
          [-250, 3, 2, 6, 96, 9],
        ],
        s,
      ),
      0x41576c,
    );
    // Split landing decks tucked above the ventral spar.
    put(
      shell(
        [
          [-10, 3, 6, 6, -57, 45],
          [83, 5, 6, 7, -58, 43],
          [198, 3, 4, 8, -54, 39],
        ],
        s,
      ),
      navy,
    );
    for (let j = 0; j < 13; j++) {
      const z = j * 14,
        x = 48.8 - Math.max(z - 83, 0) * 0.051;
      put(
        shell(
          [
            [z, 1.1, 1, 1, -57, x],
            [z + 8, 1.1, 1, 1, -57, x],
          ],
          s,
        ),
        j % 4 ? 0x6394bc : gold,
        true,
      );
    }
    for (let j = 0; j < 5; j++) {
      const z = -254 + j * 14;
      put(
        shell(
          [
            [z, 5, 1, 3, 85, 50],
            [z + 6, 5, 1.7, 4, 85, 50],
          ],
          s,
        ),
        0x42566b,
      );
    }
  }
}
