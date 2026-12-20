// A hull as it is seen in a battle being fought, nothing staged: a custom battle is run for some seconds with the
// view stepped by hand, the camera riding with one hull of the class asked for, and pictures are taken on the way.
//
//   npx vite build && npx vite preview --port 4173 --strictPort
//   node --import tsx/esm scripts/battle-shot.mjs <outDir> <label> <factionA:class=n,class=n> <factionB:class=n,...> <followClass> [seconds,seconds,...] [lengths] [baseUrl]
//
// Cloud Chromium with SwiftShader: not a hardware-GPU capture.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [outDir = 'e2e-screenshots/battle-shot', label = 'battle', a = 'alliance:alliance_cruiser=4', b = 'reaper:reaper_destroyer=2', follow = 'alliance_cruiser', at = '8,20', lengths = '3', base = 'http://localhost:4173'] = process.argv.slice(2);
const { buildCustomBattle } = await import(path.join(process.cwd(), 'src/scenarios/index.ts'));
const side = (spec, name) => {
  const [faction, list] = spec.split(':');
  return { faction, name, formation: 'line_abreast', counts: Object.fromEntries(list.split(',').map((c) => { const [id, n] = c.split('='); return [id, Number(n)]; })) };
};
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
const config = buildCustomBattle({ seed: 11, rulesId: 'multiverse_crossover', environment: 'deep_space', startingDistanceKm: 40, maxDuration: 300, sideA: side(a, 'Side A'), sideB: side(b, 'Side B') });
await page.goto(base + '/');
await page.waitForSelector('[data-menu="quick-battle"]');
await page.waitForFunction(() => getComputedStyle(document.getElementById('boot')).opacity === '0');
await page.evaluate((cfg) => {
  const app = window.reaperwar;
  app.startBattle(cfg); const b = app.battle; b.paused = true; cancelAnimationFrame(b.raf); b.loop = () => {};
  b.hud.root.style.visibility = 'hidden'; b.overlay.visible = false; document.getElementById('overlay-canvas').style.visibility = 'hidden';
}, config);
let now = 0;
for (const until of at.split(',').map(Number)) {
  const picture = await page.evaluate(({ from, until, follow, lengths }) => {
    const b = window.reaperwar.battle, view = b.view, sim = b.sim;
    const frames = Math.round((until - from) * 30);
    for (let frame = 0; frame < frames && !sim.finished; frame++) {
      if (frame % 3 !== 2) sim.step();
      const s = sim.ships.find((x) => x.alive && x.classId === follow) ?? sim.ships.find((x) => x.alive);
      if (s) {
        const L = view.visuals.get(s.id)?.built.lengthUnits ?? 5;
        view.followId = s.id; if (frame === 0) b.setCamera('tactical');
        view.rig.focus.set(s.pos.x * 10, s.pos.y * 10, s.pos.z * 10); view.rig.distance = Math.max(1, L * lengths);
        view.rig.yaw = Math.atan2(s.heading.x, s.heading.z) + 2.3; view.rig.pitch = 0.32;
      }
      view.update(1 / 30, (frame % 3 + 1) / 3);
    }
    view.selectedIds.clear(); view.update(0.001, 1); view.render();
    return { time: sim.time, alive: sim.ships.filter((x) => x.alive).length, data: view.renderer.domElement.toDataURL('image/jpeg', 0.92) };
  }, { from: now, until, follow, lengths: Number(lengths) });
  now = until;
  writeFileSync(`${outDir}/${label}-${until}s.jpg`, Buffer.from(picture.data.split(',')[1], 'base64'));
  console.log(label, `${until}s`, 'battle time', picture.time.toFixed(1), 'alive', picture.alive);
}
console.log('errors:', errors.length ? errors.join(' | ') : 'none');
await browser.close();
