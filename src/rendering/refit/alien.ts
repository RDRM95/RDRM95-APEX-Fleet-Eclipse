import { BufferGeometry, Float32BufferAttribute, Mesh, Vector3 } from 'three';
import type { BuiltShip } from '../ships/types';
import type { RefitKit } from './kit';

type Skin = (station: number, across: number, relief: number) => Vector3;
type Section = [number, number, number];
const sides = [-1, 1];
const mix = (a: number, b: number, f: number) => a + (b - a) * f;

/**
 * The fairings follow the original ship lofts, in fractions of model length.
 * Each section gives the station and the two edges at that station. On raised
 * pieces the outer edges fold back into the hull to catch grazing highlights.
 */
class Trim {
  private readonly batches = new Map<number, number[]>();

  strip(skin: Skin, colour: number, h: number, path: Section[], bevel = 0, lit = false) {
    const key = colour + (lit ? 0x1000000 : 0);
    let data = this.batches.get(key);
    if (!data) this.batches.set(key, (data = []));
    const [u, v, w] = path[0];
    const origin = skin(u, v, h);
    const along = skin(path[1][0], path[1][1], h).sub(origin);
    const across = skin(u, w, h).sub(origin);
    const reverse = along.cross(across).dot(skin(u, v, h + 1).sub(origin)) < 0;
    function quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3) {
      if (reverse) [b, d] = [d, b];
      data!.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
    }
    let previous: Vector3[] | undefined;
    for (const [t, left, right] of path) {
      const row = bevel
        ? [
            skin(t, left, -0.0001),
            skin(t, mix(left, right, bevel), h),
            skin(t, mix(right, left, bevel), h),
            skin(t, right, -0.0001),
          ]
        : [skin(t, left, h), skin(t, right, h)];
      if (previous) {
        for (let i = 1; i < row.length; i++) quad(previous[i - 1], row[i - 1], row[i], previous[i]);
      } else if (bevel) quad(row[0], row[1], row[2], row[3]);
      previous = row;
    }
    if (bevel && previous) quad(previous[3], previous[2], previous[1], previous[0]);
  }

  band(
    skin: Skin,
    colour: number,
    h: number,
    start: number,
    end: number,
    left: number,
    right: number,
    lit = false,
  ) {
    this.strip(
      skin,
      colour,
      h,
      [
        [start, left, right],
        [end, left, right],
      ],
      0,
      lit,
    );
  }

  write(kit: RefitKit, length: number) {
    for (const [key, data] of this.batches) {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(data, 3));
      kit.part(geometry.scale(length, length, length), key & 0xffffff, key > 0xffffff);
    }
  }
}

const glass = 0x101e30,
  steel = 0x546375,
  silver = 0xb3c2d2,
  red = 0xb23a2c;

