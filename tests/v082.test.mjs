import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import {
  InMemoryStore,
  ProviderOperations,
  GitHubWorkflowAdapter,
  githubOperationDriver,
  StripeRecurringGateway,
  createSapling,
  timeout,
} from '@saplings/sdk';
import {
  MemoryEventJournal,
  RedisStreamJournal,
  RealtimeHub,
  ReplayGapError,
} from '@saplings/sdk/realtime';
import { runScan } from '@saplings/security';
const ctx = { tenantId: 'tenant-a', actorId: 'owner', permissions: ['*'] };
const principal = { tenantId: 'tenant-a', userId: 'owner' };
const policy = {
  enabled: true,
  allowNoOrigin: true,
  authenticate: () => principal,
  authorize: () => true,
  replayPollMs: 25,
};
const wait = async (predicate, ms = 1500) => {
  const end = Date.now() + ms;
  while (!predicate()) {
    if (Date.now() > end) throw Error('Wait timeout');
    await new Promise((r) => setTimeout(r, 10));
  }
};

test('provider ledger deduplicates parallel dispatch, rejects conflicts and fences tenant/actor', async () => {
  let calls = 0;
  const store = new InMemoryStore();
  const ops = new ProviderOperations(store, {
    deploy: {
      submit: async () => {
        calls++;
        return { state: 'accepted' };
      },
      inspect: async () => ({ state: 'succeeded', reference: 'run-1' }),
    },
  });
  const [a, b] = await Promise.all([
    ops.submit(ctx, 'deploy', 'key', { a: 1, b: 2 }),
    ops.submit(ctx, 'deploy', 'key', { b: 2, a: 1 }),
  ]);
  assert.equal(a.id, b.id);
  assert.equal(calls, 1);
  await assert.rejects(ops.submit(ctx, 'deploy', 'key', { a: 2 }), { code: 'CONFLICT' });
  await assert.rejects(ops.get({ ...ctx, tenantId: 'other' }, a.id), { code: 'NOT_FOUND' });
  await assert.rejects(ops.get({ ...ctx, actorId: 'other' }, a.id), { code: 'NOT_FOUND' });
  const result = await ops.reconcile(ctx, a.id);
  assert.equal(result.state, 'succeeded');
  assert.equal(result.reference, 'run-1');
  assert.equal((await ops.reconcile(ctx, a.id)).state, 'succeeded');
});
test('provider ambiguity is persisted; no automatic redispatch after timeout', async () => {
  let calls = 0;
  const store = new InMemoryStore();
  const driver = {
    submit: async () => {
      calls++;
      throw Error('lost response');
    },
    inspect: async () => ({ state: 'unknown' }),
  };
  const ops = new ProviderOperations(store, { deploy: driver }, 50);
  const a = await ops.submit(ctx, 'deploy', 'key', {});
  assert.equal(a.state, 'unknown');
  const restarted = new ProviderOperations(store, { deploy: driver }, 50);
  assert.equal((await restarted.submit(ctx, 'deploy', 'key', {})).state, 'unknown');
  assert.equal((await restarted.reconcile(ctx, a.id)).state, 'unknown');
  assert.equal(calls, 1);
});
test('configured provider ledger enforces permission and tenant freeze', async () => {
  const sdk = createSapling({
    app: { id: 'test', environment: 'test' },
    expanded: {
      providerOperations: {
        deploy: {
          submit: async () => ({ state: 'accepted' }),
          inspect: async () => ({ state: 'unknown' }),
        },
      },
    },
  });
  await assert.rejects(
    sdk.providerOperations.submit({ ...ctx, permissions: [] }, 'deploy', 'key', {}),
    { code: 'FORBIDDEN' },
  );
  await sdk.store.put(ctx.tenantId, 'tenant-profile', { id: 'profile', status: 'offboarding' });
  await assert.rejects(sdk.providerOperations.submit(ctx, 'deploy', 'key', {}), {
    code: 'TENANT_FROZEN',
  });
});
test('GitHub driver reconciles only exact operation and fixed workflow target (mock transport)', async () => {
  const original = globalThis.fetch;
  let dispatch, requested;
  globalThis.fetch = async (url, options) => {
    requested = String(url);
    if (options.method === 'POST') {
      dispatch = JSON.parse(options.body);
      return new Response(null, { status: 204 });
    }
    return Response.json({
      workflow_runs: [
        {
          id: 9,
          display_title: 'sapling:' + dispatch.inputs.operation_id,
          event: 'workflow_dispatch',
          head_branch: 'main',
          status: 'completed',
          conclusion: 'success',
        },
        {
          id: 10,
          display_title: 'other',
          event: 'workflow_dispatch',
          head_branch: 'main',
          status: 'completed',
          conclusion: 'success',
        },
      ],
    });
  };
  try {
    const adapter = new GitHubWorkflowAdapter('owner', 'repo', async () => 'mock', {
      'SAAS-165:deploy': {
        workflow: 'deploy.yml',
        ref: 'main',
        tenantIds: [ctx.tenantId],
        inputNames: ['operation_id', 'tenant_id'],
      },
    });
    const ops = new ProviderOperations(new InMemoryStore(), {
      deploy: githubOperationDriver(adapter, 'SAAS-165', 'deploy'),
    });
    const a = await ops.submit(ctx, 'deploy', 'key', { confirm: true });
    assert.equal(a.state, 'accepted');
    assert.equal(dispatch.inputs.operation_id, a.id);
    const b = await ops.reconcile(ctx, a.id);
    assert.equal(b.state, 'succeeded');
    assert.equal(b.reference, '9');
    assert.match(requested, /deploy.yml\/runs/);
  } finally {
    globalThis.fetch = original;
  }
});
test('Stripe recurring gateway persists intent, verifies invoice and polls rather than creating again (mock)', async () => {
  let posts = 0,
    gets = 0,
    attempt;
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (options.method === 'POST') {
      posts++;
      attempt = options.body.get('metadata[sapling_attempt]');
      assert.equal(options.body.get('off_session'), 'true');
    } else gets++;
    return Response.json({
      id: 'pi_123',
      customer: 'cus_abc',
      amount: 1000,
      currency: 'inr',
      metadata: { sapling_attempt: attempt },
      status: gets ? 'succeeded' : 'processing',
      amount_received: gets ? 1000 : 0,
    });
  };
  try {
    const store = new InMemoryStore(),
      gateway = new StripeRecurringGateway(
        store,
        async () => 'mock',
        async () => ({ customer: 'cus_abc', paymentMethod: 'pm_abc', offSessionApproved: true }),
      );
    const req = {
      tenantId: ctx.tenantId,
      customerId: 'c',
      invoiceId: 'i',
      amountMinor: 1000,
      currency: 'INR',
      idempotencyKey: 'key',
    };
    assert.equal((await gateway.charge(req)).status, 'pending');
    assert.equal((await gateway.charge(req)).status, 'paid');
    assert.equal(posts, 1);
    assert.equal(gets, 1);
    await assert.rejects(gateway.charge({ ...req, amountMinor: 2000 }), { code: 'CONFLICT' });
  } finally {
    globalThis.fetch = original;
  }
});
test('Stripe ambiguous creation is never automatically repeated; trusted recovery binds a verified intent', async () => {
  let posts = 0,
    attempt;
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (options.method === 'POST') {
      posts++;
      attempt = options.body.get('metadata[sapling_attempt]');
      throw Error('lost response');
    }
    return Response.json({
      id: 'pi_123',
      customer: 'cus_abc',
      amount: 1000,
      currency: 'inr',
      metadata: { sapling_attempt: attempt },
      status: 'succeeded',
      amount_received: 1000,
    });
  };
  try {
    const store = new InMemoryStore(),
      gateway = new StripeRecurringGateway(
        store,
        async () => 'mock',
        async () => ({ customer: 'cus_abc', paymentMethod: 'pm_abc', offSessionApproved: true }),
      );
    const req = {
      tenantId: ctx.tenantId,
      customerId: 'c',
      invoiceId: 'i',
      amountMinor: 1000,
      currency: 'INR',
      idempotencyKey: 'key',
    };
    await assert.rejects(gateway.charge(req));
    assert.equal((await gateway.charge(req)).status, 'pending');
    await gateway.recover(req, 'pi_123');
    assert.equal((await gateway.charge(req)).status, 'paid');
    assert.equal(posts, 1);
  } finally {
    globalThis.fetch = original;
  }
});
test('outbox delivery outcome is atomic with job completion; reserved job keys cannot collide', async () => {
  const sdk = createSapling({
    app: { id: 'test', environment: 'test' },
    expanded: {
      worker: { requireDurableEventHandler: true, eventHandlers: { evt: async () => {} } },
    },
  });
  const out = await sdk.automation.outbox(ctx, { type: 'evt', payload: {} });
  await assert.rejects(
    sdk.automation.enqueue(ctx, { type: 'event.dispatch', idempotencyKey: `outbox:${out.id}` }),
    { code: 'FORBIDDEN' },
  );
  await sdk.worker.tick([ctx]);
  assert.equal((await sdk.store.get(ctx.tenantId, 'outbox', out.id)).status, 'delivered');
});
test('unhandled durable event retries then marks outbox dead; replay can be explicitly requeued', async () => {
  const sdk = createSapling({
    app: { id: 'test', environment: 'test' },
    expanded: { worker: { requireDurableEventHandler: true } },
  });
  const out = await sdk.automation.outbox(ctx, { type: 'evt', payload: {} });
  await sdk.worker.relay(ctx);
  const id = `outbox:${out.id}`,
    row = await sdk.store.get(ctx.tenantId, 'durable-jobs', id);
  await sdk.store.put(ctx.tenantId, 'durable-jobs', { ...row, maxAttempts: 1 });
  await sdk.automation.work(ctx);
  assert.equal((await sdk.store.get(ctx.tenantId, 'outbox', out.id)).status, 'dead');
  await sdk.automation.requeue(ctx, id);
  assert.equal((await sdk.store.get(ctx.tenantId, 'outbox', out.id)).status, 'relayed');
});
test('outbox uses cursor pagination and revisits next page', async () => {
  const sdk = createSapling({ app: { id: 'test', environment: 'test' } });
  for (let i = 0; i < 5; i++)
    await sdk.store.put(ctx.tenantId, 'outbox', {
      id: `row${i}`,
      status: 'pending',
      type: 'event',
      payload: {},
    });
  assert.equal(await sdk.worker.relay(ctx, 2), 2);
  assert.equal(await sdk.worker.relay(ctx, 2), 2);
  assert.equal(await sdk.worker.relay(ctx, 2), 1);
  assert.equal((await sdk.store.list(ctx.tenantId, 'durable-jobs')).length, 5);
});
test('journal reconnect delivers ordered retained events and polls cross-hub append with tenant isolation', async () => {
  const journal = new MemoryEventJournal(10),
    a = new RealtimeHub({ ...policy, journal }),
    b = new RealtimeHub({ ...policy, journal });
  const first = await a.publish(principal, 'updates', 1);
  await a.publish(principal, 'updates', 2);
  const seen = [],
    other = [];
  const c = b.connect(
      principal,
      (e) => seen.push(e.data),
      () => {},
    ),
    d = b.connect(
      { ...principal, tenantId: 'tenant-b' },
      (e) => other.push(e.data),
      () => {},
    );
  try {
    await c.subscribe('updates', first);
    await d.subscribe('updates', '0');
    await a.publish(principal, 'updates', 3);
    await wait(() => seen.length === 2);
    assert.deepEqual(seen, [2, 3]);
    assert.deepEqual(other, []);
  } finally {
    await a.close();
    await b.close();
  }
});
test('expired journal cursor rejects rather than silently skipping data', async () => {
  const hub = new RealtimeHub({ ...policy, journal: new MemoryEventJournal(1) });
  const first = await hub.publish(principal, 'updates', 1);
  await hub.publish(principal, 'updates', 2);
  const connection = hub.connect(
    principal,
    () => {},
    () => {},
  );
  try {
    await assert.rejects(connection.subscribe('updates', first), ReplayGapError);
    await assert.rejects(connection.subscribe('updates', 'invalid'), ReplayGapError);
  } finally {
    await hub.close();
  }
});
test('actual SSE reconnect uses Last-Event-ID and rejects stale cursor', async () => {
  const hub = new RealtimeHub({ ...policy, journal: new MemoryEventJournal(2) });
  const first = await hub.publish(principal, 'updates', 1);
  const second = await hub.publish(principal, 'updates', 2);
  const server = createServer((req, res) => void hub.sse(req, res, 'updates'));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const abort = new AbortController();
  try {
    const response = await fetch(base, {
      headers: { 'last-event-id': first },
      signal: abort.signal,
    });
    assert.equal(response.status, 200);
    const reader = response.body.getReader();
    let output = '';
    while (!output.includes(second)) {
      output += new TextDecoder().decode((await reader.read()).value);
    }
    assert.match(output, /"data":2/);
    abort.abort();
    await reader.cancel().catch(() => {});
    await hub.publish(principal, 'updates', 3);
    assert.equal((await fetch(base, { headers: { 'last-event-id': first } })).status, 409);
  } finally {
    abort.abort();
    await hub.close();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});
test('journal rechecks permissions on poll and closes revoked subscription', async () => {
  let authorized = true,
    closed = false;
  const hub = new RealtimeHub({
    ...policy,
    authorize: () => authorized,
    journal: new MemoryEventJournal(),
  });
  const connection = hub.connect(
    principal,
    () => {},
    () => {
      closed = true;
    },
  );
  try {
    await connection.subscribe('updates');
    authorized = false;
    await wait(() => closed);
  } finally {
    await hub.close();
  }
});
test('Redis stream adapter validates reply and uses one key per operation (mock protocol)', async () => {
  const rows = [],
    calls = [];
  const client = {
    eval: async (script, options) => {
      calls.push(options);
      if (script.includes('XADD')) {
        rows.push(['1-0', ['event', options.arguments[1]]]);
        return '1-0';
      }
      if (script.includes('XREVRANGE')) return '1-0';
      return [0, rows];
    },
  };
  const journal = new RedisStreamJournal(client);
  await journal.append('tenant-a/updates', {
    id: 'original',
    channel: 'updates',
    tenantId: 'tenant-a',
    at: new Date().toISOString(),
    data: 1,
  });
  assert.equal(await journal.tail('tenant-a/updates'), '1-0');
  assert.equal((await journal.read('tenant-a/updates', '0', 2)).events[0].id, '1-0');
  assert.ok(calls.every((c) => c.keys.length === 1 && c.keys[0].endsWith('tenant-a/updates')));
  await assert.rejects(journal.read('tenant-a/updates', 'bad', 2));
});
test('scanner reports truncated source/findings coverage and failed adapters', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'scan082-'));
  try {
    await writeFile(join(dir, 'a.ts'), 'eval("test");\n'.repeat(3));
    await writeFile(join(dir, 'b.ts'), 'x'.repeat(300));
    const result = await runScan({
      root: dir,
      maxFiles: 1,
      maxFileBytes: 250,
      maxFindings: 1,
      enabledScannerIds: ['SCAN-15'],
      adapters: { 'SCAN-15': { scan: () => new Promise(() => {}) } },
      timeoutMs: 20,
    });
    assert.equal(result.coverage.truncated, true);
    assert.ok(result.failedScannerIds.includes('SCAN-15'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test('offline threat intelligence exact matches and rejects modified feed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'intel082-'));
  try {
    const file = join(dir, 'feed.json');
    const raw = JSON.stringify({
      generatedAt: new Date().toISOString(),
      indicators: [{ type: 'domain', value: 'example.test' }],
    });
    await writeFile(file, raw);
    const options = {
      enabledScannerIds: ['SCAN-15'],
      threatIntelligence: {
        path: file,
        sha256: createHash('sha256').update(raw).digest('hex'),
        indicators: [
          { type: 'domain', value: 'EXAMPLE.TEST.' },
          { type: 'domain', value: 'other.test' },
        ],
      },
    };
    const result = await runScan(options);
    assert.deepEqual(result.executedScannerIds, ['SCAN-15']);
    assert.equal(result.findings.length, 1);
    assert.equal(result.findings[0].checkId, 'IOC_EXACT_MATCH');
    assert.ok(!JSON.stringify(result.findings).includes('example.test'));
    await writeFile(file, raw + ' ');
    const failed = await runScan(options);
    assert.deepEqual(failed.failedScannerIds, ['SCAN-15']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test('failed SARIF tool invocation cannot be marked executed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sarif082-'));
  try {
    const file = join(dir, 'scan.sarif');
    await writeFile(
      file,
      JSON.stringify({ runs: [{ results: [], invocations: [{ executionSuccessful: false }] }] }),
    );
    const r = await runScan({
      enabledScannerIds: ['SCAN-15'],
      reports: { 'SCAN-15': { format: 'sarif', path: file } },
    });
    assert.deepEqual(r.failedScannerIds, ['SCAN-15']);
    assert.deepEqual(r.notExecutedScannerIds, ['SCAN-15']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test('invalid timeout does not invoke side effect', async () => {
  let called = false;
  await assert.rejects(
    timeout(async () => {
      called = true;
    }, 0),
  );
  assert.equal(called, false);
});
