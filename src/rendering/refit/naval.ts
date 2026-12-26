import { BufferGeometry, Float32BufferAttribute, Mesh, Vector3 } from 'three';
import { ALLIANCE_FIGHTER } from '../ships/alliance';
import { ALLIANCE_INTERCEPTOR } from '../ships/allianceExpansion';
import { CERBERUS_FIGHTER } from '../ships/cerberus';
import type { FighterSpec } from '../ships/fighterKit';
import type { BuiltShip } from '../ships/types';
import type { RefitKit } from './kit';
import { Inlay, type Patch } from './contours';

const night = 0x09141e,
  pearl = 0xd2dce6,
  metal = 0x728398,
  slate = 0x344557,
  amber = 0xffab46;
const pilots: Record<string, FighterSpec> = {
  alliance_fighter: ALLIANCE_FIGHTER,
  alliance_interceptor: ALLIANCE_INTERCEPTOR,
  cerberus_fighter: CERBERUS_FIGHTER,
};
const point = (x: number, y: number, z: number) => new Vector3(x * 0.01, y * 0.01, z * 0.01);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// These drawings follow the source yards' own cross sections. Dimensions
// are metres, with +Z forward. A patch has two surface coordinates and
// outward lift. Inlay calculates winding separately for mirrored surfaces.
class Yard {
  readonly d = new Inlay();
  private readonly mask: number[] = [];
  readonly paint: number;
  readonly lamp: number;
  constructor(
    id: string,
    private readonly scale: number,
  ) {
    const black = id.startsWith('cerberus_');
    this.paint = black ? 0xe77a25 : id === 'alliance_normandy_sr1' ? 0xa33238 : 0x1954a3;
    this.lamp = black ? 0xffbc77 : 0x81d9ff;
  }

  patch(position: Patch['vertex']): Patch {
    const vertex: Patch['vertex'] = (u, v, h) => position(u, v, h).multiplyScalar(this.scale);

    // Reserve each bed in the contour map used for routine maintenance
    // trim. Only these two triangles per bed are rasterized at setup time.
    const a = vertex(0, 0, 0.1),
      b = vertex(1, 0, 0.1),
      c = vertex(0, 1, 0.1),
      d = vertex(1, 1, 0.1);
    this.mask.push(...a, ...b, ...c, ...b, ...c, ...d);
    return { vertex, face: 'top', length: 30, width: 10, pitch: 100, dark: false };
  }