function turian(d: Trim, heavy: boolean) {
  const k = heavy ? 1.18 : 1;
  const root = 0.032 * k;
  for (const side of sides) {
    // Raised command gallery. Framed groups of narrow windows, with the
    // original forward viewport and axial fin left unobstructed.
    const gallery: Skin = (z, y, h) => new Vector3(side * (0.022 * k + h), 0.034 * k + y, z);
    d.strip(
      gallery,
      steel,
      0.001,
      [
        [-0.097, 0.004, 0.008],
        [-0.08, 0.002, 0.015],
        [0.04, 0.002, 0.014],
        [0.059, 0.006, 0.011],
      ],
      0.12,
    );
    d.strip(gallery, glass, 0.00125, [
      [-0.092, 0.005, 0.006],
      [-0.077, 0.004, 0.013],
      [0.04, 0.004, 0.012],
      [0.056, 0.006, 0.01],
    ]);
    for (let i = 0; i < 38; i++) {
      const z = -0.076 + i * 0.00325;
      if (i % 8 === 7) d.band(gallery, silver, 0.00145, z, z + 0.001, 0.003, 0.013);
      else if (i % 5 !== 3)
        d.band(gallery, i % 4 === 1 ? 0x6aa9d8 : 0x96dcff, 0.00155, z, z + 0.0019, 0.007, 0.009, true);
      if (heavy && i % 4 !== 2) d.band(gallery, 0x5793ac, 0.00155, z, z + 0.0015, 0.0048, 0.0059, true);
    }

    const roof: Skin = (z, x, h) =>
      new Vector3(side * x * k, 0.034 * k + 0.02 - (0.002 * (z + 0.1)) / 0.16 + h, z);
    d.strip(
      roof,
      steel,
      0.00055,
      [
        [-0.098, 0.01, 0.014],
        [-0.081, 0.007, 0.017],
        [0.043, 0.007, 0.017],
        [0.059, 0.012, 0.015],
      ],
      0.1,
    );
    for (let i = 0; i < 7; i++) {
      const z = -0.08 + i * 0.018;
      d.strip(
        roof,
        i % 3 === 1 ? 0x9dadbf : 0x8495aa,
        0.0012,
        [
          [z, 0.008, 0.014],
          [z + 0.004, 0.008, 0.016],
          [z + 0.016, 0.008, 0.016],
        ],
        0.13,
      );
      if (i < 2)
        for (let j = 0; j < 4; j++)
          d.band(roof, glass, 0.00135, z + 0.005 + j * 0.0026, z + 0.0062 + j * 0.0026, 0.009, 0.015);
    }

    const belt: Skin = (z, y, h) => new Vector3(side * (0.0362 * k + 0.0008 + h), 0.012 * k + y, z);
    d.band(belt, glass, 0.00018, -0.292, 0.093, -0.0036, 0.0028);
    d.band(belt, silver, 0.00029, -0.292, 0.093, 0.0033, 0.004);
    for (let i = 0; i < 18; i++) {
      const z = -0.29 + i * 0.021;
      d.strip(
        belt,
        steel,
        0.0006,
        [
          [z, -0.004, 0.004],
          [z + 0.002, -0.004, 0.004],
        ],
        0.18,
      );
      if (i % 4 === 0) d.band(belt, red, 0.00065, z + 0.003, z + 0.013, -0.0035, 0.0026);
      else
        for (let j = 0; j < 5; j++) {
          if ((i + j) % 4 === 2) continue;
          const a = z + 0.003 + j * 0.0033;
          d.band(belt, j === 3 ? 0x95caff : 0x598db8, 0.0005, a, a + 0.002, -0.001, 0.0007, true);
        }
    }

    // Matching armoured covers along the outside of each fork of the bow.
    for (const face of sides) {
      const upper = face > 0;
      const rail: Skin = (t, x, h) => {
        const half = upper ? mix(0.02 * k, 0.012, t) - 0.0033 : mix(0.022 * k, 0.012, t) - 0.0043;
        const y = upper
          ? mix(0.014 * k + 0.012, 0.012 * k + 0.008, t)
          : mix(0.016 * k + 0.016, 0.018 * k + 0.01, t);
        return new Vector3(side * x * half, face * (y + h), upper ? 0.12 + 0.24 * t : 0.1 + 0.34 * t);
      };
      d.strip(
        rail,
        glass,
        0.00045,
        [
          [0.25, 0.38, 0.5],
          [0.32, 0.15, 0.76],
          [0.88, 0.15, 0.76],
          [0.99, 0.43, 0.51],
        ],
        0.1,
      );
      d.band(rail, silver, 0.00052, 0.34, 0.88, 0.82, 0.94);
      for (let i = 0; i < 9; i++) {
        const u = 0.33 + i * 0.061;
        d.strip(
          rail,
          i === 7 ? red : steel,
          0.00105,
          [
            [u, 0.22, 0.53],
            [u + 0.01, 0.22, 0.69],
            [u + 0.053, 0.22, 0.69],
          ],
          0.16,
        );
        if (i % 3 === 0) d.band(rail, 0x91caff, 0.00124, u + 0.015, u + 0.034, 0.36, 0.52, true);
        else d.band(rail, 0x8a98a8, 0.0012, u + 0.013, u + 0.047, 0.36, 0.57);
      }

      // The main feather gets two separate edge treatments. The red field
      // is a second, thicker wing panel in the base model, with its own taper.
      const wing: Skin = (u, v, h) =>
        new Vector3(
          side * (root + 0.2 * u),
          -0.008 - 0.075 * u + face * (0.007 * (1 - 0.55 * u) + h * 0.36),
          -0.3 * u - v,
        );
      d.strip(
        wing,
        steel,
        0.001,
        [
          [0.22, 0.007, 0.019],
          [0.28, 0.004, 0.034],
          [0.88, 0.004, 0.034],
          [0.988, 0.006, 0.012],
        ],
        0.1,
      );
      d.strip(wing, glass, 0.00116, [
        [0.25, 0.012, 0.016],
        [0.32, 0.009, 0.023],
        [0.89, 0.009, 0.023],
        [0.96, 0.012, 0.014],
      ]);
      for (let i = 0; i < 16; i++) {
        const u = 0.3 + i * 0.0375;
        d.strip(
          wing,
          i % 4 === 1 ? 0xa7b4c1 : 0x8798ad,
          0.0018,
          [
            [u, 0.014, 0.019],
            [u + 0.01, 0.011, 0.026],
            [u + 0.033, 0.011, 0.026],
          ],
          0.18,
        );
        if (i % 3 === 0) d.band(wing, 0x94cbf5, 0.00196, u + 0.014, u + 0.029, 0.014, 0.018, true);
        else d.band(wing, glass, 0.00196, u + 0.014, u + 0.031, 0.015, 0.019);
      }
      // Trailing edge and the angular, dark wing-root shoulder.
      const aft: Skin = (u, v, h) => wing(u, 0.3 - 0.23 * u - v, h);
      d.strip(
        aft,
        steel,
        0.0006,
        [
          [0.25, 0.005, 0.013],
          [0.36, 0.005, 0.037],
          [0.6, 0.005, 0.025],
          [0.8, 0.005, 0.008],
        ],
        0.12,
      );
      for (let i = 0; i < 7; i++) {
        const u = 0.31 + i * 0.06;
        d.strip(
          aft,
          0xa8b5c6,
          0.00098,
          [
            [u, 0.009, 0.019],
            [u + 0.047, 0.009, 0.015],
          ],
          0.16,
        );
      }
      const shoulder: Skin = (u, v, h) =>
        new Vector3(
          side * (root - 0.002 + 0.05 * u),
          -0.008 - 0.019 * u + face * (0.009 * (1 - 0.55 * u) + h * 0.36),
          0.012 - 0.075 * u - v,
        );
      d.strip(
        shoulder,
        steel,
        0.001,
        [
          [0.12, 0.035, 0.24],
          [0.33, 0.012, 0.25],
          [0.68, 0.012, 0.209],
          [0.94, 0.016, 0.08],
        ],
        0.08,
      );
      d.strip(
        shoulder,
        glass,
        0.00135,
        [
          [0.24, 0.055, 0.16],
          [0.48, 0.027, 0.181],
          [0.79, 0.031, 0.099],
        ],
        0.09,
      );
      for (let i = 0; i < 10; i++) {
        const v = 0.049 + i * 0.009;
        d.strip(
          shoulder,
          0x778698,
          0.0021,
          [
            [0.33, v + 0.01, v + 0.014],
            [0.66 - i * 0.009, v, v + 0.004],
          ],
          0.22,
        );
      }
      const flash: Skin = (u, v, h) =>
        new Vector3(
          side * (root + 0.072 + 0.12 * u),
          -0.035 - 0.045 * u + face * (0.00875 * (1 - 0.55 * u) + h * 0.36),
          -0.148 - 0.18 * u - v,
        );
      d.strip(flash, 0x742a28, 0.00042, [
        [0.016, 0.005, 0.011],
        [0.88, 0.005, 0.011],
        [0.98, 0.005, 0.006],
      ]);
      d.strip(flash, 0xd95842, 0.00046, [
        [0.034, 0.013, 0.016],
        [0.83, 0.013, 0.016],
        [0.92, 0.013, 0.014],
      ]);
      for (let i = 0; i < 3; i++) {
        const u = 0.047 + i * 0.036;
        d.strip(flash, i === 0 ? silver : 0x802f2a, 0.00058, [
          [u, 0.038, 0.101],
          [u + 0.016, 0.047, 0.105],
        ]);
      }

      // Elevated wing and canted stabiliser, seen from above and astern.
      const lesser: Skin = (u, v, h) =>
        new Vector3(
          side * (root - 0.002 + 0.13 * u),
          0.022 * k + 0.04 * u + face * (0.005 * (1 - 0.55 * u) + h * 0.36),
          -0.12 - 0.2 * u - v,
        );
      d.strip(
        lesser,
        steel,
        0.00058,
        [
          [0.08, 0.01, 0.014],
          [0.25, 0.008, 0.031],
          [0.81, 0.008, 0.031],
          [0.98, 0.008, 0.012],
        ],
        0.14,
      );
      for (let i = 0; i < 9; i++) {
        const u = 0.22 + i * 0.075;
        d.strip(
          lesser,
          i === 6 ? red : 0xaab9cb,
          0.001,
          [
            [u, 0.013, 0.017],
            [u + 0.02, 0.013, 0.024],
            [u + 0.067, 0.013, 0.024],
          ],
          0.14,
        );
      }
      const sin = Math.sin(0.55),
        cos = Math.cos(0.55);
      const fin: Skin = (u, v, h) => {
        const t = face * (0.004 * (1 - 0.55 * u) + h * 0.36);
        return new Vector3(
          side * (0.018 * k + 0.085 * u * sin - t * cos),
          0.03 * k + 0.085 * u * cos + t * sin,
          -0.2 - 0.13 * u - v,
        );
      };
      d.strip(
        fin,
        steel,
        0.00067,
        [
          [0.17, 0.029, 0.119],
          [0.74, 0.021, 0.066],
          [0.96, 0.008, 0.04],
        ],
        0.09,
      );
      d.strip(fin, glass, 0.00085, [
        [0.21, 0.052, 0.097],
        [0.68, 0.034, 0.058],
        [0.86, 0.027, 0.031],
      ]);
      for (let i = 0; i < 9; i++) {
        const u = 0.31 + i * 0.047,
          v = 0.078 - 0.052 * u;
        d.band(fin, i % 3 === 0 ? 0x88bbdb : silver, 0.001, u, u + 0.02, v, v + 0.008, i % 3 === 0);
      }
      d.strip(fin, red, 0.00091, [
        [0.8, 0.011, 0.055],
        [0.87, 0.009, 0.05],
      ]);
    }
  }
}

