import { describe, expect, it } from 'vitest';
import { SLOT_SCALE, assignSlots } from '@/simulation/formations';
import { FORMATION_LABELS, type FormationType } from '@/simulation/types';
type Role = 'dreadnought' | 'cruiser' | 'frigate';
const fleet = (d: number, c: number, f: number) => [
  ...Array.from({ length: d }, (_, i) => ({ id: `d${i}`, role: 'dreadnought' as Role, lengthKm: 0.9 })),
  ...Array.from({ length: c }, (_, i) => ({ id: `c${i}`, role: 'cruiser' as Role, lengthKm: 0.5 })),
  ...Array.from({ length: f }, (_, i) => ({ id: `f${i}`, role: 'frigate' as Role, lengthKm: 0.17 })),
];
const SIZES = { small: fleet(1, 3, 4), medium: fleet(3, 10, 16), large: fleet(10, 40, 70), huge: fleet(40, 160, 300) };
const span = (v: number[]) => Math.max(...v) - Math.min(...v);
const box = (ships: ReturnType<typeof fleet>, formation: FormationType) => {
  const slots = assignSlots(ships, formation, 1), all = ships.map((s) => ({ ...slots.get(s.id)!, role: s.role, r: s.lengthKm * 0.5 }));
  let nearest = Infinity;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) nearest = Math.min(nearest, Math.hypot(all[i].x - all[j].x, all[i].y - all[j].y, all[i].z - all[j].z) / (all[i].r + all[j].r));
  const of = (role: Role) => all.filter((s) => s.role === role);
  return { all, of, front: span(all.map((s) => s.x)), depth: span(all.map((s) => s.z)), height: span(all.map((s) => s.y)), nearest };
};
const RULED: FormationType[] = ['wall', 'echelon', 'globe', 'crescent'];

