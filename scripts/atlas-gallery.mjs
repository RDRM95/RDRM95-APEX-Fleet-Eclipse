// Rebuild from the atlas worktree with npm ci and local Chromium.
//   node scripts/atlas-gallery.mjs --before-only        # warm the lossless Build 8 cache
//   node scripts/atlas-gallery.mjs --quick harbinger    # one 1440px draft, outside docs
//   node scripts/atlas-gallery.mjs                      # all eight Reaper fleet comparisons
//   node scripts/atlas-gallery.mjs alliance_titan alliance_dreadnought geth_dreadnought
//   node scripts/atlas-gallery.mjs --from 12 --baseline ../atlas12 alliance_titan
// Explicit IDs can be any shared catalogue class. Use --output <directory> for another destination,
// or --refresh to recapture the requested baselines after changing browser or GPU.
// The original checkout is read-only. For a separate source checkout, run
//   git worktree add --detach ../convergence 62e77b768de9783358755e110c4484f3d6a2386a
// Or pass --baseline <path> pointing to another clean checkout of that commit.
// Both columns use the production refits. The gallery imports no reference images.
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const revisions = new Map([
  ['8', '62e77b768de9783358755e110c4484f3d6a2386a'],
  ['12', '20cc89be20ba20a327906d63384cea558b16609a'],
]);
const root = fileURLToPath(new URL('..', import.meta.url));
const defaultShips = {
  reaper_capital: 'Sovereign-class capital ship',
  harbinger: 'Harbinger',
  reaper_destroyer: 'Reaper destroyer',
  reaper_oculus: 'Oculus interceptor',
  reaper_transport: 'Troop transport',
  reaper_processor: 'Processor ship',
  reaper_ascendant: 'Ascendant-class capital ship',
  collector_cruiser: 'Collector cruiser',
};
const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  from: { type: 'string', default: '8' }, baseline: { type: 'string' }, output: { type: 'string' }, quick: { type: 'boolean' },
  'before-only': { type: 'boolean' }, refresh: { type: 'boolean' },
} });
const BASE = revisions.get(values.from);
if (!BASE) throw Error('Use --from 8 or --from 12 to select the reference build.');
const reference = 'Build ' + values.from;
const suffix = values.from === '8' ? '' : '-from-' + values.from;
const ids = positionals.length ? [...new Set(positionals)] : Object.keys(defaultShips);
for (const id of ids) if (!/^[a-z0-9][a-z0-9_-]*$/i.test(id)) throw Error('Invalid ship ID ' + id);
const original = values.baseline ? resolve(values.baseline) : resolve(root, values.from === '8' ? '../convergence' : '../atlas12');
const scratch = resolve(root, 'e2e-screenshots/atlas');
const output = values.output ? resolve(values.output) : values.quick ? resolve(scratch, 'review') : resolve(root, 'docs/atlas');
const cache = resolve(scratch, BASE.slice(0, 12), values.quick ? 'quick' : 'full');
const poses = [
  { label: 'Forward quarter', yaw: .82, tilt: .39, height: 800 },
  { label: 'Bow', yaw: 0, tilt: -.15, height: 600 },
  { label: 'Dorsal', yaw: Math.PI / 2, tilt: Math.PI / 2, height: 600 },
  { label: 'Starboard', yaw: Math.PI / 2, tilt: 0, height: 600 },
].map(p => ({ ...p, width: 1312, zoom: 1.02, light: 'dock' }));
const scale = values.quick ? .5 : 1;
// Build 8's Axiom exhaust extends beyond its fitted hull in the bow view.
// Give both sides identical overscan before matching their physical scales.
const views = id => id.startsWith('axiom_')
  ? poses.map(p => ({ ...p, zoom: p.label === 'Bow' ? .72 : .88 }))
  : poses;
const matchKey = id => JSON.stringify({ base: BASE, scale, poses: views(id) });
await mkdir(cache, { recursive: true });
if (!values['before-only']) await mkdir(output, { recursive: true });

function verifyBaseline() {
  if (!existsSync(resolve(original, 'src/ui/shipyardScene.ts')))
    throw Error('Missing ' + reference + '. Run git worktree add --detach ' + original + ' ' + BASE + ' or specify --baseline <path>.');
  const git = (...args) => execFileSync('git', ['--no-optional-locks', '-C', original, ...args], { encoding: 'utf8' }).trim();
  if (git('rev-parse', 'HEAD') !== BASE || git('status', '--porcelain', '--', 'src', 'tsconfig.json'))
    throw Error('Baseline must be a clean checkout of ' + reference + ' (' + BASE + ')');
}

