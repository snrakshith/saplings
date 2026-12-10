import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { memoryBrowserState } from '../platforms/podium/src/server/browser-state.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';

const scope = 'http://127.0.0.1:4178';
const entry = { token: 'fixture-access', expires: 1000, subject: 'alice', principalEpoch: 0 };

function rotationAssertions(first, second) {
  assert.ok(first.put('session', 'old', entry, 100));
  assert.ok(first.put('session', 'occupied', entry, 100));
  assert.equal(second.rotateSession('old', '', 110), false);
  assert.equal(second.rotateSession('old', 'old', 110), false);
  assert.equal(second.rotateSession('old', 'occupied', 110), false);
  second.revokeSession('revoked', 110);
  assert.equal(second.rotateSession('old', 'revoked', 111), false);
  assert.deepEqual(first.get('session', 'old', 111), entry);
  assert.ok(second.rotateSession('old', 'new', 112));
  assert.equal(first.get('session', 'old', 113), undefined);
  assert.deepEqual(first.get('session', 'new', 113), entry);
  assert.equal(first.rotateSession('old', 'another', 113), false);
  assert.equal(first.put('session', 'old', entry, 113), false);
  second.revokePrincipal('alice');
  assert.equal(first.rotateSession('new', 'another', 114), false);
  second.revokeSession('new', 115);
  assert.equal(first.get('session', 'new', 116), undefined);
}

test('memory session rotation preserves the session and fences revoked identifiers', () => {
  const state = memoryBrowserState();
  rotationAssertions(state, state);
});

test('SQLite session rotation is atomic across connections and wrong-key consumption is non-destructive', () => {
  const dir = mkdtempSync(join(tmpdir(), 'saplings-batch-41-'));
  const path = join(dir, 'state.sqlite');
  const key = randomBytes(32);
  const firstStore = new ConsoleStore(path);
  const secondStore = new ConsoleStore(path);
  try {
    const first = firstStore.browserState(key, scope);
    const second = secondStore.browserState(key, scope);
    const wrongKey = secondStore.browserState(randomBytes(32), scope);
    const wrongScope = secondStore.browserState(key, 'http://127.0.0.1:4179');
    const pending = { state: 'fixture-state', verifier: 'fixture-verifier', expires: 1000 };
    assert.ok(first.put('pending', 'pending', pending, 100));
    assert.equal(wrongKey.take('pending', 'pending', 101), undefined);
    assert.equal(wrongScope.take('pending', 'pending', 101), undefined);
    assert.deepEqual(second.take('pending', 'pending', 102), pending);
    assert.equal(first.take('pending', 'pending', 103), undefined);
    assert.ok(first.put('session', 'protected', entry, 100));
    assert.equal(wrongKey.take('session', 'protected', 101), undefined);
    assert.deepEqual(second.get('session', 'protected', 102), entry);
    assert.equal(first.take('session', 'protected', 1000), undefined);
    rotationAssertions(first, second);
  } finally {
    secondStore.close();
    firstStore.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
