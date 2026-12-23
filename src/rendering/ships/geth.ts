import * as THREE from 'three';
import { at, taperedTube, zCylinder } from '../geometry';
import { assemble, newParts, type Parts } from './alliance';
import { buildFighter, type FighterSpec } from './fighterKit';
import { loft, loftSurface, loftWidth, type LoftStation } from './loft';
import type { BuiltShip } from './types';

/**
 * Geth carapaces. The v2 atlas has multiple angles for the dark Rannoch
 * ship (ME-044). The cruiser has a split saddle and pale, swept cheeks.
 * The escort carries two long vanes rising off its narrow waist. These are
 * original interpretations, all measured in hull lengths, bow along +Z.
 */
const GLOW = 0xe8f0ff;

export function buildGethDreadnought(): BuiltShip {
  return gethCarapace(11, 'geth_dreadnought', 0xa8c4ff, { belly: 20, shell: 24, tail: 20, well: 16, spine: 14, trough: 10, tube: 12, backLights: 6, flankLights: 9, claws: 2 });
}

export function buildGethCruiser(): BuiltShip {
  return gethCarapace(5.2, 'geth', GLOW, { belly: 12, shell: 14, tail: 12, well: 8, spine: 8, trough: 6, tube: 7, backLights: 3, flankLights: 5, claws: 1, cruiser: true });
}

/** How finely a carapace hull is drawn: faces round each loft, and how many lights and claws it carries. */
interface CarapaceDetail { belly: number; shell: number; tail: number; well: number; spine: number; trough: number; tube: number; backLights: number; flankLights: number; claws: 1 | 2; cruiser?: boolean }

