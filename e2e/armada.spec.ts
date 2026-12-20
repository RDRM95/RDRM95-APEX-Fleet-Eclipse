import { test, expect } from '@playwright/test';
import type { App } from '../src/ui/app';

declare global { interface Window { reaperwar: App } }

test('command 2,048 ships against 2,048 in a live worker battle', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text().slice(0, 300)); });
  await page.setViewportSize({ width: 1440, height: 810 });
  await page.goto('/?profile=local-gpu');
  const builder = page.locator('[data-menu=custom-battle]');
  await expect(builder).toBeVisible({ timeout: 45_000 });
  await page.evaluate(() => {
    const prefs = window.reaperwar.prefs;
    prefs.graphics.quality = 'medium';
    prefs.graphics.bloom = false;
    prefs.simulationThread = 'worker';
    prefs.overlayDetail = 'auto';
    prefs.showOverlay = true;
  });
  await builder.click();
  await expect(page.locator('[data-action=fleet-preset-rules]')).toHaveValue('strict_lore');
  await page.locator('[data-action=fleet-size-2048]').click();
  await expect(page.locator('[data-action=custom-timeline]')).toHaveValue('strict_lore');
  await expect(page.locator('[data-action=deployment-count]')).toContainText('4,096 vessels · 5 ship classes');
  await page.screenshot({ path: 'e2e-screenshots/armada/builder.jpg', quality: 93 });
  await page.locator('[data-action=launch-custom]').click();
  // Pause as soon as a second tick is visible. Waiting for a software
  // rendering frame before pausing can leave a live battle running for
  // seconds and correctly remove casualties from the last fleet page.
  await page.waitForFunction(() => {
    const b = window.reaperwar.battle;
    if (!b || b.sim.tick < 2) return false;
    if (!b.paused) b.togglePause();
    return true;
  }, null, { polling: 10, timeout: 150_000 });
  const start = await page.evaluate(() => {
    const b = window.reaperwar.battle!;
    if (!b.paused) throw Error('The deployment pause was lost');
    b.hud.refresh();
    // Freeze after a real worker snapshot. Avoid spending software WebGL
    // frames during UI assertions, then explicitly render the selection.
    cancelAnimationFrame((b as unknown as { raf: number }).raf);
    return {
      rules: b.sim.config.rules.id, counts: ['A', 'B'].map(side => b.sim.ships.filter(x => x.side === side).length),
      unique: new Set(b.sim.ships.map(x => x.id)).size,
      worker: (b as unknown as {worker: Worker}).worker instanceof Worker,
    };
  });
  expect(start).toEqual({ rules: 'strict_lore', counts: [2048, 2048], unique: 4096, worker: true });
  const left = page.locator('.hud-left');
  await expect(left.locator('[data-fleet-select]')).toHaveCount(2);
  await left.locator('[data-action=expand-fleet]').first().click();
  const rows = left.locator('.ship-row');
  await expect(rows).toHaveCount(100);
  const firstId = await rows.first().getAttribute('data-ship');
  await left.locator('[data-action=fleet-page-next]').click();
  expect(await rows.first().getAttribute('data-ship')).not.toBe(firstId);
  const range = left.locator('[data-action=fleet-page]');
  await range.selectOption({ index: 20 });
  await expect(rows).toHaveCount(48);
  await expect(left.locator('[data-action=fleet-page-next]')).toBeDisabled();
  const last = await rows.last().getAttribute('data-ship');
  await rows.last().click();
  expect(await page.evaluate(() => [...window.reaperwar.battle!.view.selectedIds])).toEqual([last]);
  await left.locator('[data-fleet-select]').first().click();
  const rendered = await page.evaluate(() => {
    const b = window.reaperwar.battle!, view = b.view;
    b.hud.refresh();
    view.update(0.5, 1);
    view.render();
    b.overlay.draw(view, innerWidth, innerHeight, view.rig.mode);
    return { selected: view.selectedIds.size, lod: { ...view.lodCounts }, compact: view.fleetRangeCount,
      calls: view.drawCalls, error: view.renderer.getContext().getError(), overlays: b.overlay.drawStats.mode };
  });
  console.log('Worker fleet', JSON.stringify({ ...start, ...rendered }));
  expect(rendered.selected).toBe(2048);
  expect(rendered.lod.full).toBeLessThan(100);
  expect(rendered.compact).toBeGreaterThan(0);
  expect(rendered.calls).toBeGreaterThan(0);
  expect(rendered.overlays).toBe('fleets');
  expect(rendered.error).toBe(0);
  await page.screenshot({ path: 'e2e-screenshots/armada/command.jpg', quality: 93 });
  const flagship = left.locator('[data-action=watch-flagship]').last();
  const camera = () => page.evaluate(() => {
    const rig = window.reaperwar.battle!.view.rig;
    return [rig.mode, rig.yaw, rig.pitch, rig.distance, ...rig.focus.toArray()];
  });
  const map = await camera();
  await flagship.click();
  const inspection = await page.evaluate(() => {
    const b = window.reaperwar.battle!, view = b.view;
    view.update(1, 1);
    view.update(.6, 1);
    view.render();
    b.overlay.draw(view, innerWidth, innerHeight, view.rig.mode);
    const leader = b.sim.getShip(view.followId!)!;
    return { class: leader.classId, mode: view.rig.mode, selected: view.selectedIds.size,
      detailed: view.visuals.get(leader.id)?.refit?.visible, error: view.renderer.getContext().getError() };
  });
  expect(inspection).toEqual({ class: 'reaper_capital', mode: 'follow', selected: 2048, detailed: true, error: 0 });
  await page.screenshot({ path: 'e2e-screenshots/armada/flagship.jpg', quality: 93 });
  await flagship.click();
  expect(await camera()).toEqual(map);
  expect(errors).toEqual([]);
});
