import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadSnapshot } from '@saplings/mcp';
import {
  configuredOwners,
  validateInput,
  canonicalFiles,
  createTemplateSource,
  existingTemplateChoices,
  planDigest,
} from '../dist/server/projects/provisioning/preview.js';
import { ProjectProvisioningStore } from '../dist/server/projects/provisioning/store.js';

const owners = ['example-org'];
const input = {
  id: 'example-app',
  name: 'Example App',
  category: 'mobile-saas',
  foundation: 'local',
  owner: 'example-org',
  repository: 'example-app',
  visibility: 'private',
};
const key = 'a1234567-1234-1234-1234-123456789abc';

test('only existing categories, default foundations and approved private destinations', () => {
  assert.deepEqual(configuredOwners(['Example-Org', 'example-org']), owners);
  assert.deepEqual(validateInput(input, owners), input);
  for (const patch of [
    { category: 'react' },
    { category: '../starter' },
    { foundation: 'starter' },
    { owner: 'other' },
    { visibility: 'public' },
    { path: 'templates/starter' },
  ]) {
    assert.throws(() => validateInput({ ...input, ...patch }, owners));
  }
  assert.throws(() => configuredOwners(['https://example.org']));
});

test('existing MCP path validator rejects unsafe and conflicting source paths', () => {
  for (const paths of [['../secret'], ['.git/config'], ['A', 'a'], ['a', 'a/b']]) {
    assert.throws(() => canonicalFiles(paths.map((path) => ({ path, content: 'x' }))));
  }
  assert.deepEqual(
    canonicalFiles([
      { path: 'b', content: '2' },
      { path: 'a', content: '1' },
    ]).map((f) => f.path),
    ['a', 'b'],
  );
});

test('all existing category defaults are deterministic when source limits permit', () => {
  const snapshot = loadSnapshot();
  const choices = existingTemplateChoices(snapshot);
  assert.deepEqual(
    choices.map((t) => t.id),
    ['api-as-a-service', 'internal-enterprise-tools', 'mobile-saas'],
  );
  for (const choice of choices) {
    assert.equal(choice.available, true, choice.id + ' assets missing');
    const request = { ...input, category: choice.id, foundation: choice.foundation };
    const first = createTemplateSource(request, snapshot);
    const second = createTemplateSource(request, snapshot);
    assert.equal(first.digest, second.digest);
    assert.equal(
      first.digest,
      planDigest(request, first.snapshotDigest, first.sourceCommit, first.files),
    );
    assert.ok(first.files.length > 0);
  }
});

test('durable mock review replay, expiry, owner isolation and no active projects', () => {
  const dir = mkdtempSync(join(tmpdir(), 'saplings-pss-'));
  let db = new DatabaseSync(join(dir, 'console.sqlite'));
  let now = 1000;
  const snapshot = loadSnapshot();
  try {
    db.exec('CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL) STRICT');
    let store = new ProjectProvisioningStore(
      db,
      () => snapshot,
      () => now,
    );
    const review = store.preview('admin-a', input, owners);
    assert.throws(() => store.simulate('admin-b', review.id, review.digest, key, owners));
    assert.throws(() => store.simulate('admin-a', review.id, '0'.repeat(64), key, owners));
    const operation = store.simulate('admin-a', review.id, review.digest, key, owners);
    assert.equal(operation.status, 'mock_completed');
    assert.equal(store.list('admin-b').length, 0);
    assert.equal(db.prepare('SELECT count(*) AS n FROM projects').get().n, 0);
    db.close();
    db = new DatabaseSync(join(dir, 'console.sqlite'));
    store = new ProjectProvisioningStore(
      db,
      () => snapshot,
      () => now,
    );
    assert.deepEqual(store.simulate('admin-a', review.id, review.digest, key, owners), operation);
    assert.throws(() =>
      store.simulate(
        'admin-a',
        review.id,
        review.digest,
        'b1234567-1234-1234-1234-123456789abc',
        owners,
      ),
    );
    const expired = store.preview('admin-a', input, owners);
    now += 16 * 60 * 1000;
    assert.throws(() =>
      store.simulate(
        'admin-a',
        expired.id,
        expired.digest,
        'c1234567-1234-1234-1234-123456789abc',
        owners,
      ),
    );
    assert.equal(store.list('admin-a').length, 1);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
