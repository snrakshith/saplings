import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createConsoleApp } from '../dist/server/app.js';
import { ConsoleStore } from '../dist/server/store.js';

const store = new ConsoleStore(':memory:');
const token = randomBytes(32).toString('base64url');
const server = createConsoleApp({
  store,
  token,
  webRoot: fileURLToPath(new URL('../dist/web/', import.meta.url)),
}).listen(0, '127.0.0.1');
let browser;
try {
  await once(server, 'listening');
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    acceptDownloads: true,
  });
  const button = (name) => page.getByRole('button', { name, exact: true });
  await page.goto('http://127.0.0.1:' + server.address().port);
  await page.getByLabel('Console access token').fill(token);
  await button('Unlock console').click();
  await button('Capability catalog').click();
  await page.getByText('Localization studio', { exact: true }).click();
  const target = page.getByLabel('Target message catalog');
  await target.focus();
  await page.keyboard.type(' ');
  await target.fill('{"greeting":"Bonjour {wrong}"}');
  await page.getByLabel('Preview message key').focus();
  await page.keyboard.press('Tab');
  assert.equal(
    await button('Validate translation').evaluate((el) => el === document.activeElement),
    true,
  );
  await page.keyboard.press('Enter');
  await page.getByRole('alert').filter({ hasText: 'Resolve placeholder mismatch' }).waitFor();
  assert.equal(await target.getAttribute('aria-invalid'), 'true');
  await page.getByText('Hooks, state, forms and native capabilities', { exact: true }).click();
  await button('Increment hook').click();
  await button('Increment store').click();
  await page.getByText('Hook: 1; shared store: 1').waitFor();
  await button('Validate nested form').click();
  await page.getByRole('alert').filter({ hasText: 'profile.email' }).waitFor();
  await page.getByLabel('Fixture name').fill('Sample');
  await page.getByLabel('Fixture email').fill('taken@example.test');
  await button('Validate nested form').click();
  await page.getByText(/Fixture email already used/).waitFor();
  await page.getByLabel('Fixture email').fill('sample@example.test');
  await button('Validate nested form').click();
  await page.getByText('Fixture accepted.').waitFor();
  await button('Fetch fixture').click();
  await page.getByText('Request: success: catalog, analytics').waitFor();
  for (const width of [320, 390, 720]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'Horizontal overflow at ' + width,
    );
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await button('New project').click();
  await page.getByLabel('Name', { exact: true }).fill('Batch 22');
  await page.getByLabel('Key', { exact: true }).fill('batch-22');
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Onboard a tenant' }).waitFor();
  await button('Capability catalog').click();
  await page
    .getByRole('navigation', { name: 'Capability catalog sections' })
    .getByRole('button', { name: /Starter \/ MCP profiles/i })
    .click();
  await page.getByLabel('Release application name').fill('batch-22-example');
  await page.getByLabel('Owner team key').fill('platform');
  await button('Review release generation').click();
  await button('Register draft release').waitFor();
  page.once('dialog', (dialog) => dialog.accept());
  await button('Register draft release').click();
  await button('Download source archive').waitFor();
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/source') && r.request().method() === 'GET' && r.ok(),
  );
  const download = page.waitForEvent('download');
  await button('Download source archive').click();
  const expected = await (await response).json();
  const actual = await download;
  assert.equal(actual.suggestedFilename(), expected.filename);
  const bytes = await readFile(await actual.path());
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expected.sha256);
  assert.ok(bytes.length >= 1024);
  assert.equal(bytes.subarray(257, 262).toString(), 'ustar');
  console.log('Batch 22 browser acceptance passed');
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  store.close();
}
