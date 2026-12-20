// Visual QA for hull damage and destruction: drives the built app, stops its frame loop, and steps the view by
// hand, so that each picture is of a known moment of a known hull's death (or of a known state of damage).
//
//   npx vite build && npx vite preview --port 4173 --strictPort
//   node --import tsx/esm scripts/destruction-qa.mjs <outDir> [baseUrl] [only]
//
// A hull is marked destroyed in a paused battle (QA-only staging, never game behaviour), with the blow that killed
// it set by hand, and the view runs its own destruction. Cloud Chromium with SwiftShader: not a hardware-GPU capture.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const outDir = process.argv[2] ?? 'e2e-screenshots/destruction';
const base = process.argv[3] ?? 'http://localhost:4173';
const only = process.argv[4];
const { buildCustomBattle } = await import(path.join(process.cwd(), 'src/scenarios/index.ts'));
const { destructionPlan } = await import(path.join(process.cwd(), 'src/rendering/destruction.ts'));
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });

const config = buildCustomBattle({ seed: 7, rulesId: 'canon_me3', environment: 'deep_space', startingDistanceKm: 60, maxDuration: 300,
  sideA: { faction: 'alliance', name: 'Fifth Fleet', formation: 'line_abreast', counts: { alliance_dreadnought: 6, alliance_carrier: 4, alliance_cruiser: 8, alliance_frigate: 8, alliance_fighter: 6, turian_dreadnought: 2, turian_cruiser: 3, asari_cruiser: 2 } },
  sideB: { faction: 'reaper', name: 'Reapers', formation: 'line_abreast', counts: { reaper_capital: 3, reaper_destroyer: 4 } } });
await page.goto(base + '/');
await page.waitForSelector('[data-menu="quick-battle"]');
await page.waitForFunction(() => getComputedStyle(document.getElementById('boot')).opacity === '0');
await page.evaluate((cfg) => {
  window.reaperwar.startBattle(cfg); const b = window.reaperwar.battle; b.paused = true;
  cancelAnimationFrame(b.raf); b.loop = () => {};
  b.hud.root.style.visibility = 'hidden'; b.overlay.visible = false; document.getElementById('overlay-canvas').style.visibility = 'hidden';
  window.__used = new Set();
}, config);

/** Frame an unused hull of a class from `lengths` of itself away, at `yaw` off its bow and a little above. */
const frame = (classId, lengths, yaw = 2.2, pitch = 0.22, id = null) => page.evaluate(({ classId, lengths, yaw, pitch, id }) => {
  const b = window.reaperwar.battle;
  const s = b.sim.ships.find((x) => x.alive && x.classId === classId && !window.__used.has(x.id) && (!id || x.id === id));
  if (!s) return null;
  window.__used.add(s.id);
  // QA-only: the hull is still, so that what is left of it stays in the picture.
  s.vel.x = s.vel.y = s.vel.z = 0; s.prevPos.x = s.pos.x; s.prevPos.y = s.pos.y; s.prevPos.z = s.pos.z;
  b.view.effects.clear();
  b.view.followId = s.id; b.view.selectedIds.clear(); b.view.selectedIds.add(s.id); b.setCamera('tactical');
  b.view.update(0.016, 1);
  const L = b.view.visuals.get(s.id)?.built.lengthUnits ?? 5, rig = b.view.rig;
  rig.focus.set(s.pos.x * 10, s.pos.y * 10, s.pos.z * 10); rig.distance = Math.max(1.2, L * lengths); rig.yaw = Math.atan2(s.heading.x, s.heading.z) + yaw; rig.pitch = pitch;
  for (let i = 0; i < 30; i++) b.view.update(0.2, 1);
  b.view.selectedIds.clear();
  b.view.effects.clear(); b.view.update(0.016, 1); b.view.render();
  return { id: s.id, name: s.name, L };
}, { classId, lengths, yaw, pitch, id });

const shot = async (name) => { await page.screenshot({ path: `${outDir}/${name}.jpg`, type: 'jpeg', quality: 90 }); };