  write(ship: BuiltShip, k: RefitKit): BuiltShip {
    if (!this.mask.length) return ship;
    this.d.write(k);
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.mask, 3));
    // Copy the scene nodes only. The mask is CPU-only, never attached to a
    // cached template, instantiated ship, or either output material batch.
    const group = ship.group.clone(true);
    const hull = group.getObjectByName('hull') as Mesh;
    group.add(new Mesh(g, hull.material));
    return { ...ship, group };
  }

  radiator(p: Patch, count = 9) {
    const b = this.d;
    b.band(p, metal, 0.24, 0, 1, 0, 1, false, 0, 0, true);
    b.band(p, night, 0.3, 0.03, 0.97, 0.06, 0.94);
    for (let i = 0; i < count; i++) {
      const x = 0.07 + (i * 0.86) / count;
      b.band(p, slate, 0.35, x, x + 0.58 / count, 0.12, 0.87, false, 0.04);
      b.band(p, pearl, 0.44, x, x + 0.13 / count, 0.12, 0.84, false, 0.04);
    }
    b.band(p, this.paint, 0.48, 0.1, 0.88, 0.81, 0.94);
    b.band(p, this.lamp, 0.51, 0.72, 0.86, 0.85, 0.9, true);
  }

  pennant(p: Patch, count = 3) {
    const b = this.d;
    b.band(p, slate, 0.19, 0.01, 0.99, 0.04, 0.96, false, 0, 0, true);
    b.band(p, this.paint, 0.25, 0.035, 0.96, 0.09, 0.91, false, -0.05);
    b.band(p, pearl, 0.33, 0.08, 0.91, 0.71, 0.78, false, -0.035);
    b.band(p, night, 0.36, 0.13, 0.57, 0.24, 0.55, false, 0.15);
    for (let j = 0; j < count; j++) b.band(p, pearl, 0.42, 0.6 + j * 0.078, 0.64 + j * 0.078, 0.19, 0.63, false, -0.15);
    b.band(p, this.lamp, 0.41, 0.17, 0.28, 0.34, 0.43, true, 0.15);
  }

  gallery(p: Patch, count: number) {
    const b = this.d;
    b.band(p, slate, 0.29, 0, 1, 0, 1, false, 0, 0, true);
    b.band(p, night, 0.36, 0.02, 0.98, 0.09, 0.91);
    b.band(p, this.paint, 0.41, 0.03, 0.96, 0.14, 0.24);
    for (let i = 0; i < count; i++) {
      const u = 0.05 + (i * 0.9) / count;
      b.band(p, metal, 0.44, u, u + 0.15 / count, 0.32, 0.85);
      if (i % 7 !== 4)
        b.band(p, i % 11 === 2 ? amber : this.lamp, 0.49, u + 0.23 / count, u + 0.7 / count, 0.39, 0.63, true);
    }
  }

  lane(p: Patch, n: number) {
    const b = this.d;
    b.band(p, night, 0.13, 0, 1, 0, 1);
    for (const v of [0.055, 0.9]) {
      b.band(p, this.paint, 0.2, 0.03, 0.97, v, v + 0.047);
      for (let i = 0; i < n; i++) {
        const x = 0.045 + (i * 0.9) / n;
        b.band(p, i % 4 === 0 ? amber : this.lamp, 0.33, x, x + 0.4 / n, v, v + 0.047, true);
      }
    }
    for (let j = 0; j < 3; j++) {
      const x = 0.07 + j * 0.027;
      b.band(p, pearl, 0.27, x, x + 0.014, 0.18, 0.82);
    }
    for (let i = 0; i < n - 4; i++) {
      const x = 0.2 + (i * 0.58) / (n - 4);
      b.band(p, metal, 0.33, x, x + 0.29 / (n - 4), 0.46, 0.54);
    }
    for (const u of [0.81, 0.87, 0.93]) {
      b.band(p, pearl, 0.3, u, u + 0.018, 0.16, 0.5, false, 0.13);
      b.band(p, pearl, 0.3, u, u + 0.018, 0.5, 0.84, false, -0.13);
    }
  }
}

// Vertical tail numbers, formation lamps and articulated tail plane joints.
// Follow the same cant and longitudinal compression as the fighter kit.
// These surfaces stay behind the canopy, even at maximum trim height.
function tails(y: Yard, spec: FighterSpec) {
  const f = spec.fins!;
  const L = spec.length * 100,
    c = Math.cos(f.cant ?? 0),
    s = Math.sin(f.cant ?? 0);
  const thickness = 0.45 * Math.max(1.2, L * spec.body.height * 0.22);
  const shaft = 0.5 + Math.max(0.5, spec.guns?.to ?? 0.5);
  for (const side of [-1, 1])
    for (const face of [-1, 1]) {
      const p = y.patch((u, v, h) => {
        const span = 0.12 + 0.84 * u;
        const chord = mix(f.root, f.tip, span);
        const lift = face * (thickness * (1 - 0.55 * span) + 0.095 * h);
        const x = L * (f.x + f.height * span * s) + lift * c;
        const deck = L * (spec.body.height * 0.3 + f.height * span * c) - lift * s;
        const z = L * ((0.5 + f.z - span * f.sweep - (0.04 + 0.91 * v) * chord) / shaft - 0.5);
        return point(side * x, deck, z);
      });
      y.pennant(p, spec === ALLIANCE_INTERCEPTOR ? 2 : spec === CERBERUS_FIGHTER ? 4 : 3);
    }
}

