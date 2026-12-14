import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ConsoleStore } from '../dist/server/store.js';
import { createConsoleApp } from '../dist/server/app.js';
const store = new ConsoleStore(':memory:');
const admin = randomBytes(32).toString('hex'),
  editor = randomBytes(32).toString('hex'),
  operator = randomBytes(32).toString('hex');
const project = 'batch14-release';
const grants = [
  ['editor', editor],
  ['operator', operator],
].map(([role, token]) => ({
  id: 'batch14-' + role,
  role,
  projects: [project],
  environments: ['shared'],
  tokenSha256: createHash('sha256').update(token).digest('hex'),
}));
store.addProject({ id: project, name: 'Batch 14 release' });
store.developerTeams.create(
  project,
  { id: 'local-admin', role: 'admin', projects: [] },
  { id: 'platform', name: 'Platform' },
);
const server = createConsoleApp({
  store,
  token: admin,
  operators: grants,
  webRoot: fileURLToPath(new URL('../dist/web/', import.meta.url)),
}).listen(0, '127.0.0.1');
let browser;
try {
  await once(server, 'listening');
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function open(token) {
    const context = await browser.newContext(),
      page = await context.newPage();
    page.on('dialog', (d) => d.accept());
    await page.goto(origin);
    await page.getByLabel('Console access token').fill(token);
    await page.getByRole('button', { name: 'Unlock console' }).click();
    await page.getByRole('button', { name: 'Capability catalog', exact: true }).click();
    await page
      .getByRole('navigation', { name: 'Capability catalog sections' })
      .getByRole('button', { name: /scaffold/i })
      .click();
    await page.getByRole('heading', { name: 'Project software release catalog' }).waitFor();
    return { context, page };
  }
  const e = await open(editor),
    p = e.page;
  await p.getByLabel('Release application name').fill('batch14-api');
  await p.getByLabel('Owner team key').fill('platform');
  await p.getByLabel('Release version').fill('1.0.0');
  await p.getByLabel('Release scaffold profile').selectOption('node');
  await p.getByRole('button', { name: 'Review release generation' }).click();
  await p.getByRole('button', { name: 'Register draft release' }).click();
  await p.getByRole('heading', { name: 'batch14-api · 1.0.0' }).waitFor();
  assert.equal(await p.getByRole('button', { name: 'Publish release', exact: true }).count(), 0);
  await e.context.close();
  const o = await open(operator),
    q = o.page;
  await q.getByRole('button', { name: 'Publish release', exact: true }).click();
  await q.getByText(/platform · published/).waitFor();
  await q.getByRole('button', { name: 'Archive dependency preflight' }).click();
  await q.getByText('No active release references.').waitFor();
  await q.getByRole('button', { name: 'Archive release', exact: true }).click();
  await q.getByText(/platform · archived/).waitFor();
  await q.getByRole('button', { name: 'Release history' }).click();
  await q.getByText(/Revision 2: publish · batch14-operator/).waitFor();
  await q.getByText(/Revision 3: archive · batch14-operator/).waitFor();
  await o.context.close();
  console.log('IDP-02-047 release publish/archive browser scenario passed');
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  store.close();
}
