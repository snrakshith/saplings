import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { backgroundAuthorization } from '../platforms/podium/src/server/projects/provisioning/worker-authorization.ts';

test('background authority rejects changed proofs, expiry and revocation across independent handles', () => {
  const db = new DatabaseSync(':memory:');
  let now = 1000;
  const token = 'fixture-host-admin-credential-with-32-characters';
  const a = backgroundAuthorization(db, token, () => now);
  const b = backgroundAuthorization(db, token, () => now);
  const op = {
    id: 'op',
    actor: 'local-admin',
    mode: 'live',
    state: 'queued',
    digest: 'digest',
    snapshotDigest: 'snapshot',
    input: { owner: 'owner', repository: 'repo' },
  };
  try {
    assert.equal(a.permits(op), false);
    a.grant('local-admin', op);
    assert.equal(b.permits(op), true);
    assert.equal(b.permits({ ...op, digest: 'other' }), false);
    assert.throws(() => b.revoke('sso:other', op), /Local admin/);
    b.revoke('local-admin', op);
    assert.equal(a.permits(op), false);
    a.grant('local-admin', op);
    now += 600_000;
    assert.equal(b.permits(op), false);
  } finally {
    db.close();
  }
});
