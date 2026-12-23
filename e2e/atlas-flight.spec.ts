import { expect, test } from '@playwright/test';
import type { App } from '../src/ui/app';

test('resize four fleets, launch the Normandy flight, and send formation changes to the worker', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && /WebGL|Shader Error|GL_INVALID/.test(message.text())) errors.push(message.text().slice(0,400));
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  const action = (key: string) => page.locator(`[data-action="${key}"]`);
  await page.locator('[data-menu="custom-battle"]').click();
  await action('preset-four-fleets').click();
  await expect(action('deployment-count')).toContainText('12,351 vessels');
  const size = page.locator('[data-size-target="sideA"]');
  await size.fill('2,048');
  await size.press('Enter');
  await expect(action('deployment-count')).toContainText('8,705 vessels');
  await page.locator('[data-size-undo="sideA"]').click();
  await expect(action('deployment-count')).toContainText('12,351 vessels');
  await page.locator('[data-option="seed"]').fill('52');
  await action('preset-normandy').click();
  await expect(action('deployment-count')).toContainText('11 vessels');
  const armour = page.getByRole('checkbox', { name: 'Normandy plot armour' });
  await expect(armour).toBeChecked();
  await armour.uncheck();
  await action('preset-normandy').click();
  await expect(armour).not.toBeChecked();
  await size.fill('19');
  await page.locator('[data-size-apply="sideA"]').click();
  // All classes can be duplicated. Only the first SR-2 gets Shepard.
  for (const id of ['alliance_normandy_sr1', 'normandy_sr2', 'normandy_sr3', 'utah_sr4']) {
    await expect(page.locator(`[data-count="sideA:${id}"]`)).toHaveValue(id === 'utah_sr4' ? '4' : '5');
  }
  await page.locator('[data-size-undo="sideA"]').click();
  await page.locator('[data-formation="sideA"]').selectOption('echelon');
  await page.locator('[data-spacing="sideA-wide"]').click();
  await page.locator('[data-view="sideA"]').click();
  await expect(page.locator('[data-view="sideA"]')).toContainText('Aft view');
  await page.evaluate(() => {
    const app = (window as unknown as { reaperwar: App }).reaperwar;
    app.prefs.graphics.quality = 'low';
    app.prefs.graphics.bloom = false;
    app.prefs.simulationThread = 'worker';
  });
  await action('launch-custom').click();
  await action('formation').waitFor();
  await expect(action('formation')).toHaveValue('echelon');
  await expect(action('formation-spacing')).toHaveValue('wide');
  const members = await page.evaluate(() => {
    const b = (window as unknown as { reaperwar: App }).reaperwar.battle!;
    return [b.config.seed, b.config.environment, b.sim.ships.length, b.sim.config.normandyPlotArmour,
      ...b.sim.ships.filter(s => s.side === 'A').map(s => s.classId).sort()];
  });
  expect(members).toEqual([52,'relay',11,false,'alliance_normandy_sr1','normandy_sr2','normandy_sr3','utah_sr4']);
  await action('formation').selectOption('pincer');
  const orders = () => page.evaluate(() => {
    const b = (window as unknown as { reaperwar: App }).reaperwar.battle!;
    const issued = b.sim.fleets.get('custom-a')!.orders;
    return [issued.formation, issued.spacing, b.sim.tick > 1, b.view.renderer.getContext().getError()];
  });
  await expect.poll(orders, { timeout: 90000 }).toEqual(['pincer','wide',true,0]);
  await action('formation-spacing').selectOption('close');
  await expect.poll(orders, { timeout: 90000 }).toEqual(['pincer','close',true,0]);
  expect(errors).toEqual([]);
});
