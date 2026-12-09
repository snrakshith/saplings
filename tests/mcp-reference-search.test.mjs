import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createConsoleToolRunner } from '../packages/mcp/src/console-tools.ts';

test('reference search indexes bundled README content and adapter metadata, with bounded pages', async () => {
  const packageEntry = (name, readme) => ({
    name,
    version: '1.0.0',
    description: 'Package guide',
    exports: ['.'],
    dependencies: {},
    readme,
  });
  const run = createConsoleToolRunner({
    packages: [
      packageEntry('@saplings/a', 'Configure durable queue'),
      packageEntry('@saplings/b', 'Durable queue examples'),
    ],
    adapters: [
      {
        id: 'fixture-queue',
        category: 'queue',
        status: 'implemented',
        package: '@saplings/a',
        entry: '.',
        scope: 'tenant',
        liveVerified: false,
      },
    ],
  });
  const first = await run('search_reference', {
    kind: 'documentation',
    query: 'durable queue',
    limit: 1,
  });
  assert.equal(first.total, 2);
  assert.equal(first.items[0].id, '@saplings/a');
  assert.equal(first.next, 1);
  const next = await run('search_reference', {
    kind: 'documentation',
    query: 'durable queue',
    limit: 1,
    offset: 1,
  });
  assert.equal(next.items[0].id, '@saplings/b');
  assert.equal(next.next, null);
  const integrations = await run('search_reference', { kind: 'integration', query: 'queue' });
  assert.equal(integrations.items[0].id, 'fixture-queue');
  assert.equal(integrations.items[0].liveVerified, false);
  await assert.rejects(
    run('search_reference', { kind: 'documentation', query: 'queue', offset: -1 }),
  );
  await assert.rejects(run('search_reference', { kind: 'private', query: 'queue' }));
});
