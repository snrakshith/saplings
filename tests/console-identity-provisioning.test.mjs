import assert from 'node:assert/strict';
import { test } from 'vitest';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import { identityProvisioning } from '../platforms/podium/src/server/identity-provisioning.ts';
import { operatorMayAccess } from '../platforms/podium/src/server/middleware/operator-policy.ts';
const target = { projectId: 'portal', tenantId: 'tenant-a', environment: 'test' };
const config = [
  {
    target,
    endpoint: 'https://broker.invalid/identity',
    credentialEnv: 'SAPLINGS_IDENTITY_FIXTURE',
  },
];
const secret = () => 'x'.repeat(40);
const approved = { name: 'Fixture', digest: 'a'.repeat(64), revision: 3 };
test('managed identity provisioning recovers unknown inverse without redispatch, with independent approval', async () => {
  const store = new InMemoryStore(),
    calls = [];
  let now = Date.now(),
    wrong = false;
  const send = async (url, options) => {
    assert.equal(String(url), config[0].endpoint);
    assert.equal(options.redirect, 'error');
    const {
      schema,
      requestId,
      target: scope,
      kind,
      operationId,
      action,
      input,
    } = JSON.parse(options.body);
    assert.deepEqual(scope, target);
    calls.push({ kind, action, operationId, input });
    const state =
      kind === 'configuration-create'
        ? 'failed'
        : kind === 'configuration-undo' && action === 'submit'
          ? 'unknown'
          : 'succeeded';
    return Response.json({
      schema,
      requestId,
      target: wrong ? { ...scope, tenantId: 'foreign' } : scope,
      kind,
      operationId,
      action,
      result: { state, reference: operationId },
    });
  };
  let service = identityProvisioning(store, config, secret, send, () => now);
  assert.equal(await service.status(target, 'author'), null);
  assert.equal(service.configured({ ...target, tenantId: 'foreign' }), false);
  await assert.rejects(
    service.start({ ...target, tenantId: 'foreign' }, 'author', approved),
    /not configured/,
  );
  const started = await service.start(target, 'author', approved);
  assert.equal((await service.start(target, 'author', approved)).id, started.id);
  await assert.rejects(service.start(target, 'reviewer', approved), /Existing/);
  await assert.rejects(
    service.start(target, 'author', { ...approved, digest: 'b'.repeat(64) }),
    /Existing/,
  );
  await assert.rejects(service.requestCompensation(target, 'author', 'Too soon'), /failed/);
  assert.equal((await service.advance(target, 'author')).step, 1);
  assert.equal((await service.advance(target, 'author')).state, 'failed');
  await assert.rejects(service.compensate(target, 'author'), /approval/);
  const request = await service.requestCompensation(
    target,
    'author',
    'Configuration creation failed',
  );
  await assert.rejects(service.approveCompensation(target, 'author', request.id), /Independent/);
  await assert.rejects(service.approveCompensation(target, 'reviewer', 'other'), /unavailable/);
  await service.approveCompensation(target, 'reviewer', request.id);
  assert.equal((await service.compensate(target, 'author')).compensation.state, 'running');
  service = identityProvisioning(store, config, secret, send, () => now);
  assert.equal((await service.compensate(target, 'author')).compensation.step, 0);
  assert.equal((await service.compensate(target, 'author')).compensation.state, 'succeeded');
  const length = calls.length;
  await service.compensate(target, 'author');
  assert.equal(calls.length, length);
  assert.deepEqual(
    calls.map((c) => [c.kind, c.action]),
    [
      ['identity-create', 'submit'],
      ['configuration-create', 'submit'],
      ['configuration-undo', 'submit'],
      ['configuration-undo', 'inspect'],
      ['identity-undo', 'submit'],
    ],
  );
  assert.equal(calls[2].input.originalOperationId, calls[1].operationId);
  assert.equal(calls[4].input.originalOperationId, calls[0].operationId);
  assert.equal((await service.status(target, 'reviewer')).state.compensation.state, 'succeeded');
});
test('mismatched provider evidence stays unknown and is reconciled without new submit', async () => {
  const store = new InMemoryStore(),
    calls = [];
  let wrong = true;
  const send = async (_url, options) => {
    const {
      schema,
      requestId,
      target: scope,
      kind,
      operationId,
      action,
    } = JSON.parse(options.body);
    calls.push(action);
    return Response.json({
      schema,
      requestId,
      target: wrong ? { ...scope, tenantId: 'wrong' } : scope,
      kind,
      operationId,
      action,
      result: { state: 'succeeded', reference: operationId },
    });
  };
  const service = identityProvisioning(store, config, secret, send);
  await service.start(target, 'author', approved);
  assert.equal((await service.advance(target, 'author')).step, 0);
  await assert.rejects(service.requestCompensation(target, 'author', 'Unknown'), /failed/);
  wrong = false;
  assert.equal((await service.reconcile(target, 'author')).step, 1);
  assert.deepEqual(calls, ['submit', 'inspect']);
  await assert.rejects(service.reconcile(target, 'author'), /not found/i);
  assert.deepEqual(calls, ['submit', 'inspect']);
  const rebound = identityProvisioning(
    store,
    [{ ...config[0], endpoint: 'https://other.invalid/identity' }],
    secret,
    send,
  );
  await assert.rejects(rebound.status(target, 'author'), /binding changed/);
});
test('expired independent approval blocks compensation and allows a new request', async () => {
  const store = new InMemoryStore();
  let now = Date.now();
  const service = identityProvisioning(
    store,
    config,
    secret,
    async (_url, options) => {
      const { schema, requestId, target, kind, operationId, action } = JSON.parse(options.body);
      return Response.json({
        schema,
        requestId,
        target,
        kind,
        operationId,
        action,
        result: { state: 'failed', reference: operationId },
      });
    },
    () => now,
  );
  await service.start(target, 'author', approved);
  await service.advance(target, 'author');
  const first = await service.requestCompensation(target, 'author', 'Failure');
  await service.approveCompensation(target, 'reviewer', first.id);
  now += 900001;
  await assert.rejects(service.compensate(target, 'author'), /approval/);
  const second = await service.requestCompensation(target, 'author', 'Retry review');
  assert.notEqual(first.id, second.id);
});
test('identity provisioning path excludes viewers, editors, foreign project and emergency grants', () => {
  const path = '/projects/portal/tenants/tenant-a/environments/test/identity-provisioning';
  const grant = { id: 'operator', role: 'operator', projects: ['portal'], environments: ['test'] };
  assert.equal(operatorMayAccess(grant, 'POST', path), true);
  for (const denied of [
    { ...grant, role: 'viewer' },
    { ...grant, role: 'editor' },
    { ...grant, projects: ['foreign'] },
    { ...grant, environments: ['production'] },
    { ...grant, id: 'emergency:fixture' },
  ])
    assert.equal(operatorMayAccess(denied, 'POST', path), false);
});
