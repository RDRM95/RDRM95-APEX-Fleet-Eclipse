/**
 * Throughput of the browser's production Worker and RemoteBattle snapshot mirror.
 *   npm run build
 *   node scripts/worker-pace.mjs dist 1200
 *   node scripts/worker-pace.mjs dist 120 --four-fleets
 *   node scripts/worker-pace.mjs http://127.0.0.1:5194/ 1200
 *
 * This is an upper bound on simulation pace. There is no frame loop, HUD work,
 * drawing, sound or wall-clock pacing during the measurement. Every 50 ms of
 * simulated time still costs a distinct worker round trip and mirror update.
 */
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cpus, availableParallelism } from 'node:os';

const [base = 'dist', count = '1200'] = process.argv.slice(2);
const four = process.argv[4] === '--four-fleets';
assert(!process.argv[4] || four, 'Optional third argument: --four-fleets');
const ticks = Number(count);
assert(Number.isSafeInteger(ticks) && ticks > 0, 'Expected a positive number of ticks');
await import('tsx/esm');
const { buildCustomBattle } = await import('../src/scenarios/index.ts');
const { fleetPreset, fourFleetPreset } = await import('../src/ui/screens/fleetSize.ts');
const { SIM_DT } = await import('../src/simulation/battle.ts');

// Same workload as doctrine-benchmark.ts 1200 24 strict_lore (largest preset).
const setup = four ? fourFleetPreset() : {
  seed: 42, environment: 'deep_space', rulesId: 'strict_lore', theatreLayout: 'three_dimensional',
  startingDistanceKm: 24,
  sideA: { faction: 'alliance', name: 'A', formation: 'line_abreast', counts: {} },
  sideB: { faction: 'reaper', name: 'B', formation: 'strike_wedge', counts: {} },
};
// Use the playable setup directly. Neither command changes the player’s saved fleets.
setup.maxDuration = Math.max(420, ticks * SIM_DT + 1);
const expected = four ? { 'custom-a': 5694, 'custom-b': 1601, 'custom-a2': 3551, 'custom-b2': 1505 }
  : { 'custom-a': 2048, 'custom-b': 2048 };
