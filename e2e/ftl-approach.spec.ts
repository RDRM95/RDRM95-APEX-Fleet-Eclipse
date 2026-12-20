import { expect, test, type Page } from '@playwright/test';
import type { App } from '../src/ui/app';

test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ timeout: 180_000 });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-menu="custom-battle"]').waitFor();
  await page.evaluate(() => {
    // Keep real WebGL rendering lightweight for software-only test runners.
    const app = (window as unknown as { reaperwar: App }).reaperwar;
    app.prefs.graphics.quality = 'low';
    app.prefs.graphics.bloom = false;
  });
});

test('the builder unlocks FTL at 300 km, remembers the mode and honours Off', async ({ page }) => {
  const builder = page.locator('[data-menu="custom-battle"]');
  const slider = page.locator('[data-action="starting-distance"]');
  const mode = page.locator('[data-action="ftl-approach"]');
  await builder.click();
  await page.getByRole('button', { name: /Destroyer hunt/i }).click();
  await expect(mode).toBeHidden();
  await page.locator('[data-action="ftl-range"]').click();
  await expect(slider).toHaveValue('300');
  await expect(mode).toHaveValue('auto');
  const range = page.getByRole('combobox', { name: 'Engagement range' });
  await range.selectOption('deep');
  await expect(slider).toHaveValue('300');
  await mode.selectOption('manual');
  await slider.press('ArrowLeft');
  await expect(slider).toHaveValue('298');
  await expect(mode).toBeHidden();
  await slider.press('End');
  await expect(slider).toHaveValue('600');
  await expect(mode).toHaveValue('manual');
  await page.locator('[data-action="save-custom"]').click();
  await page.getByRole('button', { name: /Main menu/i }).click();
  await builder.click();
  await expect(mode).toHaveValue('manual');
  await expect(slider).toHaveValue('600');
  await expect(range).toHaveValue('deep');
  await mode.selectOption('off');
  await page.locator('[data-action="launch-custom"]').click();
  await expect(page.locator('[data-action="pause"]')).toBeVisible();
  await expect(page.locator('.ftl-panel')).toHaveCount(0);
  const config = await page.evaluate(() => (window as unknown as { reaperwar: App }).reaperwar.battle!.config);
  expect(config).toMatchObject({ ftlApproach: 'off', engagementRange: 'deep' });
});

// Drive the paused simulation by battle time. Slow software WebGL frames must
// not consume the player's abort window or make the countdown test flaky.
async function step(page: Page, seconds: number) {
  await page.evaluate(duration => {
    const b = (window as unknown as { reaperwar: App }).reaperwar.battle!;
    const end = b.sim.time + duration;
    while (!b.sim.finished && b.sim.time + 1e-6 < end) b.sim.step();
    b.hud.refresh();
  }, seconds);
}

test('Advance releases the mobile fleet past a fixed lead fleet, then FTL can be aborted and rearmed', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluate(() => {
    const app = (window as unknown as { reaperwar: App }).reaperwar;
    app.startBattle({
      id: 'approach-ui', name: 'Long range approach', scenarioId: 'custom', seed: 31,
      rules: app.getTimeline('prime_apex'), environment: 'deep_space', maxDuration: 180,
      perspectiveSide: 'A', objective: 'Advance beyond the screen', ftlApproach: 'manual',
      fleets: [
        { id: 'guard', name: 'Defence line', faction: 'alliance', side: 'A', playerControlled: true,
          ships: [{ classId: 'alliance_defence_platform', count: 1 }], formation: 'line_abreast', position: { x: 0, y: 0, z: -260 }, heading: { x: 0, y: 0, z: 1 } },
        { id: 'wing', name: 'Forward wing', faction: 'alliance', side: 'A', playerControlled: true,
          ships: [{ classId: 'alliance_cruiser', count: 2 }], formation: 'line_abreast', position: { x: 5, y: 0, z: -264 }, heading: { x: 0, y: 0, z: 1 } },
        { id: 'opponent', name: 'Opposition', faction: 'reaper', side: 'B', oculus: 0,
          ships: [{ classId: 'reaper_destroyer', count: 1 }], formation: 'line_abreast', position: { x: 0, y: 0, z: 260 }, heading: { x: 0, y: 0, z: -1 } },
      ],
    });
    app.battle!.togglePause();
  });
  const panel = page.locator('.ftl-panel');
  const command = page.locator('[data-action="ftl-command"]');
  const timer = panel.getByRole('timer');
  await step(page, .1);
  await expect(panel).toContainText('2 locked');
  await expect(command).toBeHidden();
  await page.locator('[data-order="advance"]').click();
  // Hold the opposing fleet so its automatic jump cannot close the gap
  // during the abort drill. It began charging under the manual rules.
  expect(await page.evaluate(() => {
    const sim = (window as unknown as { reaperwar: App }).reaperwar.battle!.sim;
    const phase = sim.fleets.get('opponent')!.ftl?.phase;
    sim.issueOrders('opponent', { order: 'hold_formation' });
    return phase;
  })).toBe('charging');
  await step(page, .1);
  await expect(panel).toContainText('1 ready');
  await expect(panel).toContainText('1 locked');
  await command.click();
  await expect(command).toHaveText('Abort FTL');
  await expect(timer).toHaveText('6.0 s');
  await step(page, 2);
  await expect(timer).toHaveText('4.0 s');
  await expect(panel).toContainText('1 charging');
  await expect(command).toBeInViewport();
  await page.screenshot({ path: info.outputPath('ftl-abort.png') });
  await command.click();
  await step(page, 6);
  await expect(command).toHaveText('Engage FTL');
  await command.click();
  await step(page, 6);
  await expect(command).toBeHidden();
  await expect(panel).toContainText('1 used');
  await expect(panel).toContainText('1 locked');
  expect(await page.evaluate(() => {
    const sim = (window as unknown as { reaperwar: App }).reaperwar.battle!.sim;
    return sim.events.flatMap(e => e.type === 'ftl_arrival' ? [e.fleetId] : []);
  })).toEqual(['wing']);
  expect(errors).toEqual([]);
});
