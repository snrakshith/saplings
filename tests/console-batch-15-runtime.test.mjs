import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  createBoundTenantRuntime,
  projectRuntimeStatus,
} from '../platforms/podium/src/server/runtime-tenant-bound.ts';
import { createHostTenantRuntime } from '../platforms/podium/src/server/runtime-tenant-host.ts';

const scope = { projectId: 'alpha', tenantId: 'north', environment: 'development' };
const record = { name: 'North', region: 'default', status: 'active', revision: 1 };
const binding = {
  target: scope,
  origin: 'https://runtime.example.invalid',
  credentialEnv: 'SAPLINGS_RUNTIME_ALPHA',
};
const credential = 'fixture-token-'.padEnd(32, 'x');
const secret = () => credential;
const response = (target = scope, data = record) =>
  new Response(JSON.stringify({ target, record: data }), {
    headers: { 'content-type': 'application/json' },
  });

test('IDP-03-008 projection drops secrets and validates logical status', () => {
  assert.deepEqual(
    projectRuntimeStatus({ ...record, secret: 'do not expose', tenantId: 'north' }),
    record,
  );
  for (const patch of [{ revision: 0 }, { status: 'unknown' }, { name: '' }, { region: null }])
    assert.throws(
      () => projectRuntimeStatus({ ...record, ...patch }),
      (e) => e.status === 502,
    );
});
test('IDP-03-012/017 host registry validates exact target and prevents untrusted origins', async () => {
  const calls = [];
  const provider = createHostTenantRuntime([binding], secret, async (url, init) => {
    calls.push({ url: String(url), init });
    return response();
  });
  assert.equal(provider.configured(scope), true);
  assert.equal(provider.configured({ ...scope, tenantId: 'south' }), false);
  await assert.rejects(
    provider.status({ ...scope, tenantId: 'south' }, 'operator'),
    (e) => e.status === 404,
  );
  assert.equal(calls.length, 0);
  assert.deepEqual(await provider.status(scope, 'operator'), record);
  assert.equal(calls[0].url, 'https://runtime.example.invalid/api/runtime/tenant-lifecycle');
  assert.equal(calls[0].init.redirect, 'error');
  assert.equal(calls[0].init.headers.authorization, 'Bearer ' + credential);
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    target: scope,
    actor: 'operator',
    request: { action: 'status' },
  });
  for (const origin of [
    'http://remote.example.invalid',
    'https://user:password@runtime.example.invalid',
    'https://runtime.example.invalid/path',
    'https://runtime.example.invalid/?secret=x',
  ])
    assert.throws(() => createHostTenantRuntime([{ ...binding, origin }], secret));
  assert.throws(() => createHostTenantRuntime([binding, binding], secret));
  assert.throws(() => createHostTenantRuntime([binding], () => undefined));
});
test('IDP-03-018 mismatched response scope, unexpected status and oversized response fail closed', async () => {
  const wrong = createHostTenantRuntime([binding], secret, async () =>
    response({ ...scope, tenantId: 'south' }),
  );
  await assert.rejects(wrong.status(scope, 'operator'), (e) => e.status === 502);
  const oversize = createHostTenantRuntime(
    [binding],
    secret,
    async () =>
      new Response('x'.repeat(257 * 1024), { headers: { 'content-type': 'application/json' } }),
  );
  await assert.rejects(oversize.status(scope, 'operator'), (e) => e.status === 502);
  const invalid = createHostTenantRuntime([binding], secret, async () =>
    response(scope, { ...record, status: 'healthy' }),
  );
  await assert.rejects(invalid.status(scope, 'operator'), (e) => e.status === 502);
});
test('IDP-03-019 timeout aborts transport and returns unknown instead of success', async () => {
  let observed;
  const provider = createBoundTenantRuntime(
    [scope],
    async (_scope, _actor, _request, signal) => {
      observed = signal;
      return new Promise(() => {});
    },
    10,
  );
  await assert.rejects(
    provider.status(scope, 'operator'),
    (e) => e.status === 504 && /unknown/.test(e.message),
  );
  assert.equal(observed.aborted, true);
});
test('IDP-03-020 timeout after provider commit reconciles without duplicate provisioning', async () => {
  let stored = null,
    writes = 0;
  const actions = [];
  const provider = createBoundTenantRuntime(
    [scope],
    async (target, _actor, request) => {
      actions.push(request.action);
      if (request.action === 'status') return { target, record: stored };
      writes++;
      stored = record;
      return new Promise(() => {});
    },
    10,
  );
  await assert.rejects(provider.provision(scope, 'operator', 'North'), (e) => e.status === 504);
  assert.deepEqual(await provider.provision(scope, 'operator', 'North'), record);
  assert.equal(writes, 1);
  assert.deepEqual(actions, ['status', 'provision', 'status']);
});
test('IDP-03-009/020 revision fencing and concurrent live mutation rejection', async () => {
  let current = record,
    finish;
  const calls = [];
  const provider = createBoundTenantRuntime([scope], async (target, _actor, request) => {
    calls.push(request.action);
    if (request.action === 'status') return { target, record: current };
    await new Promise((r) => {
      finish = r;
    });
    current = { ...current, revision: 2, status: 'suspended' };
    return { target, record: current };
  });
  const first = provider.transition(scope, 'operator', 1, 'suspend');
  await new Promise((r) => setTimeout(r, 0));
  await assert.rejects(
    provider.transition(scope, 'operator', 1, 'suspend'),
    (e) => e.status === 409,
  );
  finish();
  assert.equal((await first).status, 'suspended');
  await assert.rejects(
    provider.transition(scope, 'operator', 1, 'activate'),
    (e) => e.status === 409,
  );
  assert.deepEqual(calls, ['status', 'suspend', 'status']);
});
