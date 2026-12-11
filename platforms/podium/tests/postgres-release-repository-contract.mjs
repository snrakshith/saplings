import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { migratePostgres, pgTransaction } from '../dist/server/persistence/postgres/postgres-repository.js';
import {
  postgresReleaseRepository,
  lockReleaseAuthority,
} from '../dist/server/persistence/postgres/postgres-release-repository.js';
/** Disposable DB contract. Manually established authoritative fixture scope is
 * not a production cutover or a migration readiness certificate. */
export async function runReleaseRepositoryContract(pool, secondPool) {
  await migratePostgres(pool);
  const p = 'release-' + randomUUID(),
    a = postgresReleaseRepository(pool),
    b = postgresReleaseRepository(secondPool),
    plan = { files: [{ path: 'src/index.ts', content: 'export const x=1;' }] };
  const draft = {
    name: 'app',
    version: '1.0.0',
    owner: 'team',
    profile: 'node',
    fileCount: 1,
    digest: createHash('sha256').update(JSON.stringify(plan)).digest('hex'),
  };
  await pool.query('INSERT INTO console_pg_projects(id,name) VALUES($1,$2)', [p, 'Fixture']);
  {
    await pool.query("INSERT INTO console_pg_release_authorities VALUES($1,'staged')", [p]);
    await assert.rejects(a.create(p, 'author', draft, plan), /Authoritative/);
    await pool.query(
      "UPDATE console_pg_release_authorities SET state='authoritative' WHERE project_id=$1",
      [p],
    );
    await assert.rejects(a.create(p, 'author', draft, plan), /registered team/);
    await pgTransaction(pool, async (c) => {
      await lockReleaseAuthority(c, p);
      await c.query('INSERT INTO console_pg_release_teams VALUES($1,$2)', [p, 'team']);
    });
    await assert.rejects(a.create(p, 'author', draft, { files: [] }), /integrity/);
    const first = await a.create(p, 'author', draft, plan);
    assert.deepEqual((await b.source(p, first.id)).plan, plan);
    await assert.rejects(a.transition(p, first.id, 'author', 1, 'publish'), /Independent/);
    const races = await Promise.allSettled([
      a.transition(p, first.id, 'reviewer', 1, 'publish'),
      b.transition(p, first.id, 'other', 1, 'publish'),
    ]);
    assert.equal(races.filter((x) => x.status === 'fulfilled').length, 1);
    await pgTransaction(pool, async (c) => {
      await lockReleaseAuthority(c, p);
      await c.query("INSERT INTO console_pg_release_apps VALUES($1,'app',$2,'ready')", [
        p,
        first.id,
      ]);
    });
    assert.equal((await a.archivePreflight(p, first.id)).allowed, false);
    await assert.rejects(b.transition(p, first.id, 'reviewer', 2, 'archive'), /references/);
    await pgTransaction(pool, async (c) => {
      await lockReleaseAuthority(c, p);
      await c.query("UPDATE console_pg_release_apps SET state='archived' WHERE project_id=$1", [p]);
      await c.query("INSERT INTO console_pg_release_operations VALUES($1,'op','app','active')", [
        p,
      ]);
    });
    assert.equal((await b.archivePreflight(p, first.id)).allowed, false);
    await pgTransaction(pool, async (c) => {
      await lockReleaseAuthority(c, p);
      await c.query(
        "UPDATE console_pg_release_operations SET state='complete' WHERE project_id=$1",
        [p],
      );
      await c.query(
        "INSERT INTO console_pg_release_components VALUES($1,'target','app','team','active'),($1,'source','consumer','team','active')",
        [p],
      );
      await c.query("INSERT INTO console_pg_release_dependencies VALUES($1,'source','target')", [
        p,
      ]);
    });
    assert.equal((await a.archivePreflight(p, first.id)).components.length, 1);
    const second = await a.create(p, 'author', { ...draft, version: '2.0.0' }, plan);
    await b.transition(p, second.id, 'reviewer', 1, 'publish');
    assert.equal((await b.archivePreflight(p, first.id)).allowed, true);
    assert.equal((await b.transition(p, first.id, 'reviewer', 2, 'archive')).status, 'archived');
    assert.deepEqual(
      (await a.history(p, first.id)).items.map((x) => x.action),
      ['create', 'publish', 'archive'],
    );
    await assert.rejects(
      pool.query(
        'UPDATE console_pg_release_events SET actor=$3 WHERE project_id=$1 AND release_id=$2',
        [p, first.id, 'tampered'],
      ),
      /append-only/,
    );
    await assert.rejects(
      pool.query('DELETE FROM console_pg_release_events WHERE project_id=$1 AND release_id=$2', [
        p,
        first.id,
      ]),
      /append-only/,
    );
    // Intentionally retain fixture history in the dedicated disposable database.
    // Do not disable append-only protection for test cleanup.
  }
}
