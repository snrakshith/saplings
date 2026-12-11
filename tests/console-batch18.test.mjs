import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createCipheriv, createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  sqliteBrowserState,
  memoryBrowserState,
} from '../platforms/podium/src/server/browser-state.ts';
import {
  browserKeyring,
  sealState,
  openState,
  stateDigest,
} from '../platforms/podium/src/server/browser-keyring.ts';
import { migrateSQLite, rateMigration } from '../platforms/podium/src/server/storage-migrations.ts';
import { sqliteRateLimit } from '../platforms/podium/src/server/shared-rate-limit.ts';
import { sharedHostingConfig } from '../platforms/podium/src/server/shared-hosting.ts';
import {
  asyncBrowserState,
  createPostgresConsoleRepository,
  pgTransaction,
  postgresRateLimit,
} from '../platforms/podium/src/server/persistence/postgres/postgres-repository.ts';
import { DeveloperTeams } from '../platforms/podium/src/server/teams/developer-teams.ts';
import { enterpriseAuthenticator } from '../platforms/podium/src/server/middleware/enterprise-auth.ts';
const sessionSchema =
  'CREATE TABLE console_browser_state(scope TEXT,kind TEXT,id TEXT,expires INTEGER,payload TEXT,PRIMARY KEY(scope,kind,id))';
const key = Buffer.alloc(32, 1),
  nextKey = Buffer.alloc(32, 2);
