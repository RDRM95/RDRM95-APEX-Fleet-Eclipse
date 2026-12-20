import * as THREE from 'three';

/**
 * A hull lofted through cross-sections.
 *
 * Boxes and bodies of revolution cannot draw a hull whose back is humped, whose belly is deeper than its back is
 * high, whose plan narrows to a neck and swells again, or whose armour is a slab with its edges cut off. A loft
 * can: the hull is given as stations along its length, each with a half-width, a height above its centre line and
 * a depth below it, and the centre line itself may rise, fall or step aside from one station to the next.
 *
 * Two kinds of section. `round` is a superellipse (power 2 an ellipse, 4 and up squarer) and is shaded smooth:
 * organic carapaces. `chamfer` is a rectangle with its four edges cut off and is shaded flat: armour blocks.
 */
export interface LoftStation {
  /** Station along the hull; +z is the bow. */
  z: number;
  /** Half-width. */
  w: number;
  /** Height above the centre line. */
  top: number;
  /** Depth below the centre line (default: the same as `top`). */
  bottom?: number;
  /** The centre line's height at this station (default 0). */
  y?: number;
  /** The centre line's offset to the side at this station (default 0). */
  x?: number;
}

export interface LoftOptions {
  section?: 'round' | 'chamfer';
  /** Round sections: points round the section (default 16). */
  sides?: number;
  /** Round sections: the superellipse's power (default 2). */
  power?: number;
  /** Chamfer sections: the cut, as a share of the smaller of half-width and half-height (default 0.3). */
  chamfer?: number;
}

const MIN = 1e-4;

function sectionPoints(s: LoftStation, o: LoftOptions): [number, number][] {
  const w = Math.max(MIN, s.w), top = Math.max(MIN, s.top), bottom = Math.max(MIN, s.bottom ?? s.top);
  const cx = s.x ?? 0, cy = s.y ?? 0;
  if (o.section === 'chamfer') {
    const c = (o.chamfer ?? 0.3) * Math.min(w, (top + bottom) / 2);
    // Anticlockwise seen from the bow, starting low on the starboard side.
    return ([[w, -bottom + c], [w, top - c], [w - c, top], [-w + c, top], [-w, top - c], [-w, -bottom + c], [-w + c, -bottom], [w - c, -bottom]] as [number, number][])
      .map(([x, y]) => [cx + x, cy + y]);
  }
  const n = o.sides ?? 16, e = 2 / (o.power ?? 2);
  const shaped = (v: number): number => Math.sign(v) * Math.pow(Math.abs(v), e);
  const out: [number, number][] = [];
  for (let j = 0; j < n; j++) {
    const a = j / n * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
    out.push([cx + w * shaped(c), cy + (sn >= 0 ? top : bottom) * shaped(sn)]);
  }
  return out;
}

/**
 * The closed surface through the stations, capped at both ends, faces outward. Stations may be given in either
 * order along z. A station of no width and height closes the hull to a point.
 */
export function loft(stations: readonly LoftStation[], options: LoftOptions = {}): THREE.BufferGeometry {
  const ordered = [...stations].sort((a, b) => a.z - b.z);
  const rings = ordered.map((s) => sectionPoints(s, options));
  const n = rings[0].length, positions: number[] = [], indices: number[] = [];
  for (let i = 0; i < rings.length; i++) for (const [x, y] of rings[i]) positions.push(x, y, ordered[i].z);
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < n; j++) {
      const a = i * n + j, b = i * n + (j + 1) % n, c = (i + 1) * n + j, d = (i + 1) * n + (j + 1) % n;
      indices.push(a, b, c, b, d, c);
    }
  }
  // End caps: a fan about each end's centre.
  const cap = (ring: number, forward: boolean): void => {
    const s = ordered[ring], centre = positions.length / 3;
    positions.push(s.x ?? 0, (s.y ?? 0) + ((s.top) - (s.bottom ?? s.top)) / 2, s.z);
    for (let j = 0; j < n; j++) {
      const a = ring * n + j, b = ring * n + (j + 1) % n;
      if (forward) indices.push(centre, a, b); else indices.push(centre, b, a);
    }
  };
  cap(0, false);
  cap(rings.length - 1, true);
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  if (options.section === 'chamfer') g = g.toNonIndexed();
  g.computeVertexNormals();
  return g;
}

/**
 * The height of a round loft's upper surface over the point (x, z), or of its lower surface with `under`: where to
 * set a light, a rib or a seam so that it lies on the hull. Outside the hull's plan it returns the centre line.
 */
export function loftSurface(stations: readonly LoftStation[], x: number, z: number, power = 2, under = false): number {
  const o = [...stations].sort((a, b) => a.z - b.z);
  let i = 0;
  while (i < o.length - 2 && z > o[i + 1].z) i++;
  const a = o[i], b = o[i + 1], t = Math.min(1, Math.max(0, (z - a.z) / Math.max(MIN, b.z - a.z)));
  const mix = (p: number, q: number): number => p + (q - p) * t;
  const w = mix(a.w, b.w), cx = mix(a.x ?? 0, b.x ?? 0), cy = mix(a.y ?? 0, b.y ?? 0);
  const reach = under ? -mix(a.bottom ?? a.top, b.bottom ?? b.top) : mix(a.top, b.top);
  const u = Math.abs(x - cx) / Math.max(MIN, w);
  return u >= 1 ? cy : cy + reach * Math.pow(1 - Math.pow(u, power), 1 / power);
}

/** A loft's half-width at the station z, between the stations given. */
export function loftWidth(stations: readonly LoftStation[], z: number): number {
  const o = [...stations].sort((a, b) => a.z - b.z);
  let i = 0;
  while (i < o.length - 2 && z > o[i + 1].z) i++;
  const a = o[i], b = o[i + 1], t = Math.min(1, Math.max(0, (z - a.z) / Math.max(MIN, b.z - a.z)));
  return a.w + (b.w - a.w) * t;
}

/** An armour block: a chamfered slab from `z0` to `z1`, its width and height each scaled by `taper` at the +z end. */
export function armourBlock(w: number, top: number, bottom: number, z0: number, z1: number, taper = 1, chamfer = 0.3, y = 0): THREE.BufferGeometry {
  return loft([{ z: z0, w, top, bottom, y }, { z: z1, w: w * taper, top: top * taper, bottom: bottom * taper, y }], { section: 'chamfer', chamfer });
}

/**
 * Place a part on one side and its mirror image on the other. `make` builds the part for a side (+1 starboard,
 * −1 port): a part made from the side's sign is its own mirror image, with its faces still outward.
 */
export function bothSides(make: (side: 1 | -1) => THREE.BufferGeometry): THREE.BufferGeometry[] {
  return [make(1), make(-1)];
}
