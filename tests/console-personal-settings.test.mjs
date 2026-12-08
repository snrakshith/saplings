import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'vitest';
import { sqlitePersonalSettings } from '../console/src/server/personal-settings.ts';

test('personal settings persist with issuer/subject isolation and optimistic revisions', () => {
  const dir = mkdtempSync(join(tmpdir(), 'saplings-settings-'));
  const file = join(dir, 'settings.sqlite');
  let db = new DatabaseSync(file);
  try {
    let store = sqlitePersonalSettings(db);
    const issuer = 'https://identity.example/realm/platform';
    const initial = store.get(issuer, 'user-1');
    const edit = { ...initial, displayName: 'Developer', timeZone: 'Asia/Kolkata', theme: 'dark' };
    assert.equal(store.save(issuer, 'user-1', edit).revision, 1);
    assert.throws(() => store.save(issuer, 'user-1', edit), /changed/);
    assert.throws(() => store.save(issuer, 'user-2', { ...edit, role: 'admin' }), /Invalid/);
    assert.throws(
      () => store.save(issuer, 'user-2', { ...edit, timeZone: 'Invalid/Zone' }),
      /zone/,
    );
    assert.equal(store.get(issuer, 'user-2').revision, 0);
    assert.equal(store.get('https://other.example/realm/platform', 'user-1').revision, 0);
    db.close();
    db = new DatabaseSync(file);
    store = sqlitePersonalSettings(db);
    const saved = store.get(issuer, 'user-1');
    assert.equal(saved.displayName, 'Developer');
    assert.equal(saved.theme, 'dark');
    assert.equal(saved.revision, 1);
    assert.equal(store.save(issuer, 'user-1', { ...saved, bio: 'Engineering' }).revision, 2);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