const pearl = 0xded8ef,
  iris = 0x7a4fe0,
  violet = 0x55466e,
  ink = 0x261d3c,
  opal = 0xaaa1c3;

// Fore and aft stations, half-width, dorsal and ventral radii. Sample the
// *facets* of the twenty-sided lens so thin inlays don't float over the hull.
const lens = [
  [-0.43, 0.06, 0.03, 0.032],
  [-0.16, 0.11, 0.046, 0.052],
  [0.14, 0.096, 0.04, 0.046],
  [0.38, 0.05, 0.022, 0.028],
  [0.485, 0.014, 0.008, 0.01],
];
const quarter = Array.from({ length: 6 }, (_, i) => [
  Math.pow(Math.cos((i * Math.PI) / 10), 2 / 2.2),
  Math.pow(Math.sin((i * Math.PI) / 10), 2 / 2.2),
]);

function lensSurface(girth: number, side: number, face: number): Skin {
  return (z, sector, h) => {
    let i = 0;
    while (i < lens.length - 2 && z > lens[i + 1][0]) i++;
    const a = lens[i],
      b = lens[i + 1],
      f = (z - a[0]) / (b[0] - a[0]);
    const j = Math.floor(sector);
    const x = mix(quarter[j][0], quarter[j + 1][0], sector - j);
    const y = mix(quarter[j][1], quarter[j + 1][1], sector - j);
    const r = face > 0 ? 2 : 3;
    return new Vector3(
      side * x * (mix(a[1], b[1], f) * girth + h),
      face * y * (mix(a[r], b[r], f) * girth + h),
      z,
    );
  };
}

