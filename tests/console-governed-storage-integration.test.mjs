import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import { test } from 'vitest';
import { createSapling } from '../packages/sdk/dist/index.js';
import { createGovernedStorage } from '../packages/sdk/dist/domains/storage.js';
import { signedStorageFixture } from '../platforms/podium/tests/fixtures/storage-signed-provider-batch-10.mjs';
import {
  createLocalLogin,
  createServiceAuth,
} from '../platforms/podium/templates/starter/backend/src/services/auth.ts';
import { operationRoutes } from '../platforms/podium/templates/starter/backend/src/services/operations-routes.ts';
import { serviceErrors } from '../platforms/podium/templates/starter/backend/src/services/routes.ts';
import { starterScope } from '../platforms/podium/templates/starter/backend/src/services/runtime.ts';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';

test('governed storage is mounted, permission fenced and reconciles signed fixture effects through the console', async () => {
  const sdk = createSapling({ app: { id: 'storage-integration', environment: 'test' } });
  const { login, credentials } = createLocalLogin(starterScope.tenantId);
  const author = credentials.find((c) => c.label === 'author');
  const reviewer = credentials.find((c) => c.label === 'reviewer');
  const member = credentials.find((c) => c.label === 'member');
  // Test-only grants. No production or default local role is changed.
  author.permissions.push(
    'storage:write',
    'storage:usage',
    'storage:delete:propose',
    'storage:delete:approve',
  );
  reviewer.permissions.push('storage:usage', 'storage:delete:approve', 'storage:delete:execute');
  const context = {
    tenantId: starterScope.tenantId,
    actorId: 'author',
    permissions: author.permissions,
  };
  const fixture = signedStorageFixture(Date.now);
  const governed = createGovernedStorage({
    store: sdk.store,
    provider: fixture.provider,
    clock: Date.now,
    id: randomUUID,
    authorize: async (ctx, permission) => {
      if (!ctx.permissions?.includes(permission))
        throw Object.assign(Error('Denied'), { statusCode: 403 });
    },
    quota: async () => ({ bytes: 8, count: 2 }),
    audit: async (ctx, action, resource, tx) =>
      tx.put(ctx.tenantId, 'storage-integration-audit', { id: randomUUID(), action, resource }),
  });
  let enabled = false;
  const auth = createServiceAuth(login, 'x'.repeat(32), false);
  const application = express();
  application.use(
    express.json(),
    operationRoutes(
      async () => sdk,
      auth,
      starterScope,
      undefined,
      undefined,
      undefined,
      async () => (enabled ? governed : undefined),
    ),
    serviceErrors,
  );
  const starter = application.listen(0, '127.0.0.1');
  await once(starter, 'listening');
  const store = new ConsoleStore(':memory:');
  const token = 'console-storage-integration-token-123456789';
  const proxy = createConsoleApp({
    store,
    token,
    serviceTargets: [
      {
        origin: 'http://127.0.0.1:' + starter.address().port,
        projectId: starterScope.projectId,
        tenantId: starterScope.tenantId,
      },
    ],
  }).listen(0, '127.0.0.1');
  await once(proxy, 'listening');
  const base =
    'http://127.0.0.1:' +
    proxy.address().port +
    '/api/projects/' +
    starterScope.projectId +
    '/tenants/' +
    starterScope.tenantId +
    '/services/operations/';
  const call = (actor, input) =>
    fetch(base + 'storage-governance', {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + token,
        'x-saplings-operator': actor.token,
        'content-type': 'application/json',
      },
      body: JSON.stringify(input),
    });
  try {
    const upload = {
      action: 'upload-request',
      requestId: 'upload-one',
      key: 'documents/a.txt',
      bytes: 5,
      contentType: 'text/plain',
    };
    assert.equal((await call(author, upload)).status, 503);
    enabled = true;
    assert.equal((await call(member, upload)).status, 403);
    assert.equal((await call(author, { ...upload, tenantId: 'foreign' })).status, 400);
    const response = await call(author, upload);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /no-store/);
    const authorization = await response.json();
    assert.equal(
      (await call(author, { ...upload, requestId: 'upload-two', key: 'documents/b.txt' })).status,
      413,
    );
    assert.equal((await call(author, upload)).status, 409);
    fixture.upload(context, authorization.url, Buffer.from('hello'), 'text/plain');
    assert.deepEqual(
      await (await call(author, { action: 'upload-recover', requestId: 'upload-one' })).json(),
      { status: 'complete' },
    );
    const usage = await (await call(author, { action: 'usage', domain: 'all' })).json();
    assert.equal(usage.bytes, 5);
    assert.equal(usage.reservedBytes, 0);
    const version = 'version-upload-one';
    const download = await (
      await call(author, { action: 'download', key: upload.key, version })
    ).json();
    assert.equal(Buffer.from(fixture.download(context, download.url)).toString(), 'hello');
    assert.equal(
      (await call(author, { action: 'download', key: upload.key, version: 'wrong' })).status,
      404,
    );
    const metadata = {
      action: 'metadata',
      key: upload.key,
      version,
      revision: 1,
      metadata: { title: 'Reviewed fixture' },
    };
    assert.equal((await call(author, metadata)).status, 200);
    assert.equal((await call(author, metadata)).status, 409);
    assert.equal((await call(reviewer, metadata)).status, 403);
    const proposal = await (
      await call(author, {
        action: 'delete-propose',
        key: upload.key,
        version,
        reason: 'fixture cleanup',
      })
    ).json();
    const reviewResponse = await call(reviewer, {
      action: 'delete-review',
      requestId: proposal.id,
    });
    assert.equal(reviewResponse.status, 200);
    const review = await reviewResponse.json();
    assert.equal(review.key, upload.key);
    assert.equal(review.version, version);
    assert.equal(
      (
        await call(author, {
          action: 'delete-approve',
          requestId: proposal.id,
          reviewDigest: review.reviewDigest,
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await call(reviewer, {
          action: 'delete-approve',
          requestId: proposal.id,
          reviewDigest: '0'.repeat(64),
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await call(reviewer, {
          action: 'delete-approve',
          requestId: proposal.id,
          reviewDigest: review.reviewDigest,
        })
      ).status,
      200,
    );
    fixture.setProtection(context, upload.key, { legalHold: true, retainedUntil: 0 });
    assert.equal(
      (await call(reviewer, { action: 'delete-execute', requestId: proposal.id })).status,
      409,
    );
    assert.equal(fixture.deleteCalls(), 0);
    fixture.setProtection(context, upload.key, { legalHold: false, retainedUntil: 0 });
    assert.equal(
      (await call(reviewer, { action: 'delete-execute', requestId: proposal.id })).status,
      200,
    );
    assert.deepEqual(
      await (await call(reviewer, { action: 'delete-reconcile', requestId: proposal.id })).json(),
      { status: 'complete' },
    );
    assert.equal(fixture.deleteCalls(), 1);
    assert.equal(
      (await (await call(reviewer, { action: 'usage', domain: 'all' })).json()).bytes,
      0,
    );
  } finally {
    for (const listener of [proxy, starter])
      await new Promise((resolve) => listener.close(resolve));
    store.close();
    await sdk.lifecycle.close();
  }
});
