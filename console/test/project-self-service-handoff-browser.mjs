import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createConsoleApp } from '../dist/server/app.js';
import { ConsoleStore } from '../dist/server/store.js';
import { planDigest } from '../dist/server/projects/provisioning/preview.js';

// In-memory acceptance-only provider. No network, no native live flag or GitHub credentials.
// Numeric receipts exercise the real registration path without claiming external qualification.
const store = new ConsoleStore(':memory:'),
  admin = randomBytes(32).toString('base64url'),
  viewer = randomBytes(32).toString('base64url');
const owner = 'example-org',
  snapshotDigest = 'b'.repeat(64),
  sourceCommit = 'a'.repeat(40),
  qualification = { 'mobile-saas': snapshotDigest };
const owners = [owner],
  files = [{ path: 'README.md', content: 'reviewed fixture source\n' }];
const engine = store.projectProvisioning.live;
const receiptFor = (input) => ({
  id: input.id === 'alpha-app' ? '101' : input.id === 'beta-app' ? '102' : '103',
  url: 'https://github.com/' + owner + '/' + input.repository,
  branch: 'main',
});
const commitFor = (input) => createHash('sha1').update(input.id).digest('hex');
const provider = {
  create: async (input, _operation, checkpoint) => {
    const receipt = receiptFor(input);
    checkpoint?.(receipt);
    return receipt;
  },
  publish: async (input, _receipt, _files, checkpoint) => {
    const commit = commitFor(input);
    checkpoint?.(commit);
    return commit;
  },
  verify: async (input, receipt, commit, actual) => {
    assert.deepEqual(receipt, receiptFor(input));
    assert.equal(commit, commitFor(input));
    assert.deepEqual(actual, files);
  },
  govern: async (input) => {
    if (input.id === 'failed-app') throw Error('fixture governance unavailable');
  },
  verifyPolicy: async () => {},
};
async function register(id, name) {
  const input = {
    id,
    name,
    category: 'mobile-saas',
    foundation: 'local',
    owner,
    repository: id,
    visibility: 'private',
  };
  const preview = {
    id: randomUUID(),
    input,
    sourceCommit,
    snapshotDigest,
    digest: planDigest(input, snapshotDigest, sourceCommit, files),
    manifest: [],
    expiresAt: Date.now() + 60000,
  };
  const key = randomUUID();
  let op = engine.submit('local-admin', key, preview, files, owners, qualification);
  for (let i = 0; i < 5 && op.state === 'queued'; i++)
    op = await engine.advance('local-admin', op.id, provider, owners, qualification);
  assert.equal(engine.replay('local-admin', key, preview.id, preview.digest, owners).id, op.id);
  return op;
}
let server, browser;
try {
  const alpha = await register('alpha-app', 'Alpha fixture'),
    beta = await register('beta-app', 'Beta fixture'),
    failed = await register('failed-app', 'Failed fixture');
  assert.equal(alpha.state, 'succeeded');
  assert.equal(beta.state, 'succeeded');
  assert.equal(failed.state, 'reconciliation_required');
  assert.deepEqual(
    store
      .projects()
      .map((p) => p.id)
      .sort(),
    ['alpha-app', 'beta-app'],
  );
  assert.equal(
    store.catalogComponents.repositoryEvidence('alpha-app', 'alpha-app').repositoryId,
    '101',
  );
  assert.equal(
    store.catalogComponents.repositoryEvidence('beta-app', 'beta-app').repositoryId,
    '102',
  );
  server = createConsoleApp({
    store,
    token: admin,
    webRoot: fileURLToPath(new URL('../dist/web/', import.meta.url)),
    projectProvisioningOwners: owners,
    projectProvisioningMock: true,
    operators: [
      {
        id: 'alpha-viewer',
        role: 'viewer',
        projects: ['alpha-app'],
        environments: ['shared'],
        tokenSha256: createHash('sha256').update(viewer).digest('hex'),
      },
    ],
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const request = (token, path) =>
    fetch(origin + '/api' + path, { headers: { authorization: 'Bearer ' + token } });
  assert.equal((await request(viewer, '/projects/beta-app/provisioning')).status, 403);
  assert.equal(
    (await request(viewer, '/projects/beta-app/catalog-components/beta-app/repository-evidence'))
      .status,
    403,
  );
  assert.equal(
    (await (await request(viewer, '/projects/alpha-app/provisioning')).json()).repository.id,
    '101',
  );
  assert.equal(await (await request(admin, '/projects/failed-app/provisioning')).json(), null);
  assert.equal(
    (await request(viewer, '/project-provisioning/operations/' + failed.id)).status,
    403,
  );
  // Unconfigured live provider must not fall back to some other repository for refresh.
  await assert.rejects(
    store.catalogComponents.refreshRepositoryEvidence('alpha-app', 'alpha-app', 'local-admin', {
      revision: 1,
      commit: alpha.commit,
    }),
  );
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  const page = await browser.newPage(),
    errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name) => page.getByRole('button', { name, exact: true });
  await page.goto(origin);
  await page.getByLabel('Console access token', { exact: true }).fill(admin);
  await button('Unlock console').press('Enter');
  await button('New project').press('Enter');
  const history = page
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: 'example-org/alpha-app — succeeded' }) });
  await history
    .getByRole('button', { name: 'Open registered project and catalog', exact: true })
    .press('Enter');
  const overview = page.getByRole('region', { name: 'Provisioned project overview' });
  await overview.getByRole('heading', { name: 'Provisioned project: Alpha fixture' }).waitFor();
  await overview
    .getByRole('button', { name: 'Open existing application onboarding' })
    .press('Enter');
  await page.getByRole('region', { name: 'Golden-path application wizard' }).waitFor();
  await overview
    .getByRole('button', { name: 'Open quality and security readiness' })
    .press('Enter');
  let fault = true;
  await page.route('**/api/projects/beta-app/provisioning', async (route) => {
    if (fault) {
      fault = false;
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Fixture overview unavailable' }),
      });
    } else await route.continue();
  });
  await page.getByLabel('Workspace project', { exact: true }).selectOption('beta-app');
  await overview.getByRole('alert').filter({ hasText: 'Fixture overview unavailable' }).waitFor();
  assert.equal(
    await page.getByRole('heading', { name: 'Provisioned project: Alpha fixture' }).count(),
    0,
  );
  await overview.getByRole('button', { name: 'Retry project overview' }).press('Enter');
  await overview.getByRole('heading', { name: 'Provisioned project: Beta fixture' }).waitFor();
  assert.equal(
    await overview
      .getByRole('link', { name: receiptFor({ id: 'beta-app', repository: 'beta-app' }).url })
      .count(),
    1,
  );
  assert.equal(
    await overview.getByRole('link', { name: 'https://github.com/example-org/alpha-app' }).count(),
    0,
  );
  await button('New project').press('Enter');
  const failure = page
    .locator('details')
    .filter({
      has: page.locator('summary', { hasText: 'example-org/failed-app — reconciliation_required' }),
    });
  await failure.getByText('Operator investigation required;', { exact: false }).waitFor();
  assert.equal(
    await failure.getByRole('button', { name: 'Open registered project and catalog' }).count(),
    0,
  );
  assert.deepEqual(errors, []);
  const scoped = await browser.newPage();
  await scoped.goto(origin);
  await scoped.getByLabel('Console access token', { exact: true }).fill(viewer);
  await scoped.getByRole('button', { name: 'Unlock console', exact: true }).press('Enter');
  await scoped.getByRole('button', { name: 'Capability catalog', exact: true }).press('Enter');
  await scoped.getByRole('heading', { name: 'Provisioned project: Alpha fixture' }).waitFor();
  assert.deepEqual(
    await scoped
      .getByLabel('Workspace project', { exact: true })
      .locator('option')
      .evaluateAll((options) => options.map((o) => o.value)),
    ['alpha-app'],
  );
  assert.equal(
    await scoped.getByRole('heading', { name: 'Provisioned project: Beta fixture' }).count(),
    0,
  );
  console.log(
    JSON.stringify({
      scenario: 'registered project handoff, scoped access and partial failure',
      status: 'passed',
      provider: 'in-memory fixture',
    }),
  );
} finally {
  await browser?.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  store.close();
}
