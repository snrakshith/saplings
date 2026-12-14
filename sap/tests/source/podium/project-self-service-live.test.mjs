import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { LiveProvisioning } from '../dist/server/projects/provisioning/live.js';
import { planDigest } from '../dist/server/projects/provisioning/preview.js';
import { gitBlobHash, ScmFailure } from '../dist/server/projects/provisioning/github.js';
const owners = ['example-org'];
const files = [{ path: 'README.md', content: 'reviewed source\n' }];
const input = {
  id: 'example-app',
  name: 'Example App',
  category: 'mobile-saas',
  foundation: 'local',
  owner: 'example-org',
  repository: 'example-app',
  visibility: 'private',
};
const sourceCommit = 'a'.repeat(40),
  snapshotDigest = 'b'.repeat(64);
const digest = planDigest(input, snapshotDigest, sourceCommit, files);
const preview = {
  id: '12345678-1234-1234-1234-123456789abc',
  input,
  sourceCommit,
  snapshotDigest,
  digest,
  manifest: [],
  expiresAt: 99999,
};
const key = randomUUID();
const qualification = { 'mobile-saas': snapshotDigest };
const receipt = { id: '123', url: 'https://github.com/example-org/example-app', branch: 'main' };
const commit = 'c'.repeat(40);
function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE projects(id TEXT PRIMARY KEY,name TEXT)');
  return { db, live: new LiveProvisioning(db, () => 1000) };
}
test('git blob digest matches known Git empty blob', () =>
  assert.equal(gitBlobHash(''), 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391'));
test('qualified reviewed bytes, reservations, journal and atomic registration', async () => {
  const { db, live } = fixture();
  try {
    assert.throws(() => live.submit('admin', key, preview, files, owners, {}));
    const op = live.submit('admin', key, preview, files, owners, qualification);
    assert.equal(live.submit('admin', key, preview, files, owners, qualification).id, op.id);
    assert.throws(() => live.submit('other', key, preview, files, owners, qualification));
    const calls = [];
    const provider = {
      create: async () => {
        calls.push('create');
        return receipt;
      },
      publish: async (_i, _r, f) => {
        assert.deepEqual(f, files);
        calls.push('publish');
        return commit;
      },
      verify: async () => {
        calls.push('verify');
      },
      govern: async () => {
        calls.push('govern');
      },
      verifyPolicy: async () => {
        calls.push('verifyPolicy');
      },
    };
    for (let i = 0; i < 5; i++) await live.advance('admin', op.id, provider, owners, qualification);
    assert.deepEqual(calls, [
      'create',
      'publish',
      'verify',
      'govern',
      'verify',
      'verify',
      'verifyPolicy',
    ]);
    assert.equal(live.list('admin')[0].state, 'succeeded');
    assert.equal(
      db.prepare('SELECT repository_id FROM project_provisioning_bindings').get().repository_id,
      '123',
    );
    assert.equal(db.prepare('SELECT count(*) n FROM projects').get().n, 1);
    assert.equal(
      db.prepare('SELECT owner FROM developer_teams WHERE project_id=?').get(input.id).owner,
      'admin',
    );
    assert.equal(live.projectSummary(input.id).repository.id, '123');
    assert.equal(
      JSON.parse(db.prepare('SELECT evidence FROM catalog_repository_evidence').get().evidence)
        .commit,
      commit,
    );
    assert.equal(live.list('other').length, 0);
  } finally {
    db.close();
  }
});
test('concurrent and ambiguous create never replay', async () => {
  const { db, live } = fixture();
  try {
    const op = live.submit('admin', key, preview, files, owners, qualification);
    let reject;
    const provider = {
      create: () =>
        new Promise((_resolve, r) => {
          reject = r;
        }),
    };
    const active = live.advance('admin', op.id, provider, owners, qualification);
    await assert.rejects(live.advance('admin', op.id, provider, owners, qualification));
    reject(new ScmFailure('unknown', 'GitHub outcome could not be established.'));
    assert.equal((await active).state, 'reconciliation_required');
    await assert.rejects(live.advance('admin', op.id, provider, owners, qualification));
    assert.equal(db.prepare('SELECT count(*) n FROM projects').get().n, 0);
  } finally {
    db.close();
  }
});

test('pre-effect cancellation releases reservation without deleting history', () => {
  const { db, live } = fixture();
  try {
    const op = live.submit('admin', key, preview, files, owners, qualification);
    assert.equal(live.reserved(input.id), true);
    assert.equal(live.cancel('admin', op.id).state, 'cancelled');
    assert.equal(live.reserved(input.id), false);
    assert.equal(live.list('admin')[0].state, 'cancelled');
    const next = { ...preview, id: '22345678-1234-1234-1234-123456789abc' };
    assert.notEqual(
      live.submit(
        'admin',
        'bbcdefab-1234-1234-1234-123456789abc',
        next,
        files,
        owners,
        qualification,
      ).id,
      op.id,
    );
  } finally {
    db.close();
  }
});
test('read-back retries have backoff and mutation failures cannot be retried', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE projects(id TEXT PRIMARY KEY,name TEXT NOT NULL)');
  let time = 1000;
  const live = new LiveProvisioning(db, () => time);
  try {
    const op = live.submit('admin', key, preview, files, owners, qualification);
    const provider = {
      create: async () => receipt,
      publish: async () => commit,
      verify: async () => {
        throw new Error('timeout');
      },
    };
    await live.advance('admin', op.id, provider, owners, qualification);
    await live.advance('admin', op.id, provider, owners, qualification);
    assert.equal(
      (await live.advance('admin', op.id, provider, owners, qualification)).state,
      'reconciliation_required',
    );
    assert.throws(() => live.retryReadOnly('admin', op.id, owners, qualification));
    time += 3000;
    assert.equal(live.retryReadOnly('admin', op.id, owners, qualification).state, 'queued');
    assert.equal(live.diagnostics('admin').counts.queued, 1);
  } finally {
    db.close();
  }
});

test('lost publish response is reconciled only against persisted candidate and exact remote bytes', async () => {
  const { db, live } = fixture();
  try {
    let writes = 0;
    const op = live.submit('admin', key, preview, files, owners, qualification);
    const provider = {
      create: async (_input, _id, checkpoint) => {
        checkpoint(receipt);
        return receipt;
      },
      publish: async (_input, _receipt, _files, checkpoint) => {
        writes++;
        checkpoint(commit);
        throw new ScmFailure('unknown', 'Lost ref response.');
      },
      verify: async (_input, r, c, f) => {
        assert.equal(r.id, receipt.id);
        assert.equal(c, commit);
        assert.deepEqual(f, files);
      },
      govern: async () => {},
      verifyPolicy: async () => {},
    };
    await live.advance('admin', op.id, provider, owners, qualification);
    const failed = await live.advance('admin', op.id, provider, owners, qualification);
    assert.equal(failed.state, 'reconciliation_required');
    assert.equal(failed.candidateCommit, commit);
    const recovered = await live.reconcile('admin', op.id, provider, owners, qualification);
    assert.equal(recovered.stage, 'verify');
    assert.equal(recovered.commit, commit);
    assert.equal(writes, 1);
    assert.ok(live.events('admin', op.id).length > 4);
    assert.throws(() => live.events('other', op.id));
  } finally {
    db.close();
  }
});

test('catalog evidence refresh selects only the registered immutable binding', async () => {
  const { db, live } = fixture();
  try {
    const op = live.submit('admin', key, preview, files, owners, qualification);
    let reads = 0;
    const provider = {
      create: async () => receipt,
      publish: async () => commit,
      verify: async () => {},
      govern: async () => {},
      verifyPolicy: async () => {},
      repositoryEvidence: async (i, r, c) => {
        reads++;
        assert.equal(i.owner, owners[0]);
        assert.equal(r.id, receipt.id);
        return {
          repositoryId: r.id,
          repository: i.owner + '/' + i.repository,
          commit: c,
          license: null,
          observedAt: new Date(1000).toISOString(),
        };
      },
    };
    assert.equal(
      await live.refreshCatalogEvidence(input.id, input.id, commit, provider),
      undefined,
    );
    for (let i = 0; i < 5; i++) await live.advance('admin', op.id, provider, owners, qualification);
    assert.equal(
      await live.refreshCatalogEvidence(input.id, 'other-component', commit, provider),
      undefined,
    );
    assert.equal(
      await live.refreshCatalogEvidence('other-project', input.id, commit, provider),
      undefined,
    );
    assert.equal(
      (await live.refreshCatalogEvidence(input.id, input.id, commit, provider)).repositoryId,
      receipt.id,
    );
    assert.equal(reads, 1);
    await assert.rejects(
      live.refreshCatalogEvidence(input.id, input.id, commit, {
        ...provider,
        repositoryEvidence: async () => ({
          repositoryId: '999',
          repository: 'elsewhere/wrong',
          commit,
          license: null,
          observedAt: new Date(1000).toISOString(),
        }),
      }),
      /identity changed/,
    );
  } finally {
    db.close();
  }
});
test('durable metrics aggregate queue and governance outcomes without scope identifiers', async () => {
  const db = new DatabaseSync(':memory:');
  let time = 1000;
  db.exec('CREATE TABLE projects(id TEXT PRIMARY KEY,name TEXT NOT NULL)');
  try {
    const live = new LiveProvisioning(db, () => time);
    const op = live.submit('private-actor', key, preview, files, owners, qualification);
    time += 301000;
    assert.equal(live.metricSnapshot().oldestQueuedAgeMs, 301000);
    assert.equal(live.metricSnapshot().counts.queued, 1);
    const provider = {
      create: async () => receipt,
      publish: async () => commit,
      verify: async () => {},
      govern: async () => {
        throw new ScmFailure('denied', 'Policy unavailable.');
      },
      verifyPolicy: async () => {},
    };
    for (let i = 0; i < 4; i++)
      await live.advance('private-actor', op.id, provider, owners, qualification);
    const sample = live.metricSnapshot();
    assert.equal(sample.counts.reconciliation_required, 1);
    assert.equal(sample.policyFailures, 1);
    assert.equal(sample.uncertainAttempts, 1);
    assert.equal(sample.oldestQueuedAgeMs, 0);
    assert.ok(!JSON.stringify(sample).includes('private-actor'));
    assert.ok(!JSON.stringify(sample).includes(input.id));
  } finally {
    db.close();
  }
});
