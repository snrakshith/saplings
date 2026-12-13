import { test, expect } from '@playwright/test';

test('seven module links, deep links, back navigation and planned state', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Products' });
  await expect(nav.getByRole('link')).toHaveCount(8);
  for (const name of ['Siza', 'Podium', 'Harbor', 'Kingsman', 'Pigeon', 'Pulse', 'Kubera']) {
    await nav.getByRole('link', { name: new RegExp(name) }).click();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: 'Implementation planned' })).toBeVisible();
  await page.goto('/pulse');
  await expect(page.getByRole('heading', { name: 'Product events' })).toBeVisible();
  await nav.getByRole('link', { name: /Siza/ }).click();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Pulse', exact: true })).toBeVisible();
  await page.goto('/atlas');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});
test('Siza sends native API requests, preserves session across navigation and clears token', async ({ page }) => {
  await page.route('**/api/siza/config', async (route) => {
    expect(route.request().headers().authorization).toBe('Bearer test-operator');
    expect(route.request().postDataJSON()).toMatchObject({ name: 'alpha', data: { enabled: true } });
    await route.fulfill({ status: 201, json: { name: 'alpha', version: '1.0.0' } });
  });
  await page.goto('/siza');
  await expect(page.getByRole('button', { name: 'Save new version' })).toBeDisabled();
  await page.getByLabel('Operator token').fill('test-operator');
  await page.getByLabel('Configuration name').fill('alpha');
  await page.getByLabel('Configuration JSON').fill('{"enabled":true}');
  await page.getByRole('button', { name: 'Save new version' }).click();
  await expect(page.locator('pre')).toContainText('1.0.0');
  await page.getByRole('navigation').getByRole('link', { name: /Pulse/ }).click();
  await expect(page.getByLabel('Operator token')).toHaveValue('test-operator');
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByRole('button', { name: 'Record event' })).toBeDisabled();
});
test('mobile navigation and keyboard access', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await expect(page.getByRole('navigation')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
