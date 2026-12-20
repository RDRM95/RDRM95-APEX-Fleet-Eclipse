// Rebuild the recognition plate from the live shipyard, scenario and catalogue.
// Run `node scripts/convergence-gallery.mjs` at the project root after npm ci.
// Uses local Chromium (or CHROMIUM_EXECUTABLE_PATH) with software WebGL 2.
import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';

const { outputFiles } = await build({
  bundle: true,
  write: false,
  platform: 'browser',
  target: 'es2022',
  loader: { '.woff2': 'dataurl', '.webp': 'dataurl' },
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      import { ShipyardScene } from './src/ui/shipyardScene';
      import { SHIP_CLASSES } from './src/data/ships';
      import { CONVERGENCE_FACTIONS } from './src/data/convergence';
      import { PASSAGES, convergence } from './src/scenarios/convergence';
      import head from './node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff2';
      import body from './node_modules/@fontsource/barlow/files/barlow-latin-600-normal.woff2';
      import mono from './node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2';
      import globe from './src/art/earth-globe.webp';
      window.catalogue = { ShipyardScene, SHIP_CLASSES, CONVERGENCE_FACTIONS, PASSAGES,
        title: convergence.name, globe, fonts: { head, body, mono } };
    `,
  },
});

// Runs in one page. Every silhouette is captured from the same renderer,
// with the dock lighting, normal refit meshes and automatic framing.
async function compose() {
  const { ShipyardScene, SHIP_CLASSES, CONVERGENCE_FACTIONS, PASSAGES, title, globe, fonts } = window.catalogue;
  for (const [family, source] of Object.entries(fonts)) {
    const face = await new FontFace(family, 'url(' + source + ')').load();
    document.fonts.add(face);
  }
  const earth = new Image();
  earth.src = globe;
  await earth.decode();
  const fleets = PASSAGES.filter((p) => CONVERGENCE_FACTIONS[p.faction]).sort((a, b) => a.at - b.at);
  const classes = ['dreadnought', 'cruiser', 'frigate'];
  if (fleets.length !== 4) throw Error('Expected four Convergence arrivals');

  const W = 3840,
    pad = 120,
    top = 324,
    step = 810,
    H = top + step * fleets.length + 116;
  const w = (W - 2 * pad) / classes.length,
    h = 508;
  const sheet = document.createElement('canvas');
  sheet.width = W;
  sheet.height = H;
  const ctx = sheet.getContext('2d', { alpha: false, willReadFrequently: true });
  const screen = document.createElement('canvas');
  screen.style.width = w + 'px';
  screen.style.height = h + 'px';
  document.body.append(screen);
  const gl = screen.getContext('webgl2', { antialias: true, alpha: true });
  if (!gl) throw Error('WebGL 2 required for gallery rendering');
  const yard = new ShipyardScene(screen, gl);
  yard.setLight('dock');

  function line(x1, y1, x2, y2, colour, thickness = 2) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = colour;
    ctx.lineWidth = thickness;
    ctx.stroke();
  }
  function text(value, x, y, font, colour, tracking = 0, align = 'left') {
    ctx.font = font;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.letterSpacing = tracking + 'px';
    ctx.fillStyle = colour;
    ctx.fillText(value, x, y);
  }
  function halo(x, y, rx, ry, colour) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const fill = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    fill.addColorStop(0, colour);
    fill.addColorStop(1, '#07121c00');
    ctx.fillStyle = fill;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  ctx.fillStyle = '#050d18';
  ctx.fillRect(0, 0, W, H);
  halo(2260, 50, 2440, 540, '#12375c94');
  // Seeded stars are part of the plate, independent of the shipyard and RNG.
  let seed = 42711;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 6400; i++) {
    const x = W * random(),
      y = H * random(),
      r = random() ** 4;
    ctx.fillStyle = 'rgba(186,219,255,' + (0.09 + 0.42 * r) + ')';
    ctx.fillRect(x, y, 1 + 2 * r, 1 + 2 * r);
  }

  const white = '#edf6ff',
    pale = '#b8cee0',
    azure = '#85d9ff',
    gold = '#ffbf69';
  text('APEX FLEET   /   CONVERGENCE AU', pad + 6, 78, '40px mono', azure, 6);
  text(title.toUpperCase(), pad, 198, '168px head', white, 2);
  text('ALLIED SHIP GUIDE', W - pad, 122, '68px head', white, 3, 'right');
  text('4 FLEETS   /   12 CLASSES', W - pad, 209, '36px mono', gold, 2, 'right');

  // Four signals converge on the same planet. Their colours match the
  // actual fleets, in the same order as the scheduled in-game arrivals.
  const ex = W - 1020,
    ey = 157;
  halo(ex, ey, 480, 285, '#3888dd80');
  for (const [i, fleet] of fleets.entries()) {
    const col = CONVERGENCE_FACTIONS[fleet.faction].colour;
    const start = ex - 810 + i * 46,
      dy = (i - 1.5) * 64;
    const ink = ctx.createLinearGradient(start, 0, ex, 0);
    ink.addColorStop(0, col + '00');
    ink.addColorStop(1, col + 'c4');
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(start, ey + dy);
    ctx.bezierCurveTo(ex - 336, ey + dy, ex - 354, ey + dy, ex - 78, ey + dy * 0.34);
    ctx.stroke();
    // Sample the same cubic so each point sits exactly on its route.
    const t = 0.31 + 0.14 * i, u = 1 - t;
    const tip = u ** 3 * start + 3 * u * t * (u * (ex - 336) + t * (ex - 354)) + t ** 3 * (ex - 78);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(tip, ey + dy * (1 - 0.66 * t ** 3), 6, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(ex, ey, 120, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(earth, ex - 120, ey - 120, 240, 240);
  ctx.restore();
  for (const r of [125, 141]) {
    ctx.beginPath();
    ctx.arc(ex, ey, r, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#76ceff60';
    ctx.stroke();
  }

  const ids = [];
  for (const [row, fleet] of fleets.entries()) {
    const y = top + row * step;
    const navy = CONVERGENCE_FACTIONS[fleet.faction],
      col = navy.colour;
    const heading = navy.name.split(' — ')[0].toUpperCase();
    const arrival = [Math.floor(fleet.at / 60), fleet.at % 60].map((n) => String(n).padStart(2, '0')).join(':');
    const band = ctx.createLinearGradient(pad, 0, W - pad, 0);
    band.addColorStop(0, col + '1e');
    band.addColorStop(0.6, col + '05');
    band.addColorStop(1, col + '10');
    ctx.fillStyle = band;
    ctx.fillRect(pad, y, W - 2 * pad, 110);
    line(pad, y, W - pad, y, col + '57', 2);
    ctx.fillStyle = col;
    ctx.fillRect(pad, y, 11, 110);
    text(heading, pad + 46, y + 53, '65px head', col, 2);
    text('SCHEDULED ARRIVAL   +' + arrival, W - pad - 32, y + 55, '37px mono', pale, 2, 'right');
    const ships = Object.keys(fleet.counts).map((id) => SHIP_CLASSES[id]);
    if (ships.length !== classes.length) throw Error('Unexpected roster for ' + heading);
    for (const [j, role] of classes.entries()) {
      const ship = ships.find((s) => s.role === role);
      if (!ship || ship.faction !== fleet.faction) throw Error('Missing ' + heading + ' ' + role);
      ids.push(ship.id);
      const x = pad + j * w,
        cx = x + w * 0.5,
        cy = y + 116 + h * 0.5;
      halo(cx, cy, w * 0.62, h * 0.77, '#244d7660');
      halo(cx, cy, w * 0.52, h * 0.49, col + '0c');
      if (j) line(x, y + 161, x, y + 742, '#a5c6e325', 2);
      yard.select(ship);
      if (!(yard.draw(1.045, 0.425, 1.04) > 0)) throw Error('Invalid dimensions for ' + ship.id);
      const data = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
      let opaque = 0;
      for (let p = 3; p < data.length; p += 4) if (data[p] > 128) opaque++;
      if (opaque < w * h * 0.02 || gl.isContextLost()) throw Error('Blank render of ' + ship.id);
      ctx.drawImage(screen, x, y + 116);
      text(ship.shortName, cx, y + 656, '77px body', white, 0, 'center');
      const length = ship.lengthM.value.toLocaleString('en-US');
      text(role.toUpperCase() + '   /   ' + length + ' m', cx, y + 733, '39px mono', col, 1, 'center');
    }
    console.log('Rendered ' + heading);
  }
  yard.dispose();
  line(pad, H - 113, W - pad, H - 113, '#85d9ff55');
  text('Portraits scaled individually', pad, H - 60, '40px body', pale);
  text('Open Shipyard to inspect each class in 3D', W - pad, H - 60, '40px body', pale, 0, 'right');
  return { ids, W, H, data: sheet.toDataURL('image/webp', 0.965) };
}

const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_EXECUTABLE_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-compositing'],
});
try {
  const page = await browser.newPage({ deviceScaleFactor: 1, serviceWorkers: 'block' });
  await page.route('**/*', (r) => r.abort());
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 500));
    else if (m.type() === 'log') console.log(m.text());
  });
  await page.addScriptTag({ content: outputFiles[0].text });
  const { ids, W, H, data } = await page.evaluate(compose);
  if (errors.length) throw Error(errors.join('\n'));
  if (new Set(ids).size !== 12 || !data.startsWith('data:image/webp;')) throw Error('Incomplete gallery');
  await mkdir('docs/convergence', { recursive: true });
  await writeFile('docs/convergence/roster.webp', Buffer.from(data.split(',')[1], 'base64'));
  console.log('Wrote docs/convergence/roster.webp', W, H);
} finally {
  await browser.close();
}
