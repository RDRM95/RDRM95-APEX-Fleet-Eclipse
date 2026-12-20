// Neutral views of hulls as the game draws them, for comparison with reference pictures: each class from the side,
// from above, from ahead, from astern, from below and from the quarter, one picture per view.
//
//   npx vite build && npx vite preview --port 4173 --strictPort
//   node --import tsx/esm scripts/hull-views.mjs <outDir> <classId,classId,...> [baseUrl]
//
// Cloud Chromium with SwiftShader: not a hardware-GPU capture. Reference pictures are never written by this script.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const outDir = process.argv[2] ?? 'e2e-screenshots/hull-views';
const classIds = (process.argv[3] ?? 'alliance_dreadnought').split(',');
const base = process.argv[4] ?? 'http://localhost:4173';
const { buildCustomBattle } = await import(path.join(process.cwd(), 'src/scenarios/index.ts'));
const { SHIP_CLASSES } = await import(path.join(process.cwd(), 'src/data/ships.ts'));
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

/** Yaw from the hull's heading and pitch, in radians: [name, yaw, pitch]. */
const VIEWS = [['side', Math.PI / 2, 0.02], ['above', Math.PI / 2, 1.45], ['ahead', 0.55, 0.3], ['astern', Math.PI - 0.6, 0.3], ['below', Math.PI / 2 + 0.5, -0.95], ['quarter', 2.2, 0.75]];

for (const classId of classIds) {
  const cls = SHIP_CLASSES[classId];
  if (!cls) { console.log('no class', classId); continue; }
  const foe = cls.faction === 'reaper' ? { faction: 'alliance', counts: { alliance_frigate: 1 } } : { faction: 'reaper', counts: { reaper_destroyer: 1 } };
  const config = buildCustomBattle({ seed: 3, rulesId: 'multiverse_crossover', environment: 'deep_space', startingDistanceKm: 160, maxDuration: 300,
    sideA: { faction: cls.faction, name: 'Subject', formation: 'line_abreast', counts: { [classId]: 1 } },
    sideB: { ...foe, name: 'Far side', formation: 'line_abreast' } });
  await page.goto(base + '/');
  await page.waitForSelector('[data-menu="quick-battle"]');
  await page.waitForFunction(() => getComputedStyle(document.getElementById('boot')).opacity === '0');
  const pictures = await page.evaluate(({ cfg, classId, views }) => {
    const app = window.reaperwar;
    app.prefs.graphics.bloom = false;
    app.startBattle(cfg); const b = app.battle; b.paused = true; cancelAnimationFrame(b.raf); b.loop = () => {};
    b.hud.root.style.visibility = 'hidden'; b.overlay.visible = false; document.getElementById('overlay-canvas').style.visibility = 'hidden';
    const s = b.sim.ships.find((x) => x.classId === classId);
    if (!s) return null;
    b.view.followId = s.id; b.setCamera('tactical'); b.view.update(0.016, 1);
    const L = b.view.visuals.get(s.id)?.built.lengthUnits ?? 5, rig = b.view.rig, out = [];
    for (const [name, yaw, pitch] of views) {
      rig.focus.set(s.pos.x * 10, s.pos.y * 10, s.pos.z * 10); rig.distance = Math.max(0.6, L * 1.25);
      rig.yaw = Math.atan2(s.heading.x, s.heading.z) + yaw; rig.pitch = pitch;
      for (let i = 0; i < 30; i++) b.view.update(0.2, 1);
      b.view.selectedIds.clear(); b.view.update(0.016, 1); b.view.render();
      out.push([name, b.view.renderer.domElement.toDataURL('image/jpeg', 0.92)]);
    }
    return { L, out };
  }, { cfg: config, classId, views: VIEWS });
  if (!pictures) { console.log('not in battle', classId); continue; }
  for (const [name, data] of pictures.out) writeFileSync(`${outDir}/${classId}-${name}.jpg`, Buffer.from(data.split(',')[1], 'base64'));
  console.log(classId, 'length units', pictures.L.toFixed(2));
}
console.log('errors:', errors.length ? errors.join(' | ') : 'none');
await browser.close();
