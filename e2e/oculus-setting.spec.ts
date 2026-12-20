import { expect, test, type Page } from '@playwright/test';

/**
 * Owner, 11 Dec 2026: "not enough oculus".
 *
 * In the real game: a battle started from the game gives the Reapers eight Oculus from each ship that carries
 * them; Settings changes that; a Reaper fleet in a custom battle can be given a number of its own.
 */
declare global { interface Window { reaperwar: any } } // eslint-disable-line @typescript-eslint/no-explicit-any

const reaperFleets = (page: Page) => page.evaluate(() => (window.reaperwar.battle.config.fleets as { faction: string; oculus?: number }[])
  .filter(f => f.faction === 'reaper').map(f => f.oculus ?? null));

test('the Reapers fly Oculus in a battle started from the game, as many as Settings and the fleet say', async ({ page }) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');

  // 1. A custom battle as it stands: the Reaper fleet takes the setting, which is wings unless changed.
  await page.click('[data-menu="custom-battle"]');
  await expect(page.locator('[data-oculus="sideB"]')).toHaveValue('setting');
  await page.click('[data-action="launch-custom"]');
  await expect(page.locator('[data-action="pause"]')).toBeVisible();
  expect(await reaperFleets(page)).toEqual([8]);
  // They are launched: four capital ships, eight each.
  const launched = await page.evaluate(() => {
    const b = window.reaperwar.battle;
    b.paused = true;
    for (let n = 0; n < 1800 && !b.sim.finished; n++) b.sim.step();
    return b.sim.ships.filter((s: any) => s.classId === 'reaper_oculus').length as number; // eslint-disable-line @typescript-eslint/no-explicit-any
  });
  expect(launched).toBe(32);

  // 2. Settings: by the rules. The next battle gives the Reapers no number, as every battle did before.
  await page.evaluate(() => window.reaperwar.show('settings'));
  await page.selectOption('[data-action="reaper-oculus"]', 'rules');
  await page.evaluate(() => window.reaperwar.show('custom'));
  await page.click('[data-action="launch-custom"]');
  await expect(page.locator('[data-action="pause"]')).toBeVisible();
  expect(await reaperFleets(page)).toEqual([null]);

  // 3. The fleet's own number wins over the setting.
  await page.evaluate(() => window.reaperwar.show('custom'));
  await page.selectOption('[data-oculus="sideB"]', '16');
  await page.click('[data-action="launch-custom"]');
  await expect(page.locator('[data-action="pause"]')).toBeVisible();
  expect(await reaperFleets(page)).toEqual([16]);
  expect(errors).toEqual([]);
});
