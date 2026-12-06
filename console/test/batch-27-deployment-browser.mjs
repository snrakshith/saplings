import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createConsoleApp } from '../dist/server/app.js';
import { ConsoleStore } from '../dist/server/store.js';
import { createMockDeploymentProvider, deploymentKey } from '@saplings/infra';
import { createConsoleToolRunner } from '@saplings/mcp';
import { createInfrastructureOperations } from '../dist/server/infrastructure-operations.js';
import {
  createBatch27Fixture,
  fixtureBinding,
  fixtureTarget,
  secretSentinel,
} from '../fixtures/infrastructure-batch27.mjs';

const store = new ConsoleStore(':memory:');
const admin = randomBytes(32).toString('base64url'),
  editor = randomBytes(32).toString('base64url'),
  operator = randomBytes(32).toString('base64url');
const digest = (x) => createHash('sha256').update(x).digest('hex');
const deployment = createMockDeploymentProvider();
const ops = createBatch27Fixture(Date.now);
const infrastructureOperations = createInfrastructureOperations(
  [{ ...fixtureBinding, readers: ['operator-a', 'editor-a'], rotators: ['operator-a'] }],
  ops.transport,
);
const webRoot = fileURLToPath(new URL('../dist/web/', import.meta.url));
const server = createConsoleApp({
  store,
  token: admin,
  webRoot,
  infrastructureProvider: deployment.provider,
  infrastructureOperations,
  operators: [
    { id: 'editor-a', role: 'editor', projects: ['alpha'], tokenSha256: digest(editor) },
    { id: 'operator-a', role: 'operator', projects: ['alpha'], tokenSha256: digest(operator) },
  ],
}).listen(0, '127.0.0.1');
let browser;
try {
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  store.addProject({ id: 'alpha', name: 'Alpha' });
  const plan = await createConsoleToolRunner()('create_application', {
    name: 'sample',
    profile: 'node',
  });
  const releaseDigest = digest(JSON.stringify(plan));
  // Fixture-only registry maps independently published releases to immutable mock image digests.
  const images = [];
  for (const [version, hex] of [
    ['1.0.0', 'a'],
    ['2.0.0', 'b'],
  ]) {
    const draft = store.softwareReleases.create(
      'alpha',
      'editor-a',
      {
        name: 'sample',
        version,
        owner: 'platform',
        profile: 'node',
        digest: releaseDigest,
        fileCount: plan.files.length,
      },
      plan,
    );
    const published = store.softwareReleases.transition(
      'alpha',
      draft.id,
      'operator-a',
      1,
      'publish',
    );
    assert.equal(published.status, 'published');
    images.push('registry.example.com/sample@sha256:' + hex.repeat(64));
  }
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  const errors = [];
  async function open(token) {
    const page = await browser.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    await page.goto(origin);
    await page.getByLabel('Console access token', { exact: true }).fill(token);
    await page.getByRole('button', { name: 'Unlock console', exact: true }).click();
    await page.getByRole('button', { name: 'Capability catalog', exact: true }).click();
    await page.getByRole('button', { name: /Starter \/ MCP profiles/ }).click();
    const panel = page
      .locator('section.panel')
      .filter({
        has: page.getByRole('heading', {
          name: 'Infrastructure deployment lifecycle',
          exact: true,
        }),
      });
    await panel.getByLabel('Project key', { exact: true }).fill('alpha');
    await panel.getByLabel('Namespace', { exact: true }).fill('app');
    await panel.getByLabel('Workload name', { exact: true }).fill('api');
    return { page, panel };
  }
  const e = await open(editor),
    o = await open(operator);
  const button = (p, name) => p.panel.getByRole('button', { name, exact: true });
  const inspect = async (p) => {
    await button(p, 'Inspect target').click();
    await p.panel.getByText('Target status loaded.', { exact: true }).waitFor();
  };
  async function deploy(image) {
    await inspect(e);
    await e.panel.getByLabel('Immutable image digest', { exact: true }).fill(image);
    await button(e, 'Propose deployment').click();
    await e.panel.getByText('Deployment state: proposed', { exact: true }).waitFor();
    await inspect(o);
    await button(o, 'approve').click();
    await o.panel.getByText('Deployment state: approved', { exact: true }).waitFor();
    await button(o, 'execute').click();
    await o.panel.getByText('Deployment state: deployed', { exact: true }).waitFor();
  }
  await deploy(images[0]);
  await deploy(images[1]);
  await inspect(e);
  await button(e, 'rollback').click();
  await e.panel.getByText('Deployment state: proposed', { exact: true }).waitFor();
  await inspect(o);
  await button(o, 'approve').click();
  await o.panel.getByText('Deployment state: approved', { exact: true }).waitFor();
  await button(o, 'execute').click();
  await o.panel.getByText('Deployment state: deployed', { exact: true }).waitFor();
  const record = await store.infrastructure.get(deploymentKey(fixtureTarget));
  assert.equal(record.lastDeployed.image, images[0]);
  assert.equal(deployment.applyCount, 3);
  const evidence = o.panel.getByRole('region', { name: 'Infrastructure operations evidence' });
  await evidence.getByLabel('Operations action').selectOption('secret-evidence');
  await evidence.getByLabel('Secret reference').fill('runtime');
  await evidence.getByRole('button', { name: 'Run operations action' }).click();
  await evidence.getByText('Metadata received', { exact: true }).waitFor();
  assert.ok(!(await evidence.innerText()).includes(secretSentinel));
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  store.close();
}
