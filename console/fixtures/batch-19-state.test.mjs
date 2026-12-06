import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { sqliteBrowserState, memoryBrowserState } from '../src/server/browser-state.ts';
function db() {
  const d = new DatabaseSync(':memory:');
  d.exec(
    'CREATE TABLE console_browser_state(scope TEXT, kind TEXT, id TEXT, expires INTEGER, payload TEXT, PRIMARY KEY(scope,kind,id))',
  );
  return d;
}
test('bounded transactional rotation preserves session and pending state and other scopes', () => {
  const d = db();
  try {
    const k = randomBytes(32),
      n = randomBytes(32),
      a = sqliteBrowserState(d, k, 'a'),
      b = sqliteBrowserState(d, k, 'b');
    a.put('session', 's', { token: 'secret', expires: 100 }, 0);
    a.put('pending', 'p', { state: 'state', verifier: 'verifier', expires: 100 }, 0);
    b.put('session', 's', { token: 'other', expires: 100 }, 0);
    const next = sqliteBrowserState(d, n, 'a', [k]);
    assert.equal(next.ready(), true);
    assert.equal(next.rotate(1), 1);
    assert.equal(next.rotate(1), 1);
    assert.equal(next.rotate(1), 0);
    const done = sqliteBrowserState(d, n, 'a');
    assert.equal(done.get('session', 's', 1).token, 'secret');
    assert.equal(done.take('pending', 'p', 1).verifier, 'verifier');
    assert.equal(done.take('pending', 'p', 1), undefined);
    assert.equal(b.get('session', 's', 1).token, 'other');
    const audit = d.prepare('SELECT scope,rotated FROM console_browser_key_audit').all();
    assert.equal(audit.length, 2);
    assert.ok(!JSON.stringify(audit).includes('secret'));
    assert.equal(a.get('session', 's', 1), undefined);
  } finally {
    d.close();
  }
});
test('rotation rollback on unknown key leaves original ciphertext and audit unchanged', () => {
  const d = db();
  try {
    const k = randomBytes(32),
      other = randomBytes(32),
      n = randomBytes(32);
    sqliteBrowserState(d, k, 'a').put('session', 's', { token: 'secret', expires: 100 }, 0);
    sqliteBrowserState(d, other, 'a').put(
      'pending',
      'p',
      { state: 'state', verifier: 'v', expires: 100 },
      0,
    );
    const before = JSON.stringify(
      d.prepare('SELECT * FROM console_browser_state ORDER BY kind,id').all(),
    );
    const next = sqliteBrowserState(d, n, 'a', [other]);
    assert.equal(next.ready(), false);
    assert.throws(() => next.rotate(400));
    assert.equal(
      JSON.stringify(d.prepare('SELECT * FROM console_browser_state ORDER BY kind,id').all()),
      before,
    );
    assert.equal(d.prepare('SELECT count(*) AS n FROM console_browser_key_audit').get().n, 0);
  } finally {
    d.close();
  }
});
test('bounded cleanup preserves active sessions and other scopes', () => {
  const d = db();
  try {
    const k = randomBytes(32),
      a = sqliteBrowserState(d, k, 'a'),
      b = sqliteBrowserState(d, k, 'b');
    a.put('session', 's', { token: 's', expires: 10 }, 0);
    a.put('pending', 'p', { state: 'p', verifier: 'v', expires: 10 }, 0);
    a.put('session', 'live', { token: 'live', expires: 20 }, 0);
    b.put('session', 's', { token: 'b', expires: 10 }, 0);
    assert.equal(a.cleanup(10, 1), 1);
    assert.equal(a.cleanup(10, 1), 1);
    assert.equal(a.cleanup(10, 1), 0);
    assert.equal(a.get('session', 'live', 10).token, 'live');
    assert.equal(b.get('session', 's', 1).token, 'b');
    assert.throws(() => a.cleanup(10, 401));
  } finally {
    d.close();
  }
});
test('memory cleanup is bounded', () => {
  const a = memoryBrowserState();
  a.put('session', 's', { token: 's', expires: 10 }, 0);
  a.put('pending', 'p', { state: 'p', verifier: 'v', expires: 10 }, 0);
  a.put('session', 'live', { token: 'live', expires: 20 }, 0);
  assert.equal(a.cleanup(10, 1), 1);
  assert.equal(a.cleanup(10, 1), 1);
  assert.equal(a.cleanup(10, 1), 0);
  assert.equal(a.get('session', 'live', 10).token, 'live');
});
