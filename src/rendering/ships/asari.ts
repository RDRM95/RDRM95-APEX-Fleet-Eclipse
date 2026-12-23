import * as THREE from 'three';
import { at, taperedTube, zCylinder } from '../geometry';
import { assemble, newParts, type Parts } from './alliance';
import { buildFighter, type FighterSpec } from './fighterKit';
import { loft, loftSurface, loftWidth, type LoftStation } from './loft';
import type { BuiltShip } from './types';

/**
 * Asari Republics hull family. Design language: graceful, curved, advanced: smooth hulls carrying great swept
 * surfaces, violet illumination. The Destiny Ascension alone carries the open command ring.
 * The escorts share its sweeping fins. Original procedural models.
 */

const GLOW = 0xd0a8ff;

/**
 * Secondary blades on the Republics’ smaller ships. The close-range skin
 * in refit/alien.ts follows the two edges of this planform.
 */
const BLADE: readonly (readonly [number, number])[] = [[0.015, 0.281], [0.0525, 0.25], [0.12, 0.169], [0.2156, -0.081], [0.3156, -0.372], [0.2563, -0.391], [0.0906, -0.319], [0.01, -0.275]];

/** One swept surface: `turn` 0 lies it to starboard, π to port, π/2 stands it on the back, −π/2 hangs it below. */
function sweptSurface(parts: Parts, L: number, scale: number, turn: number, z: number, lift: number): void {
  const outline = new THREE.Shape();
  outline.moveTo(BLADE[0][0] * scale * L, BLADE[0][1] * scale * L);
  for (let i = 1; i < BLADE.length; i++) outline.lineTo(BLADE[i][0] * scale * L, BLADE[i][1] * scale * L);
  outline.closePath();
  const t = 0.012 * scale * L;
  const panel = new THREE.ExtrudeGeometry(outline, { depth: t, bevelEnabled: false, steps: 1, curveSegments: 1 });
  panel.rotateX(Math.PI / 2).translate(lift * L, t / 2, z * L).rotateZ(turn);
  parts.hull.push(panel);
  // The leading-edge spar, tapered to the tip.
  const edge = new THREE.CatmullRomCurve3(BLADE.slice(0, 5).map(([x, bz]) => new THREE.Vector3((x * scale + lift) * L, 0, (bz * scale + z) * L)));
  parts.accent.push(taperedTube(edge, (u) => 0.011 * scale * L * (1 - 0.72 * u), 14, 6, 0.76).rotateZ(turn));
  // A dark inlay following the surface's sweep, and lights along it.
  const inlay = new THREE.CatmullRomCurve3([[0.05, 0.12], [0.1, 0.02], [0.17, -0.16], [0.235, -0.33]].map(([x, bz]) => new THREE.Vector3((x * scale + lift) * L, 0, (bz * scale + z) * L)));
  parts.hullDark.push(taperedTube(inlay, () => 0.0075 * scale * L, 8, 4, 1).rotateZ(turn));
  for (let i = 0; i < 4; i++) {
    const p = inlay.getPoint((i + 0.5) / 4);
    parts.windows.push(new THREE.BoxGeometry(0.004 * scale * L, 0.0165 * scale * L, 0.014 * scale * L).translate(p.x, 0, p.z).rotateZ(turn));
  }
}

interface AsariFit {
  /** The lens hull's breadth and depth against the cruiser's. */
  girth: number;
  /** The four swept surfaces' sizes against the Destiny Ascension's, per length: lateral pair, dorsal, ventral (0 for none). */
  lateral: number;
  dorsal: number;
  ventral: number;
  /** A collar round the hull forward of the surfaces, as the Destiny Ascension carries. */
  collar?: boolean;
  /** Rows of ports a side. */
  rows: number;
}

/**
 * The side views on the atlas's legacy comparison sheet suggest a lens
 * hull with tall swept fins. The plan views, split keel and cheek fins
 * are original interpretations for the smaller Republics ships.
 */
