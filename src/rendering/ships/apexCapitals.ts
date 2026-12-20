import * as THREE from 'three';
import { at, zCylinder } from '../geometry';
import { assemble, newParts, type Parts } from './alliance';
import { loft, type LoftStation } from './loft';
import type { BuiltShip } from './types';

/**
 * APEX original alternate-timeline capital designs.
 *
 * Each has its own station plan, silhouette, negative space and engine layout.
 * Shared construction vocabulary (painted faceted plate, exposed structural
 * seams, flared engine nacelles, small navigation windows) establishes lineage
 * without making the fleet a set of scaled-up copies. Geometry remains merged
 * into the five existing material batches; no new draw calls per ship.
 *
 * Coordinates below are dimensionless shares of length; +Z is forward.
 */
type Variant = 'omaha' | 'aegis' | 'valkyrie' | 'titan' | 'black';
type Layer = keyof Parts;
type Station = readonly [z: number, w: number, top: number, bottom: number, y?: number, x?: number];
type Drive = readonly [x: number, y: number, r: number, start: number];
export interface CapitalPlan {
  length: number;
  name: string;
  spine: Station[];
  shoulder: Station[];
  fairing: Station[];
  nose: Station[];
  bridge: Station[];
  drivePairs: Drive[];
  muzzleY: number;
}

