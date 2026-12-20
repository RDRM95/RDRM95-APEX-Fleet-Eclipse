import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'reduce', viewport: { width: 1120, height: 720 } });

test('articulated hulls preview distinct poses, keep the pose when expanded and reset on selection', async ({ page }) => {
  test.setTimeout(240_000); // A shared CI runner can render WebGL entirely on the CPU.
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.locator('[data-menu=fleet-database]').press('Enter');
  const yard = page.locator('.shipyard');
  const select = async (id: string) => {
    await page.locator(`[data-class="${id}"]`).press('Enter');
    await expect(yard).toHaveAttribute('data-ship', id);
    await expect(yard).toHaveAttribute('data-state', 'ready', { timeout: 45_000 });
  };
  const poses = page.getByRole('radiogroup', { name: 'Ship pose' });
  const choice = (name: string) => poses.getByRole('radio', { name, exact: true });
  await select('reaper_capital');
  await expect(choice('Static')).toBeChecked();

  // Reduced motion settles on the next draw. Compare the actual WebGL
  // viewport, excluding the radio buttons and their text descriptions.
  const canvas = yard.locator('canvas');
  await choice('Static').press('ArrowRight');
  await expect(choice('Travel')).toBeChecked();
  const travel = await canvas.screenshot();
  await page.keyboard.press('ArrowRight');
  await expect(choice('Combat')).toBeChecked();
  const combat = await canvas.screenshot();
  expect(combat.equals(travel)).toBe(false);
  await page.keyboard.press('ArrowRight');
  await expect(choice('Charge')).toBeChecked();
  expect((await canvas.screenshot()).equals(combat)).toBe(false);

  await page.getByRole('button', { name: 'Expand ship view' }).press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(choice('Charge')).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(choice('Charge')).toBeChecked();
  await page.getByRole('button', { name: 'Reset ship view' }).press('Enter');
  await expect(choice('Static')).toBeChecked();

  await choice('Combat').press('Space');
  await expect(choice('Combat')).toBeChecked();
  await select('reaper_destroyer');
  await expect(choice('Static')).toBeChecked();
  await select('collector_cruiser');
  await expect(poses).toBeHidden();
  expect(errors).toEqual([]);
});

test('a shared Harbinger view opens directly and remains an ordinary editable Shipyard', async ({ page }) => {
  await page.goto('/?profile=local-gpu&ship=harbinger&pose=charge&expand=1');
  const yard = page.locator('.shipyard');
  await expect(yard).toHaveAttribute('data-state', 'ready', { timeout: 45_000 });
  await expect(yard).toHaveAttribute('data-ship', 'harbinger');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Charge', exact: true })).toBeChecked();
  await page.keyboard.press('Escape');
  const search = page.getByRole('searchbox', { name: 'Search ships' });
  await expect(search).toHaveValue('harbinger');
  await search.fill('Sovereign');
  await expect(yard).toHaveAttribute('data-ship', 'sovereign');
  await expect(yard).toHaveAttribute('data-pose', 'static');
  await search.fill('reaper_capital');
  await expect(yard).toHaveAttribute('data-ship', 'reaper_capital');
  await expect(yard).toHaveAttribute('data-pose', 'static');
  await page.getByRole('button', { name: /Main menu/ }).click();
  await expect(page.locator('[data-atlas-edition]')).toHaveText(/Atlas.*(Source|Build [0-9]+)/);
});