function asariLine(L: number, fit: AsariFit): BuiltShip {
  const parts = newParts();
  const k = fit.girth;
  const lens: LoftStation[] = [
    { z: -0.5, w: 0.018 * k, top: 0.012 * k, bottom: 0.012 * k },
    { z: -0.43, w: 0.06 * k, top: 0.03 * k, bottom: 0.032 * k },
    { z: -0.16, w: 0.11 * k, top: 0.046 * k, bottom: 0.052 * k },
    { z: 0.14, w: 0.096 * k, top: 0.04 * k, bottom: 0.046 * k },
    { z: 0.38, w: 0.05 * k, top: 0.022 * k, bottom: 0.028 * k },
    { z: 0.485, w: 0.014 * k, top: 0.008 * k, bottom: 0.01 * k },
    { z: 0.5, w: 0, top: 0, y: -0.002 },
  ];
  parts.hull.push(loft(lens, { sides: 20, power: 2.2 }).scale(L, L, L));
  // Dark seams drawn fore and aft along the back and the belly, and the bridge's glass in the forward one.
  for (const side of [-1, 1])
    for (const under of [false, true]) {
      const line: THREE.Vector3[] = [];
      for (let i = 0; i <= 8; i++) {
        const z = -0.4 + (0.76 * i) / 8,
          x = side * loftWidth(lens, z) * 0.52;
        line.push(new THREE.Vector3(x * L, (loftSurface(lens, x, z, 2.2, under) + (under ? 0.001 : -0.001)) * L, z * L));
      }
      parts.hullDark.push(taperedTube(new THREE.CatmullRomCurve3(line), () => 0.0032 * L, 16, 4, 1));
    }
  parts.windows.push(
    new THREE.BoxGeometry(0.05 * k * L, 0.003 * L, 0.012 * L).translate(
      0,
      (loftSurface(lens, 0, 0.3, 2.2) + 0.0005) * L,
      0.3 * L,
    ),
  );
  // Ports along the rim.
  for (const side of [-1, 1])
    for (let row = 0; row < fit.rows; row++)
      for (let i = 0; i < 12; i++) {
        const z = -0.38 + (0.7 * i) / 11,
          w = loftWidth(lens, z);
        const x = side * w * (0.985 - row * 0.05);
        parts.windows.push(
          new THREE.BoxGeometry(0.0022 * L, 0.0034 * L, 0.0075 * L).translate(
            x * L,
            (loftSurface(lens, x, z, 2.2) + 0.0005) * L,
            z * L,
          ),
        );
      }
  // The swept surfaces.
  for (const turn of [0, Math.PI]) sweptSurface(parts, L, fit.lateral, turn, -0.04, 0.04 * k);
  if (fit.dorsal) sweptSurface(parts, L, fit.dorsal, Math.PI / 2, -0.06, 0.012 * k);
  if (fit.ventral) sweptSurface(parts, L, fit.ventral, -Math.PI / 2, -0.02, 0.014 * k);
  if (fit.collar) {
    const r = 0.104 * k * L;
    parts.accent.push(new THREE.TorusGeometry(r, 0.009 * L, 6, 24).scale(1, 0.47, 1).translate(0, -0.003 * L, 0.1 * L));
    parts.windows.push(
      new THREE.TorusGeometry(r * 0.97, 0.003 * L, 4, 28).scale(1, 0.47, 1).translate(0, -0.003 * L, 0.11 * L),
    );
  }
  // Swept cheek fins give the escort a second, forward pair of surfaces.
  // On the cruiser, a forked belly surrounds the single long ventral vane.
  for (const side of [-1, 1]) {
    if (!fit.dorsal) {
      parts.hull.push(
        loft(
          [
            { z: 0.295, x: side * 0.058, w: 0.007, top: 0.004 },
            { z: 0.22, x: side * 0.081, w: 0.031, top: 0.012, y: 0.003 },
            { z: 0.085, x: side * 0.124, w: 0.031, top: 0.009, y: 0.019 },
            { z: -0.049, x: side * 0.183, w: 0.007, top: 0.003, y: 0.036 },
          ],
          { sides: 8 },
        ).scale(L, L, L),
      );
      parts.accent.push(
        loft(
          [
            { z: 0.25, x: side * 0.083, w: 0.005, top: 0.003, y: 0.01 },
            { z: 0.105, x: side * 0.137, w: 0.009, top: 0.003, y: 0.022 },
            { z: -0.031, x: side * 0.18, w: 0.002, top: 0.002, y: 0.034 },
          ],
          { sides: 6 },
        ).scale(L, L, L),
      );
    } else if (!fit.collar) {
      parts.hull.push(
        loft(
          [
            { z: 0.132, x: side * 0.025, y: -0.031, w: 0.009, top: 0.011 },
            { z: -0.023, x: side * 0.036, y: -0.071, w: 0.016, top: 0.049 },
            { z: -0.15, x: side * 0.048, y: -0.126, w: 0.012, top: 0.046 },
            { z: -0.26, x: side * 0.059, y: -0.195, w: 0.004, top: 0.009 },
          ],
          { sides: 8 },
        ).scale(L, L, L),
      );
      parts.accent.push(
        loft(
          [
            { z: 0.09, x: side * 0.027, y: -0.057, w: 0.005, top: 0.009 },
            { z: -0.023, x: side * 0.049, y: -0.09, w: 0.005, top: 0.011 },
            { z: -0.15, x: side * 0.057, y: -0.143, w: 0.004, top: 0.012 },
            { z: -0.258, x: side * 0.06, y: -0.197, w: 0.002, top: 0.004 },
          ],
          { sides: 6 },
        ).scale(L, L, L),
      );
    } else {
      parts.hull.push(
        loft(
          [
            { z: 0.313, x: side * 0.036, y: 0.015, w: 0.012, top: 0.009 },
            { z: 0.194, x: side * 0.074, y: 0.031, w: 0.032, top: 0.021 },
            { z: 0.124, x: side * 0.094, y: 0.02, w: 0.023, top: 0.024 },
            { z: -0.052, x: side * 0.116, y: 0.002, w: 0.012, top: 0.008 },
          ],
          { sides: 10, power: 2.4 },
        ).scale(L, L, L),
      );
    }
  }
  // Long divided petals on the courier, a deep, downturned double keel
  // on the cruiser, and split trailing edges on the flagship's great sails.
  // Their roots key into the original lens or the swept leading spar.
  for (const side of [-1, 1]) {
    const leaf = (rows:number[][]) => loft(rows.map(([z,x,y,w,top]) => ({z,x:x*side,y,w,top})),
      { sides: 8, power: 2.15 }).scale(L,L,L);
    if (!fit.dorsal) {
      parts.hull.push(leaf([[.19,.087,.013,.014,.007],[.06,.128,.013,.026,.008],
        [-.075,.182,.013,.024,.009],[-.204,.211,.021,.016,.006],[-.306,.226,.049,.002,.0015]]));
      parts.accent.push(leaf([[.085,.128,.019,.003,.002],[-.076,.191,.02,.007,.003],
        [-.2,.219,.025,.006,.002],[-.297,.225,.046,.002,.001]]));
    } else if (!fit.collar) {
      parts.hull.push(leaf([[.17,.073,.002,.015,.009],[.08,.107,-.005,.028,.012],
        [-.02,.145,-.013,.036,.019],[-.117,.162,-.046,.024,.017],[-.228,.172,-.094,.008,.006],
        [-.295,.161,-.131,.001,.002]]));
      parts.accent.push(leaf([[.07,.113,-.015,.004,.003],[-.03,.154,-.028,.009,.004],
        [-.136,.17,-.064,.006,.003],[-.227,.172,-.098,.002,.002]]));
    } else {
      parts.hull.push(leaf([[.048,.097,.003,.013,.007],[-.104,.179,.014,.04,.016],
        [-.235,.237,.019,.036,.012],[-.342,.267,.042,.018,.007],[-.413,.257,.063,.002,.0017]]));
    }
  }
  // The main gun under the bow, and the drive ring at the stern.
  parts.hullDark.push(at(zCylinder(0.01 * k * L, 0.014 * k * L, 0.2 * L, 10), 0, -0.02 * k * L, 0.39 * L));
  parts.hullDark.push(at(zCylinder(0.03 * k * L, 0.024 * k * L, 0.05 * L, 14, true), 0, 0, -0.475 * L));
  parts.engine.push(at(zCylinder(0.022 * k * L, 0.017 * k * L, 0.008 * L, 14), 0, 0, -0.495 * L));
  return assemble(
    parts,
    'asari',
    [new THREE.Vector3(0, 0, -L * 0.5)],
    L,
    new THREE.Vector3(0, -0.02 * k * L, L * 0.49),
    GLOW,
  );
}

