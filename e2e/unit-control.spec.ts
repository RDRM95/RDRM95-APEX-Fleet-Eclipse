import { expect, test, type Page } from '@playwright/test';

/**
 * Owner's request, 7 Dec 2026: "make good player control any unit".
 *
 * In the real game: the player takes a ship's helm with C and steers it with the keys; X is all stop; C gives it
 * back. One ship selected and a right-click on open space sends that ship there by itself (not its fleet); X holds
 * a ship; V gives it back to its fleet. The overlay marks each order.
 */
declare global { interface Window { reaperwar: any } } // eslint-disable-line @typescript-eslint/no-explicit-any

const state = (page: Page) => page.evaluate(() => {
  const b = window.reaperwar.battle, helm = b.helm, ship = helm ? b.sim.getShip(helm.shipId) : undefined;
  const box = document.querySelector<HTMLElement>('.helm-readout');
  return { helm: helm ? { shipId: helm.shipId as string, throttle: helm.throttle as number } : undefined, mode: b.view.rig.mode as string, follow: b.view.followId as string,
    heading: ship ? [ship.heading.x, ship.heading.y, ship.heading.z] as number[] : undefined, speed: ship ? Math.hypot(ship.vel.x, ship.vel.y, ship.vel.z) / ship.maxSpeed : 0,
    readout: box && getComputedStyle(box).display !== 'none' ? box.textContent ?? '' : '', orders: [...b.shipOrders.values()].map((o: any) => `${o.shipId}:${o.kind}`) as string[], // eslint-disable-line @typescript-eslint/no-explicit-any
    marks: b.overlay.orders.length as number, fleetOrder: b.sim.fleets.get(b.playerFleetIds[0]).orders.order as string };
});

test('the player takes a ship’s helm and steers it, and orders one ship about by itself', async ({ page }) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await page.click('[data-menu="quick-battle"]');
  await page.click('[data-action="launch"]');
  await expect(page.locator('[data-action="pause"]')).toBeVisible();

  // 1. Select one of our cruisers and take its helm: the camera goes with the ship and the readout shows.
  const id = await page.evaluate(() => {
    const b = window.reaperwar.battle, s = b.sim.ships.find((x: any) => x.alive && x.role === 'cruiser' && x.side === b.config.perspectiveSide); // eslint-disable-line @typescript-eslint/no-explicit-any
    b.select(s.id);
    return s.id as string;
  });
  await page.keyboard.press('c');
  const taken = await state(page);
  expect(taken.helm?.shipId).toBe(id);
  expect(taken.follow).toBe(id);
  expect(['follow', 'chase', 'cockpit']).toContain(taken.mode);
  expect(taken.orders).toEqual([`${id}:helm`]);
  await expect.poll(async () => (await state(page)).readout, { timeout: 15_000 }).toContain('HELM');
  const before = taken.heading!;

  // 2. Full ahead and hard to starboard: the throttle runs up, the ship turns and makes way.
  await page.keyboard.down('w');
  await page.keyboard.down('d');
  await expect.poll(async () => (await state(page)).helm!.throttle, { timeout: 30_000 }).toBe(1);
  await expect.poll(async () => { const h = (await state(page)).heading!; return h[0] * before[0] + h[1] * before[1] + h[2] * before[2]; }, { timeout: 90_000 }).toBeLessThan(0.8);
  await page.keyboard.up('d');
  await page.keyboard.up('w');
  // To starboard of where it was heading: the cross of old and new heading points down.
  const after = (await state(page)).heading!;
  expect(before[2] * after[0] - before[0] * after[2]).toBeGreaterThan(0);
  expect((await state(page)).speed).toBeGreaterThan(0.3);
  expect((await state(page)).readout).toContain('THROTTLE 100%');

  // 3. X: all stop. C: the helm is given back, the ship to its fleet, the readout gone.
  await page.keyboard.press('x');
  await expect.poll(async () => (await state(page)).readout, { timeout: 15_000 }).toContain('THROTTLE 0%');
  await page.keyboard.press('c');
  const given = await state(page);
  expect(given.helm).toBeUndefined();
  expect(given.orders).toEqual([]);
  expect(given.readout).toBe('');

  // 4. One ship and a right-click on open space: that ship goes there by itself, its fleet's order unchanged.
  await page.click('[data-action="pause"]');
  const order = (await state(page)).fleetOrder;
  await page.evaluate(() => {
    const b = window.reaperwar.battle, rig = b.view.rig, ships = b.sim.ships.filter((s: any) => s.alive && s.role !== 'fighter'); // eslint-disable-line @typescript-eslint/no-explicit-any
    const mid = (k: 'x' | 'y' | 'z') => ships.reduce((n: number, s: any) => n + s.pos[k], 0) / ships.length * 10; // eslint-disable-line @typescript-eslint/no-explicit-any
    rig.setMode('tactical'); rig.focus.set(mid('x'), mid('y'), mid('z')); rig.pitch = 1.2; rig.distance = 1500;
    for (let i = 0; i < 80; i++) b.view.update(1 / 30, 1);
  });
  // A point of the picture with no ship under it.
  const spot = await page.evaluate(() => {
    const b = window.reaperwar.battle;
    for (const [x, y] of [[640, 620], [300, 600], [980, 600], [640, 120]]) if (document.elementFromPoint(x, y)?.id === 'battle-canvas' && !b.view.pick(x, y, innerWidth, innerHeight)) return [x, y];
    return null;
  });
  expect(spot).not.toBeNull();
  await page.evaluate((id) => window.reaperwar.battle.select(id), id);
  await page.mouse.click(spot![0], spot![1], { button: 'right' });
  const moved = await state(page);
  expect(moved.orders).toEqual([`${id}:move`]);
  expect(moved.marks).toBe(1);
  expect(moved.fleetOrder).toBe(order);

  // 5. X holds it where it is; V gives it back to its fleet.
  await page.keyboard.press('x');
  expect((await state(page)).orders).toEqual([`${id}:hold`]);
  await page.keyboard.press('v');
  const back = await state(page);
  expect(back.orders).toEqual([]);
  expect(back.marks).toBe(0);
  expect(errors).toEqual([]);
});
