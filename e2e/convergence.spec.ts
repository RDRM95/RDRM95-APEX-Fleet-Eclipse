import { test, expect } from '@playwright/test';
import { SPEEDS } from '../src/ui/battleControls';
import type { App } from '../src/ui/app';

declare global { interface Window { reaperwar: App } }

test('inspect the coalition, meet the relay watch in the worker and return to command', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 250)); });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?profile=local-gpu');
  const enter = page.locator('[data-menu=convergence]');
  await expect(enter).toBeVisible({ timeout: 45_000 });
  await enter.click();
  await expect(page.locator('.shipyard[data-state=ready]')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('[data-passage]')).toHaveCount(15);
  await expect(page.locator('button[data-ship=empire_meridian]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-passage=home]').click();
  await page.locator('button[data-ship=se_picket]').click();
  await expect(page.locator('button[data-ship=se_picket]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-option=operation_size]').selectOption('galaxy');
  await expect(page.locator('button[data-ship=se_picket]')).toContainText('168×');
  await page.locator('[data-option=operation_size]').selectOption('vanguard');
  await page.locator('[data-option=operation_threat]').selectOption('last_stand');
  await expect(page.locator('.cv-strength b').last()).toHaveText('96');
  await page.locator('[data-option=operation_threat]').selectOption('standard');
  await expect(page.locator('.cv-strength b').last()).toHaveText('67');
  await page.evaluate(() => {
    const prefs = window.reaperwar.prefs;
    prefs.simulationThread = 'worker';
    prefs.graphics.quality = 'low';
    prefs.graphics.bloom = false;
    prefs.subtitles = true;
  });
  // Keep software WebGL runners fast while exercising the real worker, controls and clock.
  await page.setViewportSize({ width: 1024, height: 608 });
  await page.locator('[data-action=launch-convergence]').click({ timeout: 60_000 });
  await page.evaluate(index => window.reaperwar.battle!.setSpeed(index), SPEEDS.indexOf(8));
  await page.waitForFunction(() => {
    const b = window.reaperwar.battle;
    if (!b || b.sim.time < 6.1) return false;
    if (!b.paused) b.togglePause();
    return true;
  }, null, { polling: 20, timeout: 140_000 });
  const state = await page.evaluate(() => {
    const b = window.reaperwar.battle!;
    return [b.sim.config.scenarioId, b.sim.config.rules.id, b.view.rig.mode, b.hudLevel,
      b.sim.fleets.has('convergence-stg'), (b as unknown as { worker: Worker }).worker instanceof Worker,
      b.view.renderer.getContext().getError()];
  });
  expect(state).toEqual(['convergence', 'multiverse_crossover', 'cinematic', 'minimal', true, true, 0]);
  await expect(page.locator('.cv-signal[data-fleet=convergence-stg]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.cv-signal')).toContainText('Multiple replies');
  await page.locator('[data-action=watch-battle]').click();
  await expect(page.locator('.hud-left')).toBeVisible();
  expect(await page.evaluate(() => window.reaperwar.battle!.view.rig.mode)).toBe('tactical');
  expect(errors).toEqual([]);
});
