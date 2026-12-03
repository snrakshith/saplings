import assert from 'node:assert/strict';
import { test } from 'vitest';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { applyGenerationPlan } from '../packages/mcp/src/apply.ts';
import { consoleScaffoldSnapshot } from '../scripts/console-scaffolds.mjs';
import { createCatalog } from '../packages/mcp/src/catalog.ts';
import { scaffoldingTools } from '../packages/mcp/src/tools/scaffolding/index.ts';

test(
  'category templates generate executable category workspaces and expose remaining scope',
  { timeout: 120000 },
  async () => {
    const root = fileURLToPath(new URL('../', import.meta.url));
    const tools = scaffoldingTools(createCatalog(consoleScaffoldSnapshot(root)));
    const list = tools.find((tool) => tool.name === 'list_category_templates');
    const create = tools.find((tool) => tool.name === 'create_category_application');
    const categories = await list.run({});
    assert.equal(categories.length, 10);
    for (const category of categories) {
      const plan = await create.run({
        name: 'category-demo',
        category: category.id,
        foundation: 'local',
      });
      const paths = plan.files.map(({ path }) => path);
      assert.equal(paths.length, new Set(paths).size);
      assert.ok(paths.includes('pnpm-workspace.yaml'));
      assert.ok(paths.includes('apps/api/server.mjs'));
      assert.ok(paths.includes('packages/domain/index.mjs'));
      assert.equal(paths.includes('apps/web/src/main.jsx'), category.layout === 'web');
      assert.equal(paths.includes('apps/mobile/App.js'), category.layout === 'mobile');
      assert.ok(plan.files.every(({ content }) => !content.includes('__SAPLINGS_SDK_VERSION__')));
      const parent = mkdtempSync(join(root, '.category-test-'));
      try {
        const dest = join(parent, 'app');
        await applyGenerationPlan(plan, dest);
        const result = spawnSync(
          process.execPath,
          ['--test', 'apps/api/server.test.mjs', 'packages/domain/domain.test.mjs'],
          {
            cwd: dest,
            encoding: 'utf8',
            timeout: 20000,
          },
        );
        assert.equal(result.status, 0, category.id + ': ' + result.stdout + result.stderr);
      } finally {
        rmSync(parent, { recursive: true, force: true });
      }
      const evidence = JSON.parse(
        plan.files.find(({ path }) => path === 'docs/saas-category-plan.json').content,
      );
      assert.equal(evidence.category.id, category.id);
      assert.equal(evidence.productionReady, false);
      assert.ok(plan.notes.some((note) => note.includes(category.remaining)));
    }
    assert.throws(() => create.run({ name: 'demo', category: '../unsafe' }));
  },
);

test('web categories default to the mature starter runtime without duplicating its source', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const tools = scaffoldingTools(createCatalog(consoleScaffoldSnapshot(root)));
  const list = tools.find((tool) => tool.name === 'list_category_templates');
  const create = tools.find((tool) => tool.name === 'create_category_application');
  const categories = await list.run({});
  for (const category of categories.filter(({ layout }) => layout === 'web')) {
    const plan = await create.run({ name: 'mature-demo', category: category.id });
    const files = new Map(plan.files.map(({ path, content }) => [path, content]));
    assert.ok(files.has('apps/api/src/deployment/runtime.ts'));
    assert.ok(files.has('apps/api/src/features/category.ts'));
    assert.ok(files.has('apps/web/src/features/category/CategoryPage.tsx'));
    assert.ok(files.has('apps/api/src/services/miner-routes.ts'));
    assert.ok(files.has('deploy/compose.yaml'));
    assert.ok(files.has('packages/domain/index.mjs'));
    assert.match(files.get('apps/api/src/features/category-definition.ts'), /@mature-demo\/domain/);
    assert.match(files.get('apps/web/src/app/routes.ts'), /CategoryPage/);
    assert.equal(JSON.parse(files.get('docs/saas-category-plan.json')).foundation, 'starter');
    assert.ok(plan.files.length <= 160);
    assert.ok(Buffer.byteLength(JSON.stringify(plan)) < 1024 * 1024);
    const parent = mkdtempSync(join(root, '.mature-category-'));
    try {
      await applyGenerationPlan(plan, join(parent, 'app'));
      const result = spawnSync(process.execPath, ['--test', 'packages/domain/domain.test.mjs'], {
        cwd: join(parent, 'app'),
        encoding: 'utf8',
        timeout: 20000,
      });
      assert.equal(result.status, 0, category.id + ': ' + result.stdout + result.stderr);
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  }
});
