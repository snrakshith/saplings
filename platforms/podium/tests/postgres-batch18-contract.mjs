/** Host-supplied pg Pool; opt-in live contract, never uses production credentials. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  postgresBrowserState,
  migratePostgres,
  createPostgresConsoleRepository,
  postgresRateLimit,
  cleanupPostgresRateLimit,
  postgresMigrations,
  postgresPersonalSettings,
} from '../dist/server/persistence/postgres/postgres-repository.js';
export async function runBatch18PostgresContract(pool, secondPool = pool) {
  await migratePostgres(pool);
  const scope = 'batch18:' + randomUUID(),
    s = postgresBrowserState(pool, Buffer.alloc(32, 7), scope),
    value = { token: 'fixture', expires: Date.now() + 60000 };
  const now = Date.now();
  try {
    const peer = postgresBrowserState(secondPool, Buffer.alloc(32, 7), scope);
    const wrong = postgresBrowserState(secondPool, Buffer.alloc(32, 8), scope);
    await migratePostgres(secondPool);
    await assert.rejects(migratePostgres(pool, postgresMigrations.slice(0, 1)), /Downgrade/);
    assert.equal(await s.put('session', 'old', value, now), true);
    assert.equal(await s.put('session', 'old', value, now), false);
    const r = await Promise.all([s.rotate('old', 'a', now), peer.rotate('old', 'b', now)]);
    assert.equal(r.filter(Boolean).length, 1);
    assert.equal(await s.get('session', 'old', now), undefined);
    assert.deepEqual(await s.take('session', r[0] ? 'a' : 'b', now), value);
    assert.equal(await s.take('session', r[0] ? 'a' : 'b', now), undefined);
    const pending = { state: 'state', verifier: 'verifier', nonce: 'nonce', expires: now + 60000 };
    assert.equal(await s.put('pending', 'callback', pending, now), true);
    assert.equal(await wrong.take('pending', 'callback', now), undefined);
    const consumed = await Promise.all([
      s.take('pending', 'callback', now),
      peer.take('pending', 'callback', now),
    ]);
    assert.equal(consumed.filter(Boolean).length, 1);
    const principal = {
      token: 'fixture',
      expires: now + 60000,
      subject: 'principal',
      principalEpoch: 0,
      absoluteExpires: now + 120000,
      accessExpires: now + 90000,
      oidcVerified: true,
    };
    assert.equal(await s.put('session', 'renewable', principal, now), true);
    assert.equal(await peer.renew('renewable', now, now + 100000), true);
    assert.equal((await s.get('session', 'renewable', now)).expires, now + 90000);
    await peer.revokeSession('renewable', now);
    assert.equal(await s.get('session', 'renewable', now), undefined);
    assert.equal(await s.put('session', 'renewable', principal, now), false);
    assert.equal(await s.put('session', 'global', principal, now), true);
    await peer.revokePrincipal('principal');
    assert.equal(await s.principalEpoch('principal'), 1);
    assert.equal(await s.renew('global', now, now + 100000), false);
    assert.equal(await s.rotateSession('global', 'new', now), false);
    assert.equal(await s.put('session', 'stale', principal, now), false);
    assert.equal(await s.put('session', 'fresh', { ...principal, principalEpoch: 1 }, now), true);
    const settings = postgresPersonalSettings(pool);
    const peerSettings = postgresPersonalSettings(secondPool);
    const issuer = 'https://identity.example.invalid/' + scope;
    const profile = await settings.get(issuer, 'profile');
    const saved = await settings.save(issuer, 'profile', {
      ...profile,
      jobTitle: 'Engineer',
      avatarColor: 'teal',
    });
    assert.equal(saved.revision, 1);
    assert.equal((await peerSettings.get(issuer, 'profile')).avatarColor, 'teal');
    assert.equal((await peerSettings.get(issuer, 'foreign')).revision, 0);
    await assert.rejects(peerSettings.save(issuer, 'profile', profile), /changed/);
    const a = { ...principal, principalEpoch: 1, handle: 'a'.repeat(43) };
    const b = { ...principal, principalEpoch: 1, handle: 'b'.repeat(43) };
    assert.equal(await s.put('session', 'tracked-a', a, now), true);
    assert.equal(await peer.put('session', 'tracked-b', b, now), true);
    assert.equal((await s.listOwnSessions('tracked-a', now)).length, 2);
    assert.equal(await peer.rotateSession('tracked-b', 'tracked-b-rotated', now), true);
    assert.equal(await s.revokeOwnSession('tracked-a', b.handle, now), true);
    assert.equal(await peer.get('session', 'tracked-b-rotated', now), undefined);
    assert.equal(await peer.put('session', 'tracked-b-replay', b, now), false);
    assert.equal(await peer.ready(), true);
    const rotated = postgresBrowserState(
      secondPool,
      {
        active: 'new',
        legacy: 'old',
        keys: { old: Buffer.alloc(32, 7), legacy: Buffer.alloc(32, 7), new: Buffer.alloc(32, 9) },
      },
      scope,
    );
    assert.ok((await rotated.keyHealth(now)).predecessor >= 1);
    assert.equal(await wrong.ready(), false);
    await assert.rejects(wrong.rotateKeys(now, 10), /key mismatch/);
    assert.ok((await rotated.rotateKeys(now, 1)) >= 1);
    await rotated.rotateKeys(now, 400);
    assert.equal((await rotated.keyHealth(now)).predecessor, 0);
    const onlyNew = postgresBrowserState(
      pool,
      { active: 'new', keys: { new: Buffer.alloc(32, 9) } },
      scope,
    );
    assert.deepEqual(await onlyNew.get('session', 'fresh', now), {
      ...principal,
      principalEpoch: 1,
    });
    assert.equal(await onlyNew.ready(), true);
    assert.ok((await s.cleanup(now + 180000, 400)) >= 1);
    const limiter = postgresRateLimit(pool, scope, () => now),
      remote = postgresRateLimit(secondPool, scope, () => now);
    const attempts = await Promise.all(
      Array.from({ length: 12 }, (_, i) => (i % 2 ? limiter : remote).check('subject', 5, 60000)),
    );
    assert.equal(attempts.filter((r) => r.allowed).length, 5);
    assert.equal((await remote.check('subject', 5, 120000)).allowed, true);
    assert.equal(await cleanupPostgresRateLimit(pool, scope, 60000, now + 180000, 10), 1);
    assert.equal((await limiter.check('subject', 5, 60000)).allowed, true);
    const repo = createPostgresConsoleRepository(pool),
      id = 'test-' + randomUUID();
    try {
      assert.equal(await repo.createProject({ id, name: 'Fixture' }), true);
      const results = await Promise.all([
        repo.renameProject(id, 1, 'A'),
        repo.renameProject(id, 1, 'B'),
      ]);
      assert.equal(results.filter(Boolean).length, 1);
    } finally {
      await pool.query('DELETE FROM console_pg_projects WHERE id=$1', [id]);
    }
  } finally {
    for (const table of [
      'console_pg_browser_state',
      'console_pg_principal_epochs',
      'console_pg_revoked_sessions',
    ])
      await pool.query('DELETE FROM ' + table + ' WHERE scope=$1', [scope]);
    for (const duration of [60000, 120000])
      await pool.query('DELETE FROM console_pg_rate_windows WHERE scope=$1', [
        JSON.stringify([scope, duration]),
      ]);
  }
}