/** Kill the framed hull by a blow of the given cause and take pictures at the given seconds after. */
const kill = async (label, classId, cause, ages, lengths = 2.3, blow = {}) => {
  if (only && !label.includes(only)) return;
  // `blow.want`: a hull of the class whose own death, by this blow, is of that style (the plan is seeded by the hull).
  let id = null;
  if (blow.want) {
    const hulls = await page.evaluate((classId) => window.reaperwar.battle.sim.ships.filter((x) => x.alive && x.classId === classId && !window.__used.has(x.id)).map((x) => ({ id: x.id, role: x.role })), classId);
    id = hulls.find((h) => destructionPlan(h.role, h.id, { cause, at: blow.at ?? [0.06, 0.03, 0.05], dir: blow.dir ?? [-0.8, -0.5, 0.2] }).style === blow.want)?.id;
    if (!id) { console.log(label, 'no hull of', classId, 'dies as', blow.want); return; }
  }
  const hull = await frame(classId, lengths, blow.yaw ?? 2.2, 0.22, id);
  if (!hull) { console.log(label, 'no hull of', classId); return; }
  let at = 0;
  for (const age of ages) {
    const info = await page.evaluate(({ id, cause, from, to, blow }) => {
      const b = window.reaperwar.battle, s = b.sim.getShip(id), v = b.view.visuals.get(id);
      if (from === 0) {
        if (cause) v.blow = { cause, at: blow.at ?? [0.06, 0.03, 0.05], dir: blow.dir ?? [-0.8, -0.5, 0.2], t: b.sim.time };
        s.hull = 0; s.alive = false;
      }
      const steps = Math.max(1, Math.round((to - from) * 60));
      for (let i = 0; i < steps; i++) b.view.update((to - from) / steps, 1);
      b.view.render();
      return { style: v.dying?.plan.style, sections: v.dying?.plan.sections.length, wrecks: b.view.effects.wrecks.count, calls: b.view.renderer.info.render.calls };
    }, { id: hull.id, cause, from: at, to: age, blow });
    at = age;
    await shot(`${label}-${String(age).replace('.', '_')}s`);
    console.log(label, hull.name, `${age}s`, JSON.stringify(info));
  }
};

/** Bring the framed hull to a share of its strength and let its damage show. */
const hurt = async (label, classId, shares, lengths = 1.6) => {
  if (only && !label.includes(only)) return;
  const hull = await frame(classId, lengths, 2.5, 0.3);
  if (!hull) return;
  for (const share of shares) {
    const info = await page.evaluate(({ id, share }) => {
      const b = window.reaperwar.battle, s = b.sim.getShip(id), v = b.view.visuals.get(id);
      s.hull = s.maxHull * share;
      for (let i = 0; i < 90; i++) b.view.update(1 / 30, 1);
      b.view.render();
      return { wounds: v.damage ? v.damage.uniforms.uWounds.value.filter((w) => w.w > 0).length : 0, char: v.damage?.uniforms.uChar.value };
    }, { id: hull.id, share });
    await shot(`${label}-${Math.round(share * 100)}pct`);
    console.log(label, hull.name, share, JSON.stringify(info));
  }
};

/** Strike the framed hull with slanting blows from one quarter: each leaves a furrow along the way it was going. */
const furrows = async (label, classId, lengths = 0.9) => {
  if (only && !label.includes(only)) return;
  const hull = await frame(classId, lengths, 2.4, 0.5);
  if (!hull) return;
  const info = await page.evaluate(({ id }) => {
    const b = window.reaperwar.battle, s = b.sim.getShip(id), v = b.view.visuals.get(id), g = v.built.group, L = v.built.lengthUnits;
    g.updateMatrixWorld(true);
    const local = (x, y, z) => g.localToWorld(g.position.clone().set(x * L, y * L, z * L));
    // From ahead and above on the near side, raking aft; one square on, for comparison.
    const way = g.position.clone().set(-0.35, -0.5, -1).applyQuaternion(g.quaternion);
    for (const z of [0.28, 0.08, -0.14]) b.view.woundAt(v, local(-0.3, 0.3, z), s.maxHull * 0.035, 1, way);
    b.view.woundAt(v, local(-0.3, 0.3, -0.32), s.maxHull * 0.035, 1, g.position.clone().set(1, -1, 0).applyQuaternion(g.quaternion), 0);
    for (let i = 0; i < 20; i++) b.view.update(1 / 30, 1);
    b.view.render();
    return v.damage.uniforms.uWoundWay.value.filter((w) => w.w > 0).map((w) => [w.x, w.y, w.z, w.w].map((n) => +n.toFixed(2)));
  }, { id: hull.id });
  await shot(label);
  console.log(label, hull.name, JSON.stringify(info));
};