const config = buildCustomBattle(four ? setup : fleetPreset(setup, 2048, setup.rulesId));
assert.equal(SIM_DT, .05);
let server, browser;
try {
  if (base === 'dist' || base === 'reference-player-11/game') {
    assert(existsSync(base + '/index.html'), 'Missing production game directory ' + base);
    const { preview } = await import('vite');
    server = await preview({ logLevel: 'error', build: { outDir: base }, preview: { host: '127.0.0.1', port: 5272, strictPort: true } });
  }
  const url = new URL(server ? server.resolvedUrls.local[0] : base);
  assert(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'Use a local launcher or production preview');
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-compositing'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const workers = [], errors = [];
  page.on('worker', worker => workers.push(new URL(worker.url()).pathname));
  page.on('pageerror', e => errors.push(e.message));
  const response = await page.goto(url.href);
  assert(response?.ok(), 'Could not load the game');
  await page.waitForSelector('[data-menu="quick-battle"]');
  const result = await page.evaluate(({ config, ticks, expected, dt }) => {
    const app = window.reaperwar;
    app.prefs.simulationThread = 'worker';
    const setupStart = performance.now();
    app.startBattle(config);
    const { sim, worker, remote, raf } = app.battle;
    cancelAnimationFrame(raf);
    if (!worker || remote !== sim || sim.tick !== 0) throw Error('Expected a fresh worker-backed battle');
    // The app wires a listener for rendering and sound. SimMirror itself
    // continues to load all fields and store every event in the battle log.
    sim.onEvent = undefined;
    const counts = () => ['A', 'B'].map(side => sim.ships.filter(s => s.side === side && s.alive && !s.escaped).length);
    const deployed = counts();
    const byFleet = {};
    for (const ship of sim.ships) byFleet[ship.fleetId] = (byFleet[ship.fleetId] ?? 0) + 1;
    const total = Object.values(expected).reduce((a, b) => a + b, 0);
    if (Object.entries(expected).some(([id, n]) => byFleet[id] !== n)
      || deployed[0] !== expected['custom-a'] + (expected['custom-a2'] ?? 0)
      || deployed[1] !== expected['custom-b'] + (expected['custom-b2'] ?? 0)
      || sim.ships.length !== total || new Set(sim.ships.map(s => s.id)).size !== total)
      throw Error('Unexpected deployment: ' + JSON.stringify({ deployed, byFleet }));
    const round = v => +v.toFixed(3);
    const intervals = [], apply = [];
    const stats = samples => {
      const sorted = [...samples].sort((a, b) => a - b);
      const p = q => round(sorted[Math.ceil(samples.length * q) - 1]);
      return { meanMs: round(samples.reduce((a,b) => a+b, 0) / samples.length), p50Ms: p(.5),
        p95Ms: p(.95), worstMs: p(1), over50ms: samples.filter(t => t > 50).length };
    };
    return new Promise((resolve, reject) => {
      let start, prev, snapshotBytes = 0, bufferBytes = 0;
      const timer = setTimeout(() => reject(Error('Timed out at tick ' + sim.tick)), 900_000);
      worker.addEventListener('error', e => reject(Error('Worker failed: ' + e.message)));
      worker.addEventListener('messageerror', () => reject(Error('Worker message could not be decoded')));
      // The game's onmessage runs first. The normal advance() path applies
      // the queued snapshot, recycles its buffers and requests the next tick.
      worker.addEventListener('message', ({ data }) => {
        try {
          if (data.type !== 'snapshot') throw Error('Unexpected worker message');
          const { advanced, snapshot } = data;
          if (start === undefined) {
            if (advanced !== 0 || snapshot.tick !== 0) throw Error('Expected deployment handshake');
            remote.advance(0, .2);
            start = prev = performance.now();
            return;
          }
          const next = intervals.length + 1;
          if (advanced !== 1 || snapshot.tick !== next) throw Error('Missing or batched tick ' + next);
          for (const field of Object.values(snapshot)) if (ArrayBuffer.isView(field)) {
            // One transferable buffer per wire array, including spare capacity.
            snapshotBytes += field.byteLength;
            bufferBytes += field.buffer.byteLength;
          }
          // Stop speculative work at the last response. The final snapshot
          // is already queued on the main thread and still gets applied.
          if (next === ticks) worker.terminate();
          const before = performance.now();
          remote.advance(dt, .2);
          const now = performance.now();
          if (sim.tick !== next || Math.abs(sim.time - next * dt) > 1e-6)
            throw Error('Mirror out of step at ' + next);
          intervals.push(now - prev);
          apply.push(now - before);
          prev = now;
          if (next !== ticks) {
            if (sim.finished) throw Error('Early end at tick ' + next);
            return;
          }
          clearTimeout(timer);
          if (!sim.ships.every(s => Number.isFinite(s.pos.x+s.pos.y+s.pos.z))) throw Error('Nonfinite position');
          // Split after the last timed mirror update. This separates cold
          // launch and first contact from the second half of sustained combat.
          const split = Math.floor(ticks / 2);
          const late = intervals.slice(split);
          const lateMs = late.reduce((total, ms) => total + ms, 0);
          const secondHalf = { fromTick: split + 1, ticks: late.length, wallMs: round(lateMs),
            pace: round(late.length * dt * 1000 / lateMs), roundTrip: stats(late) };
          resolve({ deployed, byFleet, secondHalf, setupMs: round(start - setupStart), ticks: sim.tick,
            snapshots: intervals.length, simulatedSeconds: round(sim.time), wallMs: round(now - start),
            pace: round(sim.time * 1000 / (now - start)), roundTrip: stats(intervals),
            mirrorAndRequest: stats(apply), snapshotArrayBytes: snapshotBytes, snapshotBufferBytes: bufferBytes, aliveAtEnd: counts(),
            fired: sim.events.filter(e => e.type === 'weapon_fired').length, events: sim.events.length });
        } catch (e) { reject(e); }
      });
      // start has no reply. A zero-step request places deployment and worker
      // boot outside the timed window without warming any simulation ticks.
      worker.postMessage({ type: 'advance', ticks: 0 });
    });
  }, { config, ticks, expected, dt: SIM_DT });
  assert.deepEqual(errors, []);
  const workerPath = workers.find(path => /\/simWorker-[\w-]+\.js$/.test(path));
  assert(workerPath, 'Use a production build, not the Vite development server');
  console.log(JSON.stringify({
    host: { chromium: browser.version(), platform: process.platform, cpu: cpus()[0].model, availableParallelism: availableParallelism() },
    workload: four ? 'synthetic-four-fleets' : 'armada', workerPath, source: response.headers()['x-apex-source'], rendered: false, rules: setup.rulesId, seed: setup.seed,
    layout: setup.theatreLayout, startingDistanceKm: setup.startingDistanceKm, ...result,
  }, null, 2));
} finally {
  await browser?.close();
  await server?.close();
}
