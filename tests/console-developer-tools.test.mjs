import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';
import { createCatalog } from '../packages/mcp/src/catalog.ts';
import { createConsoleToolRunner } from '../packages/mcp/src/console-tools.ts';
import { infrastructureTools } from '../packages/mcp/src/tools/infrastructure/index.ts';
import { scaffoldingTools } from '../packages/mcp/src/tools/scaffolding/index.ts';
import { consoleScaffoldSnapshot } from '../scripts/console-scaffolds.mjs';
import { adapterPlan } from '../console/src/web/catalog/adapter-plan.ts';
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
