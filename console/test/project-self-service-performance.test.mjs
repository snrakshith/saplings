import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { LiveProvisioning } from '../dist/server/projects/provisioning/live.js';
import { sqliteMockScm } from '../dist/server/projects/provisioning/mock-scm.js';
import { provisioningWorker } from '../dist/server/projects/provisioning/worker.js';
import { planDigest } from '../dist/server/projects/provisioning/preview.js';

test('bounded mock queue processes concurrent worker ticks without duplicate registrations', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE projects(id TEXT PRIMARY KEY,name TEXT NOT NULL)');
  const engine = new LiveProvisioning(db, Date.now, 'mock'),
    provider = sqliteMockScm(db);
  const owners = ['example-org'],
    files = [{ path: 'README.md', content: 'x'.repeat(128 * 1024) }],
    snapshotDigest = 'a'.repeat(64);
  const worker = provisioningWorker(engine, provider, owners, {}, (op) => op.mode === 'mock');
  try {
    const start = performance.now();
    for (let n = 0; n < 12; n++) {
      const id = 'load-' + n,
        input = {
          id,
          name: id,
          category: 'mobile-saas',
          foundation: 'local',
          owner: owners[0],
          repository: id,
          visibility: 'private',
        };
      const preview = {
        id: randomUUID(),
        input,
        snapshotDigest,
        sourceCommit: null,
        digest: planDigest(input, snapshotDigest, null, files),
        manifest: [],
        expiresAt: Date.now() + 60000,
      };
      engine.submit('admin', randomUUID(), preview, files, owners, {});
    }
    for (let n = 0; n < 60; n++) await Promise.all([worker.tick(), worker.tick(), worker.tick()]);
    assert.equal(engine.list('admin').filter((op) => op.state === 'succeeded').length, 12);
    assert.equal(
      db.prepare('SELECT count(*) n FROM project_provisioning_mock_registrations').get().n,
      12,
    );
    assert.equal(db.prepare('SELECT count(*) n FROM projects').get().n, 0);
    assert.ok(worker.ready());
    console.log(
      JSON.stringify({
        scenario: '12 mock projects, 128 KiB source each',
        elapsedMs: Math.round(performance.now() - start),
      }),
    );
  } finally {
    await worker.stop();
    db.close();
  }
});
