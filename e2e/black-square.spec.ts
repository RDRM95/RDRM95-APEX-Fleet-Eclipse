import { expect, test } from '@playwright/test';

/**
 * Owner's report, 7 Dec 2026: "still got the black square issue, seems to flicker and hold a big grey/black
 * sqaure, happens more when more action, game ruining".
 *
 * One pixel of the scene that is "not a number" is blurred by the bloom into a block and shown black. On a
 * graphics card several effect shaders made such pixels (pow() of a negative base); software rendering, which
 * this suite runs on, returns a number for those, so the test makes the bad pixel itself: a barrier shell whose
 * shader is changed to emit 0/0. With the guard off the bloom blacks out the picture; with it on, the picture is
 * the one drawn without the bad shell.
 */
declare global { interface Window { reaperwar: any } } // eslint-disable-line @typescript-eslint/no-explicit-any

test('a pixel that is not a number never reaches the bloom: no black square', async ({ page }) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await page.evaluate(() => { const app = window.reaperwar; app.prefs.graphics.quality = 'high'; app.prefs.graphics.bloom = true; });
  await page.click('[data-menu="quick-battle"]');
  await page.click('[data-action="launch"]');
  await expect(page.locator('[data-action="pause"]')).toBeVisible();
  await page.click('[data-action="pause"]');
  const result = await page.evaluate(() => {
    const b = window.reaperwar.battle, view = b.view;
    cancelAnimationFrame(b.raf); b.loop = () => {};
    const s = b.sim.ships.find((x: any) => x.alive && x.role !== 'fighter' && x.faction !== 'reaper'); // eslint-disable-line @typescript-eslint/no-explicit-any
    view.followId = s.id; b.setCamera('tactical');
    const L = view.visuals.get(s.id).built.lengthUnits;
    view.rig.focus.set(s.pos.x * 10, s.pos.y * 10, s.pos.z * 10); view.rig.distance = L * 3;
    for (let i = 0; i < 30; i++) view.update(0.2, 1);
    /** Pixels of a small copy of the frame that are not black. */
    const lit = (): number => {
      view.render();
      const c = document.createElement('canvas'); c.width = 320; c.height = 180;
      const x = c.getContext('2d')!; x.drawImage(view.renderer.domElement, 0, 0, 320, 180);
      const d = x.getImageData(0, 0, 320, 180).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 24) n++;
      return n;
    };
    const hasBloom = !!view.bloom;
    const clean = lit();
    const visual = view.visuals.get(s.id);
    view.effects.barriers.hit(s.id, s.classId, visual.built.group, visual.built.group.position.clone(), 5000);
    let patched = 0;
    view.scene.traverse((o: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
      const m = o.material;
      if (m && m.fragmentShader && m.fragmentShader.includes('uniform float collapse')) {
        m.fragmentShader = m.fragmentShader.replace('gl_FragColor=additiveOut(', 'gl_FragColor=vec4(vec3((age-age)/(age-age)),1.0); vec4 unused=additiveOut(');
        m.needsUpdate = true; patched++;
      }
    });
    view.update(0.001, 1);
    view.bloom.setGuard(false);
    const unguarded = lit();
    view.bloom.setGuard(true);
    const guarded = lit();
    return { hasBloom, clean, patched, unguarded, guarded };
  });
  expect(result.hasBloom).toBe(true);
  expect(result.patched).toBeGreaterThan(0);
  expect(result.clean).toBeGreaterThan(2000);
  // What the guard prevents: without it, one bad shell takes most of the picture.
  expect(result.unguarded).toBeLessThan(result.clean * 0.5);
  // With it, the picture is as it was (the shell itself covers a few pixels at most).
  expect(result.guarded).toBeGreaterThan(result.clean * 0.97);
  expect(errors).toEqual([]);
});
