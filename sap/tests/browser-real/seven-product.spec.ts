import { test, expect } from '@playwright/test';
import type { Page, Response } from '@playwright/test';
import { randomUUID } from 'node:crypto';

function responseFor(page: Page, method: string, path: string) {
  return page.waitForResponse(response =>
    new URL(response.url()).pathname === '/api/' + path &&
    response.request().method() === method);
}
async function successful(response: Response) {
  expect(response.status(), 'HTTP ' + new URL(response.url()).pathname).toBeGreaterThanOrEqual(200);
  expect(response.status()).toBeLessThan(300);
  return response.json();
}

test('built SAP UI uses real Mongo-backed identity, mutations and readback in all seven products', async ({ page }) => {
  const suffix = randomUUID().slice(0, 8);
  const project = 'c08-' + suffix;
  const ready = await page.request.get('/api/ready');
  expect(ready.status()).toBe(200);
  expect(await ready.json()).toEqual({ status: 'ready' });
  expect((await page.request.get('/api/modules')).status()).toBe(401);

  await page.goto('/siza');
  await page.getByLabel('Email', { exact: true }).fill('owner@example.invalid');
  await page.getByLabel('Password', { exact: true }).fill(process.env.SAP_BROWSER_TEST_PASSWORD!);
  const login = responseFor(page, 'POST', 'identity/login');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const session = await successful(await login);
  expect(session.principal.tenantId).toBe('local');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();

  const nav = page.getByRole('navigation', { name: 'Products' });
  async function open(name: string) {
    await nav.getByRole('link', { name: new RegExp(name) }).click();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(nav.getByRole('link', { name: new RegExp(name) })).toHaveAttribute('aria-current', 'page');
  }

  // Podium: create project and verify the database-backed list response.
  await open('Podium');
  const catalog = page.getByRole('region', { name: 'Developer project catalog' });
  await catalog.getByLabel('Project ID', { exact: true }).fill(project);
  await catalog.getByLabel('Project name', { exact: true }).fill(project);
  const projectSaved = responseFor(page, 'POST', 'podium/projects');
  const projectsListed = responseFor(page, 'GET', 'podium/projects');
  await catalog.getByRole('button', { name: 'Save project', exact: true }).click();
  expect((await successful(await projectSaved)).id).toBe(project);
  expect((await successful(await projectsListed)).items).toEqual(expect.arrayContaining([expect.objectContaining({ id: project })]));
  await expect(catalog.getByRole('button', { name: project, exact: true })).toBeVisible();

  // Siza: save a scoped configuration and read the exact version back.
  await open('Siza');
  const config = page.getByRole('region', { name: 'Configuration versions' });
  await config.getByLabel('Configuration project dimension').fill(project);
  await config.getByLabel('Configuration name').fill('c08-settings');
  await config.getByLabel('Configuration JSON').fill(JSON.stringify({ enabled: true }));
  const configSaved = responseFor(page, 'POST', 'siza/config');
  await config.getByRole('button', { name: 'Save new version' }).click();
  const version = await successful(await configSaved);
  expect(version.data).toEqual({ enabled: true });
  const configRead = responseFor(page, 'GET', 'siza/config/c08-settings/latest');
  await config.getByRole('button', { name: 'Latest version' }).click();
  expect((await successful(await configRead)).revision).toBe(version.revision);
  await expect(config.locator('pre')).toContainText('"enabled": true');

  // Harbor: persist a local gateway project, without external forwarding.
  await open('Harbor');
  const gateway = page.getByRole('region', { name: 'Gateway projects' });
  await gateway.getByLabel('Project name', { exact: true }).fill(project);
  await gateway.getByLabel('Description', { exact: true }).fill('Disposable qualification');
  const gatewaySaved = responseFor(page, 'POST', 'harbor/projects');
  const gatewayList = responseFor(page, 'GET', 'harbor/projects');
  await gateway.getByRole('button', { name: 'Save gateway project' }).click();
  const gatewayProject = await successful(await gatewaySaved);
  expect(gatewayProject.name).toBe(project);
  expect((await successful(await gatewayList)).items).toEqual(expect.arrayContaining([expect.objectContaining({ id: gatewayProject.id })]));
  await expect(gateway.getByRole('button', { name: project, exact: true })).toBeVisible();

  // Kingsman: use the genuine session inventory, not a fixture bearer token.
  await open('Kingsman');
  const account = page.getByRole('region', { name: 'My account' });
  const sessions = responseFor(page, 'GET', 'identity/sessions');
  await account.getByRole('button', { name: 'List my sessions' }).click();
  expect(await successful(await sessions)).toBeTruthy();

  // Pigeon: persist and render a local notification template; never send it.
  await open('Pigeon');
  const templates = page.getByRole('region', { name: 'Notification templates' });
  const key = 'c08-' + suffix;
  await templates.getByLabel('Template key').fill(key);
  const templateSaved = responseFor(page, 'POST', 'pigeon/templates');
  const templateList = responseFor(page, 'GET', 'pigeon/templates');
  await templates.getByRole('button', { name: 'Save template' }).click();
  expect((await successful(await templateSaved)).key).toBe(key);
  expect((await successful(await templateList)).items).toEqual(expect.arrayContaining([expect.objectContaining({ key })]));
  const preview = responseFor(page, 'POST', 'pigeon/templates/preview');
  await templates.getByRole('button', { name: 'Preview saved template' }).click();
  expect(JSON.stringify(await successful(await preview))).toContain('Hello Example');
  await expect(templates.locator('pre')).toContainText('Hello Example');

  // Pulse: ingest a scoped event and confirm persistence through the UI.
  await open('Pulse');
  const events = page.getByRole('region', { name: 'Product events' });
  await events.getByLabel('Project', { exact: true }).fill(project);
  await events.getByLabel('Event', { exact: true }).fill('c08_qualified');
  await events.getByLabel('Distinct ID', { exact: true }).fill('browser-visitor');
  const recorded = responseFor(page, 'POST', 'pulse/events');
  await events.getByRole('button', { name: 'Record event' }).click();
  await successful(await recorded);
  const listed = responseFor(page, 'GET', 'pulse/events');
  await events.getByRole('button', { name: 'List events' }).click();
  expect(JSON.stringify(await successful(await listed))).toContain('c08_qualified');
  await expect(events.locator('pre')).toContainText('c08_qualified');

  // Kubera: create and reload an integer-minor-unit product; no payment.
  await open('Kubera');
  const commerce = page.getByRole('region', { name: 'Commerce product catalog' });
  await commerce.getByLabel('Product name').fill(project);
  await commerce.getByLabel('Description', { exact: true }).fill('Disposable qualification');
  await commerce.getByLabel('Price in minor units').fill('1250');
  const productSaved = responseFor(page, 'POST', 'kubera/products');
  const productList = responseFor(page, 'GET', 'kubera/products');
  await commerce.getByRole('button', { name: 'Create product' }).click();
  const product = await successful(await productSaved);
  expect(product.priceMinor).toBe(1250);
  expect((await successful(await productList)).items).toEqual(expect.arrayContaining([expect.objectContaining({ id: product.id, priceMinor: 1250 })]));
  await expect(commerce.getByLabel('Catalog product')).toHaveValue(product.id);

  // Keyboard access and named landmarks against real authenticated pages.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const name of ['Siza', 'Podium', 'Harbor', 'Kingsman', 'Pigeon', 'Pulse', 'Kubera']) {
    await open(name);
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await skip.focus();
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  }
  const logout = responseFor(page, 'POST', 'identity/logout');
  await page.getByRole('button', { name: 'Sign out' }).click();
  expect((await logout).ok()).toBe(true);
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  expect((await page.request.get('/api/modules', { headers: { authorization: 'Bearer ' + session.token } })).status()).toBe(401);
});
