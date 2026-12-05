import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'vitest';
import { ConsoleStore } from '../console/src/server/store.ts';

test('browser state is encrypted, restart-safe, scoped and consumed atomically', () => {
  const dir = mkdtempSync(join(tmpdir(), 'saplings-browser-state-'));
  const path = join(dir, 'console.sqlite');
  const key = randomBytes(32);
  const a = new ConsoleStore(path);
  const b = new ConsoleStore(path);
  const first = a.browserState(key, 'http://127.0.0.1:4178');
  const second = b.browserState(key, 'http://127.0.0.1:4178');
  const session = { token: 'fixture-provider-access', expires: 1000 };
  const pending = { state: 'fixture-state', verifier: 'fixture-verifier', expires: 1000 };
  try {
    assert.equal(first.put('session', 'session-id', session, 100), true);
    assert.equal(first.put('pending', 'pending-id', pending, 100), true);
    assert.deepEqual(second.get('session', 'session-id', 100), session);
    assert.deepEqual(second.take('pending', 'pending-id', 100), pending);
    assert.equal(first.take('pending', 'pending-id', 100), undefined);
    assert.equal(second.get('session', 'session-id', 1001), undefined);
    assert.equal(
      b.browserState(randomBytes(32), 'http://127.0.0.1:4178').get('session', 'session-id', 100),
      undefined,
    );
    assert.equal(
      b.browserState(key, 'http://127.0.0.1:4179').get('session', 'session-id', 100),
      undefined,
    );
    const inspect = new DatabaseSync(path);
    try {
      const rows = inspect.prepare('SELECT id, payload FROM console_browser_state').all();
      assert.ok(!JSON.stringify(rows).includes(session.token));
      assert.ok(!JSON.stringify(rows).includes('session-id'));
    } finally {
      inspect.close();
    }
    second.remove('session', 'session-id');
    assert.equal(first.get('session', 'session-id', 100), undefined);
  } finally {
    b.close();
    a.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
