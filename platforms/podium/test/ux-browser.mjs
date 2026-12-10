import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createConsoleApp } from '../dist/server/app.js';
import { ConsoleStore } from '../dist/server/store.js';

const store = new ConsoleStore(':memory:');
const token = randomBytes(32).toString('base64url');
for (const project of ['alpha', 'beta']) {
  store.addProject({
    id: project,
    name: project === 'alpha' ? 'Alpha workspace' : 'Beta workspace',
  });
}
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
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const button = (name) => page.getByRole('button', { name, exact: true });
  const project = page.getByLabel('Workspace project', { exact: true });
  const tenant = page.getByLabel('Workspace tenant', { exact: true });
  const environment = page.getByLabel('Workspace environment', { exact: true });
  const unlock = async () => {
    await page.getByLabel('Console access token').fill(token);
    await button('Unlock console').click();
    await project.waitFor();
  };
  const overflow = async (label) => {
    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        label + ' horizontal overflow at ' + width,
      );
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  };
  await page.goto('http://127.0.0.1:' + server.address().port);
  await unlock();
  for (const id of ['alpha', 'beta']) {
    await project.selectOption(id);
    for (const [key, name] of [
      ['north', 'North'],
      ['south', 'South'],
    ]) {
      await page
        .getByRole('navigation', { name: 'Tenants', exact: true })
        .getByRole('button', { name: 'Add tenant', exact: true })
        .click();
      await page.getByLabel('Name', { exact: true }).fill(name);
      await page.getByLabel('Key', { exact: true }).fill(key);
      await page.getByLabel('Kingsman issuer base URL').fill('https://auth.example.invalid');
      await button('Create tenant draft').click();
      await page.getByRole('navigation', { name: 'Tenant settings' }).waitFor();
    }
  }
  await project.selectOption('alpha');
  await environment.selectOption('staging');
  await tenant.selectOption('south');
  assert.equal(await environment.inputValue(), 'staging');
  await project.selectOption('beta');
  await environment.selectOption('production');
  await project.selectOption('alpha');
  assert.equal(await environment.inputValue(), 'staging');
  await page.getByRole('link', { name: 'Skip to workspace' }).focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'workspace');
  await button('Use dark theme').click();
  assert.equal(await page.locator('.console-layout').getAttribute('data-theme'), 'dark');
  assert.equal(
    await page.locator('.console-layout').evaluate((el) => getComputedStyle(el).colorScheme),
    'dark',
  );
  await overflow('dark workspace');
  await button('Use light theme').click();
  await page
    .getByRole('navigation', { name: 'Tenants' })
    .getByRole('button', { name: 'North', exact: true })
    .click();
  await page.getByRole('button', { name: 'Open Overview in workspace' }).click();
  await page.getByRole('heading', { name: 'Project workspace overview' }).waitFor();
  await overflow('project overview');
  const tools = page.getByRole('navigation', { name: 'Project tools' });
  await tools.getByRole('button', { name: 'Open Kingsman in workspace' }).click();
  await page.getByRole('heading', { name: 'Kingsman identity', exact: true }).waitFor();
  assert.equal(
    await tools
      .getByRole('button', { name: 'Open Kingsman in workspace' })
      .getAttribute('aria-current'),
    'page',
  );
  await page.getByLabel('Find project or tenant').fill('beta');
  assert.equal(
    await page
      .getByRole('navigation', { name: 'Projects', exact: true })
      .getByRole('button', { name: /Alpha workspace/ })
      .count(),
    0,
  );
  await page.getByLabel('Find project or tenant').clear();
  await button('Hide navigation').click();
  assert.equal(await tools.isVisible(), false);
  await button('Show navigation').click();
  assert.equal(await tools.isVisible(), true);
  for (const [tab, heading] of [
    ['Kingsman', 'Kingsman identity'],
    ['Harbor', 'Harbor routing'],
    ['Remote Config', 'Remote configuration workspace'],
    ['Miner', 'Product intelligence workspace'],
    ['Operations', 'Application service workspace'],
  ]) {
    await button(tab).click();
    await page.getByRole('heading', { name: heading, exact: true }).waitFor();
    assert.equal(await environment.inputValue(), 'staging');
    await overflow(tab);
  }
  await page.getByText(/No service targets configured for this tenant/).waitFor();
  assert.equal(await button('Connect service').isDisabled(), true);
  await button('Refresh targets').click();
  await page.getByText(/No service targets configured for this tenant/).waitFor();
  assert.equal(await page.getByLabel('Application operator token').isDisabled(), true);
  await button('Guardian').click();
  await page.getByRole('heading', { name: 'Security evidence and remediation' }).waitFor();
  await overflow('Guardian');
  await button('Teams').click();
  await page.getByRole('heading', { name: 'Developer team administration' }).waitFor();
  await overflow('Teams');
  await button('Capability catalog').click();
  await page.getByLabel('Search catalog', { exact: true }).fill('@saplings/sdk');
  const summary = page.locator('summary').filter({ hasText: '@saplings/sdk' }).first();
  await summary.waitFor();
  await summary.focus();
  await page.keyboard.press('Enter');
  assert.equal(await summary.evaluate((el) => el.parentElement.open), true);
  await overflow('catalog');
  await button('Lock console').click();
  await unlock();
  await project.selectOption('alpha');
  assert.equal(await environment.inputValue(), 'staging');
  await project.selectOption('beta');
  assert.equal(await environment.inputValue(), 'production');
  const preferences = await page.evaluate(() =>
    Object.entries(sessionStorage).filter(([key]) => key.startsWith('saplings-console-context:')),
  );
  assert.ok(preferences.length);
  assert.ok(!JSON.stringify(preferences).includes(token));
  assert.deepEqual(errors, []);
  console.log('Console UX responsive, scope, theme and keyboard checks passed');
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  store.close();
}
