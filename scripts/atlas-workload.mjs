// Compare actual Three.js submissions for two paused BattleView frames. No frame timing.
//   npm ci
//   git worktree add --detach ../convergence 62e77b768de9783358755e110c4484f3d6a2386a
//   node scripts/atlas-workload.mjs [--baseline ../convergence] [--uhd] [--scissor]
// Requires Chromium. The baseline need not have its own node_modules.
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { deepStrictEqual } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const base = '62e77b768de9783358755e110c4484f3d6a2386a';
const root = fileURLToPath(new URL('..', import.meta.url));
const { values } = parseArgs({ options: {
  baseline: { type: 'string' }, uhd: { type: 'boolean' }, scissor: { type: 'boolean' },
} });
const baseline = values.baseline ? resolve(values.baseline) : resolve(root, '../convergence');
const buffer = values.uhd ? [3840, 2160] : [1920, 1080];
const scissor = !!values.scissor;
// Same deployment as scripts/scale-benchmark.ts at scale 24.
const battle = {
  seed: 42, rulesId: 'prime_apex', environment: 'deep_space', startingDistanceKm: 60, maxDuration: 120,
  sideA: { faction: 'alliance', name: 'Alliance line', formation: 'line_abreast',
    counts: { alliance_dreadnought: 144, alliance_cruiser: 432, alliance_frigate: 720 } },
  sideB: { faction: 'reaper', name: 'Reaper pressure', formation: 'strike_wedge',
    counts: { reaper_capital: 192, reaper_destroyer: 720 } },
};
const settings = { quality: 'ultra', pixelRatioCap: 1, bloom: false, lod: true, showEngineGlow: true };

function revision(source) {
  const git = (...args) => execFileSync('git', ['--no-optional-locks', '-C', source, ...args], { encoding: 'utf8' }).trim();
  return { commit: git('rev-parse', 'HEAD'), dirty: !!git('status', '--porcelain', '--', 'src', 'tsconfig.json') };
}

// Runs in Chromium. Keep LOD, lights, culling, batching and environment under BattleView's control.
function measure({ battle, settings, buffer, scissor }) {
  const { BattleView, BattleSimulation, buildCustomBattle, KM, three } = window.engine;
  const sim = new BattleSimulation(buildCustomBattle(battle));
  if (sim.ships.length !== 2208) throw Error('Unexpected deployment');
  const canvas = document.createElement('canvas');
  document.body.append(canvas);
  const view = new BattleView(canvas, sim, settings);
  view.resize(...buffer);
  const { rig, renderer } = view;
  const gl = renderer.getContext();
  // On CPU-only CI, optionally limit fragment work. Same viewport, culling,
  // material programs, transforms and WebGL draw commands, no pixel comparison.
  if (scissor) {
    renderer.setScissor(buffer[0] / 2 - 16, buffer[1] / 2 - 16, 32, 32);
    renderer.setScissorTest(true);
  }
  if (gl.drawingBufferWidth !== buffer[0] || gl.drawingBufferHeight !== buffer[1] || view.bloom)
    throw Error('Unexpected drawing buffer or render pass');

  function frame(subject) {
    rig.focus.set(0, 0, 0);
    if (subject) rig.focus.copy(subject.pos).multiplyScalar(KM);
    rig.distance = subject ? 38 : 2700;
    rig.pitch = 1.48;
    rig.yaw = Math.PI;
    // Settle only camera damping. Four view updates dismiss temporary shader warm-up models.
    rig.update(10, { fleetCentre: rig.focus });
    for (let i = 0; i < 4; i++) view.update(0, 1);

    // The renderer updates its counters inside each object's render callbacks, including
    // multi-pass materials. Record only issued draws, never estimated geometry counts.
    const hulls = {};
    const visible = {};
    const restore = [];
    function track(mesh, id) {
      const before = mesh.onBeforeRender, after = mesh.onAfterRender;
      restore.push(() => { mesh.onBeforeRender = before; mesh.onAfterRender = after; });
      let calls, triangles;
      mesh.onBeforeRender = function (...args) {
        before.apply(this, args);
        ({ calls, triangles } = renderer.info.render);
      };
      mesh.onAfterRender = function (...args) {
        const row = hulls[id] ??= { calls: 0, triangles: 0 };
        row.calls += renderer.info.render.calls - calls;
        row.triangles += renderer.info.render.triangles - triangles;
        after.apply(this, args);
      };
    }
    for (const mesh of view.instances.group.children) {
      if (!mesh.visible) continue;
      if (!mesh.name.startsWith('fleet-range-')) throw Error('Unexpected non-compact instance: ' + mesh.name);
      const id = mesh.name.slice('fleet-range-'.length);
      visible[id] = mesh.count;
      track(mesh, id);
    }
    for (const { ship, built } of view.visuals.values()) {
      if (!built.group.visible) continue;
      visible[ship.classId] = (visible[ship.classId] ?? 0) + 1;
      built.group.traverseVisible(part => { if (part.isMesh || part.isSprite) track(part, ship.classId); });
    }
    if (subject ? !visible.reaper_capital : view.fleetRangeCount !== 2208)
      throw Error('Camera missed intended subjects: ' + JSON.stringify(visible));
    view.render();
    for (const reset of restore) reset();
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost() || !hulls.reaper_capital?.triangles)
      throw Error('Failed to draw Reapers');
    const { calls, triangles, points, lines } = renderer.info.render;
    return {
      setup: { eye: rig.camera.position.toArray(), focus: rig.focus.toArray(), fov: rig.camera.fov,
        compact: view.fleetRangeCount, visible, lodAllShips: { ...view.lodCounts } },
      scene: { calls, triangles, points, lines }, hulls,
    };
  }
  const first = sim.ships.find(ship => ship.classId === 'reaper_capital');
  const wide = frame();
  const close = frame(first);
  view.dispose();
  return { three, wide, close, deployment: sim.ships.map(s => [s.id, s.classId, s.pos, s.heading]) };
}