function blade(d: Trim, scale: number, turn: number, lift: number, z: number) {
  if (!scale) return;
  const c = Math.cos(turn),
    s = Math.sin(turn);
  for (const face of sides) {
    const leaf: Skin = (aft, x, h) => {
      const dx = lift + x * scale,
        dy = face * (0.006 + h) * scale;
      return new Vector3(c * dx - s * dy, s * dx + c * dy, z - aft * scale);
    };
    // A second, pearl-edged scimitar follows the leading spar. The original
    // violet leading edge and dark central vein run either side of this.
    const line = (t: number) => 0.092 + 0.172 * t + 0.007 * t * t;
    const curve = (lo: number, hi: number): Section[] =>
      Array.from({ length: 16 }, (_, i) => {
        const t = i / 15,
          w = 0.001 + 0.029 * Math.sin(t * Math.PI);
        return [t * 0.49 - 0.14, line(t) + lo * w, line(t) + hi * w];
      });
    d.strip(leaf, opal, 0.0016, curve(0, 1), 0.11);
    d.strip(leaf, pearl, 0.0019, curve(0.11, 0.74));
    d.strip(leaf, violet, 0.002, curve(0.65, 0.81));
    d.strip(leaf, iris, 0.0021, curve(0.81, 0.87));

    // Recessed, tapering gallery swept back into the trailing lobe.
    const vein: Skin = (u, v, h) =>
      leaf(0.024 + 0.328 * u, 0.034 + 0.156 * u + 0.026 * u * u + v * (0.01 + 0.028 * Math.sin(Math.PI * u)), h);
    const arc = (u: number, w: number, a = 0, b = 1): Section[] =>
      Array.from({ length: 16 }, (_, i) => [mix(a, b, i / 15), u, w]);
    d.strip(vein, violet, 0.0013, arc(0.02, 0.99), 0.1);
    d.strip(vein, ink, 0.00155, arc(0.12, 0.87, 0.04, 0.96));
    d.strip(vein, iris, 0.00167, arc(0.24, 0.36, 0.08, 0.93));
    d.strip(vein, pearl, 0.0017, arc(0.76, 0.8, 0.08, 0.91));
    for (let i = 0; i < 30; i++) {
      const u = 0.1 + i * 0.027;
      if (i % 6 === 5) d.band(vein, opal, 0.00184, u, u + 0.009, 0.1, 0.92);
      else if (i % 7 !== 2) d.band(vein, i % 3 === 0 ? 0xcdb8fa : 0x9b77df, 0.002, u, u + 0.014, 0.46, 0.61, true);
    }
    // Radial leaflets in the fan. Small gaps reveal the underlying plating.
    for (let i = 0; i < 5; i++) {
      const t = i * 0.029;
      d.strip(
        leaf,
        i % 2 === 0 ? opal : 0xbeb4d2,
        0.0014,
        [
          [0.163 + t, 0.051 + t, 0.054 + t],
          [0.21 + t * 0.75, 0.064 + t, 0.078 + t],
          [0.264 + t * 0.46, 0.067 + t, 0.093 + t],
          [0.295 + t * 0.4, 0.067 + t, 0.084 + t],
        ],
        0.13,
      );
    }
  }
}

