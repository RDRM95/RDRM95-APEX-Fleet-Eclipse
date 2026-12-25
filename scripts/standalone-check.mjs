// Opens the one-file build from disk (file://), starts a battle on the simulation worker and on the main thread,
// and reports whether the battle advances and whether the page raised an error.
//
//   node scripts/standalone-build.mjs && node --import tsx/esm scripts/standalone-check.mjs [file]
import { chromium } from '@playwright/test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { buildCustomBattle } = await import(path.join(process.cwd(), 'src/scenarios/index.ts'));
const config = buildCustomBattle({ seed: 19, rulesId: 'prime_apex', environment: 'deep_space', startingDistanceKm: 40, maxDuration: 180,
  sideA: { faction: 'alliance', name: 'Alliance line', formation: 'line_abreast', counts: { alliance_dreadnought: 2, alliance_cruiser: 4 } },
  sideB: { faction: 'reaper', name: 'Reapers', formation: 'line_abreast', counts: { reaper_capital: 1, reaper_destroyer: 3 } } });
const file = path.resolve(process.argv[2] ?? 'dist-standalone/APEX Fleet - Eclipse.html');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
for (const thread of ['worker', 'main']) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.setDefaultTimeout(120000);
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('requestfailed', (r) => errors.push(`request failed: ${r.url().slice(0, 120)}`));
  const requests = [];
  page.on('request', (r) => { if (!r.url().startsWith('file://') && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) requests.push(r.url()); });
  await page.goto(pathToFileURL(file).href);
  await page.waitForSelector('[data-menu="quick-battle"]');
  await page.waitForFunction(() => getComputedStyle(document.getElementById('boot')).opacity === '0');
  // Exercise the chapter registry in the offline bundle. A missing asset
  // or a stale operation ID should fail before the next player is shipped.
  await page.locator('[data-menu="war-films"]').click();
  const films = await page.evaluate(() => {
    const items = [...document.querySelectorAll('[data-film-id]')];
    const opening = document.querySelector('[data-film-id][aria-current="true"]')?.dataset.filmId;
    for (const item of items) {
      item.click();
      if (!document.querySelector('.wf-timeline time') || item.getAttribute('aria-current') !== 'true')
        throw Error('Broken chapter ' + item.dataset.filmId);
    }
    window.reaperwar.show('menu');
    return { count:items.length, opening };
  });
  // Nineteen chapters and two long films.
  if (films.count !== 21 || films.opening !== 'muster') throw Error('Incomplete War films library');
  // Exercise a separate worker from the offline formation editor before
  // deploying. A simulation-only bundle used to lose this second script.
  await page.evaluate(() => new Promise((resolve, reject) => {
    const planner = new Worker(globalThis.__formationPlanWorkerUrl);
    const guard = setTimeout(() => { planner.terminate(); reject(Error('planner timed out')); }, 15000);
    planner.onerror = e => { clearTimeout(guard); planner.terminate(); reject(Error(e.message)); };
    planner.onmessage = ({data}) => {
      clearTimeout(guard);
      planner.terminate();
      if (data.revision !== 19 || !(data.slots instanceof Map)) reject(Error('Invalid formation planner response'));
      else resolve();
    };
    planner.postMessage({ revision: 19, seed: 19, groups: [] });
  }));
  await page.evaluate(({ thread, config }) => { const app = window.reaperwar; app.prefs.simulationThread = thread; app.startBattle(config); }, { thread, config });
  await page.waitForFunction(() => window.reaperwar.battle.sim.tick > 10, null, { timeout: 150000 });
  const state = await page.evaluate(() => { const b = window.reaperwar.battle; return { tick: b.sim.tick, ships: b.sim.ships.length, worker: !!b.worker, drawCalls: b.view.renderer.info.render.calls }; });
  const ok = !errors.length && !requests.length && state.ships > 0 && state.worker === (thread === 'worker');
  failed ||= !ok;
  console.log(thread, JSON.stringify(state), 'network requests:', requests.length, 'errors:', errors.length ? errors.join(' | ') : 'none', ok ? 'OK' : 'FAILED');
  await page.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
