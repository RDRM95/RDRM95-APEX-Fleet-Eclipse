import { expect, test } from '@playwright/test';
import type { App } from '../src/ui/app';

type SoundWindow = Window & { reaperwar: App; audioProbe: AudioContext[] };

test.use({ viewport: { width: 1024, height: 640 } });
test('resume the original battle mix in free, follow and bridge cameras after an interruption', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.addInitScript(() => {
    const probe: AudioContext[] = [];
    (window as unknown as SoundWindow).audioProbe = probe;
    window.AudioContext = new Proxy(window.AudioContext, {
      construct(target, args) {
        const ctx = Reflect.construct(target, args) as AudioContext;
        probe.push(ctx);
        return ctx;
      },
    });
  });
  await page.goto('/');
  const action = (name: string) => page.locator(`[data-action="${name}"]`);
  await page.locator('[data-menu="custom-battle"]').click({ timeout: 60_000 });
  await action('preset-normandy').click();
  await page.evaluate(() => {
    const app = (window as unknown as SoundWindow).reaperwar;
    app.prefs.graphics.quality = 'low';
    app.prefs.graphics.bloom = false;
    app.prefs.simulationThread = 'worker';
  });
  await action('launch-custom').click();
  await action('formation').waitFor({ timeout: 90_000 });
  for (const [mode, event] of [['free', 'focus'], ['follow', 'visibilitychange'], ['cockpit', 'pageshow']] as const) {
    const time = await page.evaluate(async ([mode, event]) => {
      const w = window as unknown as SoundWindow;
      const ctx = w.audioProbe[0], game = w.reaperwar.battle!;
      game.view.followId = game.sim.ships.find(s => s.classId === 'normandy_sr2')!.id;
      game.setCamera(mode as 'free' | 'follow' | 'cockpit');
      await ctx.suspend();
      if (ctx.state !== 'suspended') throw Error('Audio interruption not reproduced');
      const stopped = ctx.currentTime;
      (event === 'visibilitychange' ? document : window).dispatchEvent(new Event(event));
      return stopped;
    }, [mode, event]);
    await expect.poll(() => page.evaluate((t) => {
      const contexts = (window as unknown as SoundWindow).audioProbe;
      return contexts.length === 1 && contexts[0].state === 'running' && contexts[0].currentTime > t + 0.05;
    }, time), { timeout: 15_000 }).toBe(true);
  }
  expect(errors).toEqual([]);
});
