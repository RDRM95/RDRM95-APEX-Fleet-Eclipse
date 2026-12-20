// Smoke checks for the actual renderer and original battle controls. Start Vite first.
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
const folder = 'e2e-screenshots/remaster';
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_EXECUTABLE_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-compositing'],
});
const errors = [];
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
page.setDefaultTimeout(150000);
page.on('pageerror', (err) => {
  errors.push(err.message);
  console.error(err.message.slice(0, 300));
});
page.on('console', (m) => {
  if (m.type() === 'error') {
    errors.push(m.text());
    console.error(m.text().slice(0, 420));
  }
});
const shot = async (name) => {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  await page.screenshot({
    path: folder + '/' + name + '.jpg',
    quality: 93,
    animations: 'disabled',
    timeout: 90000,
  });
  console.log(name);
};
const click = (sel) => page.locator(sel).first().click();
const menu = (id) => click('[data-menu="' + id + '"]');
const back = () => click('.screen-footer button');
const ready = () => page.waitForSelector('.shipyard[data-state="ready"]');
try {
  const url = process.argv.find((arg) => arg.startsWith('http')) || 'http://127.0.0.1:4173/';
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForSelector('.ops-shell');
  if (!process.argv.includes('--battle-only')) {
    await shot('operations');
    for (const [idx, scene] of [
      [1, 'palaven'],
      [2, 'thessia'],
    ]) {
      await click('[data-world="' + idx + '"]');
      await page.waitForLoadState('networkidle');
      await shot(scene);
    }
    await menu('all-operations');
    assert.equal(await page.locator('.ops-all .scroll button').count(), 62);
    await page.fill('.ops-all input', 'Battle of Earth');
    await click('.ops-all .scroll button');
    await menu('quick-battle');
    await shot('briefing');
    await page.fill('.scenario-browser input', 'Palaven');
    await click('.scenario-list button:visible');
    assert.match(await page.innerText('.mission-copy h2'), /Palaven/i);
    await back();
    await menu('new-galactic-campaign');
    await page.fill('input[type="number"]', '77');
    await shot('campaign-setup');
    await click('[data-action="start-campaign"]');
    await page.waitForSelector('.galaxy-map');
    await shot('campaign');
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await menu('custom-battle');
    await shot('builder');
    await click('[data-action="add-fleet-A"]');
    await page.waitForSelector('[data-fleet-card="A2"]');
    await back();
    await menu('fleet-database');
    await ready();
    assert.equal(await page.locator('[data-class]').count(), 96);
    await click('[data-class="alliance_dreadnought"]');
    await ready();
    assert.equal(await page.locator('.codex-nav .hull-portrait').count(), 96);
    await shot('shipyard');
    await page.selectOption('[data-yard-model]', 'base');
    await shot('original');
    await page.selectOption('[data-yard-model]', 'refit');
    assert.equal(await page.locator('.shipyard').getAttribute('data-model'), 'refit');
    await page.fill('[data-yard-search]', 'Omaha');
    await ready();
    assert.match(await page.innerText('.yard-heading'), /Omaha/i);
    await click('[data-yard-view="side"]');
    await page.selectOption('[data-yard-light]', 'solar');
    await shot('omaha');
    await click('[data-yard-clear]');
    await page.selectOption('[data-yard-faction]', 'reaper');
    await click('[data-class="reaper_capital"]');
    await ready();
    await click('[data-yard-action="expand"]');
    await shot('reaper');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.yard-dialog', { state: 'hidden' });
    await back();
    for (const [width, height] of [
      [950, 550],
      [1280, 720],
      [3840, 2160],
    ]) {
      await page.setViewportSize({ width, height });
      await shot('menu-' + width);
      assert.equal(await page.locator('.ops-shell').evaluate((e) => e.scrollWidth > e.clientWidth + 1), false);
    }
  }
  if (!process.argv.includes('--menu-only')) {
    await page.setViewportSize({ width: 1280, height: 720 });
    if (process.argv.includes('--worker')) {
      await page.evaluate(() => {
        const app = window.reaperwar;
        app.prefs.simulationThread = 'worker';
        app.prefs.graphics.quality = 'medium';
        app.prefs.graphics.bloom = false;
      });
    }
    await click('[data-world="0"]');
    await menu('quick-battle');
    await page.fill('input[type="number"]', '42');
    await click('[data-action="launch"]');
    await page.waitForSelector('[data-action="pause"]');
    console.log('Battle hulls', await page.evaluate(() => window.reaperwar.battle.sim.ships.length));
    if (process.argv.includes('--worker')) {
      await page.waitForFunction(() => window.reaperwar.battle.sim.tick > 3);
      assert.equal(await page.evaluate(() => !!window.reaperwar.battle.worker), true);
    }
    await page.evaluate(() => document.querySelector('[data-action="pause"]').click());
    await shot('tactical');
    await page.evaluate(() => {
      const b = window.reaperwar.battle;
      const s = b.sim.ships.find(
        (s) => s.alive && s.side === b.config.perspectiveSide && s.role === 'dreadnought',
      );
      b.view.followId = s.id;
      b.setCamera('cockpit');
    });
    await page.waitForFunction(() => window.reaperwar.battle.view.interiorActive);
    await shot('bridge');
    await page.evaluate(() => {
      const b = window.reaperwar.battle;
      b.toggleHud();
      b.toggleHud();
    });
    await shot('bridge-clean');
    await page.evaluate(() => window.reaperwar.battle.toggleHud());
    await page.evaluate(() => {
      const b = window.reaperwar.battle;
      b.toggleHud();
      b.toggleHud();
      b.setCamera('follow');
    });
    await shot('orbit');
    const refit = await page.evaluate(() => {
      const v = window.reaperwar.battle.view;
      const group = v.visuals.get(v.followId)?.refit;
      return group?.visible ? group.children.length : 0;
    });
    assert.ok(refit>0 && refit<=2,'Expected close-camera detailing on the followed ship');
    console.log('Follow camera detail meshes',refit);
  }
  assert.equal(errors.length, 0, errors.map((e) => e.slice(0, 500)).join('\n'));
  console.log('Passed with no runtime or WebGL shader errors.');
} catch (e) {
  await page.screenshot({ path: folder + '/failure.jpg', timeout: 12000 }).catch(() => {});
  throw e;
} finally {
  await browser.close();
}
