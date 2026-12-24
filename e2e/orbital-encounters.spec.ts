import { expect, test } from '@playwright/test';
import type { App } from '../src/ui/app';

for (const [id, name, opponent] of [
  ['collector_base', 'Collector Base', 'collector_cruiser'],
  ['dark_space', 'Dark Space', 'reaper_capital'],
]) {
  test('flight planning and deployment at ' + name, async ({ page }) => {
    test.slow();
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => { if (msg.type()==='error') errors.push(msg.text()); });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    await page.waitForSelector('[data-menu="quick-battle"]');
    await page.evaluate(() => {
      const app = (window as unknown as { reaperwar: App }).reaperwar;
      app.prefs.graphics.quality = 'medium';
      app.prefs.simulationThread = 'worker';
    });
    await page.click('[data-menu="orbital-atlas"]');
    await expect(page.locator('dialog [data-location]')).toHaveCount(19);
    await page.click('[data-location="' + id + '"]');
    await page.waitForSelector('canvas[data-ready="' + id + '"]');
    await expect(page.locator('.orbital-atlas h2')).toHaveText(name);
    await page.click('.atlas-use');
    await expect(page.locator('[data-action="battlefield"]')).toHaveValue(id);
    await page.click('[data-action="location-roster"]');
    await page.click('[data-action="launch-custom"]');
    await page.waitForSelector('.hud-timeline');
    await expect(page.locator('.hud-timeline strong')).toHaveText(name);
    await expect.poll(() => page.evaluate(() =>
      (window as unknown as { reaperwar: App }).reaperwar.battle!.sim.tick),
      { timeout: 90000 }).toBeGreaterThan(1);
    const result = await page.evaluate(() => {
      const b = (window as unknown as { reaperwar: App }).reaperwar.battle!;
      b.paused = true;
      return { location: b.sim.config.worldState?.orbitalLocation,
        classes: b.sim.ships.map(s => s.classId), setting: b.view.env?.name };
    });
    expect(result.location).toBe(id);
    expect(result.classes).toContain(opponent);
    expect(result.setting).toBe(name);
    if (process.env.ATLAS_SHOTS) await page.screenshot({ path: 'e2e-screenshots/battle-' + id + '.jpg', quality: 93 });
    expect(errors).toEqual([]);
  });
}
