import { expect, test } from '@playwright/test';
import type { App } from '../src/ui/app';

test('Bahak intercept catches the emerging wave and carries the report to the Khar’shan Line', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 960, height: 600 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', entry => {
    if (entry.type() === 'error' && /WebGL|Shader Error|GL_INVALID/.test(entry.text())) errors.push(entry.text());
  });
  await page.goto('/');
  const campaign = page.locator('[data-menu="apex-war"]');
  await campaign.waitFor();
  await page.evaluate(() => {
    const { graphics } = (window as unknown as { reaperwar: App }).reaperwar.prefs;
    graphics.quality = 'low';
    graphics.bloom = false;
  });
  await campaign.click();
  const bahak = page.locator('[data-operation="bahak"]');
  await bahak.click();
  await expect(page.locator('.aw-order')).toHaveText('Timed intercept');
  await expect(page.locator('.aw-manifest')).toContainText('Aratoht evacuated');
  await expect(page.locator('.aw-config')).toBeHidden();

  // Give the real UI and WebGL scene the same frame timestamps on slow
  // software renderers and fast GPUs. The simulation caps one frame at 0.5 s.
  const start = new Date('2026-01-01T12:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 60_000));
  const ticks = async (frames: number) => {
    for (let i = 0; i < frames; i++) await page.clock.fastForward(500);
  };
  const launch = page.locator('[data-action="launch-war"]');
  await launch.click();
  await ticks(1);
  const event = page.locator('.ar-event');
  const timer = event.locator('.ar-console strong');
  const burn = event.locator('[data-action="burn"]');
  await expect(event.locator('canvas')).toBeVisible();
  await expect(timer).toHaveText('−20.00 s');
  await expect(burn).toHaveText('Start countdown');
  await burn.click();
  await ticks(4);
  await event.getByRole('button', { name: 'Pause' }).click();
  await expect(burn).toBeDisabled();
  const paused = await timer.innerText();
  await ticks(2);
  await expect(timer).toHaveText(paused);
  await event.getByRole('button', { name: 'Resume' }).click();
  await ticks(28);
  await expect(burn).toHaveText('Commit burn');
  await expect(event.locator('.ar-console')).not.toHaveClass(/ready/);
  await ticks(3);
  await expect(timer).toHaveText('−2.50 s');
  await expect(event.locator('.ar-console.ready')).toContainText('+2.50 s');
  await expect(burn).toHaveText('Commit burn now');
  await burn.click();
  await expect(burn).toBeDisabled();
  await ticks(6);
  await expect(burn).toHaveText('Burn committed');
  await expect(event).toContainText('Vanguard emerging');
  await ticks(5);
  await expect(event).toContainText('Relay detonation');
  await ticks(6);
  await expect(event).toHaveAttribute('data-outcome', 'hit');
  await expect(event.getByRole('heading')).toHaveText('Six months won');
  await expect(event).toContainText('One quarter of the Reaper armada');
  await ticks(5);
  // The final image outlives the WebGL renderer. A retained but blank
  // drawing buffer would hide the debris and expose the menu backdrop.
  const still = event.locator('.ar-space canvas');
  await expect(still).toBeVisible();
  expect(await still.evaluate((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    return rgba.some((v, i) => i % 4 !== 3 && v > 64);
  })).toBe(true);
  await event.getByRole('button', { name: /Khar’shan Line/ }).click();
  await page.clock.resume();
  await expect(page.locator('[data-operation="kharshan"]')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('.aw-room h1')).toHaveText('The Khar’shan Line');
  await expect(launch).toContainText('Deploy fleets');
  await expect(page.locator('.aw-config')).toBeVisible();
  await bahak.click();
  await expect(page.locator('.aw-last')).toContainText('Intercepted');
  expect(errors).toEqual([]);
});