async function openYard(source) {
  const page = await browser.newPage({ deviceScaleFactor: 1, viewport: { width: 1320, height: 810 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 1000)); });
  // Resolve both the entry modules and TypeScript aliases in this checkout.
  const { outputFiles } = await build({
    absWorkingDir: source, tsconfig: resolve(source, 'tsconfig.json'), nodePaths: [resolve(root, 'node_modules')],
    bundle: true, write: false, target: 'es2022', platform: 'browser',
    stdin: { resolveDir: source, contents: `
      import { ShipyardScene } from './src/ui/shipyardScene';
      import { SHIP_CLASSES } from './src/data/ships';
      import { FACTIONS } from './src/data/factions';
      import { hasModel } from './src/rendering/ships';
      const screen = document.createElement('canvas');
      document.body.append(screen);
      const gl = screen.getContext('webgl2', { alpha: true, antialias: true });
      if (!gl) throw Error('The shipyard needs WebGL 2.');
      window.capture = { screen, gl, classes: SHIP_CLASSES, factions: FACTIONS, hasModel, yard: new ShipyardScene(screen, gl) };
    ` },
  });
  await page.addScriptTag({ content: outputFiles[0].text });
  if (errors.length) throw Error(errors.join('\n'));
  return {
    page,
    async render(id) {
      const result = await page.evaluate(({ id, poses, scale }) => {
        const { screen, gl, yard, classes, factions, hasModel } = window.capture;
        if (!Object.hasOwn(classes, id) || !hasModel(id)) throw Error('No matching catalogue hull for ' + id + '. The ID must exist in both builds.');
        const ship = classes[id];
        yard.select(ship);
        yard.setPose?.('static');
        const frames = poses.map(({ width, height, light, yaw, tilt, zoom, label }) => {
          const w = width * scale, h = height * scale;
          screen.style.width = w + 'px';
          screen.style.height = h + 'px';
          yard.setLight(light);
          const metres = yard.draw(yaw, tilt, zoom);
          if (!(metres > 0 && Number.isFinite(metres)) || gl.isContextLost() || gl.getError() !== gl.NO_ERROR ||
              screen.width !== w || screen.height !== h) throw Error(id + ' ' + label + ' renderer failed');
          const capture = document.createElement('canvas');
          capture.width = w; capture.height = h;
          const ctx = capture.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(screen, 0, 0);
          const pixels = ctx.getImageData(0, 0, w, h).data;
          let solid = 0, dark = 255, bright = 0;
          let x0 = w, y0 = h, x1 = 0, y1 = 0;
          for (let i = 0; i < w * h; i++) {
            const k = i * 4;
            if (pixels[k + 3] < 128) continue;
            const x = i % w, y = Math.floor(i / w);
            x0 = Math.min(x, x0); x1 = Math.max(x, x1);
            y0 = Math.min(y, y0); y1 = Math.max(y, y1);
            const light = (pixels[k] + pixels[k + 1] + pixels[k + 2]) / 3;
            dark = Math.min(dark, light); bright = Math.max(bright, light);
            solid++;
          }
          if (solid < w*h*.008 || bright - dark < 20) throw Error(id + ' ' + label + ' empty or unlit');
          if (x0 <= 1 || y0 <= 1 || x1 >= w-2 || y1 >= h-2) throw Error(id + ' ' + label + ' clipped');
          return { metres, solid, png: capture.toDataURL('image/png') };
        });
        return { length: ship.lengthM.value, name: ship.name, navy: factions[ship.faction].name, frames };
      }, { id, poses: views(id), scale });
      if (errors.length) throw Error(errors.join('\n'));
      return result;
    },
    async close() {
      await page.evaluate(() => window.capture.yard.dispose());
      await page.close();
    },
  };
}

const paths = id => resolve(cache, id + '.json');
const missing = [];
for (const id of ids) {
  if (values.refresh || !existsSync(paths(id)) || JSON.parse(await readFile(paths(id), 'utf8')).matchKey !== matchKey(id))
    missing.push(id);
}
if (missing.length) verifyBaseline();
if (missing.length < ids.length) console.log('Using cached ' + reference + ' renders for', ids.length - missing.length, 'classes.');
const browser = values['before-only'] && !missing.length ? undefined : await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-compositing'],
});
try {
  if (missing.length) {
    const before = await openYard(original);
    for (const id of missing) {
      const result = await before.render(id);
      await writeFile(paths(id), JSON.stringify({ id, matchKey: matchKey(id), ...result }));
      console.log(reference + ' captured', id, result.frames.map(f => f.solid));
    }
    await before.close();
  }
  if (!values['before-only']) await gallery(ids, paths);
} finally {
  await browser?.close();
}

