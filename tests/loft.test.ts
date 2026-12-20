import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { armourBlock, bothSides, loft, loftSurface, loftWidth, type LoftStation } from '@/rendering/ships/loft';

/**
 * The loft is what the hulls rebuilt from the reference atlas are made of (the Covenant ships, the geth
 * dreadnought). Lighting, the damage shader and the wreck sections all take a hull's faces to be outward and its
 * surface to be closed, so that is what is checked here, for both kinds of section.
 */
const flat = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g).getAttribute('position');
const volume = (g: THREE.BufferGeometry): number => {
  const p = flat(g), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let v = 0;
  for (let i = 0; i < p.count; i += 3) v += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2))) / 6;
  return v;
};
/** Every edge of a closed surface is shared by exactly two triangles, once in each direction. */
const open = (g: THREE.BufferGeometry): number => {
  const p = flat(g), edges = new Map<string, number>();
  const key = (i: number) => `${p.getX(i).toFixed(5)},${p.getY(i).toFixed(5)},${p.getZ(i).toFixed(5)}`;
  for (let i = 0; i < p.count; i += 3) {
    const k = [key(i), key(i + 1), key(i + 2)];
    if (k[0] === k[1] || k[1] === k[2] || k[0] === k[2]) continue; // a triangle closed to a point
    for (let e = 0; e < 3; e++) {
      const from = k[e], to = k[(e + 1) % 3];
      edges.set(`${from}>${to}`, (edges.get(`${from}>${to}`) ?? 0) + 1);
      edges.set(`${to}>${from}`, (edges.get(`${to}>${from}`) ?? 0) - 1);
    }
  }
  let unmatched = 0;
  for (const n of edges.values()) if (n !== 0) unmatched++;
  return unmatched;
};

// A humped hull: pointed bow, deep belly amidships, the centre line rising aft.
const HULL: LoftStation[] = [
  { z: -1, w: 0.2, top: 0.1, bottom: 0.12, y: 0.05 },
  { z: -0.4, w: 0.5, top: 0.3, bottom: 0.2 },
  { z: 0.2, w: 0.6, top: 0.2, bottom: 0.4, y: -0.05 },
  { z: 1, w: 0, top: 0, bottom: 0 },
];

