import { test } from 'vitest';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import { openNativeStorageBroker } from '../platforms/podium/runtime/storage/native-broker.mjs';
import { createNativeBrokerServer } from '../platforms/podium/runtime/storage/server.mjs';
import { openGovernedStorage } from '../platforms/podium/templates/starter/backend/src/deployment/providers/governed-storage.ts';
import { storageRecovery } from '../platforms/podium/templates/starter/backend/src/deployment/providers/storage-recovery.ts';

test('actual Starter SDK client and native broker preserve quota, exact bytes and deletion evidence', async () => {
  const root = await mkdtemp(join(tmpdir(), 'saplings-starter-native-'));
  const scope = { projectId: 'portal', tenantId: 'tenant-a', environment: 'staging' },
    tenant = scope.tenantId,
    namespace = 'portal-v1';
  const limits = Object.fromEntries(
    ['all', 'documents', 'reports', 'attachments', 'exports'].map((d) => [
      d,
      { bytes: 8, count: 2 },
    ]),
  );
  const binding = {
    endpoint: 'https://broker.invalid/governed',
    namespace,
    uploadOrigin: 'https://upload.invalid',
    downloadOrigin: 'https://download.invalid',
    limits,
  };
  const actorRules = {
    author: {
      domains: ['documents', 'reports'],
      actions: ['head', 'issue-upload', 'inspect-upload', 'issue-download'],
    },
    reviewer: {
      domains: ['documents'],
      actions: ['head', 'delete-if-version', 'inspect-deletion'],
    },
  };
  const token = 't'.repeat(48);
  const broker = openNativeStorageBroker({
    ...binding,
    database: join(root, 'data.sqlite'),
    scope,
    actorRules,
    signingKey: Buffer.alloc(32, 29),
  });
  const server = createNativeBrokerServer(broker, token);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const send = (url, options) => {
    assert.equal(url, binding.endpoint);
    return fetch(base + '/governed', options);
  };
  const env = {
    SAPLINGS_GOVERNED_STORAGE: JSON.stringify(binding),
    SAPLINGS_GOVERNED_STORAGE_TOKEN: token,
  };
  const store = new InMemoryStore();
  const author = {
    tenantId: tenant,
    actorId: 'author',
    permissions: ['storage:write', 'storage:read', 'storage:usage', 'storage:delete:propose'],
  };
  const reviewer = {
    tenantId: tenant,
    actorId: 'reviewer',
    permissions: ['storage:delete:approve', 'storage:delete:execute'],
  };
  try {
    const opened = await openGovernedStorage(store, scope, env, send),
      service = opened.service;
    await opened.readiness();
    const grant = await service.requestUpload(author, {
      requestId: 'req-1',
      key: 'documents/a.txt',
      bytes: 5,
      contentType: 'text/plain',
    });
    await assert.rejects(
      service.requestUpload(author, {
        requestId: 'req-2',
        key: 'reports/b.txt',
        bytes: 4,
        contentType: 'text/plain',
      }),
      /quota/i,
    );
    const transfer = await fetch(base + new URL(grant.url).pathname, {
      method: 'PUT',
      headers: grant.headers,
      body: 'abcde',
    });
    assert.equal(transfer.status, 201);
    const { version } = await transfer.json();
    const tick = storageRecovery(store, service, tenant);
    assert.equal((await tick()).settled, 1);
    const usage = await service.usage(author);
    assert.equal(usage.bytes, 5);
    assert.equal(usage.count, 1);
    assert.equal(usage.reservedBytes, 0);
    const download = await service.download(author, 'documents/a.txt', version);
    assert.equal(await (await fetch(base + new URL(download.url).pathname)).text(), 'abcde');
    const proposal = await service.proposeDelete(author, {
      key: 'documents/a.txt',
      version,
      reason: 'Reviewed test',
    });
    const review = await service.reviewDelete(reviewer, proposal.id);
    await service.approveDelete(reviewer, proposal.id, review.reviewDigest);
    await service.executeDelete(reviewer, proposal.id);
    assert.equal((await tick()).settled, 1);
    assert.equal((await service.usage(author)).bytes, 0);
    assert.equal((await service.usage(author)).count, 0);
    assert.equal((await fetch(base + new URL(download.url).pathname)).status, 404);
    const snapshot = broker.freezeInventory();
    assert.equal(snapshot.usage[0].bytes, 0);
    assert.equal(snapshot.usage[0].count, 0);
    assert.equal(snapshot.usage[0].reservedBytes, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    broker.close();
    await rm(root, { recursive: true, force: true });
  }
}, 20000);