function decks(y: Yard, id: string, side: number) {
  if (id === 'alliance_carrier') {
    // The deck tips down 0.2 radians outside the drive block.
    const strip = (u: number, v: number, h: number) => {
      const x = 77.5 + 9 * v;
      return point(side * x, 28.44 - Math.tan(0.2) * (x - 67.5) + h, mix(-196, 303, u));
    };
    y.lane(y.patch(strip), 27);
    y.gallery(
      y.patch((u, v, h) => point(side * (137.25 + h), -24 + 10 * v, mix(-198, 18, u))),
      27,
    );
    y.pennant(
      y.patch((u, v, h) => point(side * (10 + 25 * v), 27 + h, mix(-235, 59, u))),
      side === 1 ? 1 : 2,
    );
  } else if (id === 'alliance_escort_carrier') {
    y.lane(
      y.patch((u, v, h) => point(side * (36 + 8 * v), -3.5 + 0.57 * h, mix(-184, -14, u))),
      12,
    );
    y.lane(
      y.patch((u, v, h) => point(side * (28 + 8 * v), -29.6 + ((9 + 86 * u) * 0.8) / 112 + 0.45 * h, 47 + 86 * u)),
      9,
    );
    y.gallery(
      y.patch((u, v, h) =>
        point(side * (60.3 + 0.8 + (u - 0.5) * 42 * 0.033 + 0.55 * h), -27 + 9 * v, mix(-117, -75, u)),
      ),
      7,
    );
  } else {
    y.lane(
      y.patch((u, v, h) => point(side * (3 + 13 * v), 26.9 - ((9 + 171 * u) * 2) / 190 + 0.55 * h, mix(-61, 110, u))),
      13,
    );
    y.gallery(
      y.patch((u, v, h) => point(side * (68 + 0.58 * h), -30.5 + 7 * v, mix(-224, 20, u))),
      30,
    );
    y.pennant(
      y.patch((u, v, h) => point(side * (3 + 7 * v), 24.9 - ((4 + 101 * u) * 7.7) / 124 + 0.5 * h, 124 + 101 * u)),
    );
  }
}

function station(y: Yard) {
  // The orbital hub is a 16-facet annulus. Its long inner gallery faces the
  // docking well. Blocked facets on the four cardinal arms are left open.
  const apothem = Math.cos(Math.PI / 16);
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8,
      co = Math.cos(a),
      si = Math.sin(a);
    const at = (x: number, height: number, r: number) => point(x * co + r * si, height, r * co - x * si);
    if (i % 4 === 0) continue;
    y.gallery(
      y.patch((u, v, h) => at(mix(-64, 64, u), 7 + 12 * v, 362 * apothem + h)),
      14,
    );
    y.gallery(
      y.patch((u, v, h) => at(mix(-56, 56, u), -10 + 20 * v, 316 * apothem - h)),
      11,
    );
    for (const side of [-1, 1]) {
      const panel = (x0: number, x1: number) =>
        y.patch((u, v, h) => at(mix(x0, x1, u), side * (22 + 1.45 * h), 325 + 26 * v));
      if (i % 2) {
        y.radiator(panel(-59, -13), 7);
        y.pennant(panel(-9, 57), 2);
      } else {
        // The diagonal faces carry raised docking pads at the midpoint.
        y.radiator(panel(-59, -34), 4);
        y.radiator(panel(34, 59), 4);
      }
    }
  }
  for (const side of [-1, 1]) {
    y.lane(
      y.patch((u, v, h) => point(side * mix(115, 302, u), 20 - ((15 + 187 * u) * 2) / 220 + h, -11 + 22 * v)),
      14,
    );
    for (const end of [-1, 1]) {
      const a = (side * (end > 0 ? 1 : 3) * Math.PI) / 4;
      y.radiator(
        y.patch((u, v, h) => point(1.5 + h, -224 + 93 * u, 43 + 96 * v).applyAxisAngle(new Vector3(0, 1, 0), a)),
        12,
      );
    }
  }
}

