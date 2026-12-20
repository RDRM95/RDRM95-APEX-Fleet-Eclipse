// The Cockpit camera from inside a range of hulls, in a battle being fought: for judging the seat, the bridge and
// what of the ship's own hull is in the picture.
//
//   npx vite build && npx vite preview --port 4173 --strictPort
//   node --import tsx/esm scripts/cockpit-views.mjs <outDir> <faction:class,faction:class,...> [seconds] [baseUrl]
//
// Cloud Chromium with SwiftShader: not a hardware-GPU capture.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [outDir = 'e2e-screenshots/cockpit-views', list = 'alliance:alliance_cruiser', seconds = '6', base = 'http://localhost:4173'] = process.argv.slice(2);
const { buildCustomBattle } = await import(path.join(process.cwd(), 'src/scenarios/index.ts'));
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
for (const entry of list.split(',')) {
  const [faction, classId] = entry.split(':');
  const enemy = faction === 'reaper' ? { faction: 'alliance', counts: { alliance_cruiser: 4 } } : { faction: 'reaper', counts: { reaper_destroyer: 3 } };
  const config = buildCustomBattle({ seed: 5, rulesId: 'multiverse_crossover', environment: 'deep_space', startingDistanceKm: 30, maxDuration: 300,
    sideA: { faction, name: 'Own', formation: 'line_abreast', counts: { [classId]: 3 } },
    sideB: { ...enemy, name: 'Enemy', formation: 'line_abreast' } });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errors.push(`${classId}: ${e.message}`));
  await page.goto(base + '/');
  await page.waitForSelector('[data-menu="quick-battle"]');
  await page.waitForFunction(() => getComputedStyle(document.getElementById('boot')).opacity === '0');
  const shots = await page.evaluate(({ cfg, classId, seconds }) => {
    const app = window.reaperwar;
    app.startBattle(cfg); const b = app.battle; b.paused = true; cancelAnimationFrame(b.raf); b.loop = () => {};
    const view = b.view, sim = b.sim;
    const s = sim.ships.find((x) => x.classId === classId);
    view.followId = s.id; b.setCamera('cockpit');
    const frames = Math.round(seconds * 30), out = [];
    for (let frame = 0; frame < frames; frame++) {
      if (frame % 3 !== 2) sim.step();
      view.followId = s.id;
      view.update(1 / 30, (frame % 3 + 1) / 3);
      if (frame === frames - 1) { view.render(); out.push(view.renderer.domElement.toDataURL('image/jpeg', 0.9)); }
    }
    // The head turned: to port, to starboard, up and down.
    for (const [yaw, pitch] of [[-1, 0], [1, 0], [0, 1], [0, -1]]) {
      view.rig.glance(yaw, pitch);
      for (let frame = 0; frame < 30; frame++) { view.followId = s.id; view.update(1 / 30, 1); }
      view.render(); out.push(view.renderer.domElement.toDataURL('image/jpeg', 0.9));
    }
    view.rig.glance(0, 0);
    return { out, mode: view.rig.mode, interior: !!view.interior?.active };
  }, { cfg: config, classId, seconds: Number(seconds) });
  shots.out.forEach((data, i) => writeFileSync(`${outDir}/${classId}-${['ahead', 'port', 'starboard', 'up', 'down'][i]}.jpg`, Buffer.from(data.split(',')[1], 'base64')));
  console.log(classId, 'mode', shots.mode, 'bridge', shots.interior);
  await page.close();
}
console.log('errors:', errors.length ? errors.join(' | ') : 'none');
await browser.close();
