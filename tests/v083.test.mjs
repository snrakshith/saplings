import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  RealtimeHub,
  MemoryConnectionAdmission,
  RedisConnectionAdmission,
} from '@saplings/sdk/realtime';
import { runScan } from '@saplings/security';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const p = { tenantId: 'tenant-a', userId: 'user-a' },
  policy = { authenticate: () => p, authorize: () => true, allowNoOrigin: true, recheckMs: 25 };
test('shared tenant admission caps two hubs, releases slot and isolates other tenant', async () => {
  const admission = new MemoryConnectionAdmission(1);
  const a = new RealtimeHub({ ...policy, admission }),
    b = new RealtimeHub({ ...policy, admission });
  try {
    const c = await a.open(
      p,
      () => {},
      () => {},
    );
    assert.throws(() =>
      a.connect(
        p,
        () => {},
        () => {},
      ),
    );
    await assert.rejects(
      b.open(
        p,
        () => {},
        () => {},
      ),
      /Distributed connection limit/,
    );
    await b.open(
      { ...p, tenantId: 'tenant-b' },
      () => {},
      () => {},
    );
    await c.close();
    await b.open(
      p,
      () => {},
      () => {},
    );
  } finally {
    await a.close();
    await b.close();
  }
});
test('ephemeral connection is closed on session revocation and publish denied', async () => {
  let active = true,
    terminated = false;
  const hub = new RealtimeHub({ ...policy, validateSession: () => active });
  try {
    const c = await hub.open(
      p,
      () => {},
      () => {
        terminated = true;
      },
    );
    await c.subscribe('updates');
    active = false;
    await assert.rejects(hub.publish(p, 'updates', 1), /revoked/);
    for (let i = 0; i < 30 && !terminated; i++) await new Promise((r) => setTimeout(r, 10));
    assert.ok(terminated);
    await assert.rejects(
      hub.open(
        p,
        () => {},
        () => {},
      ),
      /revoked/,
    );
  } finally {
    await hub.close();
  }
});
test('Redis admission uses one scoped key and releases same lease (mock)', async () => {
  const calls = [];
  const adapter = new RedisConnectionAdmission(
    {
      eval: async (script, options) => {
        calls.push(options);
        return 1;
      },
    },
    2,
  );
  const release = await adapter.acquire(p, 5000);
  await release();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].keys, calls[1].keys);
  assert.equal(calls[0].arguments[2], calls[1].arguments[0]);
});
test('admission is fail closed when shared service fails', async () => {
  const hub = new RealtimeHub({
    ...policy,
    admission: {
      acquire: async () => {
        throw Error('store unavailable');
      },
    },
  });
  try {
    await assert.rejects(
      hub.open(
        p,
        () => {},
        () => {},
      ),
      /store unavailable/,
    );
  } finally {
    await hub.close();
  }
});
test('scanner rejects incomplete Lighthouse evidence and empty Trivy report', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'evidence083-'));
  try {
    const path = join(dir, 'report.json');
    await writeFile(
      path,
      JSON.stringify({
        lighthouseVersion: '1',
        audits: {},
        categories: { performance: { auditRefs: [{ id: 'speed' }] } },
      }),
    );
    const a = await runScan({
      enabledScannerIds: ['SCAN-39'],
      reports: { 'SCAN-39': { format: 'lighthouse', path } },
    });
    assert.deepEqual(a.failedScannerIds, ['SCAN-39']);
    await writeFile(path, JSON.stringify({ Results: [] }));
    const b = await runScan({
      enabledScannerIds: ['SCAN-15'],
      reports: { 'SCAN-15': { format: 'trivy', path } },
    });
    assert.deepEqual(b.failedScannerIds, ['SCAN-15']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