function frigate(y: Yard, id: string, side: number) {
  if (id === 'alliance_frigate') {
    // Follow the two distinct surfaces of the patrol frigate. The
    // graphite spar is lower and narrower than the white wing skin.
    const top = (x: number, h: number, z: number) => point(side * x, -0.68 + 0.29 * h, z);
    const shoulder = y.patch((u, v, h) => top(21 + 15 * u, h, -6 - 13 * u - 9 * v));
    y.pennant(shoulder, 2);
    const blades = y.patch((u, v, h) => top(38 + 24 * u, h, -15 - 19 * u - (16 - 2 * u) * v));
    y.radiator(blades, 14);
    const flap = y.patch((u, v, h) => top(20 + 25 * u, h, -33 - 4 * u - (5 + 2 * u) * v));
    y.d.band(flap, metal, .28, 0, 1, 0, 1, false, .05, .4);
    y.d.band(flap, night, .34, .03, .95, .16, .67, false, .05, .45);
    y.d.band(flap, amber, .39, .88, .935, .3, .53, true);
    const ventral = y.patch((u, v, h) => point(side * (19 + 37 * u), -8.3 - .35 * h, -23 - 23 * u - (11 - 6 * u) * v));
    y.radiator(ventral, 17);
    // Ribbed coolant panel on the sloping top of each independent nacelle.
    const duct = y.patch((u, v, h) => point(side * (74.9 + 6.2 * v), 4.1 - .05 * (3 + 18 * u) + .36 * h, -41 + 18 * u));
    y.radiator(duct, 9);
    const tail = y.patch((u, v, h) => point(side * (1.2 + .22 * h), 11 + v * 7.4, -52 + 10 * u - v * 9.4));
    y.pennant(tail, 2);
  } else if (id === 'cerberus_frigate' || id === 'cerberus_phantom') {
    const stealth = id === 'cerberus_phantom';
    for (const face of [-1, 1]) {
      const p = y.patch((u, v, h) => {
        const a = (stealth ? 0.4 : 0.63) + (stealth ? 0.55 : 0.22) * u;
        const height = stealth ? 3.5 : 2;
        const top = face * (height * (1 - 0.55 * a) + 0.46 * h) - (stealth ? 1.5 + 5 * a : 2 + 3 * a);
        const z = stealth
          ? 50 - 150 * a - (0.2 + 0.5 * v) * (190 - 162 * a)
          : 10 - 34 * a - (0.12 + 0.73 * v) * (60 - 38 * a);
        return point(side * (stealth ? 22 + 105 * a : 12 + 58 * a), top, z);
      });
      if (stealth) y.radiator(p, 16);
      else y.pennant(p, 2);
    }
  } else if (id === 'alliance_frigate_thanix') {
    // Both SR-2 nacelle caps taper in thickness as well as width.
    for (const outer of [false, true]) {
      const centre = outer ? 45 : 27,
        r = outer ? 12 : 16;
      const back = outer ? -108 : -102.5,
        fore = outer ? -21 : 19;
      const z = (back + fore) / 2 + 4.5;
      const cap = (a: number, b: number) =>
        y.patch((u, v, h) => {
          const t = mix(a, b, u);
          const taper = 1 - 0.48 * t;
          return point(
            side * (centre + (v - 0.5) * r * 0.57 * taper),
            (outer ? -14.5 : -8.5) + 5.2 + 2.75 * taper + 0.38 * h,
            z + (fore - back) * 0.57 * (t - 0.5),
          );
        });
      y.radiator(cap(0.04, 0.46), outer ? 7 : 10);
      y.pennant(cap(0.5, 0.95), outer ? 1 : 2);
    }
  } else if (id === 'alliance_normandy_sr1') {
    for (const x of [30.5, 38.8]) {
      y.radiator(
        y.patch((u, v, h) =>
          point(
            side * (x + (v - 0.5) * 4.2),
            4 + 1.3 * (0.98 - 0.33 * (0.04 + u * 0.9)) + 0.38 * h,
            -51.5 + 27 * (0.04 + u * 0.9),
          ),
        ),
        9,
      );
      y.pennant(
        y.patch((u, v, h) =>
          point(side * (x + (v - 0.5) * 4), -1.8 + 3.9 * (0.96 - (0.14 * (1 + u * 12)) / 62) + 0.4 * h, -67 + u * 12),
        ),
        x > 35 ? 1 : 2,
      );
    }
  } else if (id === 'alliance_frigate_javelin') {
    y.pennant(
      y.patch((u, v, h) => point(side * (13 + 16 * u), -1 - 0.16 * (3 + 16 * u) + 0.35 * h, 11 - 12 * u - 13 * v)),
    );
  }
}