const PLANS: Record<Variant, CapitalPlan> = {
  // Thick armoured prow, forward mass and lower armoured cheeks.
  omaha: {
    length: 18,
    name: 'SSV Omaha - Systems Alliance / APEX',
    spine: [
      [-0.46, 0.065, 0.043, 0.04],
      [-0.37, 0.086, 0.057, 0.058],
      [-0.13, 0.096, 0.063, 0.066],
      [0.14, 0.108, 0.061, 0.058],
      [0.35, 0.086, 0.047, 0.047],
      [0.44, 0.038, 0.021, 0.023],
    ],
    shoulder: [
      [-0.45, 0.035, 0.036, 0.034, -0.01, 0.116],
      [-0.27, 0.064, 0.041, 0.052, -0.015, 0.125],
      [0.02, 0.062, 0.05, 0.058, -0.01, 0.128],
      [0.19, 0.058, 0.045, 0.05, -0.016, 0.116],
      [0.37, 0.029, 0.025, 0.025, -0.02, 0.094],
      [0.45, 0.012, 0.012, 0.012, -0.027, 0.083],
    ],
    fairing: [
      [-0.11, 0.032, 0.013, 0.013, 0.053, 0.089],
      [0.05, 0.054, 0.023, 0.02, 0.054, 0.083],
      [0.25, 0.038, 0.02, 0.019, 0.045, 0.078],
      [0.37, 0.012, 0.012, 0.01, 0.035, 0.06],
    ],
    nose: [
      [0.14, 0.042, 0.031, 0.035, -0.019],
      [0.28, 0.045, 0.035, 0.039, -0.019],
      [0.43, 0.034, 0.025, 0.029, -0.019],
      [0.453, 0.022, 0.022, 0.022, -0.019],
    ],
    bridge: [
      [-0.23, 0.036, 0.026, 0.009, 0.074],
      [-0.136, 0.049, 0.035, 0.022, 0.077],
      [0.04, 0.037, 0.026, 0.011, 0.078],
      [0.09, 0.022, 0.018, 0.008, 0.074],
    ],
    drivePairs: [
      [0.04, 0.029, 0.026, -0.31],
      [0.115, 0.008, 0.027, -0.32],
      [0.133, -0.055, 0.021, -0.33],
    ],
    muzzleY: -0.019,
  },
  // Expeditionary fleet command: wide aft wings and high forward command bridge.
  aegis: {
    length: 16.5,
    name: 'Aegis-pattern command dreadnought (Apex AU)',
    spine: [
      [-0.465, 0.052, 0.039, 0.035],
      [-0.33, 0.077, 0.048, 0.035],
      [-0.12, 0.064, 0.048, 0.037],
      [0.12, 0.067, 0.053, 0.035],
      [0.3, 0.04, 0.039, 0.021],
      [0.46, 0.013, 0.014, 0.01],
    ],
    shoulder: [
      [-0.46, 0.05, 0.03, 0.028, -0.025, 0.155],
      [-0.31, 0.055, 0.036, 0.034, -0.026, 0.18],
      [-0.14, 0.052, 0.024, 0.03, -0.027, 0.15],
      [0.03, 0.032, 0.015, 0.023, -0.016, 0.11],
      [0.16, 0.012, 0.009, 0.012, -0.009, 0.071],
    ],
    fairing: [
      [-0.451, 0.021, 0.023, 0.016, 0.004, 0.169],
      [-0.347, 0.041, 0.051, 0.02, 0.011, 0.189],
      [-0.225, 0.021, 0.026, 0.016, 0.012, 0.143],
      [-0.136, 0.011, 0.009, 0.016, 0.007, 0.12],
    ],
    nose: [
      [0.31, 0.025, 0.018, 0.023, -0.025],
      [0.44, 0.018, 0.018, 0.017, -0.025],
      [0.463, 0.012, 0.011, 0.012, -0.025],
    ],
    bridge: [
      [-0.08, 0.034, 0.031, 0.013, 0.061],
      [0.01, 0.044, 0.052, 0.011, 0.066],
      [0.124, 0.041, 0.049, 0.024, 0.066],
      [0.21, 0.018, 0.019, 0.035, 0.066],
    ],
    drivePairs: [
      [0.044, 0.018, 0.022, -0.3],
      [0.139, -0.027, 0.025, -0.34],
      [0.193, -0.031, 0.023, -0.34],
    ],
    muzzleY: -0.025,
  },
  // Split forward lances around a clear recessed core; compact aft drive wing.
  valkyrie: {
    length: 20.2,
    name: 'SSV Normandy Valkyrie - Systems Alliance / APEX',
    spine: [
      [-0.46, 0.066, 0.045, 0.05],
      [-0.3, 0.084, 0.047, 0.045],
      [-0.1, 0.056, 0.041, 0.036],
      [0.11, 0.028, 0.026, 0.025],
      [0.22, 0.018, 0.015, 0.015],
    ],
    shoulder: [
      [-0.46, 0.027, 0.029, 0.039, -0.012, 0.102],
      [-0.26, 0.057, 0.03, 0.04, -0.017, 0.113],
      [-0.06, 0.044, 0.023, 0.03, -0.023, 0.115],
      [0.2, 0.032, 0.018, 0.02, -0.02, 0.108],
      [0.39, 0.028, 0.015, 0.019, -0.01, 0.084],
      [0.5, 0.012, 0.01, 0.012, -0.005, 0.076],
    ],
    fairing: [
      [0.08, 0.013, 0.01, 0.013, -0.019, 0.086],
      [0.26, 0.016, 0.014, 0.016, -0.021, 0.083],
      [0.495, 0.008, 0.009, 0.008, -0.016, 0.057],
    ],
    nose: [
      [0.05, 0.03, 0.031, 0.026, -0.024],
      [0.26, 0.027, 0.029, 0.025, -0.025],
      [0.39, 0.038, 0.034, 0.031, -0.025],
      [0.431, 0.032, 0.024, 0.024, -0.025],
    ],
    bridge: [
      [-0.3, 0.034, 0.021, 0.016, 0.06],
      [-0.24, 0.043, 0.034, 0.021, 0.064],
      [-0.105, 0.035, 0.024, 0.019, 0.057],
      [-0.06, 0.018, 0.009, 0.007, 0.051],
    ],
    drivePairs: [
      [0.025, 0.022, 0.022, -0.32],
      [0.085, -0.016, 0.024, -0.31],
      [0.134, -0.025, 0.022, -0.33],
    ],
    muzzleY: -0.025,
  },
  // Titan. The high blade and the two low keels have independent sheer
  // lines. Leave space for the KRONOS spine and its nine frames between them.
  titan: {
    length: 52,
    name: 'Titan-class hyper-dreadnought - Systems Alliance / APEX',
    spine: [
      [-0.452, 0.048, 0.018, 0.021, 0.039],
      [-0.350, 0.054, 0.028, 0.027, 0.040],
      [-0.130, 0.055, 0.032, 0.029, 0.040],
      [0.082, 0.046, 0.029, 0.027, 0.038],
      [0.254, 0.039, 0.024, 0.023, 0.036],
      [0.387, 0.032, 0.020, 0.017, 0.034],
      [0.443, 0.023, 0.013, 0.013, 0.029],
      [0.454, 0.016, 0.006, 0.008, 0.027],
    ],
    shoulder: [
      [-0.457, 0.039, 0.028, 0.026, -0.058, 0.111],
      [-0.372, 0.046, 0.035, 0.033, -0.057, 0.119],
      [-0.269, 0.047, 0.034, 0.036, -0.054, 0.120],
      [-0.164, 0.038, 0.030, 0.035, -0.052, 0.113],
      [0.033, 0.025, 0.022, 0.025, -0.043, 0.091],
      [0.191, 0.017, 0.014, 0.019, -0.034, 0.075],
      [0.282, 0.010, 0.010, 0.011, -0.029, 0.060],
      [0.335, 0.004, 0.005, 0.005, -0.025, 0.044],
    ],
    fairing: [
      [-0.376, 0.014, 0.011, 0.012, -0.014, 0.027],
      [-0.157, 0.014, 0.016, 0.016, -0.014, 0.023],
      [0.182, 0.013, 0.014, 0.014, -0.014, 0.022],
      [0.367, 0.008, 0.010, 0.010, -0.014, 0.019],
      [0.407, 0.003, 0.006, 0.006, -0.014, 0.018],
    ],
    nose: [
      [-0.452, 0.023, 0.038, 0.022, -0.014],
      [-0.328, 0.026, 0.041, 0.025, -0.014],
      [0.112, 0.023, 0.021, 0.021, -0.014],
      [0.361, 0.018, 0.017, 0.017, -0.014],
      [0.448, 0.015, 0.015, 0.015, -0.014],
    ],
    bridge: [
      [-0.324, 0.022, 0.017, 0.014, 0.072],
      [-0.251, 0.037, 0.031, 0.018, 0.075],
      [-0.154, 0.033, 0.026, 0.015, 0.074],
      [-0.071, 0.023, 0.008, 0.009, 0.071],
      [0.006, 0.014, 0.003, 0.006, 0.068],
    ],
    drivePairs: [
      [0.016, 0.038, 0.014, -0.366],
      [0.048, 0.038, 0.013, -0.360],
      [0.089, -0.062, 0.017, -0.353],
      [0.131, -0.062, 0.017, -0.353],
      [0.110, -0.025, 0.016, -0.344],
    ],
    muzzleY: -0.014,
  },
  // Black Fleet refit is a lower, faceted strike hull,
  // with separate swept cheek fairings rather than Alliance paint swapped.
  black: {
    length: 18,
    name: 'SSV Omaha - Cerberus Black Fleet / APEX',
    spine: [
      [-0.46, 0.062, 0.035, 0.04],
      [-0.29, 0.081, 0.045, 0.045],
      [-0.06, 0.097, 0.05, 0.048],
      [0.19, 0.083, 0.044, 0.042],
      [0.41, 0.035, 0.022, 0.023],
      [0.48, 0.012, 0.009, 0.01],
    ],
    shoulder: [
      [-0.46, 0.041, 0.029, 0.036, -0.018, 0.155],
      [-0.31, 0.055, 0.037, 0.04, -0.014, 0.148],
      [-0.06, 0.066, 0.042, 0.042, -0.02, 0.14],
      [0.14, 0.043, 0.027, 0.03, -0.022, 0.112],
      [0.37, 0.02, 0.016, 0.019, -0.023, 0.077],
      [0.441, 0.007, 0.008, 0.008, -0.023, 0.067],
    ],
    fairing: [
      [-0.45, 0.015, 0.028, 0.028, 0.016, 0.193],
      [-0.27, 0.039, 0.028, 0.033, 0.015, 0.181],
      [-0.08, 0.035, 0.021, 0.033, 0.009, 0.174],
      [0.18, 0.016, 0.014, 0.016, -0.006, 0.129],
    ],
    nose: [
      [0.17, 0.04, 0.028, 0.035, -0.024],
      [0.35, 0.045, 0.026, 0.031, -0.024],
      [0.46, 0.034, 0.019, 0.022, -0.024],
      [0.469, 0.019, 0.015, 0.017, -0.024],
    ],
    bridge: [
      [-0.31, 0.025, 0.017, 0.02, 0.06],
      [-0.23, 0.044, 0.029, 0.022, 0.06],
      [-0.03, 0.03, 0.019, 0.016, 0.058],
      [0.04, 0.015, 0.008, 0.005, 0.051],
    ],
    drivePairs: [
      [0.043, 0.01, 0.024, -0.31],
      [0.111, -0.024, 0.026, -0.33],
      [0.174, -0.026, 0.022, -0.33],
    ],
    muzzleY: -0.024,
  },
};

