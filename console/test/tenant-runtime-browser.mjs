import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createConsoleApp } from '../dist/server/app.js';
import { ConsoleStore } from '../dist/server/store.js';
import { createMockTenantRuntime } from '../dist/server/runtime-tenant.js';
const store = new ConsoleStore(':memory:'),
  fixture = createMockTenantRuntime(),
  token = randomBytes(32).toString('base64url');
const server = createConsoleApp({
  store,
  token,
  tenantRuntime: fixture.provider,
  webRoot: fileURLToPath(new URL('../dist/web/', import.meta.url)),
}).listen(0, '127.0.0.1');
let browser;
try {
  await once(server, 'listening');
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  const page = await browser.newPage(),
    errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (dialog) => dialog.accept());
  const button = (name) => page.getByRole('button', { name, exact: true }),
    fill = (label, value) => page.getByLabel(label, { exact: true }).fill(value);
  await page.goto('http://127.0.0.1:' + server.address().port);
  await fill('Console access token', token);
  await button('Unlock console').click();
  await button('New project').click();
  await fill('Name', 'Fixture Portal');
  await fill('Key', 'fixture-portal');
  await button('Create project').click();
  await fill('Name', 'North');
  await fill('Key', 'north');
  await fill('Kingsman issuer base URL', 'https://id.example.invalid');
  await button('Create tenant draft').click();
  await page.getByLabel('SDK draft environment', { exact: true }).selectOption('development');
  await page
    .getByText('Mock environment — no real tenant or infrastructure is created.', { exact: true })
    .waitFor();
  await page.getByText('Runtime state: not provisioned', { exact: true }).waitFor();
  await fill('Reason (no secrets)', 'Fixture provision');
  await button('Provision logical tenant').click();
  await page.getByText('Runtime state: active', { exact: true }).waitFor();
  await fill('Reason (no secrets)', 'Fixture suspension');
  await button('Suspend logical tenant').click();
  await page.getByText('Runtime state: suspended', { exact: true }).waitFor();
  await fill('Reason (no secrets)', 'Fixture reactivation');
  await button('Reactivate logical tenant').click();
  await page.getByText('Runtime state: active', { exact: true }).waitFor();
  await button('Load lifecycle history').click();
  await page.getByRole('table', { name: 'Lifecycle transitions' }).waitFor();
  assert.equal(
    await page.getByRole('table', { name: 'Lifecycle transitions' }).locator('tbody tr').count(),
    3,
  );
  await page.getByText('Draft · revision 1', { exact: true }).waitFor();
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  await fixture.close();
  store.close();
}
