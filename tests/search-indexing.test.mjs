import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createOpenSearchIndexer } from '../packages/adapters/dist/search/opensearch.js';
import { createAlgoliaIndexer } from '../packages/adapters/dist/search/algolia.js';

const actor = { tenantId: 'a', actorId: 'worker', permissions: [] };
test('search synchronization obtains current authorized source and prevents stale writes', async () => {
  let source = { version: 2, document: { name: 'Visible', secret: 'Hidden' } };
  let calls = 0;
  const indexer = createOpenSearchIndexer({
    origin: 'https://search.example.test',
    authorization: () => 'fixture',
    indexPrefix: 'projects',
    fields: ['name'],
    authorize: () => true,
    authorizeWrite: (ctx) => ctx.tenantId === 'a',
    resolveDocument: async () => source,
    fetch: async (url, init) => {
      calls++;
      const parsed = new URL(url);
      const [, index, , id] = parsed.pathname.split('/');
      assert.equal(parsed.searchParams.get('version_type'), 'external_gte');
      const body = JSON.parse(init.body);
      assert.equal(body.secret, undefined);
      assert.equal(body.saplings_deleted, source.document === null);
      return Response.json({ _index: index, _id: id, _version: source.version });
    },
  });
  await assert.rejects(indexer.sync({ ...actor, tenantId: 'b' }, '1'), /denied/);
  assert.equal(calls, 0);
  await indexer.sync(actor, '1');
  source = { version: 3, document: null };
  await indexer.sync(actor, '1');
  assert.equal(calls, 2);
});

test('Algolia sync checks asynchronous task publication before acknowledging', async () => {
  let published = false;
  const indexer = createAlgoliaIndexer({
    applicationId: 'Example123',
    writeKey: () => 'fixture',
    indexPrefix: 'projects',
    fields: ['name'],
    authorize: () => true,
    authorizeWrite: () => true,
    resolveDocument: async () => ({ version: 1, document: { name: 'A' } }),
    fetch: async (url, init) => {
      if (url.endsWith('/task/1'))
        return Response.json({ status: published ? 'published' : 'notPublished' });
      assert.equal(init.method, 'PUT');
      assert.deepEqual(JSON.parse(init.body), { name: 'A', objectID: '1' });
      return Response.json({ taskID: 1 });
    },
  });
  await assert.rejects(indexer.sync(actor, '1'), /pending reconciliation/);
  published = true;
  await indexer.sync(actor, '1');
});