// Close-range fittings share the same breakpoints as the underlying loft.
const variants: Partial<Record<string, Variant>> = {
  alliance_omaha: 'omaha',
  alliance_aegis_command: 'aegis',
  alliance_valkyrie: 'valkyrie',
  alliance_titan: 'titan',
  cerberus_omaha: 'black',
};
export function apexPlan(id: string): CapitalPlan | undefined {
  const variant = Object.hasOwn(variants, id) ? variants[id] : undefined;
  return variant && PLANS[variant];
}

const stations = (rows: Station[], side = 1): LoftStation[] =>
  rows.map(([z, w, top, bottom, y, x]) => ({ z, w, top, bottom, y, x: x === undefined ? undefined : side * x }));
const body = (rows: Station[], side = 1, chamfer = 0.38) => loft(stations(rows, side), { section: 'chamfer', chamfer });
const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  at(new THREE.BoxGeometry(w, h, d), x, y, z);
function sample(rows: Station[], z: number): Station {
  let i = 0;
  while (i < rows.length - 2 && z > rows[i + 1][0]) i++;
  const a = rows[i],
    b = rows[i + 1],
    t = THREE.MathUtils.clamp((z - a[0]) / (b[0] - a[0]), 0, 1);
  const lerp = (j: number) => THREE.MathUtils.lerp(a[j] ?? 0, b[j] ?? 0, t);
  return [z, lerp(1), lerp(2), lerp(3), lerp(4), lerp(5)];
}