function asari(d: Trim, k: number, lateral: number, dorsal: number, ventral: number, lights: number) {
  blade(d, lateral, 0, 0.04 * k, -0.04);
  blade(d, lateral, Math.PI, 0.04 * k, -0.04);
  blade(d, dorsal, Math.PI / 2, 0.012 * k, -0.06);
  blade(d, ventral, -Math.PI / 2, 0.014 * k, -0.02);
  for (const side of sides) {
    // A continuous lower observation level beneath the original rim lights.
    const low = lensSurface(k, side, -1);
    d.strip(
      low,
      violet,
      0.00075,
      [
        [-0.402, 0.45, 0.51],
        [-0.31, 0.24, 0.94],
        [-0.16, 0.22, 0.95],
        [0.14, 0.22, 0.95],
        [0.323, 0.32, 0.84],
        [0.38, 0.51, 0.57],
      ],
      0.09,
    );
    d.strip(low, ink, 0.001, [
      [-0.371, 0.46, 0.53],
      [-0.302, 0.36, 0.82],
      [-0.16, 0.36, 0.82],
      [0.14, 0.36, 0.82],
      [0.316, 0.4, 0.76],
      [0.355, 0.51, 0.54],
    ]);
    d.strip(low, iris, 0.00112, [
      [-0.331, 0.62, 0.65],
      [-0.16, 0.71, 0.78],
      [0.14, 0.71, 0.78],
      [0.322, 0.62, 0.65],
    ]);
    for (let i = 0; i < lights; i++) {
      const z = -0.308 + (0.61 * i) / lights,
        step = 0.61 / lights;
      if (i % 10 === 0) d.band(low, pearl, 0.00125, z, z + step * 0.28, 0.29, 0.87);
      else if (i % 6 !== 2)
        d.band(low, i % 4 === 0 ? 0xc9baf8 : 0x9476cc, 0.00129, z, z + step * 0.45, 0.47, 0.6, true);
    }
    for (const face of sides) {
      const shell = lensSurface(k, side, face);
      // Elongated arcing petals split around the dreadnought's collar.
      for (const [a, b] of [
        [-0.4, -0.16],
        [-0.155, 0.085],
        [0.12, 0.355],
      ]) {
        const path = (lo: number, hi: number): Section[] =>
          Array.from({ length: 13 }, (_, i) => {
            const t = i / 12,
              w = 0.02 + 0.62 * Math.sin(Math.PI * t);
            const centre = 2.17 + 0.25 * Math.sin((t - 0.35) * Math.PI);
            return [mix(a, b, t), centre + lo * w, centre + hi * w];
          });
        d.strip(shell, 0x9389ac, 0.00092, path(-0.92, 0.87), 0.07);
        d.strip(shell, pearl, 0.00116, path(-0.71, 0.72));
        d.strip(shell, opal, 0.00128, path(-0.65, 0.47));
        d.strip(shell, violet, 0.0014, path(-0.49, -0.38));
        d.strip(shell, iris, 0.00151, path(-0.39, -0.32));
      }
      // Thin pearl return lining the original axial groove.
      d.strip(shell, pearl, 0.00062, [
        [-0.387, 3.73, 3.78],
        [-0.16, 3.57, 3.7],
        [0.14, 3.57, 3.7],
        [0.35, 3.83, 3.88],
      ]);
      for (let i = 0; i < 10; i++) {
        const a = -0.345 + i * 0.056;
        d.strip(
          shell,
          opal,
          0.00093,
          [
            [a, 3.83, 3.96],
            [a + 0.015, 3.79, 4.31],
            [a + 0.044, 3.79, 4.28],
            [a + 0.05, 3.81, 3.95],
          ],
          0.12,
        );
        if (i % 3 === 0) d.band(shell, 0xb197e5, 0.00122, a + 0.016, a + 0.039, 3.94, 4.02, true);
      }
    }
    // Side returns on the forward glass; retain the original central pane.
    const roof = lensSurface(k, side, 1);
    d.strip(
      roof,
      violet,
      0.00126,
      [
        [0.252, 4.01, 4.08],
        [0.286, 3.68, 4.37],
        [0.309, 3.75, 4.26],
        [0.361, 4.34, 4.42],
      ],
      0.1,
    );
    d.strip(roof, ink, 0.00157, [
      [0.264, 4.01, 4.06],
      [0.289, 3.79, 4.29],
      [0.309, 3.86, 4.18],
      [0.34, 4.18, 4.22],
    ]);
    for (let i = 0; i < 7; i++) {
      const a = 0.279 + i * 0.005;
      d.band(roof, 0xc1a6ff, 0.00182, a, a + 0.003, 3.98, 4.08, true);
    }
  }
}

/**
 * The Rannoch shell is a family of overlapping lofts. Sample the outward
 * faces of the finished triangle soup, including the raised cheek pieces,
 * so the lines follow both courses of plating. The index lives only during
 * template creation. All three ships have mirrored, untransformed halves.
 */
