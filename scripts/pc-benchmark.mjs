// From the repo after npm ci, run node scripts/pc-benchmark.mjs to check the local GPU.
// Add --run for the full benchmark or --chrome to select Chrome instead of Edge.
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { tsImport } from 'tsx/esm/api';
import { loadGame, serverFor } from '../player/eclipse-local.mjs';

const { isSoftwareRenderer } = await tsImport('../src/ui/benchmark.ts', import.meta.url);

async function main() {
  const { values: flags } = parseArgs({ options: {
    run: { type: 'boolean' }, chrome: { type: 'boolean' }, 'headless-check': { type: 'boolean' },
  } });
  const headless = flags['headless-check'];
  if (headless && (flags.run || flags.chrome)) throw Error('Use --headless-check alone for a smoke test.');
  const { html, manifest } = await loadGame({ mode: 'bundled' });
  console.log(`APEX Build ${manifest.build} · ${manifest.revision} · verified bundled player`);
  const port = 5197;
  const origin = 'http://127.0.0.1:' + port;
  const server = serverFor(html, port);
  let browser;
  try {
    server.listen(port, '127.0.0.1');
    await once(server, 'listening');
    browser = await chromium.launch(headless
      ? { headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined }
      : { headless: false, channel: flags.chrome ? 'chrome' : 'msedge', chromiumSandbox: true,
          args: ['--start-maximized'] });
    const page = await browser.newPage({ viewport: null, serviceWorkers: 'block' });
    await page.route(/^https?:/, route =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.goto(origin + '/?profile=local-gpu');
    await page.locator('[data-menu="settings"]').click();
    const run = page.locator('[data-action="benchmark-four-fleets"]');
    await run.waitFor();
    const { renderer, quality } = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const info = gl?.getExtension('WEBGL_debug_renderer_info');
      const renderer = info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      return { renderer, quality: window.reaperwar.prefs.graphics.quality };
    });
    if (!renderer || renderer === 'WebKit WebGL') throw Error('WebGL 2 or its renderer details are unavailable.');
    console.log(`${quality} · ${renderer}`);
    if (headless) {
      console.log('Four fleets control found. Headless launch check only. No hardware result.');
      return;
    }
    if (isSoftwareRenderer(renderer)) throw Error('Software rendering detected. Check browser graphics acceleration.');
    if (!flags.run) {
      console.log('GPU check passed. Add --run to measure Four fleets.');
      return;
    }
    console.log('Four fleets · 12,351 ships · seed 42 · keep the browser in front for 60 seconds.');
    await page.bringToFront();
    await page.evaluate(() => {
      window.apexBenchmarkHidden = document.hidden;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) window.apexBenchmarkHidden = true;
      });
    });
    await run.click({ timeout: 60_000 });
    const save = page.locator('[data-action="benchmark-json"]');
    await save.waitFor({ timeout: 180_000 });
    if (await page.evaluate(() => window.apexBenchmarkHidden)) {
      throw Error('The benchmark tab was hidden. Keep it visible for the full run and retry.');
    }
    const [download] = await Promise.all([page.waitForEvent('download'), save.click()]);
    const bytes = await readFile(await download.path());
    const { format, report: r, trace } = JSON.parse(bytes);
    if (format !== 'apex-eclipse-benchmark-v1' || r.scenario?.benchmark !== 'four-fleets' ||
        r.scenario.seed !== 42 || r.ships !== 12351 || r.build?.source !== manifest.revision ||
        !trace?.length || trace.length !== r.frames || !(r.seconds >= 60)) throw Error('Incomplete or unexpected benchmark export.');
    if (!r.renderer || r.renderer === 'WebKit WebGL' || r.software || isSoftwareRenderer(r.renderer))
      throw Error('Game did not confirm a hardware renderer.');
    const name = 'benchmarks.local/four-fleets-' + manifest.revision + '-' + Date.now() + '.json';
    await mkdir(new URL('../benchmarks.local/', import.meta.url), { recursive: true });
    await writeFile(new URL('../' + name, import.meta.url), bytes, { flag: 'wx' });
    console.log(`${r.renderer} · ${r.width}×${r.height} · ${r.quality} · LOD ${r.renderSettings.lod ? 'on' : 'off'}`);
    console.log(`${r.fps.average} FPS · 1% low ${r.fps.onePercentLow} · p99 ${r.frameMs.p99} ms · worst ${r.frameMs.worst} ms · simulation ${r.simulation.pace.toFixed(4)}×`);
    console.log('Saved the original report and frame trace locally in ' + name);
  } finally {
    server.close();
    server.closeAllConnections();
    await browser?.close();
  }
}

main().catch(error => {
  console.error(error.code === 'EADDRINUSE' ? 'Local port 5197 is busy. Close the other benchmark and retry.' : error.message);
  process.exitCode = 1;
});
