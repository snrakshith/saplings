import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createConsoleApp } from '../dist/server/app.js';
import { ConsoleStore } from '../dist/server/store.js';
const store = new ConsoleStore(':memory:'),
  token = randomBytes(32).toString('base64url');
const server = createConsoleApp({
  store,
  token,
  webRoot: fileURLToPath(new URL('../dist/web/', import.meta.url)),
  projectProvisioningMock: true,
  projectProvisioningOwners: ['example-org'],
}).listen(0, '127.0.0.1');
let browser;
try {
  await once(server, 'listening');
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } }),
    errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('http://127.0.0.1:' + server.address().port);
  await page.getByLabel('Console access token', { exact: true }).fill(token);
  await page.getByRole('button', { name: 'Unlock console', exact: true }).press('Enter');
  await page.getByRole('button', { name: 'New project', exact: true }).press('Enter');
  const wizard = page
    .locator('section.panel')
    .filter({
      has: page.getByRole('heading', {
        name: 'Create from an existing application template',
        exact: true,
      }),
    });
  await wizard.getByLabel('Application template', { exact: true }).waitFor();
  const actual = await wizard
    .getByLabel('Application template', { exact: true })
    .locator('option')
    .evaluateAll((options) => options.map((o) => o.value));
  assert.deepEqual(actual, ['api-as-a-service', 'internal-enterprise-tools', 'mobile-saas']);
  assert.equal(
    await wizard.getByRole('button', { name: 'Create & Publish', exact: true }).count(),
    0,
  );
  for (const [index, category] of actual.entries()) {
    const key = 'browser-app-' + index;
    await wizard.getByLabel('Application template', { exact: true }).selectOption(category);
    await wizard.getByLabel('Project key', { exact: true }).fill(key);
    await wizard.getByLabel('Project name', { exact: true }).fill(key);
    await wizard.getByRole('button', { name: 'Review project source', exact: true }).press('Enter');
    await wizard.getByRole('heading', { name: 'Reviewed source', exact: true }).waitFor();
    await wizard
      .getByRole('button', { name: 'Run full mock provisioning', exact: true })
      .press('Enter');
    await wizard.getByText('Simulated catalog registration: ' + key, { exact: true }).waitFor();
    await wizard
      .getByRole('button', { name: 'Run full mock provisioning', exact: true })
      .press('Enter');
    await wizard.getByText('Simulated catalog registration: ' + key, { exact: true }).waitFor();
    assert.equal(
      await wizard.getByText('Simulated catalog registration: ' + key, { exact: true }).count(),
      1,
    );
  }
  // Inject a stale-plan failure at the browser boundary and verify accessible focus/error.
  await page.route('**/api/project-provisioning/mock-pipeline', async (route) => {
    if (route.request().method() === 'POST')
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Review expired or not found.' }),
      });
    else await route.continue();
  });
  await wizard
    .getByRole('button', { name: 'Run full mock provisioning', exact: true })
    .press('Enter');
  await wizard.getByRole('alert').filter({ hasText: 'Review expired or not found.' }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('role')), 'alert');
  assert.equal(store.projects().length, 0);
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      scenario: 'existing-template browser mock path',
      categories: actual,
      viewport: '390x844',
      status: 'passed',
    }),
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  store.close();
}
