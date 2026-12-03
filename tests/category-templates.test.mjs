import assert from 'node:assert/strict';
import { test } from 'vitest';
import { fileURLToPath } from 'node:url';
import { consoleScaffoldSnapshot } from '../scripts/console-scaffolds.mjs';
import { createCatalog } from '../packages/mcp/src/catalog.ts';
import { scaffoldingTools } from '../packages/mcp/src/tools/scaffolding/index.ts';

test('category templates reuse canonical executable bases and expose remaining scope', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const tools = scaffoldingTools(createCatalog(consoleScaffoldSnapshot(root)));
  const list = tools.find((tool) => tool.name === 'list_category_templates');
  const create = tools.find((tool) => tool.name === 'create_category_application');
  const categories = await list.run({});
  assert.equal(categories.length, 10);
  for (const category of categories) {
    const plan = await create.run({ name: 'category-demo', category: category.id });
    const paths = plan.files.map(({ path }) => path);
    assert.equal(paths.length, new Set(paths).size);
    assert.ok(paths.some((path) => path.endsWith('package.json')));
    const evidence = JSON.parse(
      plan.files.find(({ path }) => path === 'docs/saas-category-plan.json').content,
    );
    assert.equal(evidence.category.id, category.id);
    assert.equal(evidence.productionReady, false);
    assert.ok(plan.notes.some((note) => note.includes(category.remaining)));
  }
  assert.throws(() => create.run({ name: 'demo', category: '../unsafe' }));
});
