import { Vector3 } from 'three';
import type { FighterSpec } from '../ships/fighterKit';
import { ALLIANCE_FIGHTER } from '../ships/alliance';
import { ALLIANCE_INTERCEPTOR } from '../ships/allianceExpansion';
import { ASARI_FIGHTER } from '../ships/asari';
import { CERBERUS_FIGHTER } from '../ships/cerberus';
import { GETH_FIGHTER } from '../ships/geth';
import { QUARIAN_FIGHTER } from '../ships/quarian';
import { SALARIAN_FIGHTER } from '../ships/salarian';
import { TURIAN_FIGHTER } from '../ships/turian';
import { Inlay, type Patch } from './contours';

const wings: Record<string, FighterSpec> = {
  alliance_fighter: ALLIANCE_FIGHTER,
  alliance_interceptor: ALLIANCE_INTERCEPTOR,
  asari_fighter: ASARI_FIGHTER,
  cerberus_fighter: CERBERUS_FIGHTER,
  geth_fighter: GETH_FIGHTER,
  quarian_fighter: QUARIAN_FIGHTER,
  salarian_fighter: SALARIAN_FIGHTER,
  turian_fighter: TURIAN_FIGHTER,
};

/** Lay in the swept leading edge, segmented trailing flaps, a striped access
 * panel, and a recessed tip lamp. Follow the wing kit's native span / chord
 * coordinates, including the compressed fore-aft scale of the Trident.
 * All four surfaces stay outboard of the canopy and below its sightline. */
export function wingTrim(id: string, trim: number, frame: number, plate: number, lamp: number) {
  const spec = wings[id];
  if (!spec) return;
  const { wing, body, length: L } = spec;
  const shaft = Math.max(0.5, spec.guns?.to ?? 0.5) + 0.5;
  const thickness = Math.max(0.012, L * body.height * 0.22);
  const d = new Inlay();
  if (!id.startsWith('alliance_') && !id.startsWith('cerberus_')) shoulderCovers(d, spec, trim, frame, lamp);
  for (const sign of [-1, 1])
    for (const top of [-1, 1]) {
      const p: Patch = {
        length: wing.span * 320,
        width: wing.root * 320,
        face: top === 1 ? 'top' : 'bottom',
        pitch: 120,
        dark: false,
        vertex: (s, t, h) => {
          const x = L * sign * (body.width * 0.3 + wing.span * s);
          const y = L * (wing.rise ?? 0) * s + top * (thickness * 0.5 * (1 - 0.55 * s) + (L * h) / 1000);
          const chord = wing.root * (1 - s) + wing.tip * s;
          return new Vector3(x, y, L * ((0.5 + wing.z - wing.sweep * s - t * chord) / shaft - 0.5));
        },
      };
      const a = wing.stripe ? 0.48 : 0.29;
      const b = spec.tipPods ? 0.84 : 0.935;
      // Outboard metal leading edge and tapering trim slip.
      d.band(p, frame, 0.38, 0.25, b, 0.022, 0.107, false, 0, 0, true);
      d.band(p, plate, 0.53, 0.26, b - 0.02, 0.034, 0.065);
      d.band(p, trim, 0.48, a, b, 0.13, 0.18);
      // Independently keyed flaps. Keep the original paint flash in the clear.
      const count = id === 'alliance_interceptor' ? 4 : 3;
      for (let i = 0; i < count; i++) {
        const u = a + (i * (b - a)) / count,
          v = u + (b - a) / count - 0.008;
        d.band(p, frame, 0.38, u, v, 0.74, 0.965, false, 0, 0, true);
        d.band(p, plate, 0.48, u + 0.007, v - 0.007, 0.77, 0.926);
        d.band(p, frame, 0.58, u + 0.024, v - 0.024, 0.802, 0.831);
      }
      d.band(p, frame, 0.31, a + 0.025, a + 0.19, 0.28, 0.68, false, 0, 0, true);
      for (let i = 0; i < 5; i++) {
        const t = 0.31 + i * 0.067;
        d.band(p, plate, 0.47, a + 0.041, a + 0.17, t, t + 0.045, false, 0.008);
      }
      squadronMark(d, p, id, trim, lamp);
      if (!spec.tipPods) {
        d.band(p, trim, 0.44, 0.855, 0.979, 0.25, 0.655, false, 0.026, 0.24, true);
        d.band(p, 0x121c28, 0.56, 0.87, 0.951, 0.33, 0.58, false, 0.025);
        d.band(p, lamp, 0.64, 0.884, 0.936, 0.399, 0.485, true, 0.019);
      }
    }
  return d;
}

/** Squadron marks on the exposed outboard bay. Use the wing chart on both
 * skins, so neither a forward-swept geth wing nor a turian's anhedral needs
 * its paint projected from a flat horizontal plane. */