function platforms(y: Yard, id: string, side: number) {
  for (const up of [-1, 1]) {
    if (id === 'alliance_defence_platform') {
      for (const face of [-1, 1])
        y.radiator(
          y.patch((u, v, h) => point(side * (94.6 + face * (0.8 + 0.275 * h)), up * (55 + 30 * v), -81 + 56 * u)),
          14,
        );
      y.pennant(y.patch((u, v, h) => point(side * (79 + 10 * v), up * (84 + 0.55 * h), -59 + 32 * u)));
    } else if (id === 'alliance_torpedo_platform') {
      // The lattice girder runs from (8,103) to (142,-98).
      y.lane(
        y.patch((u, v, h) =>
          point(side * (19 + 114 * u + 5 * (v - 0.5)), up * (4.5 + 0.44 * h), 86.5 - 171 * u + (5 * (v - 0.5)) / 1.5),
        ),
        15,
      );
    } else if (id === 'cerberus_defence_platform') {
      const a = (side * (up > 0 ? 1 : 3) * Math.PI) / 4;
      for (const face of [-1, 1]) {
        const panel = (x: number, start: number, end: number) =>
          y.patch((u, v, h) =>
            point(face * (x + 0.38 * h), mix(start, end, v), -65 + 30 * u).applyAxisAngle(new Vector3(0, 0, 1), a),
          );
        y.radiator(panel(3.2, 48, 76));
        y.pennant(panel(2.6, 79, 88), 2);
      }
    } else if (id === 'cerberus_sentry_battery') {
      y.radiator(
        y.patch((u, v, h) => point(side * (20 + 28 * v), up * (0.95 + 0.31 * h), -86 + 20 * u)),
        8,
      );
      y.pennant(
        y.patch((u, v, h) =>
          point(side * (28 + 16 * v), up * (16 - (0.6 * (4 + 46 * u)) / 55 + 0.31 * h), 48 + 46 * u),
        ),
      );
    }
  }
}

