import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ConsoleStore } from '../dist/server/store.js';
import { createConsoleApp } from '../dist/server/app.js';
const store = new ConsoleStore(':memory:');
store.addProject({ id: 'p', name: 'Team project' });
const admin = randomBytes(32).toString('hex'),
  owner = randomBytes(32).toString('hex'),
  member = randomBytes(32).toString('hex');
const operators = [
  ['owner', owner],
  ['member', member],
].map(([id, token]) => ({
  id,
  role: 'editor',
  projects: ['p'],
  environments: ['shared'],
  tokenSha256: createHash('sha256').update(token).digest('hex'),
}));
const server = createConsoleApp({
  store,
  token: admin,
  operators,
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
    await page.getByRole('heading', { name: 'Developer team administration' }).waitFor();
    return { context, page };
  }
  const o = await open(owner),
    p = o.page;
  await p.getByLabel('Team key', { exact: true }).fill('platform');
  await p.getByLabel('Team name', { exact: true }).fill('Platform');
  await p.getByRole('button', { name: 'Create developer team' }).click();
  await p.getByLabel('Invite principal').fill('member');
  await p.getByRole('button', { name: 'Issue team invitation' }).click();
  const secret = p.getByRole('region', { name: 'One-time invitation' });
  await secret.waitFor();
  const id = (await secret.getByText(/^Invitation ID:/).textContent()).split(': ')[1],
    token = (await secret.getByText(/^Invitation token:/).textContent()).split(': ')[1];
  const m = await open(member),
    q = m.page;
  await q.getByLabel('Invitation team key').fill('platform');
  await q.getByLabel('Invitation ID', { exact: true }).fill(id);
  await q.getByLabel('Invitation token', { exact: true }).fill(token);
  await q.getByRole('button', { name: 'Accept invitation' }).click();
  await q.getByText('Effective permissions: read', { exact: true }).waitFor();
  assert.equal(await q.getByRole('button', { name: 'Export access review' }).count(), 0);
  await p.getByRole('button', { name: 'Open team Platform' }).click();
  await p.getByLabel('Target team member').selectOption('member');
  await p.getByRole('button', { name: 'Remove team member' }).click();
  await p.getByText('member · member', { exact: true }).waitFor({ state: 'detached' });
  const denied = await q.request.get(origin + '/api/projects/p/developer-teams/platform', {
    headers: { Authorization: 'Bearer ' + member },
  });
  assert.equal(denied.status(), 403);
  await m.context.close();
  await o.context.close();
  console.log('Team browser acceptance passed');
} finally {
  await browser?.close();
  await new Promise((r) => server.close(r));
  store.close();
}
