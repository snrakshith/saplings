import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { preview } from 'vite';

import { createConsoleApp } from '../../../../platforms/podium/dist/server/app.js';
import { ConsoleStore } from '../../../../platforms/podium/dist/server/store.js';
import { parseStarterManifest } from '../../../../platforms/podium/dist/server/discovery/manifest.js';
import { verifyProductServices } from './services-flow.mjs';

const expected = {
  kingsman: ['signingKeys', 1],
  harbor: ['status', 200],
  workspace: ['linked', true],
  flags: ['enabled', true],
  analytics: ['total', 1],
  storage: ['matches', true],
  payments: ['sameOrder', true],
  billing: ['entitled', true],
  notifications: ['signatureVerified', true],
  workflows: ['status', 'completed'],
  audit: ['latestAction', 'starter.checked'],
  governance: ['imported', 1],
  operations: ['reconciled', 'succeeded'],
};

const api = spawn(
  process.execPath,
  [fileURLToPath(new URL('../../backend/dist/server.js', import.meta.url))],
  {
    env: {
      ...process.env,
      PORT: '0',
      NODE_ENV: 'development',
      SAPLINGS_CONFIG_REVIEW: 'distinct-reviewer',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  },
);
const exited = once(api, 'exit');
let startup = '';
api.stdout.on('data', (chunk) => {
  startup += String(chunk);
});
const store = new ConsoleStore(':memory:');
let browser;
let web;
let consoleServer;
try {
  await Promise.race([
    once(api.stdout, 'data', { signal: AbortSignal.timeout(10000) }),
    exited.then(([code]) => {
      throw new Error('Starter API exited with ' + code);
    }),
  ]);
  const apiPort = Number(startup.match(/http:\/\/127\.0\.0\.1:(\d+)/)?.[1]);
  assert.ok(apiPort, 'Starter API announced a loopback port');
  const apiUrl = 'http://127.0.0.1:' + apiPort;
  const discovery = await fetch(apiUrl + '/.well-known/saplings-console.json');
  assert.equal(discovery.status, 200);
  const manifest = parseStarterManifest(await discovery.json());
  assert.equal(manifest.tenant.id, 'local');
  assert.equal(Object.keys(manifest.setup).length, 11);
  web = await preview({
    configFile: false,
    root: fileURLToPath(new URL('..', import.meta.url)),
    preview: {
      host: '127.0.0.1',
      port: 0,
      proxy: { '/api': { target: apiUrl, changeOrigin: false } },
    },
  });
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const webUrl = 'http://127.0.0.1:' + web.httpServer.address().port;
  await page.goto(webUrl);
  await page.getByRole('heading', { name: 'Saplings Starter', exact: true }).waitFor();
  await page.evaluate(() => {
    window.__navigationProbe = 'preserved';
  });
  await page.getByRole('link', { name: 'Capabilities', exact: true }).click();
  assert.equal(
    await page.evaluate(() => window.__navigationProbe),
    'preserved',
    'sidebar navigation stays in the SPA',
  );
  const { capabilities } = await (await fetch(apiUrl + '/api/starter')).json();
  assert.deepEqual(capabilities.map(({ id }) => id).sort(), Object.keys(expected).sort());

  for (const capability of capabilities) {
    const [key, value] = expected[capability.id];
    await page.getByRole('button', { name: 'Run ' + capability.title, exact: true }).click();
    const card = page.locator('#' + capability.id);
    const result = card.getByRole('status');
    await result.or(card.getByRole('alert')).waitFor();
    assert.equal(await card.getByRole('alert').count(), 0, await card.innerText());
    assert.deepEqual(JSON.parse(await result.innerText())[key], value, capability.title);
  }

  await page.setViewportSize({ width: 375, height: 812 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole('link', { name: 'SDK catalog' }).click();
  await page.getByText('182 of 182 features', { exact: true }).waitFor();
  const viewport = page.getByRole('region', { name: 'SDK features' });
  await viewport.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  await page.getByRole('cell', { name: 'SAAS-020', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('cell', { name: 'SAAS-021', exact: true }).waitFor();
  await page.getByRole('searchbox').fill('SAAS-001');
  await page.getByText('1 of 182 features', { exact: true }).waitFor();
  await page.getByRole('cell', { name: 'SAAS-001', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Next', exact: true }).isDisabled(), true);
  const catalogChecks = await page.evaluate(async () => {
    const result = await fetch('/api/starter/catalog-search?q=SAAS-001');
    const invalid = await fetch('/api/starter/catalog-search?q=' + 'x'.repeat(201));
    return { status: result.status, entries: await result.json(), invalid: invalid.status };
  });
  assert.equal(catalogChecks.status, 200);
  assert.ok(catalogChecks.entries.some((entry) => entry.featureId === 'SAAS-001'));
  assert.equal(catalogChecks.invalid, 400);

  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('link', { name: 'Sign in to edit your workspace profile' }).waitFor();
  await page.getByLabel('Language').selectOption('es');
  await page.getByRole('link', { name: 'Configuración', exact: true }).waitFor();
  await page.getByLabel('Idioma').selectOption('en');
  await page.getByRole('link', { name: 'Settings', exact: true }).waitFor();
  await page.getByLabel('Color theme').selectOption('dark');
  await page.reload();
  assert.equal(await page.getByLabel('Color theme').inputValue(), 'dark');
  await page.getByLabel('Color theme').selectOption('light');
  assert.equal(
    await page.getByRole('navigation').locator('[aria-current="page"]').innerText(),
    'Settings',
  );
  await page.goto(webUrl + '/missing-page');
  await page.getByRole('heading', { name: 'Page not found' }).waitFor();

  const token = 'starter-browser-test-console-token';
  const webRoot = fileURLToPath(new URL('../../../../platforms/podium/dist/web', import.meta.url));
  consoleServer = createConsoleApp({
    store,
    token,
    webRoot,
    starterPort: apiPort,
    serviceTargets: [{ origin: apiUrl, projectId: 'saplings-starter', tenantId: 'local' }],
  }).listen(0, '127.0.0.1');
  await once(consoleServer, 'listening');
  await page.goto('http://127.0.0.1:' + consoleServer.address().port);
  await page.getByLabel('Console access token').fill(token);
  await page.getByRole('button', { name: 'Unlock console' }).click();
  await page.getByRole('heading', { name: 'Platform overview', exact: true }).waitFor();
  await page
    .getByRole('main')
    .getByRole('button', { name: 'Local workspace', exact: true })
    .click();
  await page.getByRole('heading', { name: 'Local workspace', exact: true }).waitFor();
  await page.getByText('11 of 11 SDK setup drafts saved', { exact: true }).waitFor();
  const credentials = Object.fromEntries(
    Array.from(
      startup.matchAll(/^Starter (author|reviewer|member) token (\S+)$/gm),
      ([, label, value]) => [label, value],
    ),
  );
  assert.equal(
    Object.keys(credentials).length,
    3,
    'Starter issued three distinct development credentials',
  );
  const activityPath = '/api/starter/activity';
  assert.equal((await fetch(apiUrl + activityPath)).status, 401);
  const member = await browser.newPage();
  await member.goto(webUrl + '/onboarding');
  await member.getByRole('link', { name: 'Sign in to continue' }).waitFor();
  await member.goto(webUrl + '/activity');
  await member.getByRole('link', { name: 'Sign in to view workspace activity' }).waitFor();
  await member.getByRole('link', { name: 'Sign in to view workspace activity' }).click();
  await member.getByLabel('Starter member token').fill(credentials.member);
  await member.getByRole('button', { name: 'Sign in', exact: true }).click();
  await member.getByRole('button', { name: 'Sign out' }).waitFor();
  await member.getByRole('link', { name: 'Get started', exact: true }).click();
  await member.getByRole('heading', { name: 'Get started' }).waitFor();
  await member.getByLabel('Display name').waitFor();
  await member.getByRole('link', { name: 'Settings', exact: true }).click();
  await member.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
  await member.getByLabel('Display name').fill('Starter member');
  await member.getByRole('button', { name: 'Save profile' }).click();
  await member.getByText('Workspace profile saved.').waitFor();
  await member.getByRole('link', { name: 'Capabilities', exact: true }).click();
  await member.getByRole('link', { name: 'Settings', exact: true }).click();
  await member.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
  assert.equal(await member.getByLabel('Display name').inputValue(), 'Starter member');
  await member.reload();
  assert.equal(await member.getByLabel('Display name').inputValue(), 'Starter member');
  assert.equal((await member.request.get(webUrl + activityPath)).status(), 403);
  await member.getByRole('link', { name: 'Activity', exact: true }).click();
  await member.getByText('Only workspace authors and reviewers can view activity.').waitFor();
  await member.getByRole('link', { name: 'Identity', exact: true }).click();
  await member.getByRole('button', { name: 'Sign out' }).click();
  await member.getByLabel('Starter member token').fill(credentials.reviewer);
  await member.getByRole('button', { name: 'Sign in', exact: true }).click();
  await member.getByRole('button', { name: 'Sign out' }).waitFor();
  await member.getByRole('link', { name: 'Activity', exact: true }).click();
  await member.getByText('profile.updated', { exact: true }).waitFor();
  await member.close();
  await verifyProductServices({ browser, page, webUrl, apiUrl, credentials });
  assert.deepEqual(errors, []);
  console.log(
    'Verified all 13 starter workflows, SDK catalog, console discovery, config approval, and the Miner experiment in Chromium.',
  );
} finally {
  await browser?.close();
  if (consoleServer) await new Promise((resolve) => consoleServer.close(resolve));
  store.close();
  await web?.close();
  if (api.exitCode === null) api.kill();
  await exited;
}
