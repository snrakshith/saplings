import { test, expect } from '@playwright/test';
test.beforeEach(async ({page})=>{await page.route('**/api/identity/oidc/status',route=>route.fulfill({json:{enabled:false}}));});

test('seven module links, deep links, back navigation and native foundation state', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Products' });
  await expect(nav.getByRole('link')).toHaveCount(8);
  for (const name of ['Siza', 'Podium', 'Harbor', 'Kingsman', 'Pigeon', 'Pulse', 'Kubera']) {
    await nav.getByRole('link', { name: new RegExp(name) }).click();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: 'Commerce product catalog' })).toBeVisible();
  await page.goto('/pulse');
  await expect(page.getByRole('heading', { name: 'Product events' })).toBeVisible();
  await nav.getByRole('link', { name: /Siza/ }).click();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Pulse', exact: true })).toBeVisible();
  await page.goto('/atlas');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});
test('Siza sends native API requests, preserves session across navigation and signs out', async ({ page }) => {
  await page.route('**/api/identity/login', route => route.fulfill({ json: { token: 'test-operator', principal: { userId: 'owner', tenantId: 'local', email: 'owner@example.invalid', role: 'owner', sessionId: 'session' }, expiresAt: '2099-01-01' } }));
  await page.route('**/api/identity/logout', route => route.fulfill({ status: 204 }));
  await page.route('**/api/siza/config', async (route) => {
    expect(route.request().headers().authorization).toBe('Bearer test-operator');
    expect(route.request().postDataJSON()).toMatchObject({ name: 'alpha', data: { enabled: true } });
    await route.fulfill({ status: 201, json: { name: 'alpha', version: '1.0.0' } });
  });
  await page.goto('/siza');
  await expect(page.getByRole('button', { name: 'Save new version' })).toBeDisabled();
  await page.getByLabel('Email', { exact: true }).fill('owner@example.invalid');
  await page.getByLabel('Password', { exact: true }).fill('example-only-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save new version' })).toBeEnabled();
  await page.getByLabel('Configuration name').fill('alpha');
  await page.getByLabel('Configuration JSON').fill('{"enabled":true}');
  await page.getByRole('button', { name: 'Save new version' }).click();
  await expect(page.locator('pre')).toContainText('1.0.0');
  await page.getByRole('navigation').getByRole('link', { name: /Pulse/ }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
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

test('Siza exposes nine native feature workspaces', async ({ page }) => {
  await page.goto('/siza');
  for (const name of ['Dynamic configuration', 'CMS editor', 'Forma', 'LMS', 'TaskMaster', 'Vaulta', 'Content Studio', 'Web Builder', 'Business Suite']) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  }
});

test('structured editing retains earlier blocks while adding an empty draft block',async ({page})=>{
 await page.goto('/siza');
 await page.getByRole('button',{name:'CMS editor',exact:true}).click();
 await page.getByLabel('Block 1 text').fill('First paragraph');
 await page.getByRole('button',{name:'Add block'}).click();
 await page.getByLabel('Block 2 text').fill('Second paragraph');
 await expect(page.getByLabel('Block 1 text')).toHaveValue('First paragraph');
 await expect(page.getByLabel('Block 2 text')).toHaveValue('Second paragraph');
});
test('public rich form renders controls and submits revision-bound answers',async ({page})=>{
 await page.route('**/api/public/siza/local/forma/demo',async route=>{
  if(route.request().method()==='POST'){
    expect(route.request().postDataJSON()).toEqual({answers:['A','["X"]'],revision:3});
    await route.fulfill({status:201,json:{id:'response'}});
  }else await route.fulfill({json:{name:'Survey',feature:'forma',revision:3,content:[{label:'Choice',kind:'select',required:true,options:['A','B']},{label:'Tags',kind:'checkbox',required:true,options:['X','Y']}]}});
 });
 await page.goto('/public/local/forma/demo');
 await page.getByLabel('Choice').selectOption('A');
 await page.getByLabel('X',{exact:true}).check();
 await page.getByRole('button',{name:'Submit response'}).click();
 await expect(page.getByText('Response submitted.')).toBeVisible();
});
