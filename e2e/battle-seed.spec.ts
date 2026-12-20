import { expect, test } from '@playwright/test';

test('custom setup rolls once on entry, preserves zero and can return to automatic rolls', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  const enter = page.locator('[data-menu="custom-battle"]');
  const seed = page.locator('[data-option="seed"]');
  const lock = page.locator('[data-action="lock-seed"]');
  const saveAndReopen = async () => {
    await page.locator('[data-action="save-custom"]').click();
    await page.getByRole('button', { name: '← Main menu' }).click();
    await enter.click();
    await expect(page.locator('[data-action="deployment-count"]')).toContainText('12,351 vessels');
  };
  await enter.click({ timeout: 60_000 });
  const first = await seed.inputValue();
  expect(Number(first)).toBeGreaterThan(0);
  await expect(lock).not.toBeChecked();
  await page.locator('[data-action="preset-four-fleets"]').click();
  await expect(seed).toHaveValue(first);
  await saveAndReopen();
  await expect(seed).not.toHaveValue(first);
  await seed.fill('0');
  await seed.blur();
  await expect(lock).toBeChecked();
  await saveAndReopen();
  await expect(seed).toHaveValue('0');
  await expect(lock).toBeChecked();
  await page.getByText('Reference engagement', { exact: false }).click();
  await expect(seed).toHaveValue('0');
  await page.locator('[data-action="roll-seed"]').click();
  await expect(lock).not.toBeChecked();
  await expect(seed).not.toHaveValue('0');
});
