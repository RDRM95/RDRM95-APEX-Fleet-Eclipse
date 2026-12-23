import { expect, test } from '@playwright/test';
import type { App } from '../src/ui/app';

test('War record, orders above the plane, Sol map and arrival at another front', async ({ page }) => {
  test.setTimeout(210_000);
  await page.setViewportSize({ width:1366, height:768 });
  const errors:string[]=[];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console',m=>{if (/Shader Error|GL_INVALID|INVALID_OPERATION/.test(m.text())) errors.push(m.text().slice(0,500));});
  await page.goto('/');
  const menu=page.locator('[data-menu="apex-war"]');
  await menu.waitFor();
  await page.evaluate(()=>{
    const a=(window as unknown as {reaperwar:App}).reaperwar;
    a.prefs.graphics.quality='low';
    a.prefs.graphics.bloom=false;
    a.prefs.apexScale=1;
  });
  await menu.click();
  await page.locator('[data-operation="second-earth"]').click();
  await expect(page.locator('.aw-order')).toContainText('12,351');
  await page.locator('[data-operation="sol_system"]').click();
  await page.locator('[data-action="launch-war"]').click();
  await page.locator('[data-action="system-map"]').waitFor();
  await page.evaluate(()=>{ (window as unknown as {reaperwar:App}).reaperwar.battle!.paused=true; });
  await page.keyboard.press('u');
  const tag=await page.waitForFunction(()=>{
    const b=(window as unknown as {reaperwar:App}).reaperwar.battle!;
    return b.sensors.tags.find(t=>b.playerFleetIds.includes(t.id) && t.id.startsWith('second@'));
  }).then(h=>h.jsonValue());
  await page.mouse.click(tag.x+5,tag.y);
  await page.mouse.move(700,420);
  await page.mouse.down({button:'right'});
  await page.mouse.move(700,390);
  await page.mouse.up({button:'right'});
  const order=await page.evaluate(id=>(window as unknown as {reaperwar:App}).reaperwar.battle!.sim.fleets.get(id)?.orders,tag.id);
  expect(order?.order).toBe('defend_position');
  expect(order?.position?.y).toBeGreaterThan(0);
  await page.keyboard.press('Shift+u');
  await page.locator('[data-system="map"]').waitFor();
  await page.locator('[data-action="system-view-mars"]').click();
  const state=await page.evaluate(()=>{
    const b=(window as unknown as {reaperwar:App}).reaperwar.battle!;
    return [b.system?.site,b.paused];
  });
  expect(state).toEqual(['mars',true]);
  expect(errors).toEqual([]);
});