function gethCarapace(L: number, palette: string, glow: number, d: CarapaceDetail): BuiltShip {
  const parts = newParts();
  const add = (layer: keyof Parts, ...gs: THREE.BufferGeometry[]): void => { for (const g of gs) parts[layer].push(g.scale(L, L, L)); };
  const tube = (points: [number, number, number][], radius: (t: number) => number, sides = 6): THREE.BufferGeometry =>
    taperedTube(new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(...q))), radius, d.tube, sides);
  const P = 2.6;
  // The belly: what shows below and between the shells.
  const belly: LoftStation[] = [
    { z: 0.305, w: 0.05, top: 0.03, bottom: 0.03, y: -0.03 }, { z: 0.27, w: 0.098, top: 0.05, bottom: 0.05, y: -0.034 }, { z: 0.16, w: 0.122, top: 0.06, bottom: 0.062, y: -0.036 },
    { z: 0.02, w: 0.124, top: 0.06, bottom: 0.07, y: -0.036 }, { z: -0.1, w: 0.106, top: 0.05, bottom: 0.068, y: -0.036 }, { z: -0.2, w: 0.086, top: 0.03, bottom: 0.05, y: -0.04 },
    { z: -0.26, w: 0.05, top: 0.016, bottom: 0.03, y: -0.044 },
  ];
  // In the Rannoch profile (MEIMG-047, 306) the head has its own
  // underside. It rises into the articulated waist before the abdomen.
  for (const st of belly) {
    if (d.cruiser) st.w *= .75;
    if (st.z >= 0) {
      st.y! += d.cruiser ? .008 : .018;
      st.bottom! *= .81;
    }
  }
  add('hullDark', loft(belly, { sides: d.belly, power: P }));
  // Three shells, each lapping over the one behind: the step and the dark gap under it are the segment lines.
  const fore: LoftStation[] = [
    { z: 0.325, w: 0.04, top: 0.02, bottom: 0.03, y: -0.004 }, { z: 0.31, w: 0.088, top: 0.04, bottom: 0.044, y: -0.002 }, { z: 0.27, w: 0.122, top: 0.058, bottom: 0.05, y: 0.002 },
    { z: 0.2, w: 0.138, top: 0.07, bottom: 0.05, y: 0.008 }, { z: 0.145, w: 0.143, top: 0.082, bottom: 0.048, y: 0.012 },
  ];
  const mid: LoftStation[] = [
    { z: 0.165, w: 0.134, top: 0.068, bottom: 0.044, y: 0.012 }, { z: 0.1, w: 0.138, top: 0.072, bottom: 0.044, y: 0.012 }, { z: 0.02, w: 0.137, top: 0.066, bottom: 0.042, y: 0.008 },
    { z: -0.035, w: 0.132, top: 0.06, bottom: 0.04, y: 0.004 },
  ];
  const aft: LoftStation[] = [
    { z: -0.015, w: 0.124, top: 0.052, bottom: 0.036, y: 0.004 }, { z: -0.08, w: 0.118, top: 0.046, bottom: 0.036, y: -0.004 }, { z: -0.15, w: 0.104, top: 0.036, bottom: 0.034, y: -0.014 },
    { z: -0.195, w: 0.092, top: 0.03, bottom: 0.03, y: -0.02 },
  ];
  // The pale shell narrows at the shoulders then spreads over the hind legs.
  if (d.cruiser) {
    for (const st of fore) { st.w *= 0.76; st.top *= 0.86; }
    for (const st of mid) { st.w *= 0.79; st.top *= 0.81; }
    for (const st of aft) { st.w *= 1.16; st.top *= 0.76; }
  }
  // A continuous stepped arch rather than three full cylindrical sections.
  // Surround the abdomen with a deeper course of plates behind the waist.
  for (const st of aft) {
    st.top += .014;
    st.bottom! += d.cruiser ? .013 : .021;
  }
  for (const shell of [fore, mid, aft]) add('hull', loft(shell, { sides: d.shell, power: P }));
  // The tail: flat, swelling a little abaft the waist, then narrowing to a point that droops.
  const tail: LoftStation[] = [
    { z: -0.17, w: 0.08, top: 0.024, bottom: 0.028, y: -0.03 }, { z: -0.215, w: 0.1, top: 0.024, bottom: 0.03, y: -0.034 }, { z: -0.28, w: 0.108, top: 0.022, bottom: 0.028, y: -0.04 },
    { z: -0.36, w: 0.092, top: 0.018, bottom: 0.022, y: -0.05 }, { z: -0.44, w: 0.056, top: 0.012, bottom: 0.016, y: -0.062 }, { z: -0.487, w: 0.022, top: 0.006, bottom: 0.008, y: -0.07 },
    { z: -0.5, w: 0, top: 0, y: -0.073 },
  ];
  for (const st of tail) {
    // Broad paddle on the dreadnought, a diamond-shaped fan on the cruiser.
    const gain = Math.max(0, Math.min(1, (st.z + .5) / .238));
    st.top += gain * (d.cruiser ? .009 : .038);
    st.bottom ??= 0;
    st.bottom += gain * (d.cruiser ? .008 : .016);
    st.w *= 1 + gain * (d.cruiser ? .19 : .035);
  }
  add('hull', loft(tail, { sides: d.tail, power: 3 }));
  // Three wells in the tail's back: a raised rim and a black floor.
  for (const [x, z, r] of [[0.05, -0.265, 0.03], [-0.05, -0.265, 0.03], [0, -0.355, 0.027]] as const) {
    // Wrap the annular lip and floor over the sloping deck. A horizontal
    // disk protrudes through the plating at one edge and floats at the other.
    function fitted(g: THREE.BufferGeometry) {
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const u = x + p.getX(i), v = z + p.getZ(i);
        p.setXYZ(i, u, p.getY(i) + loftSurface(tail, u, v, 3), v);
      }
      g.computeVertexNormals();
      return g;
    }
    add('hull', fitted(new THREE.TorusGeometry(r, r * .14, d.well > 12 ? 5 : 4, d.well).rotateX(Math.PI / 2)));
    add('hullDark', fitted(new THREE.CylinderGeometry(r * .95, r * .95, r * .19, d.well).translate(0, -r * .055, 0)));
    add('windows', fitted(new THREE.CylinderGeometry(r * .1, r * .1, r * .13, 6)));
  }
  // The spine shell down the back, and the troughs of lights either side of it.
  const within = (shell: readonly LoftStation[], x: number, z: number): number => (z <= shell[0].z && z >= shell[shell.length - 1].z ? loftSurface(shell, x, z, P) : -1);
  const top = (x: number, z: number): number => Math.max(within(fore, x, z), within(mid, x, z), within(aft, x, z));
  const spine: LoftStation[] = [];
  for (const [z, w] of [[0.233, 0], [0.21, 0.018], [0.17, 0.034], [0.06, 0.042], [-0.04, 0.036], [-0.12, 0.022], [-0.165, 0]] as const) {
    spine.push({ z, w, top: w > 0 ? 0.014 + w * 0.2 : 0, bottom: 0.012, y: top(0, z) - 0.004 });
  }
  add('accent', loft(spine, { sides: d.spine, power: 2.4 }));
  for (const side of [-1, 1] as const) {
    // The dark sockets taper around the spine. Pin every light to the
    // socket instead of lifting rows of bars above the shoulder.
    const trough: LoftStation[] = [];
    const offset = d.cruiser ? .053 : .061;
    for (const [z, w] of [[.186, .002], [.135, .021], [.07, .024], [.031, .018], [.009, .003]]) {
      const x = side * offset;
      trough.push({ z, w: w * (d.cruiser ? .65 : 1), top: .005, bottom: .014, x, y: top(x, z) - .002 });
    }
    add('hullDark', loft(trough, { sides: d.trough, power: 3 }));
    for (let i = 0; i < d.backLights; i++) {
      const z = .14 - i * (.102 / d.backLights), x = side * (offset + (i % 2 ? .004 : -.003));
      add('windows', at(new THREE.BoxGeometry(.0025, .002, .005), x, loftSurface(trough, x, z, 3), z));
    }
    for (let i = 0; i < d.flankLights; i++) {
      const z = .238 - i * (.38 / d.flankLights);
      add('windows', at(new THREE.BoxGeometry(.003, .002, .006), side * loftWidth(belly, z), z >= .02 ? -.024 : -.036, z));
    }
    // Claws under the belly: two pairs, hooked forward.
    for (const [z, reach] of ([[0.06, 0.05], [-0.01, 0.042]] as const).slice(0, d.claws)) {
      add('hullDark', tube([[side * .051, -.052, z], [side * .062, -.091, z + .008], [side * .06, -.054 - reach, z + .039], [side * .056, -.077 - reach, z + .042]], (t) => 0.0085 * (1 - 0.8 * t) + 0.0012));
    }
    // Flank plates on the tail and stub fins at its waist.
    add('hull', loft([
      { z: -.153, w: .011, top: .018, x: side * .082, y: -.033 },
      { z: -.273, w: .018, top: .036, x: side * .098, y: -.042 },
      { z: -.4, w: .005, top: .012, x: side * .068, y: -.058 },
    ], { sides: 8 }));
  }
  if (d.cruiser) {
    // The shell's deeply recessed cheeks continue into a pair of aft-biased fins.
    for (const side of [-1, 1]) {
      add(
        'hull',
        loft(
          [
            { z: 0.245, w: 0.006, top: 0.009, bottom: 0.012, x: side * 0.078, y: -0.005 },
            { z: 0.12, w: 0.018, top: 0.025, bottom: 0.025, x: side * 0.106, y: -0.006 },
            { z: -0.045, w: 0.025, top: 0.023, bottom: 0.025, x: side * 0.122, y: -0.01 },
            { z: -0.18, w: 0.018, top: 0.012, bottom: 0.018, x: side * 0.131, y: -0.025 },
            { z: -0.255, w: 0.005, top: 0.004, bottom: 0.006, x: side * 0.145, y: -0.039 },
          ],
          { sides: 8, power: 2.15 },
        ),
      );
      add(
        'hullDark',
        loft(
          [
            { z: 0.15, w: 0.004, top: 0.006, bottom: 0.004, x: side * 0.105, y: 0.014 },
            { z: 0.02, w: 0.006, top: 0.006, bottom: 0.005, x: side * 0.126, y: 0.014 },
            { z: -0.14, w: 0.004, top: 0.004, bottom: 0.004, x: side * 0.133, y: -0.009 },
          ],
          { sides: 6, power: 2.6 },
        ),
      );
    }
  } else {
    // The Rannoch ship has a second course of cheek scales over the dark
    // thorax. Sweep their seams back into the brow and around the troughs.
    for (const s of [-1, 1]) {
      add(
        'hull',
        loft(
          [
            { z: 0.307, x: s * 0.062, y: 0.011, w: 0.012, top: 0.007 },
            { z: 0.266, x: s * 0.1, y: 0.022, w: 0.024, top: 0.028 },
            { z: 0.212, x: s * 0.117, y: 0.025, w: 0.03, top: 0.034 },
            { z: 0.159, x: s * 0.122, y: 0.018, w: 0.028, top: 0.041 },
            { z: 0.115, x: s * 0.119, y: 0.006, w: 0.024, top: 0.04 },
            { z: 0.075, x: s * 0.12, y: -0.018, w: 0.014, top: 0.017 },
          ],
          { sides: 12, power: 2.5 },
        ),
      );
      add(
        'accent',
        loft(
          [
            { z: 0.261, x: s * 0.105, y: 0.013, w: 0.01, top: 0.008 },
            { z: 0.204, x: s * 0.139, y: 0.004, w: 0.01, top: 0.014 },
            { z: 0.153, x: s * 0.144, y: -0.004, w: 0.005, top: 0.01 },
            { z: 0.101, x: s * 0.132, y: -0.018, w: 0.006, top: 0.004 },
          ],
          { sides: 8 },
        ),
      );
      // A deep scallop between abdomen and tail exposes the ribbed keel.
      add(
        'hull',
        loft(
          [
            { z: -0.042, x: s * 0.073, y: -0.05, w: 0.02, top: 0.022 },
            { z: -0.093, x: s * 0.085, y: -0.06, w: 0.032, top: 0.043 },
            { z: -0.155, x: s * 0.08, y: -0.071, w: 0.031, top: 0.042 },
            { z: -0.205, x: s * 0.06, y: -0.072, w: 0.029, top: 0.027 },
            { z: -0.24, x: s * 0.055, y: -0.054, w: 0.017, top: 0.013 },
          ],
          { sides: 10 },
        ),
      );
      for (let i = 0; i < 7; i++) {
        const z = -0.07 - i * 0.018;
        add(
          'accent',
          loft(
            [
              { z, x: s * 0.027, y: -0.081, w: 0.026, top: 0.031 },
              { z: z - 0.011, x: s * 0.027, y: -0.081, w: 0.026, top: 0.028 },
            ],
            { sides: 8 },
          ),
        );
      }
    }
  }
  // Low double brow seated in the forward plates. The arc sweeps back
  // from its crown and the outer ends fade into the shoulders.
  for (const side of [-1, 1]) {
    const brow: LoftStation[] = [];
    for (const [z, u, w, rise] of [
      [0.263, 0.001, 0.004, 0.003],
      [0.254, 0.012, 0.015, 0.007],
      [0.244, 0.032, 0.014, 0.012],
      [0.23, 0.053, 0.009, 0.009],
      [0.216, 0.065, 0.003, 0.002],
    ]) {
      const x = u * side * (d.cruiser ? 0.74 : 1);
      brow.push({ z, x, y: top(x, z) - 0.002, top: rise, bottom: 0.013, w });
    }
    add('hull', loft(brow, { sides: d.cruiser ? 6 : 10, power: 2.7 }));
  }

  // Paired rails run through a continuous, tapered yoke, never across a
  // blank gap. The Rannoch pod has split cheeks and a darker core.
  add(
    'hullDark',
    loft(
      [
        { z: 0.29, w: 0.055, y: -0.009, top: 0.026 },
        { z: 0.328, w: 0.032, y: -0.023, top: 0.021 },
        { z: 0.373, w: 0.04, y: -0.045, top: 0.021 },
      ],
      { sides: 10, power: 3 },
    ),
  );
  for (const side of [-1, 1]) {
    add(
      'accent',
      loft(
        [
          { z: 0.299, x: side * 0.023, w: 0.012, y: 0.003, top: 0.014 },
          { z: 0.335, x: side * 0.021, w: 0.009, y: -0.013, top: 0.013 },
          { z: 0.372, x: side * 0.023, w: 0.012, y: -0.03, top: 0.011 },
        ],
        { sides: 6, power: 3 },
      ),
    );
    if (!d.cruiser)
      add(
        'hull',
        loft(
          [
            { z: 0.346, x: side * 0.035, w: 0.015, y: -0.039, top: 0.014 },
            { z: 0.372, x: side * 0.043, w: 0.016, y: -0.05, top: 0.021 },
            { z: 0.408, x: side * 0.042, w: 0.014, y: -0.068, top: 0.016 },
            { z: 0.452, x: side * 0.031, w: 0.009, y: -0.081, top: 0.013 },
            { z: 0.481, x: side * 0.017, w: 0.006, y: -0.089, top: 0.008 },
          ],
          { sides: 10, power: 2.8 },
        ),
      );
  }
  add(
    'hull',
    loft(
      [
        { z: 0.345, w: 0.036, top: 0.026, bottom: 0.025, y: -0.045 },
        { z: 0.373, w: d.cruiser ? 0.049 : 0.043, top: 0.036, bottom: 0.034, y: -0.054 },
        { z: 0.42, w: 0.045, top: 0.03, bottom: 0.032, y: -0.065 },
        { z: 0.475, w: 0.028, top: 0.019, bottom: 0.019, y: -0.081 },
        { z: 0.5, w: 0.006, top: 0.005, bottom: 0.006, y: -0.094 },
      ],
      { sides: d.cruiser ? 10 : 14, power: 2.7 },
    ),
  );
  add(
    'hullDark',
    loft(
      [
        { z: 0.391, w: 0.008, y: -0.025, top: 0.003 },
        { z: 0.423, w: 0.012, y: -0.037, top: 0.006 },
        { z: 0.472, w: 0.01, y: -0.065, top: 0.005 },
      ],
      { sides: 6, power: 3 },
    ),
  );
  add('windows', at(new THREE.BoxGeometry(0.012, 0.003, 0.003), 0, -0.031, 0.418));

  const muzzle = new THREE.Vector3(0, -0.074 * L, 0.488 * L);
  add('hullDark', at(zCylinder(0.007, 0.009, 0.06, 10), 0, -0.074, 0.458));
  // Drives: three under the tail's after edge.
  const nodes = [new THREE.Vector3(0, -0.07 * L, -0.462 * L), new THREE.Vector3(0.062 * L, -0.06 * L, -0.38 * L), new THREE.Vector3(-0.062 * L, -0.06 * L, -0.38 * L)];
  for (const n of nodes) {
    const x = n.x / L, y = n.y / L, z = n.z / L;
    add('hullDark', at(zCylinder(0.014, 0.017, 0.05, 10), x, y, z + 0.028));
    add('engine', at(zCylinder(0.011, 0.009, 0.004, 10), x, y, z + 0.004));
  }
  return assemble(parts, palette, nodes, L, muzzle, glow);
}

