import { test } from 'vitest';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { rateLimit, errorHandler } from '../packages/middleware/dist/index.js';
import { StoreRateState } from '../packages/sdk/dist/security/security-state.js';
import { SQLiteStore } from '../packages/adapters/dist/database/sqlite.js';

async function instance(state) {
  const enforce = rateLimit({
    store: state,
    namespace: 'sqlite-api',
    route: 'orders.read',
    scope: 'route',
    windowMs: 60_000,
    maxRequests: 3,
  });
  const server = createServer((req, res) => {
    void enforce(req, res, (error) =>
      error ? errorHandler()(error, req, res, () => res.destroy()) : res.end('ok'),
    );
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    base: 'http://127.0.0.1:' + server.address().port,
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

test('two HTTP instances share real SDK atomic rate state on durable SQLite; restart cannot reset window', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'middleware-rate-'));
  const db = join(dir, 'rate.sqlite');
  let store = new SQLiteStore(db);
  const apps = [];
  try {
    // SQLite uses a single serializing host adapter; the rate-state objects and HTTP instances are distinct.
    apps.push(await instance(new StoreRateState(store)), await instance(new StoreRateState(store)));
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) => fetch(apps[i % 2].base)),
    );
    assert.equal(results.filter((r) => r.status === 200).length, 3);
    assert.equal(results.filter((r) => r.status === 429).length, 9);
    assert.ok(
      results
        .filter((r) => r.status === 429)
        .every((r) => Number(r.headers.get('retry-after')) > 0),
    );
    await Promise.all(results.map((r) => r.text()));
    await Promise.all(apps.splice(0).map((a) => a.close()));
    await store.close();
    store = new SQLiteStore(db);
    const restarted = await instance(new StoreRateState(store));
    apps.push(restarted);
    assert.equal((await fetch(restarted.base)).status, 429);
    await store.close();
    const unavailable = await fetch(restarted.base);
    assert.equal(unavailable.status, 503);
    assert.equal((await unavailable.json()).error.code, 'RATE_STORE_UNAVAILABLE');
  } finally {
    await Promise.all(apps.map((a) => a.close()));
    await store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('independent SQLite connections observe the same committed rate window and fail closed on contention', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'middleware-rate-replicas-'));
  const db = join(dir, 'rate.sqlite');
  const storeA = new SQLiteStore(db),
    storeB = new SQLiteStore(db);
  let a, b;
  try {
    a = await instance(new StoreRateState(storeA));
    b = await instance(new StoreRateState(storeB));
    assert.equal((await fetch(a.base)).status, 200);
    assert.equal((await fetch(b.base)).status, 200);
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) => fetch((i % 2 ? a : b).base)),
    );
    assert.equal(results.filter((r) => r.status === 200).length, 1);
    assert.ok(results.every((r) => [200, 429, 503].includes(r.status)));
    assert.equal((await fetch(b.base)).status, 429);
    await Promise.all(results.map((r) => r.text()));
  } finally {
    await Promise.all([a, b].filter(Boolean).map((x) => x.close()));
    await Promise.all([storeA.close(), storeB.close()]);
    rmSync(dir, { recursive: true, force: true });
  }
});
