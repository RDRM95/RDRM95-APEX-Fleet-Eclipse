import { Rng } from '@/core/rng';

let still: HTMLCanvasElement | undefined;

/** A single seeded exposure. The expensive layers never repaint when orders change. */
export function galaxyBackground(): HTMLCanvasElement {
  if (still) return still;
  const c = document.createElement('canvas');
  c.width = 1200;
  c.height = 760;
  const g = c.getContext('2d')!;
  const rng = new Rng('campaign-spiral');
  const table = Float32Array.from({ length: 256 * 256 }, () => rng.next());
  function noise(x: number, y: number) {
    const u = Math.floor(x), v = Math.floor(y);
    const i = u & 255, j = (u + 1) & 255;
    const a = (v & 255) << 8, b = ((v + 1) & 255) << 8;
    const t = x - u, s = y - v;
    return (1 - s) * (table[a + i] * (1 - t) + table[a + j] * t)
      + s * (table[b + i] * (1 - t) + table[b + j] * t);
  }
  const image = g.createImageData(c.width, c.height);
  const data = image.data;
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const u = (x - 538) / 520, v = (y - 347) / 520;
      const a = u - .24 * v, b = (v + .24 * u) * 1.62;
      const r = Math.sqrt(a * a + b * b);
      const gas = noise(x / 84, y / 84) * .44 + noise(x / 29, y / 29) * .29
        + noise(x / 8, y / 8) * .17 + noise(x / 3, y / 3) * .1;
      const phase = Math.atan2(b, a) * 4 + Math.log(.14 + r) * 9.7 + (gas - .5) * 5;
      const spiral = (.5 + .5 * Math.cos(phase)) ** 3;
      const dust = Math.max(0, Math.cos(phase + .72)) * Math.max(0, .63 - gas);
      const cloud = Math.max(0, (.26 + .74 * spiral) * gas * gas - dust) * Math.exp(-1.8 * r * r);
      const core = Math.exp(-8 * r) * (.28 + gas);
      const grain = rng.next() * 2;
      const k = 4 * (y * c.width + x);
      data[k] = 3 + 112 * cloud + 203 * core + grain;
      data[k + 1] = 9 + 169 * cloud + 155 * core + 6 * gas + grain;
      data[k + 2] = 19 + 250 * cloud + 127 * core + 13 * gas + grain;
      data[k + 3] = 255;
    }
  }
  g.putImageData(image, 0, 0);
  for (let i = 0; i < 14000; i++) {
    const x = rng.next() * c.width, y = rng.next() * c.height;
    const lum = rng.next() ** 5;
    g.globalAlpha = .13 + .66 * lum;
    g.fillStyle = i % 7 ? '#b1d9ff' : '#ffe7bb';
    g.fillRect(x, y, .72 + lum * .82, .72 + lum * .82);
  }
  g.globalAlpha = 1;
  const shade = g.createRadialGradient(600, 375, 130, 600, 375, 670);
  shade.addColorStop(0, '#010c1c19');
  shade.addColorStop(1, '#010713cb');
  g.fillStyle = shade;
  g.fillRect(0, 0, c.width, c.height);
  still = c;
  return c;
}
