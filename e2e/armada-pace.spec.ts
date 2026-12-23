import { expect, test } from '@playwright/test';
import type { App } from '../src/ui/app';

declare global { interface Window { reaperwar: App } }

// Deliberately uses real animation frames, the selected graphics and the packaged worker.
// Software WebGL on a CI runner can be very slow. Validate accounting, never an FPS floor.
for (const [scene, count] of [['armada', 4096], ['four-fleets', 12351]] as const)
test(`${scene} reports the actual displayed ticks and rendered frames over a minute`, async ({ page }) => {
  test.setTimeout(320_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`/?profile=local-gpu&benchmark=${scene}`, { timeout: 90_000 });
  await page.waitForFunction(() => window.reaperwar?.benchmarkReport?.simulation, null, { timeout: 210_000 });
  const result = await page.evaluate(() => {
    const app = window.reaperwar;
    return { report: app.benchmarkReport!, paused: app.battle?.paused, tick: app.battle?.sim.tick };
  });
  const { report, tick, paused } = result;
  console.log(JSON.stringify(report));
  expect(report.ships).toBe(count);
  const rules = scene === 'armada' ? 'Strict Lore' : 'Prime APEX';
  expect(report.deployment).toContain(rules);
  await expect(page.locator('[data-screen="benchmark-report"]')).toContainText(rules);
  expect(report.simulationThread).toBe('its own thread');
  expect(report.quality).toBe('ultra');
  expect(report.seconds).toBeGreaterThanOrEqual(60);
  expect(report.simulation!.ticks).toBeGreaterThan(0);
  expect(report.simulation!.ticks).toBe(tick);
  expect(report.simulation!.seconds).toBeCloseTo(tick! * .05, 6);
  expect(report.simulation!.pace).toBeCloseTo(tick! * .05 / report.seconds, 6);
  expect(report.fps.average).toBeCloseTo(report.frames / report.seconds, 1);
  expect(report.drawCalls.most).toBeGreaterThan(0);
  expect(paused).toBe(true);
  await expect(page.locator('[data-action=benchmark-again]')).toBeVisible();
  await page.screenshot({ path: `e2e-screenshots/${scene}/report.jpg`, quality: 95 });
  await expect(page.locator('.hud')).toHaveCount(0);
  await page.locator('[data-screen="benchmark-report"] summary').click();
  await expect(page.locator('[data-benchmark=text]')).toContainText('simulated seconds');
  await expect(page.locator('[data-benchmark=text]')).toContainText(scene === 'armada' ? '2,048 per side' : '9,245 vs 3,106');
  await page.locator('[data-action=benchmark-close]').click();
  await expect(page.locator(`[data-action=benchmark-${scene}]`)).toBeVisible();
  expect(errors).toEqual([]);
});