await furrows('furrows-cruiser', 'alliance_cruiser');
await furrows('furrows-dreadnought', 'alliance_dreadnought', 0.6);
await kill('hulk-carrier', 'alliance_carrier', 'kinetic', [0.6, 1.8, 3, 6, 12, 20, 28], 2.3, { want: 'hulk' });
await kill('hulk-dreadnought', 'turian_dreadnought', 'kinetic', [0.6, 1.8, 3, 6, 12, 20, 28], 2.3, { want: 'hulk' });
await kill('hulk-cruiser', 'alliance_cruiser', 'kinetic', [0.5, 1.2, 3, 8, 14], 2.3, { want: 'hulk' });
await hurt('damage-cruiser', 'alliance_cruiser', [1, 0.8, 0.5, 0.3, 0.1]);
await hurt('close-cruiser', 'alliance_cruiser', [1, 0.3], 0.7);
await hurt('close-dreadnought', 'alliance_dreadnought', [1, 0.3], 0.5);
await hurt('damage-dreadnought', 'alliance_dreadnought', [0.8, 0.5, 0.1]);
await hurt('damage-reaper', 'reaper_capital', [0.5, 0.1], 2.2);
await kill('frigate-kinetic-a', 'alliance_frigate', 'kinetic', [0.1, 0.6, 1.5, 3, 6, 9]);
await kill('frigate-kinetic-b', 'alliance_frigate', 'kinetic', [0.1, 0.6, 1.5, 3, 6]);
await kill('frigate-beam', 'alliance_frigate', 'beam', [0.1, 0.8, 2, 5]);
await kill('frigate-nuclear', 'alliance_frigate', 'nuclear', [0.1, 0.4, 1, 2.5]);
await kill('frigate-blast', 'alliance_frigate', 'blast', [0.1, 0.5, 1.5, 3]);
await kill('cruiser-kinetic-a', 'alliance_cruiser', 'kinetic', [0.3, 0.8, 1.2, 2, 4, 8, 12]);
await kill('cruiser-kinetic-b', 'alliance_cruiser', 'kinetic', [0.3, 0.8, 1.2, 2, 4, 8]);
await kill('cruiser-beam', 'alliance_cruiser', 'beam', [0.2, 0.6, 1.5, 4, 8]);
await kill('cruiser-nuclear', 'alliance_cruiser', 'nuclear', [0.1, 0.4, 1, 2.5, 5]);
await kill('dreadnought-kinetic-a', 'alliance_dreadnought', 'kinetic', [0.6, 1.4, 2.1, 2.4, 3, 4.5, 8, 14, 20]);
await kill('dreadnought-kinetic-b', 'alliance_dreadnought', 'kinetic', [0.6, 1.4, 2.1, 2.4, 3, 4.5, 8]);
await kill('dreadnought-beam', 'alliance_dreadnought', 'beam', [0.4, 1.0, 1.4, 3, 6, 12]);
await kill('dreadnought-nuclear', 'alliance_dreadnought', 'nuclear', [0.1, 0.5, 1, 2.5, 6]);
await kill('carrier-kinetic', 'alliance_carrier', 'kinetic', [0.6, 1.4, 2.1, 2.5, 3.5, 6, 10]);
await kill('fighter-a', 'alliance_fighter', 'kinetic', [0.1, 0.3, 0.6, 1.0, 1.4], 14);
await kill('fighter-b', 'alliance_fighter', 'kinetic', [0.1, 0.3, 0.6, 1.0, 1.4], 14);
await kill('reaper-capital', 'reaper_capital', 'kinetic', [1.2, 3.2, 5, 5.4, 6.5, 9, 14, 22], 2.4);
await kill('reaper-destroyer-beam', 'reaper_destroyer', 'beam', [0.8, 2, 2.6, 4, 8], 3);

/**
 * A battle as it is fought, nothing staged: the camera rides close to the fighting for `seconds` of battle and the
 * view is stepped at 30 frames a second. Reports what was drawn (deaths by kind, wreck sections, wounds) and what a
 * frame cost while hulls were being torn apart round the camera.
 */
