import { describe, expect, it } from 'vitest';
import { paintSky } from '@/rendering/environment';

/**
 * Owner, 7 Dec 2026: "looking for more impressive everything, more polished, professional".
 *
 * The sky was painted by its place on the map a sphere is wrapped in, so toward the sphere's poles it was drawn
 * out into long streaks down the picture, and it had a seam. It is now painted by the way each point faces.
 */
describe('the sky behind the battle', () => {
  // A smooth stand-in for the noise, the same every time.
  const noise = (x: number, y: number): number => 0.5 + 0.25 * Math.sin(x * 1.7 + 0.3) * Math.cos(y * 1.3 - 0.8) + 0.25 * Math.sin(x * 0.61 - y * 0.93);
  const sky = paintSky(noise);
  const at = (lon: number, lat: number) => sky(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon));
  const sum = (c: readonly number[]): number => c[0] + c[1] + c[2];

  it('every colour is a colour: finite, 0 to 255', () => {
    for (let i = 0; i < 400; i++) {
      const c = at((i * 2.399) % (Math.PI * 2), Math.asin(((i * 0.618) % 1) * 2 - 1));
      for (const v of c) { expect(Number.isFinite(v)).toBe(true); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(255); }
    }
  });

  it('has no seam: where the map’s two edges meet, the sky is one colour', () => {
    for (const lat of [-1.2, -0.4, 0, 0.3, 1.1]) {
      const a = at(1e-9, lat), b = at(Math.PI * 2 - 1e-9, lat);
      for (let i = 0; i < 3; i++) expect(a[i]).toBeCloseTo(b[i], 3);
    }
  });

  it('is not drawn out toward the poles: close to a pole the sky is one colour all the way round', () => {
    // A ring a hundredth of a radian from the pole is a few dozen metres of sky across. (Painted by the map, the
    // noise ran its whole length round such a ring.)
    for (const pole of [1, -1]) {
      const lat = pole * (Math.PI / 2 - 0.01), ring = Array.from({ length: 24 }, (_, i) => sum(at((i / 24) * Math.PI * 2, lat)));
      expect(Math.max(...ring) - Math.min(...ring)).toBeLessThan(6);
    }
  });

  it('the galaxy’s band lies round the equator, brightest toward its core, and the poles are dark beside it', () => {
    let band = 0, poles = 0, core = 0, far = 0;
    for (let i = 0; i < 72; i++) {
      const lon = (i / 72) * Math.PI * 2;
      band += sum(at(lon, 0)) / 72;
      poles += (sum(at(lon, 1.2)) + sum(at(lon, -1.2))) / 144;
    }
    for (let i = -4; i <= 4; i++) { core += sum(at(1.1 + i * 0.05, 0)); far += sum(at(1.1 + Math.PI + i * 0.05, 0)); }
    expect(band).toBeGreaterThan(poles * 3);
    expect(core).toBeGreaterThan(far * 1.5);
  });
});
