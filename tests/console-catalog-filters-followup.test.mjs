import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { CatalogComponentStore } from '../platforms/podium/src/server/catalog/catalog-components.ts';
import { DeveloperTeams } from '../platforms/podium/src/server/teams/developer-teams.ts';

test('catalog version and registered-team filters compose without crossing projects', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(
      "PRAGMA foreign_keys=ON; CREATE TABLE projects(id TEXT PRIMARY KEY); INSERT INTO projects VALUES('alpha'),('beta');",
    );
    const catalog = new CatalogComponentStore(db);
    const teams = new DeveloperTeams(db);
    const admin = { id: 'admin', role: 'admin', projects: [] };
    teams.create('alpha', admin, { id: 'platform', name: 'Platform' });
    teams.create('beta', admin, { id: 'foreign', name: 'Foreign' });
    const add = (id, project, owner, version) =>
      catalog.create(project, { id, name: id, kind: 'service', owner, version });
    add('one', 'alpha', 'platform', '1.0.0');
    add('two', 'alpha', 'platform', '2.0.0');
    add('three', 'alpha', 'unverified', '1.0.0');
    add('one', 'beta', 'foreign', '1.0.0');
    assert.deepEqual(
      catalog
        .list('alpha', { team: 'platform', version: '1.0.0', kind: 'service', status: 'active' })
        .items.map((x) => x.id),
      ['one'],
    );
    assert.deepEqual(
      catalog.list('alpha', { version: '1.0.0' }).items.map((x) => x.id),
      ['one', 'three'],
    );
    assert.throws(() => catalog.list('alpha', { team: 'foreign' }), /not found/);
    assert.throws(() => catalog.list('alpha', { version: 'bad' }), /version/);
    assert.throws(() => add('bad', 'alpha', 'platform', '1.0'), /version/);
  } finally {
    db.close();
  }
});
