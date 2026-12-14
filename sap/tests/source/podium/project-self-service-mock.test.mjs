import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { ProjectProvisioningStore } from '../dist/server/projects/provisioning/store.js';
import { loadSnapshot } from '@saplings/mcp';

test('all three existing template outputs traverse the isolated durable mock SCM and catalog path', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE projects(id TEXT PRIMARY KEY,name TEXT NOT NULL)');
  const snapshot = loadSnapshot();
  const owners = ['example-org'];
  const store = new ProjectProvisioningStore(db, () => snapshot);
  try {
    for (const [index, category] of [
      'api-as-a-service',
      'internal-enterprise-tools',
      'mobile-saas',
    ].entries()) {
      const id = 'mock-app-' + index;
      const preview = store.preview(
        'admin',
        {
          id,
          name: id,
          category,
          foundation: category === 'mobile-saas' ? 'local' : 'starter',
          owner: owners[0],
          repository: id,
          visibility: 'private',
        },
        owners,
      );
      const key = '12345678-1234-1234-1234-123456789ab' + index;
      let op = store.submitLive('admin', preview.id, preview.digest, key, owners, {}, 'mock');
      for (let n = 0; n < 5; n++)
        op = await store.mockPipeline.advance('admin', op.id, store.mockScm, owners, {});
      assert.equal(op.state, 'succeeded');
      assert.equal(op.mode, 'mock');
      assert.match(op.repository.id, /^mock-/);
      assert.equal(op.registration.kind, 'mock');
      assert.equal(
        store.submitLive('admin', preview.id, preview.digest, key, owners, {}, 'mock').id,
        op.id,
      );
    }
    assert.equal(db.prepare('SELECT count(*) n FROM projects').get().n, 0);
    assert.equal(
      db.prepare('SELECT count(*) n FROM project_provisioning_mock_registrations').get().n,
      3,
    );
    assert.equal(store.live.list('admin').length, 0);
    assert.equal(store.mockPipeline.list('other').length, 0);
  } finally {
    db.close();
  }
});