const live = async (label, seconds) => {
  if (only && !label.includes(only)) return;
  // A fresh page: one battle, one renderer.
  await page.goto(base + '/');
  await page.waitForSelector('[data-menu="quick-battle"]');
  await page.waitForFunction(() => getComputedStyle(document.getElementById('boot')).opacity === '0');
  await page.evaluate((cfg) => { window.reaperwar.startBattle(cfg); const b = window.reaperwar.battle; b.paused = true; cancelAnimationFrame(b.raf); b.loop = () => {}; b.hud.root.style.visibility = 'hidden'; b.overlay.visible = false; document.getElementById('overlay-canvas').style.visibility = 'hidden'; }, config);
  let shots = 0;
  for (let chunk = 0; chunk < seconds / 10; chunk++) {
    const row = await page.evaluate(() => {
      const b = window.reaperwar.battle, view = b.view, sim = b.sim;
      const update = [], render = [], slow = [];
      let peakWrecks = 0, peakCalls = 0;
      for (let frame = 0; frame < 300 && !sim.finished; frame++) {
        if (frame % 3 === 0) sim.step(); if (frame % 3 === 1) sim.step();
        // Ride with the allied hull that is being hurt most: that is where things are being destroyed.
        if (frame % 30 === 0) {
          const hurt = sim.ships.filter((s) => s.alive && !s.escaped && s.role !== 'fighter' && s.faction !== 'reaper').sort((x, y) => x.hull / x.maxHull - y.hull / y.maxHull)[0];
          if (hurt) { view.followId = hurt.id; b.setCamera('tactical'); view.rig.focus.set(hurt.pos.x * 10, hurt.pos.y * 10, hurt.pos.z * 10); view.rig.distance = 22; }
        }
        const before = { programs: view.renderer.info.programs.length, wrecks: view.effects.wrecks?.count ?? 0 };
        let t = performance.now(); view.update(1 / 30, (frame % 3 + 1) / 3); update.push(performance.now() - t);
        t = performance.now(); view.render(); const ms = performance.now() - t; render.push(ms);
        // A frame that stalls is reported with what changed in it: a program compiled, a hull torn, or neither.
        if (ms > 250) slow.push({ t: +sim.time.toFixed(2), ms: Math.round(ms), programs: view.renderer.info.programs.length - before.programs, wrecks: (view.effects.wrecks?.count ?? 0) - before.wrecks, calls: view.drawCalls, heroes: [...view.visuals.values()].filter((v) => !v.removed).length });
        peakWrecks = Math.max(peakWrecks, view.effects.wrecks?.count ?? 0); peakCalls = Math.max(peakCalls, view.drawCalls);
      }
      const mean = (xs) => +(xs.reduce((a, c) => a + c, 0) / Math.max(1, xs.length)).toFixed(2);
      const wounded = [...view.visuals.values()].filter((v) => v.damage && !v.removed);
      return { t: +sim.time.toFixed(1), alive: sim.ships.filter((s) => s.alive).length, updateMs: mean(update), renderMs: mean(render), worstUpdateMs: +Math.max(...update).toFixed(1), worstRenderMs: +Math.max(...render).toFixed(1),
        peakWrecks, peakCalls, slow, deaths: { ...view.deaths }, wrecks: { ...view.effects.wrecks?.stats }, woundedHulls: wounded.length,
        wounds: wounded.reduce((n, v) => n + (v.damage.uniforms?.uWounds.value.filter((w) => w.w > 0).length ?? 0), 0), programs: view.renderer.info.programs.length,
        // The picture is read from the canvas in the task that drew it: the compositor is not waited for.
        picture: view.effects.wrecks?.count > 0 ? (view.render(), view.renderer.domElement.toDataURL('image/jpeg', 0.9)) : null };
    });
    const { picture, ...numbers } = row;
    console.log(label, JSON.stringify(numbers));
    if (picture && shots < 8) writeFileSync(`${outDir}/${label}-${String(++shots).padStart(2, '0')}.jpg`, Buffer.from(picture.split(',')[1], 'base64'));
  }
};
await live('live', Number(process.env.LIVE_SECONDS ?? 120));

console.log('errors:', errors.length ? errors.join(' | ') : 'none');
await browser.close();