function squadronMark(d: Inlay, p: Patch, id: string, trim: number, lamp: number) {
  const graphite = 0x172431;
  switch (id) {
    case 'turian_fighter':
      // Three stepped red pennants behind a single bright witness line.
      for (let i = 0; i < 3; i++) {
        const s = 0.707 + 0.048 * i;
        d.band(p, graphite, 0.54, s, s + 0.043, 0.233, 0.683 - i * 0.066, false, -0.064);
        d.band(p, trim, 0.69, s + 0.006, s + 0.037, 0.26, 0.65 - i * 0.066, false, -0.054);
      }
      d.band(p, 0xd8e4e9, 0.81, 0.689, 0.816, 0.306, 0.34, false, -0.016);
      break;
    case 'quarian_fighter':
      // Perforated bronze field plate with a pair of warm service lamps.
      d.band(p, 0x432d2b, 0.59, 0.691, 0.83, 0.235, 0.70, false, 0, 0.27, true);
      for (let i = 0; i < 5; i++) {
        const v = 0.304 + 0.071 * i;
        d.band(p, 0xd69a52, 0.73, 0.714, 0.795, v, v + 0.039, false, 0.025);
      }
      for (const v of [0.343, 0.533]) d.band(p, lamp, 0.8, 0.798, 0.815, v, v + 0.06, true);
      break;
    case 'salarian_fighter':
      // An open-ended scan array mirroring the split prow of the survey ships.
      d.band(p, 0x143936, 0.54, 0.683, 0.833, 0.243, 0.696, false, 0, 0.26, true);
      for (const v of [0.343, 0.565]) {
        d.band(p, 0x58a985, 0.74, 0.705, 0.809, v, v + 0.075, false, 0.012, 0.25);
        d.band(p, lamp, 0.89, 0.738, 0.806, v + 0.019, v + 0.042, true);
      }
      d.band(p, 0x58a985, 0.73, 0.701, 0.727, 0.362, 0.592);
      break;
    case 'geth_fighter':
      // Successively shorter branching traces follow the swept spar.
      for (let i = 0; i < 3; i++) {
        const v = 0.295 + i * 0.122, x = 0.684 + i * 0.024;
        d.band(p, 0x0b1321, 0.56, x, 0.82, v, v + 0.11, false, 0.034);
        d.band(p, lamp, 0.77, x + 0.008, 0.804, v + 0.04, v + 0.065, true, 0.026);
      }
      break;
    case 'asari_fighter':
      // Two overlapping nacre petals either side of an iridescent thread.
      for (const v of [0.242, 0.469]) {
        d.band(p, 0x40305c, 0.56, 0.681, 0.842, v, v + 0.209, false, 0.018, 0.94);
        d.band(p, 0xb99de0, 0.72, 0.699, 0.831, v + 0.027, v + 0.156, false, 0.016, 0.95);
        d.band(p, lamp, 0.8, 0.716, 0.795, v + 0.064, v + 0.092, true, 0, 0.77);
      }
  }
}

/** A service spine on the two upper faces of the six- or eight-sided
 * fuselage. Split at the actual section stations. Leave the canopy, or the
 * synthetic forward optics, entirely clear of the shoulder covers. */
function shoulderCovers(d: Inlay, spec: FighterSpec, trim: number, frame: number, lamp: number) {
  const { body, length: L } = spec;
  const angle = 2 * Math.PI / body.sides;
  const facet = (sign: number, z0: number, z1: number, r0: number, r1: number): Patch => ({
    length: 320 * (z1 - z0), width: body.width * 160, face: 'top', pitch: 32, dark: false,
    vertex: (u, v, h) => {
      const r = 0.5 * (r0 + u * (r1 - r0));
      const x = sign * body.width * r * Math.sin(angle) * v;
      const y = body.height * r * (1 + (Math.cos(angle) - 1) * v);
      return new Vector3(L * x, L * (y + h * 0.001), L * (z0 + u * (z1 - z0)));
    },
  });
  for (const side of [-1, 1]) {
    const aft = facet(side, -0.32, -0.10, 0.86, 1);
    const fore = facet(side, -0.10, 0.14, 1, 0.84);
    d.band(aft, frame, 0.63, 0.08, 0.983, 0.14, 0.824, false, 0, 0.11, true);
    d.band(aft, 0x101921, 0.75, 0.16, 0.909, 0.283, 0.734, false, 0.058);
    for (let i = 0; i < 7; i++) {
      const u = 0.209 + 0.093 * i;
      d.band(aft, i === 6 ? trim : 0x657686, 0.99, u, u + 0.043, 0.292, 0.738, false, 0.056);
    }
    d.band(aft, lamp, 0.88, 0.704, 0.893, 0.23, 0.266, true);
    d.band(fore, frame, 0.51, 0.016, 0.66, 0.164, 0.84, false, 0.05, 0.31, true);
    d.band(fore, trim, 0.77, 0.041, 0.563, 0.298, 0.69, false, 0.04, 0.49);
    d.band(fore, 0xc6d3d8, 0.88, 0.093, 0.48, 0.34, 0.383, false, 0.022);
    if (body.eye) {
      // Forward arc of the machine sensor. No pilot's glazing.
      const face = facet(side, 0.14, 0.36, 0.84, 0.4);
      d.band(face, frame, 0.7, 0.046, 0.92, 0.108, 0.799, false, 0, 0.66, true);
      d.band(face, 0x12273d, 0.83, 0.151, 0.819, 0.197, 0.678, false, 0, 0.63);
      d.band(face, lamp, 0.96, 0.21, 0.72, 0.38, 0.454, true);
    }
  }
}
