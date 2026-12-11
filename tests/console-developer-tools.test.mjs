import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { mkdtemp, realpath, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createReviewedScaffoldInstaller } from '../packages/mcp/src/reviewed-scaffold.ts';
import { test } from 'vitest';
import { createCatalog } from '../packages/mcp/src/catalog.ts';
import { createConsoleToolRunner } from '../packages/mcp/src/console-tools.ts';
import { infrastructureTools } from '../packages/mcp/src/tools/infrastructure/index.ts';
import { scaffoldingTools } from '../packages/mcp/src/tools/scaffolding/index.ts';
import { consoleScaffoldSnapshot } from '../scripts/console-scaffolds.mjs';
import { adapterPlan } from '../platforms/podium/src/web/catalog/adapter-plan.ts';
import { buildConsoleCatalog } from '../scripts/console-catalog.mjs';
import { saasFeatures, securityScanners } from '../packages/catalog/src/index.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
test('console snapshot works with the canonical MCP application tools', async () => {
  const snapshot = consoleScaffoldSnapshot(root);
  const tools = scaffoldingTools(createCatalog(snapshot));
  const list = tools.find((tool) => tool.name === 'list_scaffolds');
  const create = tools.find((tool) => tool.name === 'create_application');
  const profiles = await list.run({});
  assert.deepEqual(
    profiles.map((profile) => profile.id),
    snapshot.scaffolds.map((profile) => profile.id),
  );
  for (const { id } of profiles) {
    const plan = await create.run({ profile: id, name: 'saplings-console-preview' });
    assert.ok(plan.files.length > 1);
    assert.equal(new Set(plan.files.map((file) => file.path)).size, plan.files.length);
    assert.ok(plan.files.some((file) => file.path.endsWith('package.json')));
  }
});
test('adapter plans cover the declared setup contract and reject raw values and unknown bindings', () => {
  const { adapterSetups } = buildConsoleCatalog(root, saasFeatures, securityScanners);
  assert.ok(adapterSetups.length > 0);
  for (const setup of adapterSetups) {
    const bindings = Object.fromEntries(setup.requiredBindings.map((key) => [key, 'host:example']));
    const plan = adapterPlan(setup, 'staging', bindings);
    assert.deepEqual(plan.bindings, bindings);
    assert.equal(plan.verified, false);
    assert.throws(() => adapterPlan(setup, 'unknown', bindings));
    assert.throws(() => adapterPlan(setup, 'staging', { ...bindings, unexpected: 'host:example' }));
    if (setup.requiredBindings.length) {
      assert.throws(() =>
        adapterPlan(setup, 'staging', { ...bindings, [setup.requiredBindings[0]]: 'raw-value' }),
      );
      assert.throws(() => adapterPlan(setup, 'staging', {}));
      for (const invalid of [['env:FIXTURE'], 1, null, { toString: () => 'env:FIXTURE' }]) {
        assert.throws(() =>
          adapterPlan(setup, 'staging', { ...bindings, [setup.requiredBindings[0]]: invalid }),
        );
      }
      assert.throws(() => adapterPlan(setup, 'staging', null));
      assert.throws(() => adapterPlan(setup, 'staging', []));
    }
  }
});

test('infrastructure plans reuse the canonical MCP reference assets', async () => {
  const snapshot = consoleScaffoldSnapshot(root);
  const tools = infrastructureTools(createCatalog(snapshot));
  assert.equal(tools.length, 13);
  for (const tool of tools) {
    const plan = await tool.run({});
    assert.ok(plan.files.length);
    assert.equal(new Set(plan.files.map((file) => file.path)).size, plan.files.length);
  }
  const aws = await tools.find((tool) => tool.name === 'generate_aws_infra').run({});
  assert.deepEqual(aws.files, snapshot.templates.aws);
  assert.ok(aws.commands.every((command) => !command.includes('apply')));
});

test('console developer tools generate canonical customized plans and deny local execution', async () => {
  const snapshot = consoleScaffoldSnapshot(root);
  const run = createConsoleToolRunner(snapshot);
  const tools = scaffoldingTools(createCatalog(snapshot));
  const input = { profile: 'node', name: 'custom-console-app' };
  const expected = await tools.find((tool) => tool.name === 'create_application').run(input);
  assert.deepEqual(await run('create_application', input), expected);
  await assert.rejects(run('create_application', { ...input, name: '../escape' }));
  await assert.rejects(run('create_application', { ...input, extra: true }));
  await assert.rejects(run('apply_plan', {}));
  const results = await run('search_capabilities', { query: 'billing', limit: 5 });
  assert.ok(Array.isArray(results) && results.length <= 5);
});

test('reviewed scaffold installation regenerates the exact plan and never overwrites or runs commands', async () => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'saplings-console-review-')));
  const runner = createConsoleToolRunner(consoleScaffoldSnapshot(root));
  const installer = createReviewedScaffoldInstaller(directory, runner);
  const args = { profile: 'node', name: 'reviewed-console-app' };
  try {
    const review = await installer.review('create_application', args);
    await assert.rejects(installer.apply('create_application', args, '0'.repeat(64), args.name));
    await assert.rejects(installer.apply('create_application', args, review.digest, 'wrong'));
    await assert.rejects(installer.review('apply_plan', args));
    await assert.rejects(installer.review('create_application', { ...args, name: '../escape' }));
    const applied = await installer.apply('create_application', args, review.digest, args.name);
    assert.equal(applied.executed, false);
    assert.deepEqual(
      applied.files,
      review.plan.files.map((file) => file.path),
    );
    for (const file of review.plan.files)
      assert.equal(await readFile(join(directory, args.name, file.path), 'utf8'), file.content);
    // Simulate a user edit to an existing scaffold. Rejected installation must preserve it.
    const editedPath = join(directory, args.name, review.plan.files[0].path);
    const editedContent = 'user-owned content; do not overwrite\n';
    await writeFile(editedPath, editedContent, 'utf8');
    await assert.rejects(installer.apply('create_application', args, review.digest, args.name));
    assert.equal(await readFile(editedPath, 'utf8'), editedContent);
    for (const file of review.plan.files.slice(1))
      assert.equal(await readFile(join(directory, args.name, file.path), 'utf8'), file.content);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('grounded developer guidance is bounded, source-backed and never grants executable tools', async () => {
  const run = createConsoleToolRunner(consoleScaffoldSnapshot(root));
  const result = await run('prepare_developer_guidance', {
    question: 'How should I set up billing?',
    topic: 'billing',
  });
  assert.ok(result.sources.length > 0);
  assert.ok(result.sources.every((row) => /^SAAS-\d+$/.test(row.id)));
  assert.ok(Buffer.byteLength(result.prompt) <= 4096);
  assert.equal(result.readOnly, true);
  assert.equal(result.requiresConfirmation, true);
  await assert.rejects(
    run('prepare_developer_guidance', { question: 'x', topic: 'not-a-real-feature-xyz' }),
  );
  await assert.rejects(
    run('prepare_developer_guidance', { question: 'x', topic: 'billing', tenant: 'other' }),
  );
});
