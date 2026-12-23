import { expect, test } from '@playwright/test';
import { buildCustomBattle } from '../src/scenarios';

declare global { interface Window { reaperwar: any } }

// A canvas-only capture misses DOM obstructions. Compare two browser composites
// of exactly the same frame, retaining the reticle, readouts and target marker.
test('the fighter canopy leaves the view through the glass unobstructed', async ({ page }) => {
  test.slow();
  const config = buildCustomBattle({
    seed: 5, rulesId: 'multiverse_crossover', environment: 'earth_orbit', startingDistanceKm: 35, maxDuration: 300,
    sideA: { faction: 'alliance', name: 'Alliance', formation: 'line_abreast', counts: { alliance_fighter: 3, alliance_cruiser: 1 } },
    sideB: { faction: 'reaper', name: 'Reapers', formation: 'line_abreast', counts: { reaper_destroyer: 4, reaper_capital: 1 } },
  });
  const width = process.env.CANOPY_CAPTURE ? 1600 : 1280, height = width * 9 / 16;
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await page.waitForSelector('[data-menu="quick-battle"]');
  await page.waitForFunction(() => getComputedStyle(document.getElementById('boot')!).opacity === '0');
  const flight = await page.evaluate(cfg => {
    const app = window.reaperwar;
    app.prefs.graphics.quality = 'high';
    app.startBattle(cfg);
    const b = app.battle;
    b.paused = true;
    cancelAnimationFrame(b.raf);
    while (b.hudLevel !== 'none') b.toggleHud();
    // Give the wing room for an inbound pass. Cut on the first live
    // launch by the lead pilot, before the camera has settled. A bounded
    // wait keeps a missed launch or a destroyed pilot a test failure.
    const pilot = b.sim.ships.find((s: {classId: string}) => s.classId === 'alliance_fighter');
    for (let i = 0; i < 200 && !b.sim.finished; i++) {
      b.sim.step();
      b.view.update(.05, 1);
      if (b.sim.missiles.some((m: { shooterId: string; alive: boolean }) => m.shooterId === pilot.id && m.alive)) break;
    }
    b.view.followId = pilot.id;
    b.setCamera('cockpit');
    b.loop(performance.now());
    cancelAnimationFrame(b.raf);
    const visual = b.view.visuals.get(b.view.followId);
    // The glow now shares an instanced trail buffer. Its base spill radius
    // is course.w, independent of the casing's physical length.
    const torpedoes = b.view.effects.torpedoes;
    const light = torpedoes.trails.geometry;
    const head = light.getAttribute('head');
    const matrix = torpedoes.casings.instanceMatrix.array;
    const eye = b.view.rig.camera.position;
    const distance = Math.hypot(head.getX(0) - eye.x, head.getY(0) - eye.y, head.getZ(0) - eye.z);
    const offset = Math.hypot(head.getX(0) - matrix[12], head.getY(0) - matrix[13], head.getZ(0) - matrix[14]);
    const radius = light.getAttribute('course').getW(0);
    return { style: b.cockpitOverlay.root.dataset.style, lod: visual.lod,
      pilotLaunched: b.sim.missiles.some((m: { shooterId: string }) => m.shooterId === b.view.followId),
      count: light.instanceCount, casings: torpedoes.casings.count, offset, distance, relativeRadius: radius / distance,
      refit: visual.refit?.visible, hull: visual.built.group.visible, interior: b.view.interiorActive };
  }, config);
  expect(flight).toMatchObject({ style: 'canopy', lod: 'full', refit: true, hull: true, interior: false, pilotLaunched: true, count: 1, casings: 1 });
  expect(flight.offset).toBeLessThan(.00001);
  expect(flight.relativeRadius).toBeGreaterThan(0);
  const frame = page.locator('.cockpit-frame');
  await expect(frame).toBeVisible();
  await expect(page.locator('.cockpit-read.left')).toContainText('SPD');
  if (process.env.CANOPY_CAPTURE) {
    await page.screenshot({ path: process.env.CANOPY_CAPTURE, type: 'jpeg', quality: 92 });
  }
  const aperture = { x: width / 4, y: height / 4, width: width / 2, height: height / 2 };
  const picture = async () => (await page.screenshot({ clip: aperture, animations: 'disabled' })).toString('base64');
  const canopy = await picture();
  await frame.evaluate(el => { el.style.visibility = 'hidden'; });
  const clear = await picture();
  const pixels = await page.evaluate(async ({ canopy, clear }) => {
    const decode = async (png: string) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + png;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, image.width, image.height).data;
    };
    const a = await decode(canopy), b = await decode(clear);
    let unchanged = 0, sky = 0, highlights = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (a[i] === b[i] && a[i+1] === b[i+1] && a[i+2] === b[i+2]) unchanged++;
      const brightness = a[i] + a[i+1] + a[i+2];
      if (brightness < 144) sky++;
      if (brightness > 480) highlights++;
    }
    const n = a.length / 4;
    return { unchanged: unchanged / n, sky: sky / n, highlights: highlights / n };
  }, { canopy, clear });
  expect(pixels.unchanged).toBeGreaterThan(.99);
  // Empty black glass and a washed-out world are both failures. This shot
  // frames a lit Reaper and stars against dark space, with Earth below.
  expect(pixels.sky).toBeGreaterThan(.5);
  expect(pixels.highlights).toBeGreaterThan(.0001);
  expect(pixels.highlights).toBeLessThan(.1);
  expect(flight.distance).toBeLessThan(1);
  expect(flight.relativeRadius).toBeLessThan(.007);
});
