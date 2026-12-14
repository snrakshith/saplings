import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ConsoleStore } from '../dist/server/store.js';
import { createConsoleApp } from '../dist/server/app.js';
let health = 'healthy';
const host = {
  mode: 'fixture',
  async resolve(_scope, id, bindings) {
    return id === 'resend' && bindings.apiKey === 'host:fixture-key';
  },
  async probe() {
    return health;
  },
};
const store = new ConsoleStore(':memory:', undefined, host);
store.addProject({ id: 'alpha', name: 'Alpha' });
store.addTenant('alpha', { id: 'acme', name: 'Acme' }, {});
const actors = ['editor', 'operator'].map((role) => {
  const token = randomBytes(32).toString('base64url');
  return {
    token,
    id: role,
    role,
    projects: ['alpha'],
    environments: ['development'],
    tokenSha256: createHash('sha256').update(token).digest('hex'),
  };
});
const server = createConsoleApp({
  store,
  token: randomBytes(32).toString('base64url'),
  operators: actors.map(({ token, ...grant }) => grant),
  webRoot: fileURLToPath(new URL('../dist/web/', import.meta.url)),
}).listen(0, '127.0.0.1');
let browser;
try {
  await once(server, 'listening');
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  async function open(actor) {
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.getByLabel('Console access token').fill(actor.token);
    await page.getByRole('button', { name: 'Unlock console' }).click();
    await page.getByLabel('Workspace project').selectOption('alpha');
    await page.getByRole('button', { name: 'Capability catalog', exact: true }).click();
    await page.getByRole('button', { name: /^Adapter Hub/ }).click();
    const panel = page.getByRole('region', { name: 'Managed adapters' });
    await panel.getByRole('button', { name: 'Load project tenants' }).click();
    await panel.getByLabel('Tenant', { exact: true }).selectOption('acme');
    await panel.getByLabel('Search adapters').fill('resend');
    await panel.getByRole('button', { name: 'Find adapters' }).click();
    await panel.getByRole('button', { name: 'Manage' }).click();
    return { page, panel };
  }
  const author = await open(actors[0]);
  for (const [name, value] of Object.entries({
    apiKey: 'host:fixture-key',
    from: 'host:fixture-sender',
    authorize: 'host:fixture-policy',
  }))
    await author.panel.getByLabel(name, { exact: true }).fill(value);
  await author.panel.getByRole('button', { name: 'Save draft' }).click();
  await author.panel.getByText('Draft saved; independent approval required.').waitFor();
  const reviewer = await open(actors[1]);
  await reviewer.panel.getByRole('button', { name: 'Approve stored revision' }).click();
  await reviewer.panel.getByRole('button', { name: 'Run host probe' }).click();
  await reviewer.panel.getByText('active · health healthy · fixture', { exact: true }).waitFor();
  health = 'unavailable';
  await reviewer.panel.getByRole('button', { name: 'Run host probe' }).click();
  await reviewer.panel
    .getByText('degraded · health unavailable · fixture', { exact: true })
    .waitFor();
  health = 'healthy';
  await reviewer.panel.getByRole('button', { name: 'Run host probe' }).click();
  await reviewer.panel.getByText('active · health healthy · fixture', { exact: true }).waitFor();
  reviewer.page.once('dialog', (dialog) => dialog.accept());
  await reviewer.panel.getByRole('button', { name: 'Revoke configuration' }).click();
  await reviewer.panel.getByText(/revoked · health unknown/).waitFor();
  assert.equal(await reviewer.panel.getByRole('button', { name: 'Run host probe' }).count(), 0);
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  store.close();
}
