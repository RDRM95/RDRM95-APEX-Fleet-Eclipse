import { expect, test } from '@playwright/test';
import type { App } from '../src/ui/app';

test.use({ viewport: { width: 1280, height: 720 } });
test('formation control previews stations and gives live orders to one fleet without changing camera or pausing', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.locator('[data-menu="custom-battle"]').waitFor({ timeout: 60_000 });
  await page.evaluate(() => {
    const app = (window as unknown as { reaperwar: App }).reaperwar;
    app.prefs.simulationThread = 'main';
    app.prefs.graphics.quality = 'low';
    app.prefs.graphics.bloom = false;
    app.startBattle({
      id: 'formation-test',
      name: 'Relief at Earth',
      scenarioId: 'custom',
      seed: 8,
      rules: app.getTimeline('prime_apex'),
      environment: 'deep_space',
      maxDuration: 360,
      perspectiveSide: 'A',
      objective: 'Test fleet orders.',
      fleets: [
        {
          id: 'line',
          name: 'Fifth Fleet',
          faction: 'alliance',
          side: 'A',
          playerControlled: true,
          formation: 'line_abreast',
          position: { x: 0, y: 0, z: -90 },
          heading: { x: 0, y: 0, z: 1 },
          ships: [
            { classId: 'alliance_dreadnought', count: 2 },
            { classId: 'alliance_cruiser', count: 2 },
            { classId: 'alliance_frigate', count: 2 },
          ],
        },
        {
          id: 'wing',
          name: 'Hierarchy Wing',
          faction: 'turian',
          side: 'A',
          playerControlled: true,
          formation: 'defensive_screen',
          position: { x: 20, y: 0, z: -90 },
          heading: { x: 0, y: 0, z: 1 },
          ships: [
            { classId: 'turian_dreadnought', count: 2 },
            { classId: 'turian_frigate', count: 5 },
          ],
        },
        {
          id: 'opponent',
          name: 'Enemy line',
          faction: 'reaper',
          side: 'B',
          oculus: 0,
          formation: 'strike_wedge',
          position: { x: 0, y: 0, z: 90 },
          heading: { x: 0, y: 0, z: -1 },
          ships: [
            { classId: 'reaper_capital', count: 3 },
            { classId: 'reaper_destroyer', count: 5 },
          ],
        },
      ],
    });
  });
  const state = () =>
    page.evaluate(() => {
      const b = (window as unknown as { reaperwar: App }).reaperwar.battle!;
      return {
        paused: b.paused,
        camera: b.cameraMode,
        time: b.sim.time,
        line: b.sim.fleets.get('line')!.orders,
        wing: b.sim.fleets.get('wing')!.orders,
      };
    });
  const panel = page.locator('[data-hud=formation-board]');
  const button = (id: string) => panel.locator('[data-formation-order="' + id + '"]');
  const initial = await state();
  await page.keyboard.press('m');
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await page.locator('[data-action=formation-scope]').selectOption('wing');
  await button('pincer').evaluate(node => node.dispatchEvent(new PointerEvent('pointerenter', { pointerType:'mouse' })));
  await expect(panel.locator('.fc-stations')).toHaveText('Preview', { timeout: 30_000 });
  expect((await state()).wing.formation).toEqual(initial.wing.formation);

  await page.keyboard.press('7');
  await button('wide').dispatchEvent('click');
  await button('hold_formation').dispatchEvent('click');
  await panel.locator('[data-projection=plan]').dispatchEvent('click');
  await expect(button('pincer')).toHaveAttribute('aria-pressed', 'true');
  const ordered = await state();
  expect(ordered.line).toEqual(initial.line);
  expect(ordered.wing).toMatchObject({ formation: 'pincer', spacing: 'wide', order: 'hold_formation' });
  expect(ordered.camera).toEqual(initial.camera);
  expect(ordered.paused).toBe(false);
  expect(ordered.time).toBeGreaterThan(initial.time);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(page.locator('.hud-menu')).toBeHidden();
  await page.locator('[data-action=formations]').dispatchEvent('click');
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press('m');
  await expect(panel).toBeHidden();
  expect(errors).toEqual([]);
});
