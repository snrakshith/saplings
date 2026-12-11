import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createConsoleApp } from '../dist/server/app.js';
import { ConsoleStore } from '../dist/server/store.js';
import { createGoldenPathMockDriver } from '../dist/server/application-golden-path-mock.js';
import { createConsoleToolRunner } from '@saplings/mcp';

const store = new ConsoleStore(':memory:');
const token = randomBytes(32).toString('base64url');
const webRoot = fileURLToPath(new URL('../dist/web/', import.meta.url));
const server = createConsoleApp({
  store,
  token,
  webRoot,
  applicationDriver: createGoldenPathMockDriver(),
}).listen(0, '127.0.0.1');
let browser;
try {
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const post = async (path, body) => {
    const response = await fetch(origin + '/api' + path, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.ok(response.ok, await response.text());
  };
  store.addProject({ id: 'alpha', name: 'Alpha' });
  await post('/projects/alpha/tenants', {
    id: 'north',
    name: 'North',
    mode: 'new',
    issuerBase: 'https://auth.example.com',
  });
  await post('/projects/alpha/developer-teams', { id: 'platform', name: 'Platform' });
  const plan = await createConsoleToolRunner()('create_application', {
    name: 'sample',
    profile: 'node',
  });
  const release = store.softwareReleases.create(
    'alpha',
    'release-editor',
    {
      name: 'sample',
      version: '1.0.0',
      owner: 'platform',
      profile: 'node',
      digest: createHash('sha256').update(JSON.stringify(plan)).digest('hex'),
      fileCount: plan.files.length,
    },
    plan,
  );
  store.softwareReleases.transition('alpha', release.id, 'independent-publisher', 1, 'publish');
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  const page = await browser.newPage(),
    errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name) => page.getByRole('button', { name, exact: true });
  const fill = (label, value) => page.getByLabel(label, { exact: true }).fill(value);
  await page.goto(origin);
  await fill('Console access token', token);
  await button('Unlock console').press('Enter');
  await button('Capability catalog').press('Enter');
  let fault = true;
  await page.route('**/api/projects/alpha/applications', async (route) => {
    if (fault && route.request().method() === 'GET') {
      fault = false;
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Fixture inventory unavailable' }),
      });
    } else await route.continue();
  });
  await page.getByRole('button', { name: /Starter \/ MCP profiles/ }).press('Enter');
  const wizard = page.getByRole('region', { name: 'Golden-path application wizard' });
  await wizard.getByRole('alert').waitFor();
  await wizard.getByRole('button', { name: 'Reload current state' }).press('Enter');
  await wizard.getByText('No applications yet. Create one below.').waitFor();
  await fill('Application key', 'sample');
  await fill('Application name', 'sample');
  await fill('Application team key', 'platform');
  await button('Create golden-path application').press('Enter');
  await wizard.getByRole('heading', { name: 'Application: sample' }).waitFor();
  await fill('Application tenant key', 'north');
  await page.getByLabel('Application release', { exact: true }).selectOption(release.id);
  await button('Bind reviewed application scope').press('Enter');
  await button('Confirm application ready').press('Enter');
  await page
    .getByLabel('Application deployment environment', { exact: true })
    .selectOption('development');
  await button('Start reviewed operation').press('Enter');
  for (const stage of ['review', 'provision', 'deploy', 'connect']) {
    await button('Advance or retry next stage').press('Enter');
    await wizard.getByText(new RegExp(stage + ': complete')).waitFor();
  }
  await wizard.getByText('Runtime health: healthy (mock)', { exact: true }).waitFor();
  await wizard.getByText('Operation: complete', { exact: true }).waitFor();
  await wizard.getByRole('heading', { name: 'Developer handoff' }).waitFor();
  await wizard.getByRole('link', { name: 'Open exact application release' }).press('Enter');
  await wizard.getByRole('heading', { name: 'Exact application release' }).waitFor();
  const scope = new URLSearchParams(new URL(page.url()).hash.slice(13));
  assert.equal(scope.get('project'), 'alpha');
  assert.equal(scope.get('app'), 'sample');
  assert.equal(scope.get('tenant'), 'north');
  assert.equal(scope.get('release'), release.id);
  assert.equal(scope.get('environment'), 'development');
  await wizard.getByRole('link', { name: 'Open exact application environment' }).press('Enter');
  await wizard.getByRole('heading', { name: 'Exact application environment' }).waitFor();
  await wizard
    .getByText(
      'Environment platform record retrieved. This is configuration evidence, not runtime health.',
    )
    .waitFor();
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  store.close();
}