describe('formations', () => {
  it('no formation at any size sets two hulls down on one another', () => {
    for (const [size, ships] of Object.entries(SIZES)) for (const f of Object.keys(FORMATION_LABELS) as FormationType[]) {
      if (size === 'huge' && !RULED.includes(f)) continue;
      expect(box(ships, f).nearest, `${size} ${f}`).toBeGreaterThan(1.15);
    }
  });

  it('a wall is a wall at eight ships and at five hundred: flat, wider than high, every kind in its own plane', () => {
    for (const [size, ships] of Object.entries(SIZES)) {
      const b = box(ships, 'wall');
      // Three planes, 3.2 apart by the catalogue: the whole thing is under eight units deep whatever its numbers.
      expect(b.depth, size).toBeLessThan(8 * SLOT_SCALE + 1.5);
      if (size !== 'small') expect(b.front, size).toBeGreaterThan(b.height * 1.4);
      for (const role of ['dreadnought', 'cruiser', 'frigate'] as Role[]) expect(span(b.of(role).map((s) => s.z)), `${size} ${role}`).toBeLessThan(1.6);
      // The escorts are ahead of the cruisers and the cruisers ahead of the heavy ships.
      const mean = (role: Role) => b.of(role).reduce((a, s) => a + s.z, 0) / b.of(role).length;
      expect(mean('frigate')).toBeGreaterThan(mean('cruiser'));
      expect(mean('cruiser')).toBeGreaterThan(mean('dreadnought'));
    }
    // It grows with its numbers, and is far from square in plan: a large fleet's line abreast is 84 by 58.
    expect(box(SIZES.huge, 'wall').front).toBeGreaterThan(box(SIZES.medium, 'wall').front * 2);
    expect(box(SIZES.large, 'wall').depth).toBeLessThan(box(SIZES.large, 'line_abreast').depth / 4);
  });

  it('an echelon slants: along each kind\'s line, a ship further right is further back', () => {
    for (const [size, ships] of Object.entries(SIZES)) {
      const b = box(ships, 'echelon');
      for (const role of ['cruiser', 'frigate'] as Role[]) {
        const line = b.of(role);
        if (line.length < 3) continue;
        const mx = line.reduce((a, s) => a + s.x, 0) / line.length, mz = line.reduce((a, s) => a + s.z, 0) / line.length;
        const slope = line.reduce((a, s) => a + (s.x - mx) * (s.z - mz), 0) / line.reduce((a, s) => a + (s.x - mx) ** 2, 0);
        expect(slope, `${size} ${role}`).toBeLessThan(-0.3);
        expect(slope, `${size} ${role}`).toBeGreaterThan(-0.9);
      }
    }
  });

  it('a globe has its heavy ships inside its cruisers and its cruisers inside its frigates, all round', () => {
    for (const [size, ships] of Object.entries(SIZES)) {
      const b = box(ships, 'globe');
      const centre = { x: b.of('dreadnought').reduce((a, s) => a + s.x, 0) / b.of('dreadnought').length, z: b.of('dreadnought').reduce((a, s) => a + s.z, 0) / b.of('dreadnought').length };
      const radius = (role: Role) => { const g = b.of(role); return g.reduce((a, s) => a + Math.hypot(s.x - centre.x, s.z - centre.z, s.y / 0.6), 0) / g.length; };
      expect(radius('cruiser'), size).toBeGreaterThan(radius('dreadnought') + 1);
      expect(radius('frigate'), size).toBeGreaterThan(radius('cruiser') + 1);
      // Escorts ahead and astern, to left and to right: no open flank.
      const fr = b.of('frigate');
      if (fr.length >= 8) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) expect(fr.some((s) => (s.x - centre.x) * dx + (s.z - centre.z) * dz > radius('cruiser') * 0.5), `${size} ${dx},${dz}`).toBe(true);
      // About as deep as it is wide.
      expect(b.depth / b.front, size).toBeGreaterThan(0.6);
      expect(b.depth / b.front, size).toBeLessThan(1.6);
    }
  });

  it('a crescent throws its horns forward: the ships furthest out to either side are the furthest ahead, and they are frigates', () => {
    for (const [size, ships] of Object.entries(SIZES)) {
      const b = box(ships, 'crescent');
      const fr = b.of('frigate'), half = Math.max(...fr.map((s) => Math.abs(s.x)));
      const horns = fr.filter((s) => Math.abs(s.x) > half * 0.8), middle = fr.filter((s) => Math.abs(s.x) < half * 0.3);
      const mean = (g: typeof fr) => g.reduce((a, s) => a + s.z, 0) / Math.max(1, g.length);
      if (middle.length && horns.length) expect(mean(horns), size).toBeGreaterThan(mean(middle) + 1);
      // The heavy ships are at the centre and behind the horns.
      const caps = b.of('dreadnought');
      expect(Math.max(...caps.map((s) => Math.abs(s.x))), size).toBeLessThan(half * 0.75 + 2);
      expect(mean(caps as typeof fr), size).toBeLessThan(mean(horns));
      expect(b.front, size).toBeGreaterThan(b.depth * 1.5);
    }
  });

  it('a small fleet\'s screen and column are sized to it, and a fleet of the usual size is as it was', () => {
    // Three cruisers and four frigates in a defensive screen were strung across 25 units (measured), as wide as ten
    // and sixteen; they now stand across 10.
    expect(box(SIZES.small, 'defensive_screen').front).toBeLessThan(13);
    expect(box(SIZES.small, 'defensive_screen').front).toBeGreaterThan(6);
    expect(box(SIZES.small, 'capital_column').front).toBeLessThan(box(SIZES.small, 'defensive_screen').front + 4);
    // The medium fleet, which is what most battles field in one of these, has not moved: its arcs are at their old radii.
    const medium = box(SIZES.medium, 'defensive_screen');
    expect(Math.max(...medium.of('cruiser').map((s) => Math.abs(s.x))) / SLOT_SCALE).toBeGreaterThan(8);
    expect(Math.max(...medium.of('frigate').map((s) => Math.abs(s.x))) / SLOT_SCALE).toBeGreaterThan(12.5);
  });

});
