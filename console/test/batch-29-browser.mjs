import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createConsoleApp } from '../dist/server/app.js';
import { ConsoleStore } from '../dist/server/store.js';
import { evidenceFixture } from '../fixtures/scorecard-fixture.mjs';

const fixture = evidenceFixture(),
  now = Date.now();
const store = new ConsoleStore(':memory:', [
  {
    id: 'local-test',
    source: 'runner',
    publicKey: fixture.publicKey,
    validFrom: now - 86400000,
    validUntil: now + 86400000,
  },
]);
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('http://127.0.0.1:' + server.address().port);
  await page.getByLabel('Console access token').fill(token);
  await button('Unlock console').click();
  await button('New project').click();
  await page.getByLabel('Name', { exact: true }).fill('Batch 29');
  await page.getByLabel('Key', { exact: true }).fill('batch-29');
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Onboard a tenant' }).waitFor();
  const editor = {
    id: 'fixture-editor',
    role: 'editor',
    projects: ['batch-29'],
    environments: ['staging'],
  };
  const reviewer = { ...editor, id: 'fixture-reviewer', role: 'operator' };
  const rule = {
    metric: 'coverage.lines',
    source: 'runner',
    context: 'unit',
    threshold: 80,
    maxAgeMs: 60000,
    maxRegression: 5,
  };
  const d = store.scorecards.draft(editor, 'batch-29', 'staging', { expected: 0, rules: [rule] });
  store.scorecards.approve(reviewer, 'batch-29', 'staging', {
    revision: d.revision,
    digest: d.digest,
  });
  for (const [letter, covered, age] of [
    ['a', 85, 1000],
    ['b', 60, 1000],
    ['d', 90, 120000],
  ]) {
    const artifact = JSON.stringify({
      total: Object.fromEntries(
        ['lines', 'branches', 'functions', 'statements'].map((name) => [
          name,
          { covered, total: 100 },
        ]),
      ),
    });
    const envelope = fixture.envelope(
      {
        project: 'batch-29',
        environment: 'staging',
        commit: letter.repeat(40),
        source: 'runner',
        context: 'unit',
        keyId: 'local-test',
        observedAt: now - age,
        expiresAt: now + 300000,
      },
      artifact,
    );
    store.scorecards.ingest(reviewer, 'batch-29', 'staging', envelope);
  }
  await button('Capability catalog').click();
  await page
    .getByRole('navigation', { name: 'Capability catalog sections' })
    .getByRole('button', { name: /readiness/i })
    .click();
  const panel = page.getByRole('region', { name: 'Project quality scorecards' });
  await panel.getByLabel('Environment').selectOption('staging');
  for (const [letter, result, state] of [
    ['a', 'passed', 'passed'],
    ['b', 'failed', 'failed'],
    ['c', 'unknown', 'missing'],
    ['d', 'unknown', 'stale'],
  ]) {
    await panel.getByLabel('Exact commit SHA').fill(letter.repeat(40));
    await panel.getByRole('button', { name: 'Evaluate commit' }).click();
    await panel.getByRole('heading', { name: 'Advisory result: ' + result, exact: true }).waitFor();
    await panel
      .getByRole('row')
      .filter({ hasText: 'coverage.lines' })
      .getByRole('cell')
      .filter({ hasText: state })
      .waitFor();
  }
  // Changing release or date scope must not leave historical charts from the former report.
  await panel.getByRole('button', { name: 'Trend', exact: true }).click();
  await panel
    .getByRole('table', { name: 'Comparable historical observations (up to 50)' })
    .waitFor();
  await panel.getByLabel('Release ID').fill('11111111-1111-4111-8111-111111111111');
  await panel
    .getByRole('table', { name: 'Comparable historical observations (up to 50)' })
    .waitFor({ state: 'hidden' });
  await panel.getByRole('button', { name: 'Evaluate commit' }).click();
  await panel.getByRole('heading', { name: 'Advisory result: unknown', exact: true }).waitFor();
  await panel.getByRole('button', { name: 'Trend', exact: true }).click();
  await panel
    .getByRole('table', { name: 'Comparable historical observations (up to 50)' })
    .waitFor();
  await panel.getByLabel('Report from (UTC)').fill('2026-01-01');
  await panel
    .getByRole('table', { name: 'Comparable historical observations (up to 50)' })
    .waitFor({ state: 'hidden' });
  assert.deepEqual(errors, []);
  console.log('Batch 29 scorecard browser acceptance passed');
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  store.close();
}
