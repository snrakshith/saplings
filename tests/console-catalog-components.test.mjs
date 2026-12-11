import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'vitest';
import { CatalogComponentStore } from '../platforms/podium/src/server/catalog/catalog-components.ts';

function setup(run) {
  const dir = mkdtempSync(join(tmpdir(), 'catalog-components-'));
  const path = join(dir, 'console.db');
  const db = new DatabaseSync(path);
  db.exec(
    "PRAGMA foreign_keys=ON; CREATE TABLE projects(id TEXT PRIMARY KEY); INSERT INTO projects VALUES('alpha'),('beta');",
  );
  const catalog = new CatalogComponentStore(db);
  const add = (id, kind = 'service', project = 'alpha', extra = {}) =>
    catalog.create(project, { id, name: id, kind, owner: 'platform', ...extra });
  try {
    run(catalog, add, db, path);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

test('component kinds, metadata, uniqueness and project scope', () =>
  setup((catalog, add) => {
    for (const kind of ['service', 'library', 'app', 'tool'])
      assert.equal(add(kind, kind).kind, kind);
    assert.throws(() => add('invalid', 'unknown'), /kind/);
    assert.throws(() => add('service'), /exists/);
    assert.equal(add('service', 'tool', 'beta').kind, 'tool');
    assert.throws(() => catalog.get('beta', 'library'), /not found/);
    assert.equal(catalog.list('alpha', { kind: 'app' }).items.length, 1);
    assert.equal(
      catalog.list('alpha', { owner: 'platform', name: 'app', status: 'active' }).items[0].id,
      'app',
    );
    assert.throws(() => catalog.list('alpha', { kind: ['app'] }), /filter/);
  }));

test('documentation URLs accept HTTPS only and reject credentials, controls and unsafe schemes', () =>
  setup((catalog, add) => {
    assert.equal(
      add('valid', 'app', 'alpha', { documentation: 'https://example.org/docs' }).documentation,
      'https://example.org/docs',
    );
    for (const documentation of [
      'javascript:alert(1)',
      'http://example.org',
      '//example.org',
      'https://user:pass@example.org',
      'https://example.org/\nfoo',
      'https://example.org\\evil',
    ])
      assert.throws(
        () => add('invalid', 'app', 'alpha', { documentation }),
        /documentation|HTTPS/i,
      );
  }));

test('stable bounded pagination excludes concurrent inserts from traversal', () =>
  setup((catalog, add) => {
    for (let n = 0; n < 103; n++) add('component-' + n);
    const first = catalog.list('alpha');
    assert.equal(first.items.length, 50);
    assert.ok(first.next);
    add('late');
    add('foreign', 'service', 'beta');
    const second = catalog.list('alpha', { cursor: first.next });
    const third = catalog.list('alpha', { cursor: second.next });
    const all = [...first.items, ...second.items, ...third.items].map((x) => x.id);
    assert.equal(all.length, 103);
    assert.equal(new Set(all).size, 103);
    assert.equal(third.next, null);
    assert.ok(!all.includes('late'));
    assert.ok(!all.includes('foreign'));
    assert.throws(() => catalog.list('alpha', { cursor: '99:2' }), /cursor/);
  }));

test('dependency graph rejects missing, foreign, duplicate, self and cyclic edges atomically', () =>
  setup((catalog, add) => {
    for (const id of ['a', 'b', 'c']) add(id);
    add('foreign', 'service', 'beta');
    assert.equal(
      catalog.setDependencies('alpha', 'a', { revision: 1, targets: ['b'] }).revision,
      2,
    );
    catalog.setDependencies('alpha', 'b', { revision: 1, targets: ['c'] });
    for (const targets of [['a'], ['foreign'], ['c'], ['a', 'a']])
      assert.throws(() => catalog.setDependencies('alpha', 'c', { revision: 1, targets }));
    assert.throws(
      () => catalog.setDependencies('alpha', 'a', { revision: 1, targets: [] }),
      /changed/,
    );
    assert.equal(catalog.get('alpha', 'c').revision, 1);
    assert.deepEqual(
      catalog.dependencies('alpha', 'a', 'outgoing').items.map((x) => x.id),
      ['b'],
    );
    assert.deepEqual(
      catalog.dependencies('alpha', 'b', 'incoming').items.map((x) => x.id),
      ['a'],
    );
  }));

test('reverse dependency pagination and archive risk retain historical graph', () =>
  setup((catalog, add) => {
    add('target');
    for (let n = 0; n < 53; n++) {
      const id = 'consumer-' + String(n).padStart(2, '0');
      add(id);
      catalog.setDependencies('alpha', id, { revision: 1, targets: ['target'] });
    }
    const first = catalog.dependencies('alpha', 'target', 'incoming');
    assert.equal(first.items.length, 50);
    assert.equal(catalog.dependencies('alpha', 'target', 'incoming', first.next).items.length, 3);
    assert.throws(() => catalog.archive('alpha', 'target', { revision: 1 }), /consumers/);
    for (let n = 0; n < 53; n++)
      catalog.archive('alpha', 'consumer-' + String(n).padStart(2, '0'), { revision: 2 });
    catalog.archive('alpha', 'target', { revision: 1 });
    assert.equal(
      catalog.dependencies('alpha', 'consumer-00', 'outgoing').items[0].risk,
      'archived',
    );
    add('new');
    assert.throws(
      () => catalog.setDependencies('alpha', 'new', { revision: 1, targets: ['target'] }),
      /archived/,
    );
  }));

test('component and graph persist across independent database connections', () =>
  setup((catalog, add, db, path) => {
    add('a');
    add('b');
    catalog.setDependencies('alpha', 'a', { revision: 1, targets: ['b'] });
    const other = new DatabaseSync(path);
    try {
      other.exec('PRAGMA foreign_keys=ON');
      const reopened = new CatalogComponentStore(other);
      assert.equal(reopened.get('alpha', 'a').revision, 2);
      assert.equal(reopened.dependencies('alpha', 'a', 'outgoing').items[0].id, 'b');
      assert.throws(
        () => reopened.setDependencies('alpha', 'a', { revision: 1, targets: [] }),
        /changed/,
      );
    } finally {
      other.close();
    }
  }));