// The cruiser and dreadnought already have bespoke raised deck fittings.
// Fit the remaining narrow surfaces in their local rolled keel frames.
function lineShip(y: Yard, dread: boolean, L: number) {
  const root = dread ? 60 : 38,
    roll = dread ? 0.17 : 0.23,
    c = Math.cos(roll),
    s = Math.sin(roll);
  for (const side of [-1, 1]) {
    const at = (x: number, h: number, z: number) => new Vector3(side * x, h, z).multiplyScalar(L / 1000);
    const rolled = (x: number, h: number, z: number) =>
      at(root + (x - root) * c + h * s, (dread ? -12 : -6) + h * c - (x - root) * s, z);
    // Looking aft, each hull has a different set of working decks. Keep
    // these end plates on the transom, entirely between the drive bells.
    const transom = (z: number, x0: number, x1: number, low: number, high: number) =>
      y.patch((u, v, h) => at(mix(x0, x1, u), mix(low, high, v), z - h));
    const hatch = (p: Patch) => {
      const d = y.d;
      d.band(p, metal, .6, 0, 1, 0, 1, false, 0, .17, true);
      d.band(p, night, .72, .02, .92, .07, .94, false, 0, .22);
      for (let j = 0; j < 4; ++j) {
        const t = .17 + .142 * j;
        d.band(p, slate, .78, .02, .78, t, t + .106, false, .09);
      }
      d.band(p, y.paint, .84, .01, .81, .74, .87, false, .04);
      d.band(p, pearl, .9, .02, .53, .75, .79, false, .04);
      for (let i = 0; i < 5; ++i) {
        const t = .09 + .14 * i;
        d.band(p, i === 4 ? amber : y.lamp, .94, t, t + .064, .1, .13, true);
      }
    };
    if (dread) {
      // Twin side collars and a high service gallery over a split lock.
      hatch(transom(-430, 0, 10, -38, 3));
      y.gallery(transom(-430, .6, 45, 8.3, 14), 11);
      y.radiator(transom(-457, 28.5, 42.3, -18, -4), 6);
      // Split rails along the after blade. The armoured housings between
      // them remain exposed, with short inspection lamps on their roofs.
      y.pennant(
        y.patch((u, v, h) => at(9 + 12 * v, 82 + ((10 + 141 * u) * 2) / 175 + h, -465 + 141 * u)),
        3,
      );
      y.radiator(
        y.patch((u, v, h) => at(9 + 15 * v, 84 + 1.6 * h, 10 + 83 * u)),
        10,
      );
      y.gallery(
        y.patch((u, v, h) => at(44 - (4 * (16 + 309 * u)) / 350 + 1.6 * h, 19 + 7 * v, -234 + 309 * u)),
        34,
      );
      for (let j = 0; j < 4; j++) {
        const z = -360 + 90 * j;
        y.pennant(
          y.patch((u, v, h) => at(29 + 10 * v, 89 + 1.4 * h, z - 8 + 16 * u)),
          j + 1,
        );
      }
      // Narrow hinges in the blue stripe and the drive cap above the bell.
      y.gallery(
        y.patch((u, v, h) => rolled(87 - 13 * u + 7 * v, 14.2 + h, -62 + 150 * u)),
        18,
      );
      y.pennant(
        y.patch((u, v, h) => rolled(73 + 24 * v, 18 + 1.6 * h, -423 + 52 * u)),
        2,
      );
      y.radiator(
        y.patch((u, v, h) => rolled(66 + (18 - 9 * u) * v, 12 - ((7 + 84 * u) * 4) / 170 + h, 207 + 84 * u)),
        14,
      );
      y.gallery(
        y.patch((u, v, h) => rolled(132 + ((8 + 91 * u) * 4) / 120 + 1.8 * h, -23 + 9 * v, -332 + 91 * u)),
        16,
      );
      for (const [a, b, d0, d1] of [
        [-337, -223, 39.1, 42.9],
        [-218, -52, 42.93, 37.07],
        [-48, 140, 36.88, 25.6],
      ]) {
        const p = y.patch((u, v, h) => rolled(78 + 18 * v, -mix(d0, d1, u) - 1.6 * h, mix(a, b, u)));
        if (a < -300) y.pennant(p);
        else y.radiator(p, 15);
      }
    } else {
      // The cruiser has a tall tail with a pressurised upper deck. The
      // lower doors sit eight stations farther forward on the spine.
      hatch(transom(-470, 0, 17, -19, 21));
      y.gallery(transom(-478, .5, 17.5, 43, 50), 5);
      y.pennant(transom(-478, .5, 18, 29, 40), 2);
      y.gallery(
        y.patch((u, v, h) => at(28 + 1.5 * h, 32 + 6 * v, -443 + 114 * u)),
        12,
      );
      y.pennant(
        y.patch((u, v, h) => at(2 + 8 * v, 64 - ((4 + 42 * u) * 24) / 50 + 1.4 * h, -316 + 42 * u)),
        2,
      );
      y.radiator(
        y.patch((u, v, h) => rolled(95 + 20 * v, 18 + 1.3 * h, -290 + 43 * u)),
        8,
      );
      y.pennant(
        y.patch((u, v, h) => rolled(92 - 17 * u + 11 * v, 19.125 - 2.205 * u + 1.5 * h, -105 + 147 * u)),
        3,
      );
      y.gallery(
        y.patch((u, v, h) => rolled(61 + 9 * v, 16.9 - 1.02 * u + 1.5 * h, -140 + 69 * u)),
        9,
      );
      for (const [a, b, d0, d1] of [
        [-300, -150, 20, 19],
        [-150, 50, 19, 16],
        [50, 200, 16, 13],
      ]) {
        const p = y.patch((u, v, h) => rolled(51 + 19 * v, -mix(d0, d1, u) - 1.6 * h, mix(a + 3, b - 3, u)));
        if (a < 0) y.radiator(p, 12);
        else y.pennant(p);
      }
    }
  }
}