/** Asari cruiser, about 500 m: a lens hull with a deep blade hanging below it, a low crest above and two short swept wings. */
export const buildAsariCruiser = (): BuiltShip => asariLine(5.0, { girth: 1, lateral: 0.51, dorsal: 0.25, ventral: 0.76, rows: 1 });

/** Asari frigate, about 170 m: the line at its smallest. A fuller lens for its length, two swept wings and one blade below. */
export const buildAsariFrigate = (): BuiltShip => asariLine(1.7, { girth: 1.2, lateral: 0.32, dorsal: 0, ventral: 0.54, rows: 1 });

/** Asari dreadnought, about 900 m: a fuller hull with a collar, a tall blade above, a deep one below and broad swept wings: a cross from ahead, as the Destiny Ascension is. */
export const buildAsariDreadnought = (): BuiltShip => asariLine(9.0, { girth: 1.15, lateral: 0.66, dorsal: 0.8, ventral: 0.6, collar: true, rows: 2 });

/**
 * Destiny Ascension (ME-030). The earlier solid spindle sealed the middle
 * of the ship. Here the command decks wrap all the way round an elliptical
 * passage between the four sails. The aft exhaust is annular too. Both rims
 * share the original fore and aft datums, preserving the fitted model scale.
 */
export function buildDestinyAscension(): BuiltShip {
  const L = 16;
  const parts = newParts();
  // Closed radial profile: station, transverse radius, vertical radius.
  // Wind towards the bow along the outside, then back down the tunnel.
  type Profile = [number, number, number];
  function annulus(part: keyof Parts, profile: Profile[]) {
    const points: number[] = [],
      indices: number[] = [];
    const n = 36;
    for (const [z, w, h] of profile) {
      for (let j = 0; j < n; j++) {
        const theta = (j * 2 * Math.PI) / n;
        points.push(w * Math.cos(theta), h * Math.sin(theta), z);
      }
    }
    for (let i = 0; i < profile.length; i++) {
      const next = (i + 1) % profile.length;
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n;
        const a = i * n + j,
          b = i * n + k,
          c = next * n + j,
          d = next * n + k;
        indices.push(a, b, c, b, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    parts[part].push(g);
  }
  annulus('hull', [
    [-6, 1.52, 0.7],
    [-4.5, 1.82, 0.87],
    [-2.7, 2.12, 1.05],
    [-0.15, 2.29, 1.12],
    [2.5, 2.18, 1.05],
    [4.7, 1.85, 0.89],
    [6.5, 1.6, 0.73],
    [7.21, 1.49, 0.62],
    [7.32, 1.39, 0.56],
    [7.25, 1.33, 0.51],
    [6.48, 1.31, 0.48],
    [1, 1.31, 0.52],
    [-4.2, 1.31, 0.48],
    [-6, 1.31, 0.48],
  ]);
  annulus('hullDark', [
    [-6.3, 1.44, 0.65],
    [-5.63, 1.57, 0.71],
    [0.2, 1.45, 0.62],
    [6.8, 1.37, 0.55],
    [7.4, 1.37, 0.53],
    [7.37, 1.26, 0.435],
    [-6.3, 1.26, 0.435],
  ]);
  annulus('engine', [
    [-6.3225, 1.41, 0.6],
    [-6.25, 1.39, 0.59],
    [-6.25, 1.28, 0.45],
    [-6.3225, 1.28, 0.45],
  ]);
  annulus('accent', [
    [6.78, 1.58, 0.715],
    [7.2, 1.52, 0.65],
    [7.39, 1.41, 0.57],
    [7.3, 1.39, 0.51],
    [6.72, 1.54, 0.61],
  ]);
  for (const z of [-3.9, 1.6, 6.95]) {
    annulus('windows', [
      [z, 1.255, 0.429],
      [z + 0.05, 1.255, 0.429],
      [z + 0.05, 1.29, 0.48],
      [z, 1.29, 0.48],
    ]);
  }
  // Cambered sails flow into the lens. The raised spine and the narrower
  // outer leaf split at the trailing edge, leaving a notch in each tip.
  for (const turn of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
    const lateral = turn === 0 || turn === Math.PI;
    const stretch = lateral ? 1 : 0.635;
    function vane(layer: keyof Parts, stations: LoftStation[], segments = 10) {
      // Deep, continuous roots on the two upright fins. Their trailing
      // edges retain the shorter vertical span of the comparison sheet.
      const shaped = lateral
        ? stations
        : stations.map((s) => ({
            ...s,
            x: (s.x ?? 0) - Math.min(0.32, 0.75 - Math.abs(s.z) * 0.105),
            top: s.top * 1.36,
          }));
      parts[layer].push(loft(shaped, { sides: segments, power: 2.4 }).scale(stretch, 1, 1).rotateZ(turn));
    }
    vane(
      'hull',
      [
        { z: 6.83, x: 1.48, w: 0.038, top: 0.04 },
        { z: 5.5, x: 1.75, w: 0.24, top: 0.13 },
        { z: 3.4, x: 2.1, w: 0.54, top: 0.29 },
        { z: 1.35, x: 2.49, w: 0.93, top: 0.365 },
        { z: -0.6, x: 2.93, w: 1.3, top: 0.35 },
        { z: -2.7, x: 3.21, w: 1.61, top: 0.27 },
        { z: -4.18, x: 3.27, w: 1.74, top: 0.19 },
        { z: -5.18, x: 4.1, w: 0.99, top: 0.145 },
        { z: -6.21, x: 4.8, w: 0.27, top: 0.06 },
      ],
      16,
    );
    vane('hull', [
      { z: 3.65, x: 1.95, w: 0.19, top: 0.18 },
      { z: 2.4, x: 2.13, w: 0.46, top: 0.35 },
      { z: -0.2, x: 2.38, w: 0.68, top: 0.48 },
      { z: -2.76, x: 2.45, w: 0.78, top: 0.36 },
      { z: -4.64, x: 2.42, w: 0.97, top: 0.21 },
      { z: -5.55, x: 2.88, w: 0.32, top: 0.06 },
    ]);
    const spine: LoftStation[] = [
      { z: 5.29, x: 1.84, w: 0.045, top: 0.125 },
      { z: 3.21, x: 2.16, w: 0.14, top: 0.325 },
      { z: 0.12, x: 2.65, w: 0.187, top: 0.48 },
      { z: -2.7, x: 3.06, w: 0.145, top: 0.325 },
      { z: -4.12, x: 3.33, w: 0.115, top: 0.189 },
      { z: -5.82, x: 4.67, w: 0.035, top: 0.055 },
    ];
    vane('hullDark', spine);
    vane(
      'accent',
      spine.map((s) => ({ ...s, w: s.w * 0.56, top: s.top + 0.014 })),
      8,
    );
    // Inset galleries on the upper and lower skin of both great sails.
    if (lateral) {
      for (const face of [-1, 1])
        for (let i = 0; i < 20; i++) {
          const t = i / 20;
          const z = 2.32 - 5.01 * t;
          const x = 2.16 + 0.34 * t;
          const y = t < 0.52 ? 0.35 + 0.248 * t : 0.48 - 0.245 * (t - 0.52);
          parts.windows.push(at(new THREE.BoxGeometry(0.058, 0.04, 0.132), x, y * face, z).rotateZ(turn));
        }
    }
  }
  // The flanking launch recesses sit behind the lower lip.
  for (const side of [-1, 1]) {
    const x = 0.824 * side;
    parts.hull.push(
      loft(
        [
          { z: -3.75, x, y: -0.62, w: 0.15, top: 0.09 },
          { z: -1.97, x, y: -0.84, w: 0.35, top: 0.23 },
          { z: 0.4, x, y: -0.86, w: 0.31, top: 0.255 },
          { z: 1.146, x, y: -0.8, w: 0.245, top: 0.156 },
        ],
        { sides: 12 },
      ),
    );
    parts.hullDark.push(at(zCylinder(0.155, 0.195, 0.14, 12).scale(1.32, 0.74, 1), x, -0.815, 1.1));
    parts.windows.push(at(new THREE.BoxGeometry(0.235, 0.027, 0.03), x, -0.83, 1.165));
  }
  return assemble(parts, 'asari', [new THREE.Vector3(0, 0, -L * 0.39)], L, new THREE.Vector3(0, -0.2, 7.5), GLOW);
}

/**
 * Asari fighter: the line's swept surfaces at a fighter's size. A slender rounded body, long wings swept hard
 * back and a little raised, as the Republics' blades are, two fins canted far out, one drive in a barrel nozzle,
 * and the flank flash. No guns ahead of the nose: an asari hull shows no weapon.
 */
export const ASARI_FIGHTER: FighterSpec = {
  faction: 'asari', length: 0.34, glowColor: GLOW,
  body: { width: 0.11, height: 0.075, sides: 8 },
  wing: { span: 0.3, root: 0.3, tip: 0.04, sweep: 0.36, z: 0.06, rise: 0.035 },
  engines: { count: 1, x: 0, radius: 0.05, length: 0.18 },
  fins: { count: 2, height: 0.09, root: 0.14, tip: 0.03, sweep: 0.12, x: 0.03, z: -0.24, cant: 0.8 },
  flash: true, nozzles: true,
};
export function buildAsariFighter(): BuiltShip {
  return buildFighter(ASARI_FIGHTER);
}
