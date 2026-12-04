import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SQLiteStore } from '@saplings/adapters/database/sqlite';
import { createApp } from './server.mjs';

test('mobile records and replay keys survive a complete local runtime restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'saplings-mobile-db-'));
  const filename = join(dir, 'mobile.sqlite');
  const token = randomBytes(32).toString('hex');
  const grants = [{ token, tenantId: 'north', actorId: 'owner', canWrite: true }];
  let store;
  let server;
  const open = async () => {
    store = new SQLiteStore(filename);
    await store.health();
    server = createApp({ grants, store }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    return 'http://127.0.0.1:' + server.address().port;
  };
  const close = async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    server = undefined;
    if (store) await store.close();
    store = undefined;
  };
  const write = (origin) =>
    fetch(origin + '/api/records', {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + token,
        'content-type': 'application/json',
        'idempotency-key': 'restart-test-1',
      },
      body: JSON.stringify({ task: 'Persistent task', minutes: 15 }),
    });
  try {
    const first = await write(await open());
    assert.equal(first.status, 201);
    const record = await first.json();
    await close();
    const origin = await open();
    const replay = await write(origin);
    assert.equal(replay.status, 201);
    assert.equal((await replay.json()).id, record.id);
    const read = await fetch(origin + '/api/records', {
      headers: { authorization: 'Bearer ' + token },
    });
    assert.equal((await read.json()).length, 1);
  } finally {
    await close();
    rmSync(dir, { recursive: true, force: true });
  }
});
