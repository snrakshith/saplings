import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'vitest';
import {
  memoryBrowserState,
  sqliteBrowserState,
} from '../platforms/podium/src/server/browser-state.ts';

const now = 1000;
const pending = {
  state: 'private-state',
  verifier: 'private-verifier',
  nonce: 'private-nonce',
  expires: now + 5000,
};
const session = {
  token: 'private-token',
  refreshToken: 'private-refresh',
  expires: now + 5000,
  subject: 'operator',
  principalEpoch: 0,
  oidcVerified: true,
  absoluteExpires: now + 10000,
  accessExpires: now + 5000,
};
function checkRotation(a, b) {
  assert.equal(a.put('session', 'old', session, now), true);
  assert.equal(a.put('session', 'occupied', session, now), true);
  assert.equal(a.rotateSession('old', 'occupied', now), false);
  assert.equal(a.rotateSession('old', '', now), false);
  assert.deepEqual(b.get('session', 'old', now), session);
  assert.equal(a.rotateSession('old', 'new', now), true);
  assert.equal(b.get('session', 'old', now), undefined);
  assert.deepEqual(b.get('session', 'new', now), session);
  assert.equal(b.rotateSession('old', 'replay', now), false);
  assert.equal(b.put('session', 'old', session, now), false);
  assert.equal(b.rotateSession('new', 'old', now), false);
  b.revokePrincipal(session.subject);
  assert.equal(a.rotateSession('new', 'after-revocation', now), false);
  assert.equal(a.rotateSession('occupied', 'after-expiry', session.expires), false);
}

test('memory callback consumption and session rotation are one-time', () => {
  const state = memoryBrowserState();
  assert.equal(state.put('pending', 'callback', pending, now), true);
  assert.deepEqual(state.take('pending', 'callback', now), pending);
  assert.equal(state.take('pending', 'callback', now), undefined);
  checkRotation(state, state);
});

test('encrypted SQLite state is consumed and rotated across connections', () => {
  const dir = mkdtempSync(join(tmpdir(), 'saplings-batch40-'));
  const path = join(dir, 'state.sqlite');
  const db1 = new DatabaseSync(path);
  const db2 = new DatabaseSync(path);
  try {
    db1.exec(
      "CREATE TABLE console_browser_state(scope TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('pending','session')), id TEXT NOT NULL, expires INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(scope,kind,id)) STRICT",
    );
    const key = Buffer.alloc(32, 42);
    const a = sqliteBrowserState(db1, key, 'console');
    const b = sqliteBrowserState(db2, key, 'console');
    const wrongKey = sqliteBrowserState(db2, Buffer.alloc(32, 43), 'console');
    const wrongScope = sqliteBrowserState(db2, key, 'other');
    assert.equal(a.put('pending', 'callback', pending, now), true);
    assert.equal(wrongKey.take('pending', 'callback', now), undefined);
    assert.equal(wrongScope.take('pending', 'callback', now), undefined);
    const raw = JSON.stringify(db1.prepare('SELECT * FROM console_browser_state').all());
    for (const secret of ['callback', pending.state, pending.verifier, pending.nonce]) {
      assert.equal(raw.includes(secret), false);
    }
    assert.deepEqual(b.take('pending', 'callback', now), pending);
    assert.equal(a.take('pending', 'callback', now), undefined);
    assert.equal(a.put('pending', 'expired', pending, now), true);
    assert.equal(b.take('pending', 'expired', pending.expires), undefined);
    checkRotation(a, b);
    const persisted = JSON.stringify(db1.prepare('SELECT * FROM console_browser_state').all());
    for (const secret of [session.token, session.refreshToken])
      assert.equal(persisted.includes(secret), false);
    assert.equal(wrongKey.get('session', 'new', now), undefined);
    assert.equal(wrongScope.get('session', 'new', now), undefined);
  } finally {
    db2.close();
    db1.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