function gethSkin(ship: BuiltShip, face: 'deck' | 'side' | 'keel') {
  type Triangle = [number, number, number, number, number, number, number, number, number];
  const rows: Triangle[][] = Array.from({ length: 128 }, () => []);
  const bin = (z: number) => Math.min(127, Math.max(0, Math.floor((z + 0.5) * 128)));
  const point = new Vector3();
  for (const mesh of ship.group.children) {
    if (!(mesh instanceof Mesh) || mesh.name === 'windows' || mesh.name === 'engine') continue;
    const p = mesh.geometry.getAttribute('position');
    const vertex = (i: number) => {
      const { x, y, z } = point.fromBufferAttribute(p, i).divideScalar(ship.lengthUnits);
      return face === 'side' ? new Vector3(z, y, x) : new Vector3(z, x, face === 'deck' ? y : -y);
    };
    for (let i = 0; i < p.count; i += 3) {
      const a = vertex(i),
        b = vertex(i + 1),
        c = vertex(i + 2);
      const lo = bin(Math.min(a.x, b.x, c.x)),
        hi = bin(Math.max(a.x, b.x, c.x));
      b.sub(a);
      c.sub(a);
      const area = b.x * c.y - c.x * b.y;
      if (Math.abs(area) < 1e-10) continue;
      const triangle: Triangle = [a.x, a.y, a.z, c.y / area, -c.x / area, b.z, -b.y / area, b.x / area, c.z];
      for (let row = lo; row <= hi; row++) rows[row].push(triangle);
    }
  }
  return (z: number, u: number, h: number, side: number): Vector3 => {
    // Opposite halves have different triangle diagonals even on a
    // symmetrical loft. Sample both sides independently at the joins.
    let surface = -Infinity;
    const lane = face === 'side' ? u : side * u;
    const normal = face === 'side' ? side : 1;
    for (const t of rows[bin(z)]) {
      const x = z - t[0],
        y = lane - t[1];
      const b = x * t[3] + y * t[4],
        c = x * t[6] + y * t[7];
      if (b >= -1e-6 && c >= -1e-6 && b + c <= 1.000001) surface = Math.max(surface, normal * (t[2] + t[5] * b + t[8] * c));
    }
    if (!Number.isFinite(surface)) throw Error('Geth detail outside ' + face + ' at ' + z + ', ' + u);
    if (face === 'side') return new Vector3(side * (surface + h), u, z);
    return new Vector3(side * u, (face === 'deck' ? 1 : -1) * (surface + h), z);
  };
}