export function buildGethFrigate(): BuiltShip {
  const L = 1.5, P = 2.6;
  const parts = newParts();
  const add = (layer: keyof Parts, ...gs: THREE.BufferGeometry[]): void => { for (const g of gs) parts[layer].push(g.scale(L, L, L)); };
  add('hullDark', loft([
    { z: 0.3, w: 0.05, top: 0.03, bottom: 0.03, y: -0.03 }, { z: 0.16, w: 0.091, top: 0.045, bottom: 0.048, y: -0.036 }, { z: -0.1, w: 0.087, top: 0.04, bottom: 0.048, y: -0.036 },
    { z: -0.26, w: 0.05, top: 0.016, bottom: 0.03, y: -0.044 },
  ], { sides: 8, power: P }));
  const shell: LoftStation[] = [
    { z: 0.325, w: 0.04, top: 0.02, bottom: 0.03, y: -0.004 }, { z: 0.27, w: 0.122, top: 0.058, bottom: 0.05, y: 0.002 }, { z: 0.145, w: 0.143, top: 0.076, bottom: 0.048, y: 0.012 },
    { z: 0.02, w: 0.137, top: 0.066, bottom: 0.042, y: 0.008 }, { z: -0.08, w: 0.118, top: 0.046, bottom: 0.036, y: -0.004 }, { z: -0.195, w: 0.092, top: 0.03, bottom: 0.03, y: -0.02 },
  ];
  for (const st of shell) { st.w *= .78; st.top *= .9; }
  add('hull', loft(shell, { sides: 10, power: P }));
  // The laps: dark bands across the back where the larger ships' shells overlap.
  for (const z of [0.14, -0.03]) {
    const w = loftWidth(shell, z), top = loftSurface(shell, 0, z, P), y = top - 0.03;
    add('hullDark', loft([{ z: z - 0.006, w: w + 0.0015, top: 0.0315, bottom: 0.004, y }, { z: z + 0.006, w: w + 0.0015, top: 0.0315, bottom: 0.004, y }], { sides: 10, power: P }));
  }
  // The spine shell down the back, as the larger ships carry.
  add('accent', loft(([[0.25, 0], [0.17, 0.03], [-0.02, 0.032], [-0.15, 0]] as const).map(([z, w]) => ({ z, w, top: w > 0 ? 0.018 : 0, bottom: 0.008, y: loftSurface(shell, 0, z, P) - 0.006 })), { sides: 6, power: 2.4 }));
  const tail: LoftStation[] = [
    { z: -0.17, w: 0.08, top: 0.024, bottom: 0.028, y: -0.03 }, { z: -0.28, w: 0.09, top: 0.022, bottom: 0.028, y: -0.04 }, { z: -0.44, w: 0.056, top: 0.012, bottom: 0.016, y: -0.062 },
    { z: -0.5, w: 0, top: 0, y: -0.073 },
  ];
  add('hull', loft(tail, { sides: 8, power: 3 }));
  for (const side of [-1, 1]) {
    // A well in the tail's back: a raised rim, a black floor, a light at its centre.
    const x = side * 0.05, z = -0.265, r = 0.025, y = loftSurface(tail, x, z, 3);
    add('hull', at(new THREE.TorusGeometry(r, r * 0.24, 3, 6).rotateX(Math.PI / 2), x, y - r * 0.05, z));
    add('hullDark', at(new THREE.CylinderGeometry(r * 0.9, r * 0.9, r * 0.3, 6), x, y - r * 0.02, z));
    add('windows', at(new THREE.CylinderGeometry(r * 0.18, r * 0.18, r * 0.32, 4), x, y - r * 0.015, z));
    // Lights in the gap between shell and belly.
    for (const lz of [0.2, 0.08, -0.04]) add('windows', at(new THREE.BoxGeometry(0.004, 0.006, 0.02), side * (loftWidth(shell, lz) * 0.9), -0.042, lz));
  }
  // The forked stern stands clear of the tail at its trailing edge.
  for (const side of [-1, 1]) {
    add(
      'hull',
      loft(
        [
          { z: 0.025, w: 0.006, top: 0.005, bottom: 0.008, x: side * 0.076, y: -0.016 },
          { z: -0.1, w: 0.012, top: 0.012, bottom: 0.013, x: side * 0.109, y: -0.018 },
          { z: -0.28, w: .024, top: .015, bottom: .017, x: side * .128, y: -.027 },
          { z: -0.438, w: 0.004, top: 0.006, bottom: 0.007, x: side * .134, y: -.021 },
        ],
        { sides: 6, power: 2.2 },
      ),
    );
    add(
      'hullDark',
      loft(
        [
          { z: -0.1, w: 0.006, top: 0.003, bottom: 0.003, x: side * 0.103, y: -0.006 },
          { z: -0.28, w: 0.009, top: 0.003, bottom: 0.003, x: side * .127, y: -.013 },
          { z: -0.42, w: 0.003, top: 0.002, bottom: 0.002, x: side * .134, y: -.021 },
        ],
        { sides: 4 },
      ),
    );
  }
  // A slender sensor head flows straight into the cheek plates. Its
  // tapered underside hangs lower than the forked stern.
  add(
    'hullDark',
    loft(
      [
        { z: 0.29, w: 0.047, top: 0.025, y: -0.016 },
        { z: 0.33, w: 0.025, top: 0.017, y: -0.03 },
        { z: 0.378, w: 0.029, top: 0.017, y: -0.047 },
      ],
      { sides: 6 },
    ),
  );
  add(
    'hull',
    loft(
      [
        { z: 0.33, w: 0.027, top: 0.018, y: -0.032 },
        { z: 0.368, w: 0.042, top: 0.026, y: -0.041 },
        { z: 0.42, w: 0.037, top: 0.022, bottom: 0.027, y: -0.05 },
        { z: 0.475, w: 0.017, top: 0.018, bottom: 0.017, y: -0.066 },
        { z: 0.5, w: 0.005, top: 0.004, bottom: 0.004, y: -0.078 },
      ],
      { sides: 8, power: 2.2 },
    ),
  );
  add(
    'hullDark',
    loft(
      [
        { z: 0.355, w: 0.01, y: -0.019, top: 0.007 },
        { z: 0.415, w: 0.006, y: -0.028, top: 0.005 },
        { z: 0.465, w: 0.002, y: -0.046, top: 0.003 },
      ],
      { sides: 5 },
    ),
  );
  add('windows', at(new THREE.BoxGeometry(0.01, 0.005, 0.004), 0, -0.025, 0.418));
  add('hullDark', at(zCylinder(0.007, 0.009, 0.06, 6, true), 0, -0.074, 0.458));

  const muzzle = new THREE.Vector3(0, -0.074 * L, 0.488 * L);
  const nodes = [new THREE.Vector3(0.062 * L, -0.06 * L, -0.38 * L), new THREE.Vector3(-0.062 * L, -0.06 * L, -0.38 * L)];
  for (const n of nodes) {
    add('hullDark', at(zCylinder(0.016, 0.02, 0.05, 6, true), n.x / L, n.y / L, n.z / L + 0.028));
    add('engine', at(zCylinder(0.013, 0.011, 0.004, 6), n.x / L, n.y / L, n.z / L + 0.004));
  }
  return assemble(parts, 'geth', nodes, L, muzzle, GLOW);
}

/** Geth fighter: no pilot, so no canopy. A sensor lens in a bulbous body between two forward-swept mandibles. */
export const GETH_FIGHTER: FighterSpec = {
  faction: 'geth', length: 0.32, glowColor: GLOW,
  body: { width: 0.16, height: 0.14, sides: 8, eye: true },
  wing: { span: 0.3, root: 0.16, tip: 0.04, sweep: -0.3, z: -0.12, rise: -0.06 },
  tipPods: { radius: 0.02, length: 0.14 },
  engines: { count: 1, x: 0, radius: 0.06, length: 0.16 },
};
export function buildGethFighter(): BuiltShip {
  return buildFighter(GETH_FIGHTER);
}
