import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'vitest';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';
import { memoryBrowserState } from '../platforms/podium/src/server/browser-state.ts';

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

function exerciseInventory(store) {
  const now = 1000;
  const entry = (subject, handle) => ({
    token: 'private-provider-token',
    subject,
    handle,
    oidcVerified: true,
    principalEpoch: 0,
    expires: now + 10000,
    absoluteExpires: now + 20000,
    accessExpires: now + 10000,
    createdAt: now,
  });
  const a = 'a'.repeat(43),
    b = 'b'.repeat(43),
    c = 'c'.repeat(43);
  store.put('session', 'cookie-a', entry('same', a), now);
  store.put('session', 'cookie-b', entry('same', b), now);
  store.put('session', 'cookie-c', entry('foreign', c), now);
  assert.equal(store.listOwnSessions('cookie-a', now).length, 2);
  assert.ok(
    !JSON.stringify(store.listOwnSessions('cookie-a', now)).includes('private-provider-token'),
  );
  assert.equal(store.revokeOwnSession('cookie-a', c, now), false);
  assert.equal(store.revokeOwnSession('cookie-a', a, now), false);
  assert.equal(store.rotateSession('cookie-b', 'rotated-b', now), true);
  assert.equal(store.revokeOwnSession('cookie-a', b, now), true);
  assert.equal(store.get('session', 'rotated-b', now), undefined);
  assert.equal(store.put('session', 'new-b', entry('same', b), now), false);
  assert.ok(store.get('session', 'cookie-c', now));
}

test('memory session inventory is subject scoped and stable through cookie rotation', () => {
  exerciseInventory(memoryBrowserState());
});

test('SQLite session inventory uses encrypted state and fences rotated handles', () => {
  const store = new ConsoleStore(':memory:');
  try {
    exerciseInventory(store.browserState(randomBytes(32), 'inventory-test'));
  } finally {
    store.close();
  }
});