describe('lofted hulls', () => {
  it.each([
    ['round', { section: 'round', sides: 16 }],
    ['squarer round', { section: 'round', sides: 12, power: 4 }],
    ['chamfered', { section: 'chamfer', chamfer: 0.3 }],
  ] as const)('a %s loft is a closed surface with its faces outward, whichever way its stations are given', (_name, options) => {
    const forward = loft(HULL, options), backward = loft([...HULL].reverse(), options);
    for (const g of [forward, backward]) {
      expect(volume(g)).toBeGreaterThan(0);
      expect(open(g)).toBe(0);
      expect(Array.from(flat(g).array).every(Number.isFinite)).toBe(true);
      expect(g.getAttribute('normal')).toBeDefined();
    }
    expect(volume(backward)).toBeCloseTo(volume(forward), 6);
    const box = new THREE.Box3().setFromBufferAttribute(flat(forward) as THREE.BufferAttribute);
    expect(box.min.z).toBeCloseTo(-1, 6);
    expect(box.max.z).toBeCloseTo(1, 6);
    expect(box.max.x).toBeCloseTo(0.6, 6);
    expect(box.min.x).toBeCloseTo(-0.6, 6);
    expect(box.max.y).toBeCloseTo(0.3, 6);
    expect(box.min.y).toBeCloseTo(-0.45, 6); // 0.4 below a centre line that has dropped 0.05
  });

  it('a round loft is shaded smooth and a chamfered one flat', () => {
    expect(loft(HULL, { section: 'round' }).index).not.toBeNull();
    const block = loft(HULL, { section: 'chamfer' });
    expect(block.index).toBeNull();
    // Flat shading: the three corners of every face carry the one normal.
    const n = block.getAttribute('normal');
    for (let i = 0; i < n.count; i += 3) {
      expect(n.getX(i)).toBeCloseTo(n.getX(i + 1), 5);
      expect(n.getY(i)).toBeCloseTo(n.getY(i + 2), 5);
    }
  });

  it('the surface lookup finds the back and the belly of the hull that was lofted', () => {
    // On the centre line at a station: the centre height plus the height above, or less the depth below.
    expect(loftSurface(HULL, 0, -0.4)).toBeCloseTo(0.3, 6);
    expect(loftSurface(HULL, 0, 0.2)).toBeCloseTo(0.15, 6);
    expect(loftSurface(HULL, 0, 0.2, 2, true)).toBeCloseTo(-0.45, 6);
    // Between stations it is the mean of the two; off the centre line it follows the ellipse.
    expect(loftSurface(HULL, 0, -0.1)).toBeCloseTo((0.3 + 0.15) / 2, 6);
    expect(loftSurface(HULL, 0.3, -0.4)).toBeCloseTo(0.3 * Math.sqrt(1 - 0.36), 6);
    // A squarer section stands higher at the same place.
    expect(loftSurface(HULL, 0.3, -0.4, 4)).toBeGreaterThan(loftSurface(HULL, 0.3, -0.4, 2));
    // Outside the plan there is no surface: the centre line is returned.
    expect(loftSurface(HULL, 0.9, 0.2)).toBeCloseTo(-0.05, 6);
    // Every point the lookup gives lies on the mesh's back to within a facet's sag.
    const p = flat(loft(HULL, { section: 'round', sides: 48 }));
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) < loftSurface(HULL, p.getX(i), p.getZ(i), 2, true) + 1e-4) continue;
      expect(p.getY(i)).toBeLessThanOrEqual(loftSurface(HULL, p.getX(i), p.getZ(i)) + 1e-4);
    }
  });

  it('the width lookup follows the plan between stations and holds the end width beyond them', () => {
    expect(loftWidth(HULL, -0.4)).toBeCloseTo(0.5, 6);
    expect(loftWidth(HULL, -0.1)).toBeCloseTo(0.55, 6);
    expect(loftWidth(HULL, 0.6)).toBeCloseTo(0.3, 6);
    expect(loftWidth(HULL, -3)).toBeCloseTo(0.2, 6);
    expect(loftWidth(HULL, 3)).toBeCloseTo(0, 6);
  });

  it('an armour block is a chamfered slab, tapered toward its forward end', () => {
    const g = armourBlock(0.5, 0.2, 0.3, -1, 1, 0.5, 0.25, 0.1);
    expect(volume(g)).toBeGreaterThan(0);
    expect(open(g)).toBe(0);
    const p = flat(g), aft = new THREE.Box3(), fore = new THREE.Box3(), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) (v.fromBufferAttribute(p, i).z < 0 ? aft : fore).expandByPoint(v.clone());
    expect(aft.max.x).toBeCloseTo(0.5, 6);
    expect(fore.max.x).toBeCloseTo(0.25, 6);
    expect(aft.max.y).toBeCloseTo(0.3, 6);
    expect(aft.min.y).toBeCloseTo(-0.2, 6);
    // The chamfer: no vertex sits in the corner of the bounding rectangle.
    for (let i = 0; i < p.count; i++) {
      if (p.getZ(i) > 0) continue;
      expect(Math.abs(p.getX(i)) > 0.499 && p.getY(i) > 0.299).toBe(false);
    }
  });

  it('a part and its mirror image both face outward', () => {
    const [starboard, port] = bothSides((side) => loft([
      { z: -0.5, w: 0.1, top: 0.05, x: side * 0.4 },
      { z: 0.5, w: 0.05, top: 0.03, x: side * 0.7 },
    ]));
    expect(volume(starboard)).toBeGreaterThan(0);
    expect(volume(port)).toBeCloseTo(volume(starboard), 6);
    expect(new THREE.Box3().setFromBufferAttribute(flat(port) as THREE.BufferAttribute).min.x).toBeCloseTo(-0.75, 6);
  });
});