// Keep the browser's font rasteriser, colour management and WebP encoder together.
// Each page loads one worktree. Only the transparent reference renders cross over.
async function gallery(ids, paths) {
  const after = await openYard(root);
  const faces = {
    display: 'barlow-condensed/files/barlow-condensed-latin-600-normal.woff2',
    mono: 'ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2',
  };
  for (const [name, file] of Object.entries(faces)) {
    const data = await readFile(resolve(root, 'node_modules/@fontsource', file));
    await after.page.evaluate(async ({ name, data }) => {
      const font = await new FontFace(name, 'url(data:font/woff2;base64,' + data + ')').load();
      document.fonts.add(font);
    }, { name, data: data.toString('base64') });
  }
  for (const id of ids) {
    const before = JSON.parse(await readFile(paths(id), 'utf8'));
    if (before.id !== id || before.matchKey !== matchKey(id)) throw Error('Recapture ' + reference + ' for ' + id);
    const current = await after.render(id);
    if (current.length !== before.length) throw Error('Changed simulation length for ' + id);
    const index = Object.keys(defaultShips).indexOf(id) + 1;
    const { url, differences } = await after.page.evaluate(compose, {
      reference, id, title: index ? defaultShips[id] : current.name, index, total: Object.keys(defaultShips).length, poses: views(id), scale, before, current,
    });
    if (Math.max(...differences) < .01)
      throw Error(id + ' changed fewer than 1% of foreground pixels in every view. Check the two sources before publishing.');
    if (!url.startsWith('data:image/webp;base64,')) throw Error('WebP export failed for ' + id);
    const path = resolve(output, id + suffix + '.webp');
    await writeFile(path, Buffer.from(url.split(',')[1], 'base64'));
    console.log(path, 'changed foreground per view', differences.map(n => Math.round(100*n) + '%').join(' / '));
  }
  await after.close();
}