test('IDP-05-009 remote hosting requires explicit secure config', () => {
  assert.equal(sharedHostingConfig({}).mode, 'local');
  assert.throws(() => sharedHostingConfig({ SAPLINGS_CONSOLE_BIND: '0.0.0.0' }));
  assert.throws(() =>
    sharedHostingConfig({
      SAPLINGS_CONSOLE_BIND: '0.0.0.0',
      SAPLINGS_CONSOLE_SHARED_HOSTING: '1',
      SAPLINGS_CONSOLE_PUBLIC_ORIGIN: 'http://console.example',
    }),
  );
});
test('IDP-05-012/013 additive migration rollback and downgrade preserve existing data', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec("CREATE TABLE old_data(id TEXT);INSERT INTO old_data VALUES('preserved')");
    migrateSQLite(db, [{ version: 1, sql: rateMigration }]);
    migrateSQLite(db, [{ version: 1, sql: rateMigration }]);
    assert.throws(() =>
      migrateSQLite(db, [
        { version: 1, sql: rateMigration },
        { version: 2, sql: 'CREATE TABLE transient(x); INVALID SQL' },
      ]),
    );
    assert.equal(
      db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='transient'").get().n,
      0,
    );
    assert.throws(() => migrateSQLite(db, []), /downgrade/);
    assert.equal(db.prepare('SELECT id FROM old_data').get().id, 'preserved');
  } finally {
    db.close();
  }
});
test('IDP-05-017 legacy ciphertext and versioned key rotation', () => {
  const old = browserKeyring(key),
    ring = browserKeyring({ active: 'new', keys: { legacy: key, new: nextKey }, legacy: 'legacy' }),
    value = { token: 'secret', expires: 1000 };
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(JSON.stringify(['scope', 'session', stateDigest('id'), 1000])));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  const legacy = Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
  assert.deepEqual(openState(ring, 'scope', 'session', 'id', 1000, legacy), value);
  const v = sealState(ring, 'scope', 'session', 'id', 1000, value);
  assert.match(v, /^v1.new\./);
  assert.deepEqual(openState(ring, 'scope', 'session', 'id', 1000, v), value);
  assert.equal(openState(old, 'scope', 'session', 'id', 1000, v), undefined);
  assert.equal(openState(ring, 'other', 'session', 'id', 1000, v), undefined);
});
async function contract(state) {
  const value = { token: 'secret', expires: 1000 };
  assert.equal(await state.put('session', 'old', value, 100), true);
  assert.equal(await state.put('session', 'old', value, 100), false);
  assert.deepEqual(await state.get('session', 'old', 100), value);
  const results = await Promise.all([state.rotate('old', 'a', 100), state.rotate('old', 'b', 100)]);
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(await state.get('session', 'old', 100), undefined);
  assert.deepEqual(await state.take('session', results[0] ? 'a' : 'b', 100), value);
  assert.equal(await state.take('session', results[0] ? 'a' : 'b', 100), undefined);
  assert.equal(await state.put('session', 'expired', value, 1001), false);
}
test('IDP-04-048/05-016 memory and SQLite session contracts', async () => {
  await contract(asyncBrowserState(memoryBrowserState()));
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(sessionSchema);
    await contract(asyncBrowserState(sqliteBrowserState(db, key, 'scope')));
  } finally {
    db.close();
  }
});
test('IDP-05-015 shared rate limit on two SQLite connections', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'batch18-rate-')),
    path = join(dir, 'db'),
    a = new DatabaseSync(path),
    b = new DatabaseSync(path);
  try {
    migrateSQLite(a, [{ version: 1, sql: rateMigration }]);
    const x = sqliteRateLimit(a, 'api', () => 1000),
      y = sqliteRateLimit(b, 'api', () => 1000);
    assert.equal((await x.check('subject', 2, 60000)).allowed, true);
    assert.equal((await y.check('subject', 2, 60000)).allowed, true);
    assert.equal((await x.check('subject', 2, 60000)).allowed, false);
  } finally {
    a.close();
    b.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test('IDP-04-047 invitation accepted only once across independent connections; no token in review', () => {
  const dir = mkdtempSync(join(tmpdir(), 'batch18-teams-')),
    path = join(dir, 'db'),
    a = new DatabaseSync(path),
    b = new DatabaseSync(path);
  try {
    a.exec("CREATE TABLE projects(id TEXT PRIMARY KEY);INSERT INTO projects VALUES('p')");
    const x = new DeveloperTeams(a),
      y = new DeveloperTeams(b);
    const owner = { id: 'owner', role: 'editor', projects: ['p'], environments: ['shared'] },
      member = { ...owner, id: 'member' };
    x.create('p', owner, { id: 'team', name: 'Team' });
    const i = x.invite('p', 'team', owner, 'member', 24);
    assert.equal(y.decideInvite('p', 'team', member, i.id, i.token, 'accept').status, 'accepted');
    assert.throws(
      () => x.decideInvite('p', 'team', member, i.id, i.token, 'accept'),
      /unavailable/,
    );
    assert.equal(x.detail('p', 'team', owner).members.length, 2);
    assert.ok(!JSON.stringify(x.accessReview('p', 'team', owner)).includes(i.token));
    assert.throws(() => x.accessReview('p', 'team', member));
  } finally {
    a.close();
    b.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test('IDP-04-049 identity outage fails closed without stale authorization', async () => {
  const verify = enterpriseAuthenticator(
    {
      endpoint: 'https://identity.example/introspect',
      issuer: 'https://identity.example/',
      audience: 'console',
      clientId: 'console',
      clientSecret: 'fixture',
      grants: [{ id: 'member', subject: 'member', role: 'viewer', projects: ['p'] }],
    },
    async () => {
      throw Error('provider unavailable');
    },
  );
  assert.equal(await verify('Bearer ' + 'x'.repeat(32)), undefined);
});
test('IDP-05-010/011 PostgreSQL repository uses project-scoped CAS and rolls back', async () => {
  const calls = [],
    connection = {
      async query(sql, args) {
        calls.push([sql, args]);
        return { rows: [], rowCount: 1 };
      },
      release() {
        calls.push(['release']);
      },
    };
  const pool = {
    ...connection,
    async connect() {
      return connection;
    },
  };
  const repo = createPostgresConsoleRepository(pool);
  assert.equal(
    await repo.updateTenant({ project: 'p', id: 't', name: 'Tenant', config: {} }, 2),
    true,
  );
  assert.match(calls[0][0], /project_id=\$1 AND id=\$2 AND revision=\$3/);
  await assert.rejects(
    pgTransaction(pool, async () => {
      throw Error('failed');
    }),
  );
  assert.deepEqual(
    calls.slice(-3).map((x) => x[0]),
    ['BEGIN', 'ROLLBACK', 'release'],
  );
});
test('IDP-05-015 PostgreSQL atomic limit statement', async () => {
  let hits = 0;
  const s = postgresRateLimit(
    {
      async query(sql, args) {
        assert.match(sql, /ON CONFLICT/);
        return { rows: [{ hits: ++hits }], rowCount: 1 };
      },
    },
    'api',
    () => 1000,
  );
  assert.equal((await s.check('x', 1, 60000)).allowed, true);
  assert.equal((await s.check('x', 1, 60000)).allowed, false);
});