/** Add the selected class's bespoke pieces, then reserve their footprint
 * for the common skin drawing. Never add another in-flight mesh or pass. */
export function navalFinish(id: string, ship: BuiltShip, k: RefitKit): BuiltShip {
  if (!id.startsWith('alliance_') && !id.startsWith('cerberus_')) return ship;
  // The split relic cradle carries its own side galleries. The service
  // drawing is fitted to the two actual pontoons by the contour sampler.
  if (id === 'cerberus_klendagon' || id === 'alliance_teraton_gun') return ship;
  // fitToLength can slightly stretch a wing whose exhaust ends forward
  // of the stock plan. Apply the same ratio to the panel and its mask.
  const originalBow =
    id === 'alliance_frigate' ? 0.85 : id === 'cerberus_frigate' ? 0.9 : id === 'alliance_normandy_sr1' ? 0.82 : 0;
  const y = new Yard(id, originalBow ? ship.muzzle!.z / originalBow : 1);
  if (id === 'alliance_dreadnought' || id === 'alliance_cruiser') {
    lineShip(y, id === 'alliance_dreadnought', ship.lengthUnits);
    y.d.write(k);
    return ship;
  }
  if (pilots[id]) tails(y, pilots[id]);
  else if (id === 'alliance_orbital_station') station(y);
  else
    for (const side of [-1, 1]) {
      if (id.endsWith('_carrier')) decks(y, id, side);
      else if (id.endsWith('_platform') || id === 'cerberus_sentry_battery') platforms(y, id, side);
      else if (id === 'cerberus_nemesis')
        y.pennant(y.patch((u, v, h) => point(side * (18 + 6 * v), 6 - (4 + 40 * u) / 52 + 0.38 * h, 12 + 40 * u)));
      else if (id === 'alliance_strike_cruiser') {
        y.gallery(
          y.patch((u, v, h) => point(side * (19 + 0.55 * h), 38 + 6 * v, -107 + 91 * u)),
          12,
        );
        y.gallery(
          y.patch((u, v, h) => point(side * (13 + 0.55 * h), 52 + 6 * v, -86 + 50 * u)),
          8,
        );
      } else if (id === 'cerberus_atlas') {
        y.gallery(
          y.patch((u, v, h) => point(side * (110 - ((5 + 128 * u) * 4) / 150 + 0.65 * h), 8 + 9 * v, 25 + 128 * u)),
          20,
        );
        y.gallery(
          y.patch((u, v, h) => point(side * (110 + ((-90 + 82 * u) * 4) / 100 + 0.65 * h), 8 + 9 * v, -70 + 82 * u)),
          14,
        );
      } else if (id === 'alliance_agincourt') {
        // Its projecting bow frame changes the whole model's scale in
        // fitToLength. Recover the drawing unit from its original station.
        const unit = ship.muzzle!.z / 480;
        for (const z of [-284, -208, -132])
          y.radiator(
            y.patch((u, v, h) => new Vector3(side * (13 + 18 * v), 84 + 0.95 * h, z + 60 * u).multiplyScalar(unit)),
            10,
          );
      } else frigate(y, id, side);
    }
  return y.write(ship, k);
}
