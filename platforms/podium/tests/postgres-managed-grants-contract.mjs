import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migratePostgres } from '../dist/server/persistence/postgres/postgres-repository.js';
import { postgresManagedGrants } from '../dist/server/persistence/postgres/postgres-managed-grants.js';
/** Two actual pools connected to one disposable database. Do not run against live data. */
export async function runManagedGrantContract(pool, secondPool) {
  await migratePostgres(pool);
  const project = 'fixture-' + randomUUID().slice(0, 12),
    env = 'staging',
    author = { id: 'sso:author', role: 'operator', projects: [project], environments: [env] },
    reviewer = { ...author, id: 'sso:reviewer' };
  const approvers = [reviewer.id],
    a = postgresManagedGrants(pool),
    b = postgresManagedGrants(secondPool);
  await pool.query('INSERT INTO console_pg_projects(id,name) VALUES($1,$2)', [project, 'Fixture']);
  try {
    const { id } = await a.requestEmergency(author, project, env, 'Recovery');
    await assert.rejects(a.approveEmergency(author, id, [author.id]), /Independent/);
    await b.approveEmergency(reviewer, id, approvers);
    const outcomes = await Promise.allSettled([
      a.redeemEmergency(author, id),
      b.redeemEmergency(author, id),
    ]);
    const successes = outcomes.filter((x) => x.status === 'fulfilled');
    assert.equal(successes.length, 1);
    const credential = successes[0].value;
    assert.equal(
      (await b.authenticate('Bearer ' + credential.token)).id,
      'emergency:' + credential.grant.id,
    );
    await assert.rejects(
      b.revokeEmergency({ ...reviewer, projects: ['other'] }, id, approvers),
      /scope/,
    );
    await a.revokeEmergency(reviewer, id, approvers);
    assert.equal(await b.authenticate('Bearer ' + credential.token), undefined);
    const ordinary = await b.issue({
      label: 'ordinary',
      role: 'viewer',
      projects: [project],
      environments: [env],
      ttlHours: 1,
    });
    assert.equal(
      (await a.authenticate('Bearer ' + ordinary.token)).id,
      'managed:' + ordinary.grant.id,
    );
    const rotated = await a.rotate(ordinary.grant.id, ordinary.grant.revision);
    assert.equal(rotated.grant.id, ordinary.grant.id);
    assert.equal(rotated.grant.revision, 2);
    assert.equal(rotated.grant.expiresAt, ordinary.grant.expiresAt);
    assert.equal(await b.authenticate('Bearer ' + ordinary.token), undefined);
    assert.equal(
      (await b.authenticate('Bearer ' + rotated.token)).id,
      'managed:' + ordinary.grant.id,
    );
    await assert.rejects(b.rotate(ordinary.grant.id, ordinary.grant.revision), /changed/);
    await a.revoke(ordinary.grant.id);
    assert.equal(await b.authenticate('Bearer ' + rotated.token), undefined);
  } finally {
    await pool.query('DELETE FROM console_pg_emergency_requests WHERE project=$1', [project]);
    await pool.query("DELETE FROM console_pg_grants WHERE metadata->'projects' ? $1", [project]);
    await pool.query('DELETE FROM console_pg_projects WHERE id=$1', [project]);
  }
}
