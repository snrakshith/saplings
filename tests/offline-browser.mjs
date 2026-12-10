import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const modules = new Map([
  ['/index.js', new URL('../packages/sdk/dist/offline/index.js', import.meta.url)],
  ['/indexeddb.js', new URL('../packages/sdk/dist/offline/indexeddb.js', import.meta.url)],
  ['/secure-store.js', new URL('../packages/sdk/dist/offline/secure-store.js', import.meta.url)],
]);
const server = createServer(async (req, res) => {
  try {
    const module = modules.get(req.url);
    if (module) {
      res.setHeader('content-type', 'text/javascript');
      res.end(await readFile(module));
    } else {
      res.setHeader('content-type', 'text/html');
      res.end('<!doctype html><title>Offline storage test</title>');
    }
  } catch {
    res.statusCode = 500;
    res.end();
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:' + server.address().port);
  await page.evaluate(async () => {
    const { createIndexedDbOfflineStore } = await import('/index.js');
    const store = await createIndexedDbOfflineStore('a', { maxPending: 2 });
    await store.add({ id: 'a', payload: 1 });
    let duplicate = false;
    try {
      await store.add({ id: 'a', payload: 2 });
    } catch {
      duplicate = true;
    }
    if (!duplicate) throw Error('Duplicate accepted');
    await store.add({ id: 'b', payload: 2 });
    let full = false;
    try {
      await store.add({ id: 'c', payload: 3 });
    } catch {
      full = true;
    }
    if (!full) throw Error('Capacity exceeded');
    store.close();
  });
  await page.reload();
  const outcome = await page.evaluate(async () => {
    const { createIndexedDbOfflineStore, createOfflineQueue } = await import('/index.js');
    const store = await createIndexedDbOfflineStore('a', { maxPending: 2 });
    const other = await createIndexedDbOfflineStore('b');
    const before = await store.list();
    const isolated = await other.list();
    const delivered = [];
    const queue = createOfflineQueue(store, async (operation) => {
      delivered.push(operation.id);
    });
    await queue.flush();
    const after = await store.list();
    await store.add({ id: 'c', payload: 3 });
    await store.clear();
    const cleared = await store.list();
    store.close();
    other.close();
    return { before, isolated, delivered, after, cleared };
  });
  assert.deepEqual(outcome, {
    before: [
      { id: 'a', payload: 1 },
      { id: 'b', payload: 2 },
    ],
    isolated: [],
    delivered: ['a', 'b'],
    after: [],
    cleared: [],
  });
  const coordinated = await page.evaluate(async () => {
    const { createIndexedDbOfflineStore, createOfflineQueue } = await import('/index.js');
    const first = await createIndexedDbOfflineStore('shared');
    const second = await createIndexedDbOfflineStore('shared');
    await first.add({ id: 'shared', payload: 1 });
    const deliveries = [];
    const deliver = async (operation) => {
      deliveries.push(operation.id);
      await new Promise((resolve) => setTimeout(resolve, 50));
    };
    const results = await Promise.all([
      createOfflineQueue(first, deliver).flush(),
      createOfflineQueue(second, deliver).flush(),
    ]);
    first.close();
    second.close();
    return { deliveries, results };
  });
  assert.deepEqual(coordinated.deliveries, ['shared']);
  assert.deepEqual(
    coordinated.results.map((result) => result.stopped),
    ['empty', 'empty'],
  );
  const recovery = await page.evaluate(async () => {
    const { createIndexedDbOfflineStore, createOfflineQueue } = await import('/index.js');
    const store = await createIndexedDbOfflineStore('batch36-recovery');
    const effects = new Set(),
      calls = [];
    let lost = true;
    const queue = createOfflineQueue(store, async (op) => {
      calls.push(op.id);
      effects.add(op.id);
      if (op.id === 'second' && lost) {
        lost = false;
        throw Error('lost acknowledgement');
      }
    });
    for (const id of ['first', 'second', 'third']) await queue.enqueue({ id, payload: id });
    const first = await queue.flush(),
      pending = (await store.list()).map((op) => op.id);
    const firstHealth = await queue.diagnostics();
    const second = await queue.flush(),
      finalHealth = await queue.diagnostics();
    store.close();
    return {
      first: first.stopped,
      second: second.stopped,
      pending,
      calls,
      effects: [...effects],
      firstHealth,
      finalHealth,
    };
  });
  assert.equal(recovery.first, 'failed');
  assert.equal(recovery.second, 'empty');
  assert.deepEqual(recovery.pending, ['second', 'third']);
  assert.deepEqual(recovery.calls, ['first', 'second', 'second', 'third']);
  assert.deepEqual(recovery.effects, ['first', 'second', 'third']);
  assert.equal(recovery.firstHealth.pending, 2);
  assert.equal(recovery.firstHealth.failures, 1);
  assert.equal(recovery.finalHealth.pending, 0);
  assert.equal(recovery.finalHealth.acknowledged, 3);
  assert.deepEqual(
    recovery.finalHealth.events.filter((e) => e.outcome === 'attempt').map((e) => e.sequence),
    [1, 2, 2, 3],
  );
  console.log('IndexedDB offline storage browser checks passed');
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
