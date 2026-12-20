import { Inlay, type Contours, type Face, type Patch } from './contours';
import type { RefitKit } from './kit';

/**
 * Convergence yards. Place characteristic details on the existing hull
 * before the generic service runs claim the good patches. Coordinates are
 * fractions of each bed. Contours supplies the actual shape and reflection.
 */
type Fitting = (d: Inlay, p: Patch, divisions: number) => void;
type Site = [face: Face, aftToFore: number, lane: number];
type Drawing = [fitting: Fitting, divisions: number, ...sites: Site[]];

const drawings: Record<string, Drawing> = {
  empire_meridian: [
    terrace,
    6,
    ['top', 0.27, 0.56],
    ['bottom', 0.42, 0.52],
    ['top', 0.14, 0.57],
    ['top', 0.62, 0.29],
  ],
  empire_palisade: [
    terrace,
    4,
    ['top', 0.51, 0.6],
    ['top', 0.79, 0.49],
    ['bottom', 0.31, 0.51],
    ['side', 0.65, 0.39],
  ],
  empire_sabre: [
    terrace,
    3,
    ['top', 0.27, 0.56],
    ['top', 0.49, 0.22],
    ['bottom', 0.18, 0.43],
    ['side', 0.33, 0.5],
  ],
  se_bastion: [
    elevator,
    5,
    ['top', 0.76, 0.32],
    ['side', 0.27, 0.6],
    ['bottom', 0.75, 0.22],
    ['top', 0.48, 0.58],
  ],
  se_vanguard: [
    elevator,
    4,
    ['top', 0.27, 0.56],
    ['side', 0.27, 0.56],
    ['bottom', 0.5, 0.53],
    ['top', 0.66, 0.4],
  ],
  se_picket: [elevator, 3, ['top', 0.48, 0.68], ['bottom', 0.43, 0.6], ['side', 0.27, 0.6], ['top', 0.18, 0.57]],
  sf_odyssia: [survey, 5, ['top', 0.75, 0.39], ['top', 0.56, 0.79], ['bottom', 0.51, 0.29], ['top', 0.25, 0.9]],
  sf_wayfarer: [survey, 4, ['top', 0.71, 0.38], ['side', 0.27, 0.53], ['bottom', 0.7, 0.23], ['top', 0.29, 0.84]],
  sf_kestrel: [survey, 3, ['top', 0.51, 0.66], ['top', 0.27, 0.56], ['bottom', 0.47, 0.53], ['side', 0.27, 0.66]],
  sos_dawn: [mantle, 5, ['top', 0.51, 0.56], ['top', 0.26, 0.61], ['bottom', 0.46, 0.4], ['side', 0.61, 0.49]],
  sos_vigil: [mantle, 4, ['top', 0.27, 0.14], ['top', 0.76, 0.32], ['side', 0.27, 0.6], ['bottom', 0.23, 0.63]],
  sos_talon: [mantle, 3, ['top', 0.76, 0.32], ['side', 0.62, 0.41], ['bottom', 0.48, 0.53], ['top', 0.3, 0.43]],
};

// Imperial galleries are stepped, with a recessed row of green glass,
// contrasting ivory transverse bridges and a smaller gallery below each.
function terrace(d: Inlay, p: Patch, count: number) {
  d.band(p, 0x343a41, 0.22, 0.07, 0.93, 0.05, 0.95, false, 0.11, 0, true);
  for (let i = 0; i < count; i++) {
    const a = 0.14 + (i * 0.72) / count;
    const b = a + 0.61 / count;
    d.band(p, 0x151e28, 0.29, a, b, 0.17, 0.81, false, 0.071);
    d.band(p, i % 3 === 0 ? 0x97a8af : 0xd0d6d5, 0.43, a, b, 0.15, 0.46, false, 0.055);
    d.band(p, 0x515d6c, 0.48, a + 0.035 / count, b - 0.07 / count, 0.24, 0.35, false, 0.055);
    d.band(p, 0x6eeaab, 0.43, a, b - 0.14 / count, 0.57, 0.66, true, 0.035);
    d.band(p, 0x8c9398, 0.38, a, b - 0.17 / count, 0.75, 0.84, false, 0.055);
  }
  d.band(p, 0xdce0d6, 0.32, 0.17, 0.83, 0.065, 0.135);
}

