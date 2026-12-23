import * as THREE from 'three';
import { at, zCylinder } from '../geometry';
import { loft } from './loft';
import { assemble, newParts, type Parts } from './alliance';
import { buildFighter, type FighterSpec } from './fighterKit';
import type { BuiltShip } from './types';

const GLOW = 0xb8ffa0;

/** Salarian scout fighter: a slender dart with short wings and a V tail around one large drive. */
export const SALARIAN_FIGHTER: FighterSpec = {
  faction: 'salarian',
  length: 0.36,
  glowColor: GLOW,
  body: { width: 0.1, height: 0.08, sides: 8 },
  wing: { span: 0.22, root: 0.24, tip: 0.06, sweep: 0.16, z: -0.08, rise: 0.02 },
  engines: { count: 1, x: 0, radius: 0.07, length: 0.24 },
  fins: { count: 2, height: 0.1, root: 0.12, tip: 0.04, sweep: 0.08, x: 0.03, z: -0.28, cant: 0.6 },
  guns: { x: 0.032, y: -0.014, from: 0.26, to: 0.55, radius: 0.008 },
  flash: true,
  nozzles: true,
};
export function buildSalarianFighter(): BuiltShip {
  return buildFighter(SALARIAN_FIGHTER);
}

/**
 * Atlas ME-033–035 describes organic, open-centred concepts. These Union
 * designs keep the old STG sensor head and every exhaust location. Two
 * arches join the forebody and keel around a genuine open survey aperture.
 * The escort folds its arms back, the cruiser bows them up, and the large
 * ship carries a second, high pair of drives on an inner set of arches.
 */
type Section = [z: number, x: number, y: number, halfBeam: number, depth: number];
type Mission = 'scout' | 'cruiser' | 'flagship';

