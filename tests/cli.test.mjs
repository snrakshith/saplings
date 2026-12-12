import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';

const executable = fileURLToPath(new URL('../packages/cli/dist/index.js', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [executable, ...args], { encoding: 'utf8' });

test('the sapling executable exposes catalog, readiness, and quality commands', () => {
  assert.match(run('--help').stdout, /quality/);
  assert.ok(JSON.parse(run('catalog').stdout).saasFeatures.length);
  assert.ok(JSON.parse(run('doctor').stdout).warnings.length);
  assert.match(run('quality', '--help').stdout, /sapling quality run/);
  const suites = run('quality', 'list');
  assert.equal(suites.status, 0, suites.stderr);
  assert.match(suites.stdout, /Backend suites:/);
  assert.match(suites.stdout, /Frontend suites:/);
  assert.match(run('quality', 'legacy', 'list').stdout, /performance/i);
  assert.match(run('quality', 'legacy', '--help').stdout, /sapling quality legacy run/);
  const invalid = run('quality', 'unknown');
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /Unknown command/);
});

test('the unified CLI writes and reads a dry-run report', () => {
  const outputDir = mkdtempSync(join(tmpdir(), 'sapling-cli-'));
  try {
    const configFile = join(outputDir, 'quality.json');
    writeFileSync(
      configFile,
      JSON.stringify({
        name: 'cli-test',
        environment: 'local',
        outputDir,
        frontend: { baseUrl: 'http://127.0.0.1:5173', routes: ['/'] },
        profiles: { pr: ['frontend:accessibility'] },
      }),
    );
    const checked = run('quality', 'run', '--config', configFile, '--dry-run');
    assert.equal(checked.status, 0, checked.stderr);
    const [reportDir] = readdirSync(outputDir, { withFileTypes: true }).filter((f) =>
      f.isDirectory(),
    );
    const reportFile = join(outputDir, reportDir.name, 'report.json');
    const printed = run('quality', 'report', '--file', reportFile);
    assert.equal(printed.status, 0, printed.stderr);
    const report = JSON.parse(printed.stdout);
    assert.deepEqual(report, JSON.parse(readFileSync(reportFile, 'utf8')));
    assert.equal(report.results[0].suite, 'frontend:accessibility');
    assert.equal(report.results[0].status, 'skipped');
  } finally {
    rmSync(outputDir, { recursive: true, force: true });
  }
});

test('expansion CLI returns preview-only plans and rejects invalid profiles', () => {
  const listing = run('expansion', 'list');
  assert.equal(listing.status, 0, listing.stderr);
  assert.equal(JSON.parse(listing.stdout).candidates.length, 50);
  const planned = run('expansion', 'plan', 'ai-saas');
  assert.equal(planned.status, 0, planned.stderr);
  const plan = JSON.parse(planned.stdout);
  assert.equal(plan.previewOnly, true);
  assert.equal(plan.qualified, false);
  assert.equal(plan.candidates.at(-1).id, 'ai-gateway');
  assert.equal(run('expansion', 'plan', 'unknown').status, 1);
});

test('CLI materializes a category template without overwriting an existing directory', () => {
  const parent = mkdtempSync(join(tmpdir(), 'saplings-template-'));
  try {
    const list = run('templates', 'list');
    assert.equal(list.status, 0, list.stderr);
    const categories = JSON.parse(list.stdout)
      .map(({ id }) => id)
      .sort();
    const manifest = JSON.parse(
      readFileSync(new URL('../platforms/podium/templates/manifest.json', import.meta.url), 'utf8'),
    );
    assert.deepEqual(categories, manifest.categories.map(({ id }) => id).sort());
    for (const removed of [
      'project-management',
      'white-label-saas',
      'ai-saas',
      'b2b-saas',
      'b2c-saas',
      'data-analytics-saas',
      'enterprise-saas',
    ]) {
      assert.ok(!categories.includes(removed));
      assert.notEqual(
        run(
          'create',
          '--template',
          removed,
          '--path',
          join(parent, removed),
          '--name',
          removed,
          '--confirm',
        ).status,
        0,
      );
    }
    const dest = join(parent, 'app');
    const args = [
      'create',
      '--template',
      'internal-enterprise-tools',
      '--path',
      dest,
      '--name',
      'demo-app',
    ];
    assert.notEqual(run(...args).status, 0);
    const created = run(...args, '--confirm');
    assert.equal(created.status, 0, created.stderr);
    assert.match(readFileSync(join(dest, 'pnpm-workspace.yaml'), 'utf8'), /apps\/\*/);
    assert.equal(JSON.parse(readFileSync(join(dest, 'package.json'), 'utf8')).name, 'demo-app');
    assert.notEqual(run(...args, '--confirm').status, 0);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test('delivery reader uses only canonical scoped GETs and denies invalid hosts or views', async () => {
  const { deliveryReader } = await import('../packages/cli/dist/delivery-read.js');
  const env = {
    PODIUM_URL: 'https://podium.example.test',
    PODIUM_TOKEN: 'fixture-token',
    PODIUM_PROJECT: 'alpha',
    PODIUM_TENANT: 'one',
    PODIUM_ENVIRONMENT: 'staging',
  };
  const calls = [],
    read = deliveryReader(env, 'flow', async (url, init) => {
      calls.push({ url: String(url), init });
      return Response.json({ counts: [], activity: [] });
    });
  await read('dashboard');
  await read('inventory');
  assert.equal(calls.length, 2);
  assert.equal(
    calls[0].url,
    'https://podium.example.test/api/projects/alpha/tenants/one/environments/staging/delivery-platform/runtime/flow/dashboard',
  );
  assert.equal(
    calls[1].url,
    'https://podium.example.test/api/projects/alpha/tenants/one/environments/staging/delivery-platform/runtime/flow',
  );
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.redirect, 'error');
  assert.throws(() => read('approve'));
  assert.throws(() => deliveryReader({ ...env, PODIUM_URL: 'http://remote.test' }, 'flow'));
  assert.throws(() => deliveryReader({ ...env, PODIUM_TENANT: '../foreign' }, 'flow'));
  const denied = deliveryReader(env, 'flow', async () => new Response(null, { status: 403 }));
  await assert.rejects(denied('dashboard'), /denied/);
  const large = deliveryReader(env, 'flow', async () =>
    Response.json({ data: 'x'.repeat(1024 * 1024) }),
  );
  await assert.rejects(large('dashboard'), /limit/);
});
