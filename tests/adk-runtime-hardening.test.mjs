import { test } from 'vitest';
import assert from 'node:assert/strict';
import { LocalBroker } from '../packages/sdk/dist/realtime/index.js';
import { MemoryCache } from '../packages/middleware/dist/index.js';
import { RedisCache } from '../packages/adapters/dist/cache/redis.js';
import { EventService, ResourceService } from '../packages/sdk/dist/index.js';

test('old unsubscribe cannot remove a replacement broker topic', async () => {
  const broker = new LocalBroker();
  const stop = await broker.subscribe('topic', () => {});
  await broker.close();
  const received = [];
  await broker.subscribe('topic', (event) => received.push(event));
  stop();
  await broker.publish('topic', { id: 'new' });
  assert.deepEqual(received, [{ id: 'new' }]);
});

test('updating a full memory cache preserves unrelated entries', async () => {
  assert.throws(() => new MemoryCache(0), /capacity/);
  const cache = new MemoryCache(2);
  const expiresAt = Date.now() + 60000;
  await cache.set('a', { expiresAt, body: 1 });
  await cache.set('b', { expiresAt, body: 2 });
  await cache.set('b', { expiresAt, body: 3 });
  assert.equal((await cache.get('a')).body, 1);
  assert.equal((await cache.get('b')).body, 3);
});

test('Redis cache read limits count UTF-8 bytes', async () => {
  const cache = new RedisCache({
    get: async () => JSON.stringify({ expiresAt: Date.now() + 60000, body: 'é'.repeat(70000) }),
  });
  assert.equal(await cache.get('oversized'), undefined);
});

test('event dispatch does not invoke the same handler twice', async () => {
  const events = new EventService();
  let calls = 0;
  const handler = () => {
    calls++;
  };
  const stop = events.on('created', handler);
  events.on('*', handler);
  await events.emit({ tenantId: 'a' }, 'created', {});
  stop();
  await events.emit({ tenantId: 'a' }, '*', {});
  assert.equal(calls, 2);
});

test('resource list rejects unsafe pagination before querying storage', async () => {
  let calls = 0;
  const resources = new ResourceService(
    'projects',
    {
      list: async () => {
        calls++;
        return [];
      },
    },
    { requireService: async () => {} },
    {},
  );
  for (const options of [{ limit: NaN }, { offset: 1.5 }, { offset: Number.MAX_SAFE_INTEGER }])
    await assert.rejects(resources.list({ tenantId: 'a' }, options), /pagination/);
  assert.equal(calls, 0);
});