function unionHull(
  mission: Mission,
  L: number,
  spread: number,
  drop: number,
  podLength: number,
  muzzle: THREE.Vector3,
): BuiltShip {
  const scout = mission === 'scout',
    large = mission === 'flagship';
  const parts = newParts();
  const nodes = [new THREE.Vector3(0, 0, -L * 0.5)];
  // Exhaust indexing is centre, main pair, then the optional upper pair.
  const highNodes: THREE.Vector3[] = [];

  // All stations use fractions of design length. Changing the aperture or
  // crest can therefore never move an exhaust or change the nose datum.
  function shell(part: keyof Parts, side: number, rows: Section[], sides = scout ? 8 : 12) {
    const shape = loft(
      rows.map(([z, x, y, w, top]) => ({ z, x: side * x, y, w, top })),
      { sides, power: 2.35 },
    );
    parts[part].push(shape.scale(L, L, L));
  }
  function ring(part: keyof Parts, x: number, y: number, z: number, r: number, depth: number, slope = 1) {
    parts[part].push(at(zCylinder(r * L, r * slope * L, depth * L, scout ? 8 : 12), x * L, y * L, z * L));
  }

  const crown = large ? 0.136 : scout ? 0.073 : 0.114;
  const rise = large ? 0.024 : scout ? 0.005 : 0.039;
  const jaw = large ? 0.09 : scout ? 0.042 : 0.061;
  const neck = scout ? 0.245 : 0.196;
  const hip = scout ? -0.084 : large ? -0.193 : -0.165;
  // A split rim around the head. Oblique side eyes face outwards. Recess
  // the visor between its two thin ceramic lips, with a seam down the cap.
  shell('hullDark', 1, [
    [0.5, 0, -0.008, 0.016, 0.012],
    [0.458, 0, 0.001, 0.04, 0.023],
    [0.39, 0, 0.004, jaw * 0.9, 0.029],
    [0.315, 0, 0.008, jaw, 0.028],
    [neck, 0, 0, 0.039, 0.022],
    [neck - 0.043, 0, -0.002, 0.008, 0.006],
  ]);
  shell('hull', 1, [
    [0.49, 0, 0.003, 0.014, 0.009],
    [0.425, 0, 0.017, jaw * 0.77, 0.018],
    [0.345, 0, 0.022, jaw, 0.022],
    [0.279, 0, 0.013, jaw * 0.85, 0.02],
    [neck - 0.009, 0, 0.004, 0.009, 0.007],
  ]);
  shell(
    'accent',
    1,
    [
      [0.445, 0, 0.028, 0.003, 0.003],
      [0.36, 0, 0.043, 0.009, 0.004],
      [0.29, 0, 0.034, 0.012, 0.003],
      [neck, 0, 0.009, 0.002, 0.003],
    ],
    6,
  );
  const bore = muzzle.y / L;
  ring('hullDark', 0, bore, (0.39 + muzzle.z / L) / 2, scout ? 0.01 : 0.012, muzzle.z / L - 0.39, 1.36);
  ring('accent', 0, bore, 0.493, 0.0165, 0.012);
  ring('hullDark', 0, 0, -0.468, 0.032, 0.064, 1.23);
  ring('engine', 0, 0, -0.5, 0.021, 0.004);
  // Preserve the fitted length of the authored builders, including the old
  // overhang. The collar projects aft around the fixed central drive.
  const aft = scout ? 0.015 : large ? 0.158 : 0.056;
  parts.hull.push(at(zCylinder(0.031 * L, 0.028 * L, aft + 0.003 * L, 12, true), 0, 0, -0.5 * L + (0.003 * L - aft) / 2));
  shell('hull', 1, [
    [hip + 0.037, 0, -0.006, 0.011, 0.007],
    [hip - 0.024, 0, -0.008, 0.062, 0.036],
    [-0.314, 0, -0.008, 0.074, 0.047],
    [-0.385, 0, -0.004, 0.057, 0.045],
    [-0.47, 0, 0, 0.032, 0.028],
  ]);
  shell(
    'accent',
    1,
    [
      [hip + 0.023, 0, -0.003, 0.003, 0.004],
      [hip - 0.029, 0, 0.026, 0.013, 0.006],
      [-0.312, 0, 0.04, 0.017, 0.011],
      [-0.39, 0, 0.037, 0.015, 0.009],
      [-0.464, 0, 0.025, 0.006, 0.004],
    ],
    8,
  );

  // Sockets follow the same engine transforms as the old Union models.
  function pod(side: number, x: number, y: number, z: number, radius: number, length: number) {
    (y > 0 ? highNodes : nodes).push(new THREE.Vector3(side * x * L, y * L, z * L));
    const q = (t: number) => z + length * t;
    shell(
      'hullDark',
      side,
      [
        [q(0.92), x * 0.89, y, 0.004, 0.005],
        [q(0.69), x, y, radius * 0.82, radius * 0.83],
        [q(0.3), x, y, radius, radius * 0.9],
        [q(0.01), x, y, radius * 0.72, radius * 0.66],
      ],
      8,
    );
    shell(
      'hull',
      side,
      [
        [q(1), x * 0.86, y + 0.008, 0.001, 0.002],
        [q(0.73), x * 0.97, y + 0.01, radius * 0.8, radius * 0.67],
        [q(0.42), x, y + 0.008, radius, radius * 0.92],
        [q(0.16), x, y + 0.005, radius * 0.87, radius * 0.74],
        [q(0.05), x, y + 0.006, radius * 0.7, radius * 0.41],
      ],
      8,
    );
    shell(
      'accent',
      side,
      [
        [q(0.83), x * 0.933, y + 0.014, 0.002, 0.004],
        [q(0.52), x * 0.98, y + radius + 0.006, 0.007, 0.004],
        [q(0.23), x, y + radius + 0.002, 0.005, 0.003],
        [q(0.12), x, y + radius * 0.8, 0.003, 0.002],
      ],
      6,
    );
    ring('engine', side * x, y, z + 0.004, radius * 0.51, 0.006);
  }

  for (const side of [-1, 1]) {
    // Pair of tapered bony arches and a separate green inner lip. Both are
    // deeply cambered, so the opening also reads at oblique camera angles.
    const arm: Section[] = [
      [0.385, jaw * 0.5, 0.003, 0.012, 0.014],
      [0.291, jaw * 0.87, 0.01, 0.026, 0.025],
      [0.222, crown * 0.74, 0.014, 0.035, 0.027],
      [0.141, crown * 0.93, rise * 0.92, 0.036, 0.026],
      [0.04, crown, rise, 0.03, 0.024],
      [hip * 0.48, crown * 0.94, rise * 0.36, 0.025, 0.022],
      [hip, crown * 0.67, -0.004, 0.029, 0.025],
      [hip - 0.054, 0.041, -0.009, 0.029, 0.022],
      [hip - 0.105, 0.016, -0.008, 0.01, 0.006],
    ];
    shell('hull', side, arm);
    shell(
      'accent',
      side,
      arm.slice(1, -1).map(([z, x, y, w, r]) => [z, x - 0.84 * w, y + 0.35 * r, 0.009, 0.009]),
      6,
    );
    shell(
      'hullDark',
      side,
      arm.slice(1, -1).map(([z, x, y, w, r]) => [z, x + 0.15 * w, y + 0.94 * r, 0.006, 0.004]),
      6,
    );
    // Faceted inlaid sensor strip running under the brow.
    shell(
      'windows',
      side,
      [
        [0.459, 0.034, 0, 0.002, 0.002],
        [0.402, jaw * 0.89, 0.006, 0.003, 0.003],
        [0.357, jaw * 0.97, 0.008, 0.004, 0.002],
        [0.322, jaw, 0.008, 0.002, 0.001],
      ],
      5,
    );

    const x = spread / L,
      y = -drop / L;
    const shoulder = scout ? 0.093 : large ? 0.185 : -0.018;
    shell('hull', side, [
      [shoulder, crown * 0.87, rise, 0.011, 0.01],
      [shoulder - 0.052, crown * 1.01, rise * 0.56, 0.025, 0.021],
      [shoulder - 0.094, (crown + x) * 0.5, 0.001, 0.026, 0.019],
      [-0.157, x * 0.91, y * 0.71, 0.019, 0.015],
      [-0.217, x, y, 0.018, 0.017],
      [-0.305, x, y, 0.006, 0.012],
    ]);
    pod(side, x, y, -0.3 - (0.4 * podLength) / L, scout ? 0.026 : 0.023, podLength / L);
    if (large) {
      const inner = 1.15 / L,
        high = 0.5 / L;
      shell('hull', side, [
        [0.263, 0.058, 0.017, 0.014, 0.018],
        [0.174, 0.064, 0.048, 0.018, 0.02],
        [0.068, 0.085, 0.072, 0.018, 0.018],
        [-0.029, 0.104, 0.075, 0.015, 0.012],
        [-0.137, inner, high, 0.022, 0.017],
        [-0.22, inner, high, 0.011, 0.009],
      ]);
      shell(
        'accent',
        side,
        [
          [0.224, 0.057, 0.052, 0.002, 0.002],
          [0.16, 0.071, 0.069, 0.008, 0.003],
          [0.069, 0.084, 0.09, 0.007, 0.005],
          [-0.035, 0.104, 0.086, 0.005, 0.004],
          [-0.13, inner, 0.074, 0.002, 0.001],
        ],
        6,
      );
      pod(side, inner, high, -0.24 - 0.8 / L, 0.02, 2 / L);
    }
    // Narrow navigation lights along the inner rim. Sample the same loft
    // stations so that light strips never bridge the open centre.
    for (let i = 2; i < 6; i++) {
      const [z, x, y, w, r] = arm[i];
      parts.windows.push(
        at(
          new THREE.BoxGeometry(0.003 * L, 0.003 * L, 0.008 * L),
          side * (x - 0.86 * w) * L,
          (y + 0.36 * r + 0.008) * L,
          z * L,
        ),
      );
    }
  }
  // The scout masks its exhaust under one swept fairing. The cruiser
  // carries ventral survey vanes. Twin elevated fins on the flagship
  // continue the inner arches without bridging the central aperture.
  if (scout) {
    shell('hullDark',1,[[-.167,0,.002,.02,.011],[-.276,0,.023,.042,.022],
      [-.361,0,.036,.032,.024],[-.473,0,.058,.013,.008],[-.502,0,.066,.003,.002]],8);
    shell('accent',1,[[-.24,0,.039,.008,.004],[-.355,0,.058,.014,.004],[-.477,0,.066,.003,.002]],6);
  } else for (const side of [-1,1]) {
    if (large) {
      shell('hull',side,[[.183,.067,.046,.011,.012],[.089,.081,.082,.017,.026],
        [.018,.089,.095,.014,.037],[-.074,.107,.129,.01,.025],[-.158,.121,.169,.002,.004]],8);
      shell('accent',side,[[.113,.091,.087,.005,.006],[.019,.101,.108,.005,.014],
        [-.075,.116,.137,.004,.012],[-.149,.121,.163,.001,.003]],6);
    } else {
      shell('hull',side,[[.28,.049,.001,.017,.013],[.175,.097,-.01,.026,.027],
        [.09,.139,-.046,.026,.022],[.012,.157,-.092,.016,.016],[-.061,.158,-.128,.002,.002]],8);
      shell('accent',side,[[.145,.118,-.012,.006,.004],[.076,.149,-.04,.008,.007],
        [.007,.161,-.08,.005,.009],[-.049,.158,-.12,.002,.002]],6);
    }
  }
  return assemble(parts, 'salarian', [...nodes, ...highNodes], L, muzzle, GLOW);
}

export function buildStgFrigate(): BuiltShip {
  return unionHull('scout', 1.5, 0.3, 0.05, 0.5, new THREE.Vector3(0, -0.02, 0.83));
}

export function buildSalarianCruiser(): BuiltShip {
  return unionHull('cruiser', 5.2, 1, 0.15, 1.8, new THREE.Vector3(0, -0.05, 2.8));
}

export function buildSalarianDreadnought(): BuiltShip {
  return unionHull('flagship', 8.6, 1.7, 0.25, 3, new THREE.Vector3(0, -0.08, 4.6));
}
