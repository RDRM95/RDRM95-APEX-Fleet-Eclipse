import { expect, test } from '@playwright/test';
import type { App } from '../src/ui/app';

test.use({ viewport: { width: 1280, height: 720 } });
test('quick camera controls preserve command selection and the guide isolates input', async ({ page }, info) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await page.locator('[data-menu="custom-battle"]').waitFor({ timeout: 60_000 });
  const [leader, escort, fighter, enemy] = await page.evaluate(() => {
    const app = (window as unknown as { reaperwar: App }).reaperwar;
    app.prefs.graphics.quality = 'low';
    app.prefs.graphics.bloom = false;
    app.prefs.simulationThread = 'main';
    app.startBattle({
      id: 'control-test', name: 'Relay defence', scenarioId: 'custom', seed: 33,
      rules: app.getTimeline('prime_apex'), environment: 'deep_space', maxDuration: 180,
      perspectiveSide: 'A', objective: 'Track the opposing ships.',
      fleets: [
        { id: 'ours', name: 'Line', faction: 'alliance', side: 'A', playerControlled: true,
          formation: 'line_abreast', position: { x: 0, y: 0, z: -36 }, heading: { x: 0, y: 0, z: 1 },
          ships: [{ classId: 'alliance_dreadnought', count: 1 }, { classId: 'alliance_cruiser', count: 1 }, { classId: 'alliance_fighter', count: 1 }] },
        { id: 'enemy', name: 'Reapers', faction: 'reaper', side: 'B', oculus: 0,
          formation: 'line_abreast', position: { x: 0, y: 0, z: 36 }, heading: { x: 0, y: 0, z: -1 },
          ships: [{ classId: 'reaper_destroyer', count: 1 }] },
      ],
    });
    const battle = app.battle!;
    battle.togglePause();
    battle.select(battle.sim.ships[0].id);
    return battle.sim.ships.map(s => s.id);
  });
  const state = () => page.evaluate(() => {
    const b = (window as unknown as { reaperwar: App }).reaperwar.battle!;
    return { mode: b.cameraMode, selected: [...b.view.selectedIds], followed: b.view.followId, paused: b.paused };
  });
  const rate = () => page.evaluate(() => (window as unknown as { reaperwar: App }).reaperwar.battle!.speed);
  expect(await rate()).toBe(1);
  await expect(page.locator('[data-speed="0.75"]')).toBeInViewport();
  await page.keyboard.press('BracketLeft');
  expect(await rate()).toBe(.75);
  await page.keyboard.press('BracketRight');
  expect(await rate()).toBe(1);
  expect((await state()).paused).toBe(true);
  await expect(page.locator('[data-order="hold_formation"]')).toBeInViewport();
  await page.locator('[data-action="target-details"]').click();
  await expect(page.locator('[data-action="ship-firing-cadence"]')).toBeVisible();
  await page.locator('[data-action="target-details"]').click();
  await page.screenshot({ path: info.outputPath('selected-ship.png') });
  await page.keyboard.press('k');
  expect(await state()).toEqual({ paused: true, mode: 'follow', selected: [leader], followed: escort });
  await page.keyboard.press('Shift+j');
  expect((await state()).followed).toBe(enemy);
  await page.keyboard.press('n');
  const tracking = await state();
  expect(tracking).toEqual({ paused: true, mode: 'chase', selected: [leader], followed: fighter });
  const guide = page.getByRole('dialog', { name: 'Battle controls' });
  await page.keyboard.press('?');
  await expect(guide).toBeVisible();
  await page.screenshot({ path: info.outputPath('controls-guide.png') });
  const search = guide.getByRole('searchbox');
  await search.pressSequentially('fighter');
  await expect(guide.locator('.guide-command:visible')).toHaveCount(3);
  await search.fill('unknown');
  await expect(guide.getByRole('status')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  expect(await state()).toEqual(tracking);
  await page.keyboard.press('y');
  expect((await state()).mode).toBe('cinematic');
  await page.keyboard.press('y');
  expect((await state()).mode).toBe('tactical');
  await page.keyboard.press('p');
  await expect(page.locator('.hud-right')).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-action="toggle-panels"]').click();
  await expect(page.locator('.hud-right')).toBeVisible();
  await page.locator('button[data-rail="ships"]').click();
  await expect(page.locator('.hud-left')).toBeVisible();
  await expect(page.locator('.hud-right')).toBeHidden();
  await page.locator('[data-action="pause"]').click();
  await page.locator('[data-action="shortcuts"]').click();
  expect((await state()).paused).toBe(true);
  await expect(guide).toBeVisible();
  expect(await guide.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.locator('[data-action="close-shortcuts"]').click();
  expect((await state()).paused).toBe(false);
  expect(errors).toEqual([]);
});