type Add = (layer: Layer, shape: THREE.BufferGeometry) => void;

// The same clipped station profile supplies the raised armour, the colour
// flashes following it, and the recessed runs between armour courses.
function course(
  rows: Station[],
  side: number,
  from: number,
  to: number,
  offset: number,
  width: number,
  rise: number,
  depth: number,
  under = false,
): THREE.BufferGeometry {
  const zs = [from, ...rows.map((r) => r[0]).filter((z) => z > from && z < to), to];
  const band = zs.map((z): Station => {
    const [, w, top, bottom, y = 0, x = 0] = sample(rows, z);
    const surface = under ? y - bottom - rise : y + top + rise;
    return [z, w * width, depth, depth, surface, x + offset * w];
  });
  if (depth > 0.004) return body(band, side, 0.35);

  // The back of the trim sits inside its parent skin. Keep only the outer
  // face, two lips and the end returns, with the winding reversed below.
  const p: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => {
    if (under) p.push(...a, ...c, ...b, ...a, ...d, ...c);
    else p.push(...a, ...b, ...c, ...a, ...c, ...d);
  };
  const edges = band.map(([z, w, , , y = 0, x = 0]) => {
    const outer = y + (under ? -depth : depth);
    const inner = y - (under ? -depth : depth);
    return [
      [side * x - w, outer, z],
      [side * x + w, outer, z],
      [side * x - w, inner, z],
      [side * x + w, inner, z],
    ];
  });
  for (let i = 1; i < edges.length; i++) {
    const [a, b, c, d] = edges[i - 1],
      [e, f, g, h] = edges[i];
    quad(a, e, f, b);
    quad(c, g, e, a);
    quad(b, f, h, d);
    if (i === 1) quad(c, a, b, d);
    if (i === edges.length - 1) quad(e, g, h, f);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  return g;
}

/** The lighted decks are only visible from outside. A pair of triangles
 * replaces a twelve-triangle box for each pane, with a black belt beneath. */
function windows(rows: Station[], side: number, count: number, levels: number[], inset: number, height: number) {
  const p: number[] = [];
  const from = rows[0][0] + 0.022,
    to = rows.at(-1)![0] - 0.035;
  const step = (to - from) / count;
  for (let i = 0; i < count; i++) {
    const z = from + step * i;
    for (const [level, shift] of levels.entries()) {
      if ((i + level) % 11 === 3) continue;
      const a = z + step * 0.08,
        b = z + step * ((i + level) % 5 === 1 ? 0.82 : 0.53);
      const pair = (at: number) => {
        const [, w, , , y = 0, x = 0] = sample(rows, at);
        const px = side * (x + w - inset + 0.00045);
        return [
          [px, y + shift, at],
          [px, y + shift + height, at],
        ];
      };
      const [lo, hi] = pair(side > 0 ? a : b),
        [nextLo, nextHi] = pair(side > 0 ? b : a);
      p.push(...lo, ...hi, ...nextHi, ...lo, ...nextHi, ...nextLo);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  return g;
}

/** Independent upper and lower armour lips expose a continuous shadow line.
 * Only the solid casing and the internal belt survive reduced detail. */
function shoulder(add: Add, rows: Station[], side: number, variant: Variant) {
  const gap = 0.006, inset = 0.003;
  add(
    'hullDark',
    body(
      rows.map(([z, w, , , y, x]) => [z, Math.max(w - inset, 0.002), gap * 1.6, gap * 1.6, y, x]),
      side,
      0.14,
    ),
  );
  add(
    'hull',
    body(
      rows.map(([z, w, top, , y = 0, x]) => [z, w, top, 0.001, y + gap, x]),
      side,
      0.6,
    ),
  );
  add(
    'hull',
    body(
      rows.map(([z, w, , bottom, y = 0, x]) => [z, w, 0.001, bottom, y - gap, x]),
      side,
      0.6,
    ),
  );
  add(
    'windows',
    windows(rows, side, 44, [-0.001], inset, 0.0022),
  );

  const paint = variant === 'black' ? 'hullDark' : 'hull';
  const end = Math.min(0.29, rows.at(-1)![0] - 0.036);
  add('hullDark', course(rows, side, -0.402, end, 0, 0.36, gap, 0.003));
  add('accent', course(rows, side, -0.389, end - 0.015, 0.09, 0.16, gap + 0.003, 0.0014));
  add(paint, course(rows, side, -0.396, end - 0.04, -0.33, 0.14, gap + 0.004, 0.004));
  add('hullDark', course(rows, side, -0.345, end, 0, 0.37, gap + 0.001, 0.003, true));
  add('accent', course(rows, side, -0.19, end - 0.016, 0.16, 0.09, gap + 0.005, 0.0015, true));

  // Vertical closures in the shadow line between the outer skins.
  for (let j = 0; j < 8; j++) {
    const z = -0.378 + (j * (end + 0.35)) / 8;
    const [, w, , , y = 0, x = 0] = sample(rows, z);
    add(j === 2 || j === 5 ? 'accent' : paint, box(0.009, gap * 2.7, 0.009, side * (x + w - 0.003), y, z));
  }
}

function outlet(add: Add, x: number, y: number, r: number, start: number) {
  add(
    'hullDark',
    body(
      [
        [start, r * 0.56, r * 0.55, r * 0.55, y, x],
        [-0.406, r * 1.14, r * 1.1, r * 1.1, y, x],
        [-0.464, r * 1.09, r * 1.06, r * 1.06, y, x],
      ],
      1,
      0.53,
    ),
  );
  add('hullDark', at(zCylinder(r * 1.03, r, 0.04, 12, true), x, y, -0.48));
  add('accent', at(zCylinder(r * 1.05, r * 1.04, 0.004, 12, true), x, y, -0.475));
  // The rim surrounds the recessed luminous disc. Keep a clear sightline
  // to the actual marker, including aft views with the close refit active.
  const ring = (inner: number, outer: number, z: number) =>
    new THREE.RingGeometry(r * inner, r * outer, 12, 1, Math.PI / 2).rotateY(Math.PI).translate(x, y, z);
  add('hull', ring(0.84, 1, -0.5));
  add('hullDark', ring(0.69, 0.85, -0.498));
  add('engine', new THREE.CircleGeometry(r * 0.72, 12).rotateY(Math.PI).translate(x, y, -0.496));
}

// A dark recess around the central emitter. Its collar ends short of the
// marker. The visor and visible aperture stay on the original AU datum.
function aperture(add: Add, variant: Variant, y: number, z: number) {
  const radius = variant === 'titan' ? 0.014 : variant === 'valkyrie' ? 0.025 : variant === 'omaha' ? 0.017 : 0.012;
  add('hullDark', at(zCylinder(radius * 1.1, radius * 1.25, 0.067, 12, true), 0, y, z - 0.034));
  add('accent', at(new THREE.RingGeometry(radius * 0.85, radius * 1.13, 12, 1, Math.PI / 2), 0, y, z - 0.00035));
  add('hullDark', at(new THREE.CircleGeometry(radius * 0.88, 12), 0, y, z - 0.00025));
  add('windows', at(new THREE.RingGeometry(radius * 0.48, radius * 0.6, 12), 0, y, z - 0.0001));
  add('windows', at(new THREE.CircleGeometry(radius * (variant === 'valkyrie' ? 0.42 : 0.18), 12), 0, y, z));
}

/** Separate longitudinal members keep the silhouette open at fleet LOD.
 * The line ships have a continuous web. Titan carries an open frame,
 * a stepped dorsal citadel and three distinct banks of recessed drives. */
function titanHull(add: Add, plan: CapitalPlan) {
  const { spine, nose, bridge, shoulder: keels, fairing } = plan;
  add('hull', body(spine, 1, 0.48));
  // Recessed casing under the ram.
  add('hullDark', body([
    [0.314, 0.021, 0.006, 0.018, 0.014],
    [0.384, 0.026, 0.005, 0.023, 0.014],
    [0.425, 0.018, 0.007, 0.010, 0.014],
  ]));
  add('hullDark', body(nose, 1, 0.56));
  add('hull', body(bridge, 1, 0.52));
  add('hullDark', body([
    [-0.296, 0.018, 0.004, 0.009, 0.097],
    [-0.250, 0.025, 0.007, 0.005, 0.106],
    [-0.154, 0.025, 0.005, 0.006, 0.100],
    [-0.113, 0.017, 0.001, 0.010, 0.091],
  ]));
  add('hull', body([
    [-0.279, 0.013, 0.002, 0.004, 0.106],
    [-0.248, 0.022, 0.005, 0.003, 0.113],
    [-0.159, 0.021, 0.004, 0.004, 0.105],
    [-0.123, 0.012, 0.001, 0.003, 0.096],
  ]));
  for (const z of [-0.391, -0.313, -0.227, -0.141, -0.038, 0.061, 0.155, 0.246, 0.309]) {
    const [, , , , , x = 0] = sample(keels, z);
    const span = 2 * x, wide = z < -0.1;
    add('hullDark', box(span, wide ? 0.018 : 0.012, wide ? 0.033 : 0.018, 0, -0.029, z));
    add('hullDark', box(wide ? 0.062 : 0.037, 0.043, 0.016, 0, 0.001, z));
    add('hull', box(span, 0.003, wide ? 0.019 : 0.009, 0, wide ? -0.038 : -0.035, z));
  }
  // Four raised housings on the long dorsal deck.
  for (const z of [0.051, 0.145, 0.236, 0.323]) {
    const [, , h, , y = 0] = sample(spine, z);
    const top = h + y;
    add('hullDark', box(0.023, 0.006, 0.037, 0, top, z));
    add('hull', body([
      [z - 0.016, 0.010, 0.006, 0.002, top + 0.003],
      [z + 0.007, 0.010, 0.006, 0.002, top + 0.003],
      [z + 0.014, 0.007, 0.002, 0.002, top + 0.003],
    ]));
    for (const x of [-0.0045, 0.0045]) add('hullDark', box(0.003, 0.0035, 0.027, x, top + 0.005, z + 0.023));
  }
  for (const s of [-1, 1]) {
    add('hullDark', body(fairing, s));
    add('accent', course(fairing, s, -0.311, 0.354, 0, 0.32, 0.001, 0.0015));
    add('hull', body(keels, s, 0.44));
    add('windows', windows(spine, s, 86, [-0.009, -0.005], 0, 0.001));
    add('windows', windows(keels, s, 74, [0.005], 0, 0.001));
    add('windows', windows(bridge, s, 30, [0.006], 0, 0.001));
    add('hullDark', box(0.0025, 0.015, 0.005, s * 0.013, 0.116, -0.236));
    // Recesses run down the actuator housing underneath the nose.
    add('accent', box(0.002, 0.003, 0.049, s * 0.016, -0.014, 0.447));
    // A long blue flash on the outside face of each lower keel.
    // Only the outward face is visible. Trace each change in the slope.
    const ribbon: number[] = [];
    const edge = ([z, w, t, b, y = 0, x = 0]: Station) => {
      const outer = s * (x + w + 0.0006);
      return [[outer, y - b * 0.36, z], [outer, y + t * 0.16, z]];
    };
    for (let i = 1; i < keels.length; ++i) {
      const [a, b] = edge(keels[s > 0 ? i - 1 : i]);
      const [c, d] = edge(keels[s > 0 ? i : i - 1]);
      ribbon.push(...a, ...b, ...d, ...a, ...d, ...c);
    }
    add('accent', new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(ribbon, 3)));
    add('hullDark', course(keels, s, -0.429, 0.295, -0.18, 0.32, 0.001, 0.002));
    add('accent', course(keels, s, -0.310, 0.305, 0.39, 0.118, 0.001, 0.002));
    add('hullDark', course(keels, s, -0.418, 0.28, 0, 0.34, 0.001, 0.002, true));
    add('accent', course(keels, s, -0.359, 0.284, 0.37, 0.12, 0.001, 0.002, true));
    // A stepped nacelle. The white jacket steps back from the exposed
    // exchanger below it, leaving the exhaust rings clear from astern.
    const pod: Station[] = [
      [-0.462, 0.026, 0.011, 0.012, -0.020, 0.110],
      [-0.394, 0.034, 0.014, 0.015, -0.014, 0.114],
      [-0.295, 0.033, 0.012, 0.015, -0.013, 0.116],
      [-0.184, 0.019, 0.007, 0.012, -0.021, 0.108],
    ];
    add('hullDark', body(pod, s, 0.43));
    add('hull', body([
      [-0.448, 0.018, 0.007, 0.006, -0.009, 0.112],
      [-0.393, 0.028, 0.010, 0.010, -0.001, 0.114],
      [-0.287, 0.025, 0.011, 0.011, 0.001, 0.115],
      [-0.221, 0.017, 0.005, 0.004, -0.010, 0.111],
      [-0.151, 0.007, 0.002, 0.003, -0.023, 0.105],
    ], s));
    // A glacis covers the two aft frame roots. It sweeps down to the
    // inner edge of the low hull without closing the long opening ahead.
    add('hullDark', body([
      [-0.396, 0.024, 0.021, 0.028, 0.002, 0.050],
      [-0.299, 0.029, 0.029, 0.039, 0.001, 0.052],
      [-0.189, 0.014, 0.022, 0.013, 0.002, 0.045],
    ], s));
    add('hull', body([
      [-0.371, 0.014, 0.010, 0.018, 0.012, 0.059],
      [-0.285, 0.019, 0.019, 0.019, 0.009, 0.060],
      [-0.227, 0.016, 0.015, 0.015, 0.010, 0.056],
      [-0.116, 0.005, 0.006, 0.005, 0.014, 0.051],
    ], s));
    add('hullDark', course(spine, s, -0.429, 0.375, 0.47, 0.10, 0.001, 0.002));
    add('accent', course(spine, s, -0.341, 0.372, 0.47, 0.048, 0.003, 0.001));
    add('accent', course(bridge, s, -0.272, -0.013, 0.68, 0.095, 0.001, 0.001));
    // Three groups of four casemates follow the rake of the upper face.
    for (let i = 0; i < 12; ++i) {
      const z = -0.161 + i * 0.031 + Math.floor(i / 4) * 0.013;
      const [, w, t, , y = 0, x = 0] = sample(keels, z);
      add('hullDark', box(0.011, 0.008, 0.019, s * (x + w * 0.55), y + t, z));
      add('hull', box(0.010, 0.005, 0.014, s * (x + w * 0.55), y + t + 0.004, z - 0.002));
    }
  }
}

function special(add: Add, side: number, variant: Variant, plan: CapitalPlan) {
  if (variant === 'omaha') {
    // The heavy bow has a stepped cheek and two short outer rakes.
    const cheeks = plan.fairing;
    add('hull', body(cheeks, side, 0.53));
    add('accent', course(cheeks, side, 0.037, 0.346, 0.12, 0.21, 0.001, 0.0018));
    add(
      'hullDark',
      body(
        [
          [0.245, 0.013, 0.01, 0.012, -0.022, 0.101],
          [0.395, 0.013, 0.019, 0.021, -0.024, 0.082],
          [0.482, 0.003, 0.008, 0.008, -0.025, 0.066],
        ],
        side,
        0.45,
      ),
    );
  } else if (variant === 'aegis') {
    // Banked sensor wings carry the aft arrays, short of the command tower.
    const wing = plan.fairing;
    add('hull', body(wing, side, 0.44));
    add('hullDark', course(wing, side, -0.411, -0.198, 0, 0.27, 0.001, 0.003));
    add('accent', course(wing, side, -0.39, -0.26, 0, 0.15, 0.005, 0.0015));
    add('hullDark', box(0.012, 0.035, 0.019, side * 0.183, 0.065, -0.337));
    add('windows', box(0.014, 0.003, 0.014, side * 0.183, 0.083, -0.337));
    add(
      'hull',
      body(
        [
          [-0.217, 0.049, 0.011, 0.012, -0.007, 0.106],
          [-0.1, 0.047, 0.01, 0.016, -0.007, 0.086],
          [0.09, 0.018, 0.007, 0.008, -0.006, 0.066],
        ],
        side,
        0.47,
      ),
    );
  } else if (variant === 'valkyrie') {
    // Protruding parallel tips leave a clear air gap ahead of the spine.
    add('hullDark', body(plan.fairing, side, 0.34));
    add('windows', windows(plan.fairing, side, 20, [-0.003], 0, 0.0018));
    add(
      'accent',
      body(
        [
          [0.25, 0.008, 0.002, 0.002, -0.005, 0.075],
          [0.45, 0.005, 0.002, 0.002, -0.004, 0.066],
        ],
        side,
        0.2,
      ),
    );
    add(
      'hull',
      body(
        [
          [-0.452, 0.004, 0.045, 0.009, 0.015, 0.125],
          [-0.383, 0.006, 0.029, 0.01, 0.022, 0.126],
          [-0.273, 0.004, 0.009, 0.009, 0.015, 0.123],
        ],
        side,
        0.24,
      ),
    );
    add('hullDark', course(plan.shoulder, side, 0.16, 0.46, 0, 0.3, 0.006, 0.002));
  } else {
    // The low Black Fleet fairings carry an amber flash around an angular
    // cut, and a second thin-edged sickle behind the nacelles.
    const cheek = plan.fairing;
    add('hullDark', body(cheek, side, 0.22));
    add('accent', course(cheek, side, -0.354, 0.112, 0.06, 0.19, 0.002, 0.003));
    add(
      'hullDark',
      body(
        [
          [-0.49, 0.004, 0.009, 0.009, 0.008, 0.194],
          [-0.32, 0.019, 0.018, 0.017, 0.012, 0.19],
          [-0.103, 0.018, 0.012, 0.016, 0.016, 0.174],
        ],
        side,
        0.48,
      ),
    );
  }
}

function armouredHull(add: Add, plan: CapitalPlan, variant: Variant, drives: (side: number) => void) {
  add('hullDark', body(plan.spine.map(([z, w, t, b, y, x]) => [z, w * 0.88, t * 0.92, b * 1.05, y, x])));
  add('hull', body(plan.spine, 1, 0.44));
  add('hullDark', body(plan.nose, 1, 0.32));
  aperture(add, variant, plan.muzzleY, variant === 'valkyrie' ? 0.48 : 0.497);
  add(
    'hullDark',
    body(
      plan.bridge.map(([z, w, , , y = 0]) => [z, w * 0.86, 0.003, 0.028, y - 0.004]),
      1,
      0.25,
    ),
  );
  add('hull', body(plan.bridge, 1, 0.42));
  const crown = plan.bridge[1],
    top = crown[2] + (crown[4] ?? 0);
  add('hullDark', box(crown[1] * 1.4, 0.006, 0.065, 0, top, crown[0]));
  add('hull', box(crown[1] * 1.18, 0.005, 0.051, 0, top + 0.004, crown[0]));
  for (const side of [-1, 1]) {
    shoulder(add, plan.shoulder, side, variant);
    special(add, side, variant, plan);
    const aft = plan.bridge[0][0] + 0.018,
      fore = plan.bridge.at(-1)![0];
    add('accent', course(plan.bridge, side, aft, fore - 0.035, 0.44, 0.11, 0.001, 0.0015));
    const end = plan.spine.at(-1)![0] - 0.005;
    add('hullDark', course(plan.spine, side, -0.421, Math.min(end, 0.262), 0.54, 0.09, 0.001, 0.002));
    add('accent', course(plan.spine, side, -0.358, Math.min(end, 0.237), 0.535, 0.05, 0.003, 0.001));
    add('hull', course(plan.spine, side, -0.397, Math.min(end, 0.29), 0.45, 0.16, 0.002, 0.004, true));
    add('windows', windows(plan.spine, side, 36, [0.005, -0.008], 0, 0.0019));
    for (const z of variant === 'valkyrie' ? [-0.3, -0.16] : [-0.3, -0.095, 0.09]) {
      const [, w, , , y = 0, x = 0] = sample(plan.shoulder, z);
      const outer = x - w * 0.46,
        inner = sample(plan.spine, z)[1] * 0.6;
      if (outer > inner)
        add('hullDark', box(outer - inner + 0.028, 0.025, 0.038, (side * (inner + outer)) / 2, y - 0.01, z));
    }
    drives(side);
  }
}

export function buildApexCapital(variant: Variant): BuiltShip {
  const plan = PLANS[variant],
    L = plan.length;
  const parts = newParts(),
    nodes: THREE.Vector3[] = [];
  const add: Add = (layer, geom) => {
    parts[layer].push(geom.scale(L, L, L));
  };
  const dark = variant === 'black';
  const palette = dark ? 'cerberus_black_fleet' : 'alliance';
  const muzzleZ = variant === 'valkyrie' ? 0.48 : 0.497;
  const drives = (side: number) => {
    for (const [x, y, r, start] of plan.drivePairs) {
      outlet(add, side * x, y, r, start);
      nodes.push(new THREE.Vector3(side * x * L, y * L, -0.496 * L));
    }
  };
  if (variant === 'titan') {
    titanHull(add, plan);
    aperture(add, variant, plan.muzzleY, muzzleZ);
    drives(-1);
    drives(1);
  } else armouredHull(add, plan, variant, drives);
  const result = assemble(
    parts,
    palette,
    nodes,
    L,
    new THREE.Vector3(0, plan.muzzleY * L, muzzleZ * L),
    dark ? 0x65b9ff : 0x4fb8ff,
  );
  result.group.name = plan.name;
  return result;
}