type GethPath = [number, number][];
function geth(d: Trim, ship: BuiltShip, id: string) {
  const dread = id === 'geth_dreadnought',
    escort = id === 'geth_frigate';
  const deck = gethSkin(ship, 'deck'),
    flank = gethSkin(ship, 'side'),
    keel = gethSkin(ship, 'keel');
  const seam = dread ? 0x1b1d2a : 0x566379,
    lip = dread ? 0x666878 : 0xa7abb8,
    bus = 0x232233;
  const violet = dread ? 0x888edd : 0x7caed8,
    ice = 0xb4c4ff;
  const span = dread ? 1 : 0.75;
  for (const side of sides) {
    // Follow the tangents of the actual shell instead of projecting a
    // flat decal across the waist. All dimensions are fractions of length.
    function mark(surface: typeof deck, points: GethPath, width: number, colour = seam, relief = 0.00065, lit = false) {
      for (let i = 1; i < points.length; i++) {
        const [z, u] = points[i - 1],
          [z1, u1] = points[i];
        const dz = z1 - z,
          du = u1 - u,
          length = Math.hypot(dz, du);
        const skin: Skin = (t, v, h) => surface(z + t * dz - (v * du) / length, u + t * du + (v * dz) / length, h, side);
        const steps = Math.ceil(length / (escort ? 0.008 : 0.005));
        const rows: Section[] = [];
        for (let j = 0; j <= steps; j++) rows.push([j / steps, -width * 0.4, width * 0.4]);
        d.strip(skin, colour, relief, rows, 0, lit);
      }
    }
    // A field of gently crowned scales with folded edges. Subdivide each
    // plate across its width to follow the changing radius of the shoulder.
    function scale(path: Section[], colour: number, height = 0.002) {
      const rows: Section[] = [];
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1],
          b = path[i];
        const steps = Math.ceil(Math.abs(a[0] - b[0]) / 0.007);
        for (let j = 0; j < steps; j++) rows.push([mix(a[0], b[0], j / steps), mix(a[1], b[1], j / steps), mix(a[2], b[2], j / steps)]);
      }
      rows.push(path[path.length - 1]);
      const skin: Skin = (t, u, h) => {
        const i = Math.round(t),
          [z, a, b] = rows[i];
        const crown = Math.sin(Math.PI * u) * Math.sin((Math.PI * i) / (rows.length - 1));
        return deck(z, mix(a, b, u), h + height * crown, side);
      };
      const edges = [0, 0.1, 0.34, 0.66, 0.9, 1];
      for (let i = 1; i < edges.length; i++)
        d.strip(
          skin,
          i === 1 || i === edges.length - 1 ? seam : colour,
          0.00079,
          rows.map((_, j) => [j, edges[i - 1], edges[i]]),
        );
    }
    const shell = (path: GethPath) => path.map(([z, x]): [number, number] => [z, x * span]);
    const bank = (surface: typeof deck, z: number, u: number, slope: number, n: number) => {
      const a: [number, number] = [z, u],
        b: [number, number] = [z - n * 0.0045, u - slope * n * 0.0045];
      mark(surface, [a, b], 0.0055, bus, 0.001);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.2) * 0.0045;
        mark(
          surface,
          [
            [z - t, u - t * slope],
            [z - t - 0.0023, u - (t + 0.0023) * slope],
          ],
          0.0023,
          i % 3 ? violet : ice,
          0.00145,
          true,
        );
      }
    };

    const casing = dread ? 0x505260 : 0xb2bdcb;
    const ceramic = dread ? 0x454957 : 0xd4d7de;
    // The frigate has two unbroken aft blades. The large hulls carry
    // overlapping shoulder plates and a separate shield over the spine.
    if (!escort) {
      scale([[0.218, 0.003, 0.005], [0.174, 0.002, 0.021], [0.122, 0.002, 0.026], [0.067, 0.002, 0.028], [0.038, 0.001, 0.019], [0.026, 0.001, 0.004]], casing);
      scale([[0.018, 0.002, 0.024], [-0.047, 0.002, 0.025], [-0.094, 0.001, 0.018], [-0.134, 0.001, 0.004]], ceramic);
      scale(
        [
          [0.215, 0.046, 0.048],
          [0.199, 0.053, 0.082],
          [0.153, 0.093, 0.119],
          [0.138, 0.1, 0.119],
          [0.124, 0.105, 0.111],
        ].map(([z, a, b]) => [z, a * span, b * span]),
        ceramic,
      );
      scale(
        [
          [0.114, 0.095, 0.098],
          [0.095, 0.094, 0.114],
          [0.048, 0.092, 0.117],
          [0.02, 0.086, 0.11],
          [0.009, 0.09, 0.093],
        ].map(([z, a, b]) => [z, a * span, b * span]),
        casing,
      );
      scale([[-0.039, 0.034, 0.042], [-0.068, 0.031, 0.058], [-0.099, 0.025, 0.063], [-0.143, 0.022, 0.042], [-0.178, 0.034, 0.04]], casing);
      scale([[-0.185, 0.044, 0.056], [-0.209, 0.032, 0.078], [-0.232, 0.046, 0.082]], ceramic);
    } else {
      scale([[0.219, 0.042, 0.047], [0.183, 0.041, 0.081], [0.147, 0.057, 0.079]], ceramic);
      scale([[0.1, 0.042, 0.087], [0.057, 0.036, 0.071], [0.018, 0.044, 0.047]], casing);
    }
    scale([[-0.301, 0.042, 0.062], [-0.329, 0.037, 0.077], [-0.36, 0.044, 0.068], [-0.405, 0.027, 0.029]], casing);
    scale([[-0.426, 0.001, 0.023], [-0.45, 0.001, 0.036], [-0.482, 0.002, 0.006]], ceramic);
    // MEIMG-047 / 051. Wing-like recesses to each side of the axial
    // shell, with individual blue emitters seated down inside the returns.
    if (!escort) {
      const edge = shell([
        [0.194, 0.032],
        [0.17, 0.061],
        [0.139, 0.087],
        [0.053, 0.091],
        [0.022, 0.076],
      ]);
      mark(deck, edge, 0.017, bus);
      mark(deck, edge, 0.008, lip, 0.0011);
      mark(deck, shell([[0.241, 0.045], [0.221, 0.043], [0.193, 0.063], [0.154, 0.092]]), 0.0028);
      mark(deck, shell([[0.218, 0.044], [0.165, 0.038], [0.072, 0.046], [0.016, 0.038]]), 0.0025);
      mark(deck, shell([[0.251, 0.001], [0.248, 0.046], [0.234, 0.079], [0.203, 0.112]]), 0.005);
      mark(deck, shell([[0.294, 0.001], [0.281, 0.052], [0.252, 0.093]]), 0.0035);
      mark(deck, shell([[0.136, 0.089], [0.124, 0.118], [0.092, 0.123]]), 0.0032);
      mark(deck, [[0.122, 0.003], [0.123, 0.025], [0.118, 0.038]], 0.0025, seam, 0.0032);
      bank(deck, 0.112, 0.067 * span, 0.01, 6);
      bank(deck, 0.165, 0.055 * span, -0.34, 5);
      bank(deck, -0.032, 0.014, -0.035, 4);
      // The yoke mates to a tapered two-part cowling.
      mark(deck, [[0.305, 0.013], [0.34, 0.014], [0.365, 0.025], [0.382, 0.034]], 0.004);
      mark(deck, [[0.357, 0.003], [0.381, 0.021], [0.405, 0.027], [0.424, 0.037]], 0.0028);
      mark(deck, [[0.434, 0.003], [0.446, 0.019], [0.47, 0.021]], 0.0025);
      for (const z of [0.364, 0.378, 0.392])
        mark(deck, [[z, 0.014], [z + 0.005, 0.014]], 0.005, bus);
    } else {
      mark(deck, shell([[0.279, 0.001], [0.246, 0.07], [0.14, 0.12], [0.044, 0.09]]), 0.0035);
      mark(deck, shell([[0.253, 0.006], [0.194, 0.043], [0.09, 0.064], [0.018, 0.06]]), 0.004);
      bank(deck, 0.125, 0.068, 0.06, 5);
    }

    // Segmentation changes direction across the waist. The cruiser has a
    // shorter diagonal return and opens toward the broad rear fan.
    mark(deck, shell([[0.02, 0.039], [0.019, 0.072], [-0.012, 0.1], [-0.033, 0.115]]), 0.0035);
    mark(deck, [[0.026, 0.028], [-0.079, 0.028], [-0.145, 0.014], [-0.184, 0.022], [-0.204, 0.039]], 0.0017);
    mark(deck, [[0.005, 0.044], [-0.053, 0.049], [-0.131, escort ? 0.067 : 0.074], [-0.153, escort ? 0.071 : 0.081]], 0.004, bus);
    mark(deck, [[-0.124, 0.001], [-0.145, 0.034], [-0.19, 0.06], [-0.223, 0.075]], 0.003);
    mark(deck, [[-0.231, 0.001], [-0.244, 0.013], [-0.284, 0.016], [-0.301, 0.043], [-0.323, 0.071]], 0.0024);
    mark(deck, [[-0.284, 0.016], [-0.301, 0.009], [-0.32, 0.027], [-0.358, 0.037], [-0.393, 0.032], [-0.418, 0.018], [-0.424, 0.001]], 0.0021);
    mark(deck, [[-0.377, 0.058], [-0.403, 0.05], [-0.427, 0.023]], 0.0025);
    if (dread) {
      mark(deck, [[-0.19, 0.001], [-0.199, 0.012], [-0.215, 0.024], [-0.239, 0.013], [-0.245, 0.001]], 0.006, bus);
      bank(deck, -0.167, 0.047, -0.16, 7);
    }

    // Rannoch exterior (MEIMG-306): broken strings of violet under the
    // shoulder. Several tight clusters instead of crew-scale windows.
    mark(flank, [[0.288, -0.007], [0.212, -0.014], [0.17, -0.008], [0.117, -0.01], [0.079, -0.025], [0.018, -0.029]], 0.007, bus);
    mark(flank, [[0.241, -0.01], [0.208, 0.014], [0.156, 0.018], [0.123, -0.01]], 0.002);
    mark(flank, [[0.123, -0.01], [0.075, 0.011], [0.007, 0.013], [-0.018, -0.006], [-0.11, -0.032]], 0.0027);
    mark(flank, [[0.043, -0.036], [-0.036, -0.044], [-0.11, -0.032], [-0.185, -0.039]], 0.005, bus);
    mark(flank, [[-0.199, -0.032], [-0.225, -0.035], [-0.256, -0.03], [-0.307, -0.036], [-0.371, -0.05]], 0.003);
    bank(flank, 0.265, -0.01, 0.095, 7);
    bank(flank, 0.2, -0.012, -0.12, 6);
    bank(flank, 0.116, -0.012, 0.375, 7);
    bank(flank, 0.047, -0.026, 0.08, 5);
    bank(flank, -0.025, -0.042, -0.125, 6);
    bank(flank, -0.223, -0.034, -0.09, 4);
    mark(keel, [[0.268, 0.019], [0.227, 0.054], [0.176, 0.065], [0.099, 0.041], [0.029, 0.039], [-0.006, 0.016]], 0.004);
    mark(keel, [[0.217, 0.002], [0.198, 0.033], [0.162, 0.044], [0.099, 0.032], [0.065, 0.002]], 0.003);
    mark(keel, [[-0.063, 0.01], [-0.095, 0.039], [-0.172, 0.041], [-0.202, 0.027], [-0.22, 0.004]], 0.003);
    bank(keel, 0.199, 0.023, -0.19, 5);
    bank(keel, 0.011, 0.022, 0.017, 4);
  }
}

export function alienRefit(id: string, ship: BuiltShip, k: RefitKit): boolean {
  const d = new Trim();
  switch (id) {
    case 'geth_dreadnought':
    case 'geth_cruiser':
    case 'geth_frigate':
      geth(d, ship, id);
      break;
    case 'turian_cruiser':
      turian(d, false);
      break;
    case 'turian_dreadnought':
      turian(d, true);
      break;
    case 'asari_frigate':
      asari(d, 1.2, 0.32, 0, 0.54, 48);
      break;
    case 'asari_cruiser':
      asari(d, 1, 0.51, 0.25, 0.76, 90);
      break;
    case 'asari_dreadnought':
      asari(d, 1.15, 0.66, 0.8, 0.6, 132);
      break;
    default:
      return false;
  }
  // fitToLength can enlarge the Turian template by 0.5% at its tolerance
  // boundary. The bow datum scales with it, unlike the nominal class length.
  const length = id.startsWith('turian_') && ship.muzzle ? ship.muzzle.z / 0.47 : ship.lengthUnits;
  d.write(k, length);
  return true;
}
