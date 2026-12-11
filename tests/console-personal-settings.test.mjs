import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'vitest';
import { sqlitePersonalSettings } from '../platforms/podium/src/server/settings/personal-settings.ts';

test('personal settings persist with issuer/subject isolation and optimistic revisions', () => {
  const dir = mkdtempSync(join(tmpdir(), 'saplings-settings-'));
  const file = join(dir, 'settings.sqlite');
  let db = new DatabaseSync(file);
  try {
    let store = sqlitePersonalSettings(db);
    const issuer = 'https://identity.example/realm/platform';
    const initial = store.get(issuer, 'user-1');
    const edit = {
      ...initial,
      displayName: 'Developer',
      timeZone: 'Asia/Kolkata',
      theme: 'dark',
      jobTitle: 'Engineer',
      contactEmail: 'dev@example.invalid',
      avatarColor: 'teal',
    };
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
    assert.equal(saved.contactEmail, 'dev@example.invalid');
    assert.equal(saved.jobTitle, 'Engineer');
    assert.equal(saved.avatarColor, 'teal');
    assert.throws(
      () => store.save(issuer, 'user-1', { ...saved, contactEmail: 'invalid' }),
      /Invalid/,
    );
    assert.throws(
      () => store.save(issuer, 'user-1', { ...saved, avatarColor: 'url(https://example.invalid)' }),
      /Invalid/,
    );
    assert.equal(saved.revision, 1);
    assert.equal(store.save(issuer, 'user-1', { ...saved, bio: 'Engineering' }).revision, 2);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('legacy personal settings rows acquire local profile defaults without migration data loss', () => {
  const db = new DatabaseSync(':memory:');
  try {
    const store = sqlitePersonalSettings(db);
    const issuer = 'https://id.example/realm',
      subject = 'member';
    store.save(issuer, subject, { ...store.get(issuer, subject), displayName: 'Legacy' });
    db.exec(
      "UPDATE console_personal_settings SET settings=json_remove(settings,'$.jobTitle','$.contactEmail','$.avatarColor')",
    );
    const result = store.get(issuer, subject);
    assert.equal(result.displayName, 'Legacy');
    assert.equal(result.avatarColor, 'slate');
    assert.equal(result.contactEmail, '');
    assert.equal(result.revision, 1);
    assert.equal(store.save(issuer, subject, { ...result, jobTitle: 'Engineer' }).revision, 2);
  } finally {
    db.close();
  }
});