async function compose({ reference, id, title, index, total, poses, scale, before, current }) {
  const W = 2880, margin = 88, gap = 80, width = (W - 2*margin - gap) / 2;
  const top = 348, rowGap = 84, H = top + poses.reduce((sum, p) => sum + p.height + rowGap, 0) + 108;
  const sheet = document.createElement('canvas');
  sheet.width = W*scale;
  sheet.height = H*scale;
  const ctx = sheet.getContext('2d', { alpha: false });
  ctx.scale(scale, scale);
  ctx.imageSmoothingQuality = 'high';
  const white = '#ecf5fa', muted = '#aac0d2', blue = '#8cdcff', gold = '#ffc080';
  const number = n => String(n).padStart(2, '0');
  const metric = metres => metres >= 1000 ? (metres/1000) + ' km' : metres + ' m';
  function line(x0, y0, x1, y1, colour, size=2) {
    ctx.beginPath();
    ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
    ctx.strokeStyle = colour;
    ctx.lineWidth = size;
    ctx.stroke();
  }
  function text(label, x, y, face, colour, spacing=0, align='left') {
    ctx.font = face;
    ctx.textBaseline = 'middle';
    ctx.textAlign = align;
    ctx.letterSpacing = spacing + 'px';
    ctx.fillStyle = colour;
    ctx.fillText(label, x, y);
  }
  function ruler(x, y, metresPerUnit) {
    const target = 290 * metresPerUnit;
    const decade = 10 ** Math.floor(Math.log10(target));
    const distance = decade * (target >= 5*decade ? 5 : target >= 2*decade ? 2 : 1);
    const span = distance/metresPerUnit;
    text(metric(Number(distance.toPrecision(3))), x-span-26, y, '31px mono', muted, 1, 'right');
    line(x-span, y, x, y, muted, 3);
    for (let i = 0; i <= 4; i++) {
      const at = x-span*i/4, length = i%4 === 0 ? 12 : 6;
      line(at, y-length, at, y+length, muted, 3);
    }
  }

  // Orthographic inspection grid. Both columns share this exact backdrop.
  function stage(x, y, height) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#091522';
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.scale(width, height);
    const glow = ctx.createRadialGradient(.48, .43, .06, .50, .46, .68);
    glow.addColorStop(0, '#304b60');
    glow.addColorStop(.54, '#1e3549');
    glow.addColorStop(1, '#0c1c2a');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1, 1);
    ctx.restore();
    for (let i = -6; i <= 6; i++) {
      const xx = width/2 + 100*i;
      line(xx, 0, xx, height, '#86c8ef12');
    }
    for (let i = 0; i < height/100; i++) line(0, 50 + 100*i, width, 50 + 100*i, '#86c8ef12');
    for (const a of [0, 1]) for (const b of [0, 1]) {
      const xx = a * width, yy = b * height;
      line(xx, yy, xx + (a ? -30 : 30), yy, '#96b2c4a1', 3);
      line(xx, yy, xx, yy + (b ? -30 : 30), '#96b2c4a1', 3);
    }
    ctx.restore();
  }

  // Use a common physical pixel size per pair. The shipyard auto-fits each projected hull, so a
  // change to limb spread would otherwise change the apparent size of the entire vessel.
  const layer = document.createElement('canvas');
  layer.width = width*scale;
  const read = layer.getContext('2d', { willReadFrequently: true });
  async function plate(frame, x, y, height, metresPerPixel) {
    const source = new Image();
    source.src = frame.png;
    await source.decode();
    layer.height = height * scale;
    if (source.width !== layer.width || source.height !== layer.height) throw Error('Unexpected frame dimensions');
    const ratio = frame.metres / metresPerPixel;
    read.imageSmoothingQuality = 'high';
    read.drawImage(source, layer.width*(1-ratio)/2, layer.height*(1-ratio)/2, layer.width*ratio, layer.height*ratio);
    stage(x, y, height);
    ctx.drawImage(layer, x, y, width, height);
    return read.getImageData(0, 0, layer.width, layer.height).data;
  }

  ctx.fillStyle = '#060e19';
  ctx.fillRect(0, 0, W, H);
  const header = ctx.createLinearGradient(0, 0, W, 0);
  header.addColorStop(0, '#0f2539');
  header.addColorStop(.74, '#0a192b');
  header.addColorStop(1, '#132a3e');
  ctx.fillStyle = header;
  ctx.fillRect(0, 0, W, 230);
  for (let j = 0; j < 3; j++) {
    const x = margin + 10 + j*19;
    line(x, 74, x + 13, 46, blue, 9);
  }
  text('APEX FLEET  /  SHIPYARD', margin+92, 61, '34px mono', blue, 4);
  const faction = id === 'collector_cruiser' ? 'COLLECTORS' : id === 'reaper_ascendant' ? 'REAPERS  ·  2885 CE AU' : 'REAPERS';
  const series = index ? faction + '   /   ' + number(index) + ' OF ' + number(total) : current.navy.toUpperCase();
  text(series, W-margin, 61, '34px mono', blue, 4, 'right');
  // Fit even a long AU catalogue name without crowding the length readout.
  ctx.font = '116px display';
  ctx.letterSpacing = '2px';
  const size = Math.floor(116 * Math.min(1, 2010 / ctx.measureText(title.toUpperCase()).width));
  text(title.toUpperCase(), margin, 150, size + 'px display', white, 2);
  text('IN-GAME LENGTH   ' + metric(current.length), W-margin, 164, '39px mono', white, 1, 'right');
  const columns = [margin, W - margin - width];
  for (const [col, x] of columns.entries()) {
    const accent = col ? gold : blue;
    text(col ? 'AFTER' : 'BEFORE', x, 286, '72px display', accent, 3);
    text(col ? 'ATLAS OVERHAUL' : reference.toUpperCase(), x+width, 290, '38px mono', muted, 3, 'right');
    line(x, 345, x+width, 345, accent, 5);
  }
  let y = top;
  const differences = [];
  for (const [i, pose] of poses.entries()) {
    const a = before.frames[i], b = current.frames[i];
    const metresPerPixel = Math.max(a.metres, b.metres);
    const pixels = [];
    for (const [col, x] of columns.entries()) {
      text(number(i+1), x, y+43, '30px mono', col ? gold : blue, 2);
      text(pose.label.toUpperCase(), x+76, y+43, '44px display', white, 3);
      ruler(x+width, y+43, metresPerPixel*scale);
      pixels.push(await plate(col ? b : a, x, y+rowGap, pose.height, metresPerPixel));
    }
    // Compare only the rendered ships. Exclude borders, words, ruler and empty space.
    const [left, right] = pixels;
    let changed = 0, foreground = 0;
    for (let j = 0; j < left.length; j += 4) {
      if (Math.max(left[j+3], right[j+3]) < 128) continue;
      foreground++;
      if (Math.abs(left[j+3]-right[j+3]) > 48 ||
          Math.abs(left[j]-right[j]) + Math.abs(left[j+1]-right[j+1]) + Math.abs(left[j+2]-right[j+2]) > 42) changed++;
    }
    if (!foreground) throw Error('No geometry in comparison frame');
    differences.push(changed/foreground);
    y += rowGap + pose.height;
  }
  text('ORTHOGRAPHIC   /   DOCK LIGHTING', margin, H-53, '33px mono', muted, 2);
  text('EQUAL SCALE WITHIN EACH PAIR', W-margin, H-53, '33px mono', muted, 2, 'right');
  return { url: sheet.toDataURL('image/webp', .95), differences };
}
