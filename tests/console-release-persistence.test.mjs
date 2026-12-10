import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'vitest';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';
import { validReleaseVersion } from '../platforms/podium/src/server/software-releases.ts';
import { createSourceArchive } from '../packages/mcp/src/source-archive.ts';

test('release version grammar rejects ambiguous identities and unbounded numeric segments', () => {
  for (const version of ['0.0.0', '1.2.3-rc.1', '1.2.3-0', '123456789.0.0'])
    assert.equal(validReleaseVersion(version), true);
  for (const version of [
    '1.2',
    '01.2.3',
    '1.2.3-01',
    '1.2.3-',
    '1.2.3-rc..1',
    '1.2.3+build',
    '1234567890.0.0',
    null,
  ])
    assert.equal(validReleaseVersion(version), false);
});

test('release sources, rollback and immutable history survive reopen and reject corrupted sources', () => {
  const dir = mkdtempSync(join(tmpdir(), 'saplings-release-'));
  const path = join(dir, 'console.sqlite');
  let store = new ConsoleStore(path);
  try {
    store.addProject({ id: 'alpha', name: 'Alpha' });
    store.developerTeams.create(
      'alpha',
      { id: 'admin', role: 'admin', projects: [] },
      { id: 'platform', name: 'Platform' },
    );
    const plan = { files: [{ path: 'src/index.ts', content: 'export const value = 1;\n' }] };
    const digest = createHash('sha256').update(JSON.stringify(plan)).digest('hex');
    const draft = {
      name: 'sample',
      version: '1.0.0',
      owner: 'platform',
      profile: 'node',
      digest,
      fileCount: 1,
    };
    assert.throws(
      () => store.softwareReleases.create('alpha', 'editor', { ...draft, owner: 'missing' }, plan),
      /registered team/,
    );
    assert.throws(
      () => store.softwareReleases.create('alpha', 'editor', draft, { files: [] }),
      /integrity/,
    );
    assert.equal(store.softwareReleases.list('alpha').items.length, 0);
    const release = store.softwareReleases.create('alpha', 'editor', draft, plan);
    const expected = createSourceArchive(plan).archive;
    store.close();
    store = new ConsoleStore(path);
    assert.deepEqual(
      createSourceArchive(store.softwareReleases.source('alpha', release.id).plan).archive,
      expected,
    );
    const published = store.softwareReleases.transition(
      'alpha',
      release.id,
      'operator',
      1,
      'publish',
    );
    assert.equal(published.status, 'published');
    assert.throws(
      () => store.softwareReleases.transition('alpha', release.id, 'operator', 1, 'publish'),
      /changed/,
    );
    const legacy = store.softwareReleases.create('alpha', 'editor', { ...draft, version: '2.0.0' });
    assert.throws(() => store.softwareReleases.source('alpha', legacy.id), /unavailable/);
    assert.throws(
      () => store.softwareReleases.transition('alpha', legacy.id, 'operator', 1, 'publish'),
      /unavailable/,
    );
    const db = new DatabaseSync(path);
    try {
      db.prepare('UPDATE software_release_sources SET plan=? WHERE release_id=?').run(
        JSON.stringify({ files: [] }),
        release.id,
      );
    } finally {
      db.close();
    }
    assert.throws(() => store.softwareReleases.source('alpha', release.id), /integrity/);
    assert.deepEqual(
      store.softwareReleases.history('alpha', release.id).items.map((event) => event.action),
      ['create', 'publish'],
    );
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