async function run(source) {
  const { outputFiles } = await build({
    absWorkingDir: source, tsconfig: resolve(source, 'tsconfig.json'), nodePaths: [resolve(root, 'node_modules')],
    bundle: true, write: false, target: 'es2022', platform: 'browser', loader: { '.jpg': 'dataurl' },
    stdin: { resolveDir: source, contents: `
      import { BattleView } from './src/rendering/battleView';
      import { BattleSimulation } from './src/simulation/battle';
      import { buildCustomBattle } from './src/scenarios';
      import { KM } from './src/rendering/geometry';
      import { REVISION as three } from 'three';
      window.engine = { BattleView, BattleSimulation, buildCustomBattle, KM, three };
    ` },
  });
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 1000)); });
  try {
    await page.addScriptTag({ content: outputFiles[0].text });
    return await page.evaluate(measure, { battle, settings, buffer, scissor });
  } finally {
    await page.close();
    if (errors.length) throw Error(errors.join('\n'));
  }
}

if (!existsSync(resolve(baseline, 'src/rendering/battleView.ts')))
  throw Error('Pass --baseline <checkout> or run git worktree add --detach ../convergence ' + base);
deepStrictEqual(revision(baseline), { commit: base, dirty: false }, 'Baseline source must be clean Build 8');
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-compositing'],
});
try {
  const before = await run(baseline);
  const rev = revision(root);
  const after = await run(root);
  deepStrictEqual(after.three, before.three);
  deepStrictEqual(after.deployment, before.deployment, 'Mismatched deployment');
  const output = { base, current: rev, chromium: browser.version(), three: before.three, buffer, scissor, settings, battle };
  for (const name of ['wide', 'close']) {
    const { setup, ...previous } = before[name];
    const { setup: currentSetup, ...current } = after[name];
    deepStrictEqual(currentSetup, setup, 'Mismatched camera, LODs or visible fleet');
    if (name === 'wide') deepStrictEqual(setup.visible, { ...battle.sideA.counts, ...battle.sideB.counts });
    output[name] = { setup, before: previous, after: current };
  }
  console.log(JSON.stringify(output, null, 2));
} finally {
  await browser.close();
}