// Super Earth cargo locks. Opposing leaves sit inside guide rails, with
// black-and-gold diagonal paint and a small amber lamp at the travelling end.
function elevator(d: Inlay, p: Patch, count: number) {
  d.band(p, 0x121c26, 0.26, 0.04, 0.96, 0.015, 0.985, false, 0, 0, true);
  for (const v of [0.105, 0.79]) {
    d.band(p, 0xe7a534, 0.37, 0.09, 0.91, v, v + 0.105);
    for (let j = 0; j < count; j++) {
      const a = 0.135 + (j * 0.74) / count;
      d.band(p, 0x222a33, 0.45, a, a + 0.27 / count, v, v + 0.109, false, 0.075);
    }
  }
  for (const v of [0.249, 0.52]) {
    d.band(p, 0x74828a, 0.4, 0.115, 0.885, v, v + 0.227);
    d.band(p, 0x35404b, 0.49, 0.17, 0.83, v + 0.052, v + 0.17);
    for (const a of [0.2, 0.695]) d.band(p, 0xc8c1a4, 0.55, a, a + 0.1, v + 0.063, v + 0.153, false, 0.05);
    d.band(p, 0xffdc85, 0.61, 0.84, 0.877, v + 0.032, v + 0.191, true);
  }
}

/** A curved coordinate grid for the explorers' rounded observation wells
 * and the raised lobes along the Sangheili mantle. The grid remains inside
 * its reserved rectangle and follows the local surface under every vertex. */
function leaf(p: Patch, bend: number): Patch {
  return {
    ...p,
    pitch: Math.min(p.pitch, p.length / 10),
    vertex(u, v, h) {
      const arc = Math.sin(Math.PI * u);
      const half = 0.055 + 0.396 * arc;
      return p.vertex(u, 0.5 + bend * (arc - 0.67) + (2 * v - 1) * half, h);
    },
  };
}

// Starfleet observation terraces. Split turquoise balcony along the rim,
// an inset blue skylight and two banks of individual cabin windows.
function survey(d: Inlay, p: Patch, count: number) {
  const oval = leaf(p, 0);
  d.band(oval, 0x326d9c, 0.23, 0.045, 0.955, 0.015, 0.985, false, 0, 0, true);
  d.band(oval, 0xd3dfed, 0.31, 0.095, 0.905, 0.097, 0.903);
  d.band(oval, 0x173653, 0.38, 0.18, 0.82, 0.16, 0.84);
  d.band(oval, 0x589fc0, 0.47, 0.24, 0.76, 0.355, 0.645);
  d.band(oval, 0xadf6ff, 0.55, 0.35, 0.65, 0.466, 0.534, true);
  for (const row of [0.206, 0.71])
    for (let i = 0; i < count; i++) {
      const a = 0.211 + (i * 0.596) / count;
      d.band(oval, i % 3 === 1 ? 0xffd7a2 : 0xc1eeff, 0.49, a, a + 0.397 / count, row, row + 0.083, true);
    }
}

// Sangheili scales grow off a curved dark seam. Alternate the two flanks of
// the luminous vein so the small vanes overlap along the length of the leaf.
function mantle(d: Inlay, p: Patch, count: number) {
  const scale = leaf(p, 0.115);
  d.band(scale, 0x152940, 0.22, 0.042, 0.959, 0.02, 0.98, false, 0, 0, true);
  d.band(scale, 0x624581, 0.36, 0.115, 0.89, 0.081, 0.919);
  for (let i = 0; i < count; i++) {
    const a = 0.14 + (i * 0.6) / count;
    const b = a + 0.7 / count;
    for (const side of [1, -1]) {
      const edge = side === 1 ? 0.55 : 0.105;
      d.band(scale, i % 2 === 0 ? 0x639795 : 0x4c7486, 0.5, a, b, edge, edge + 0.34, false, 0.078 * side, 0.62);
    }
  }
  d.band(scale, 0x284254, 0.55, 0.155, 0.872, 0.424, 0.576);
  d.band(scale, 0x68f6df, 0.62, 0.186, 0.83, 0.454, 0.546, true);
}

/** Share the existing two refit buffers and return the actual geometry cost
 * to the drawing loop. No fittings or allocations for other classes. */
export function fitCoalition(id: string, contours: Contours, kit: RefitKit) {
  const drawing = drawings[id];
  if (!drawing) return;
  const [draw, divisions, ...sites] = drawing;
  let triangles = 0,
    pairs = 0;
  for (const [face, station, lane] of sites) {
    const beds = contours.fit(face, station, lane, pairs ? 29 : 42, pairs ? 10 : 16, false);
    if (!beds.length) continue;
    const bank = new Inlay();
    for (const patch of beds) draw(bank, patch, divisions);
    bank.write(kit);
    triangles += bank.triangles;
    pairs++;
    if (triangles >= 3600) break;
  }
  return { triangles, pairs };
}
