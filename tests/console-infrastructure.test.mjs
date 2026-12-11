import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { acquireWriterLock } from '../platforms/podium/src/server/writer-lock.ts';
import { createKubectlRunner } from '../packages/infra/dist/node.js';
import { once } from 'node:events';
import { test } from 'vitest';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';
import {
  createInfisicalStatusReader,
  createMockDeploymentProvider,
} from '../packages/infra/dist/index.js';

test('console infrastructure lifecycle is scoped, approved independently and persisted', async () => {
  const admin = randomBytes(32).toString('hex');
  const editor = randomBytes(32).toString('hex');
  const operator = randomBytes(32).toString('hex');
  const grant = (role, token) => ({
    id: role,
    role,
    projects: ['portal'],
    environments: ['staging'],
    tokenSha256: createHash('sha256').update(token).digest('hex'),
  });
  const store = new ConsoleStore(':memory:');
  store.addProject({ id: 'portal', name: 'Portal' });
  const mock = createMockDeploymentProvider();
  const server = createConsoleApp({
    store,
    token: admin,
    operators: [grant('editor', editor), grant('operator', operator)],
    infrastructureProvider: mock.provider,
    infrastructureDiagnostics: {
      health: async (target) => ({
        name: target.name,
        namespace: target.namespace,
        observedImage: 'registry.example.invalid/api@sha256:' + 'a'.repeat(64),
        generation: 1,
        observedGeneration: 1,
        desired: 1,
        ready: 1,
        updated: 1,
        status: 'healthy',
      }),
      namespaces: async (target) => [{ namespace: target.namespace, phase: 'Active' }],
    },
    writer: { id: 'current', fence: async (_target, _op, id) => id === 'previous' },
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = '/projects/portal/infrastructure/staging/portal-app/api';
  const call = (token, path, body) =>
    fetch('http://127.0.0.1:' + server.address().port + '/api' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  try {
    const workload = {
      name: 'api',
      namespace: 'portal-app',
      environment: 'staging',
      image: 'registry.example.invalid/api@sha256:' + 'a'.repeat(64),
      port: 3000,
      healthPath: '/health',
    };
    assert.equal((await call(editor, base.replace('staging', 'production'))).status, 403);
    assert.equal((await call(editor, base.replace('portal/', 'other/'))).status, 403);
    const response = await call(editor, base + '/propose', { workload });
    assert.equal(response.status, 201);
    const proposed = await response.json();
    assert.equal(
      (await call(editor, base + '/approve', { revision: proposed.revision })).status,
      403,
    );
    const approved = await (
      await call(operator, base + '/approve', { revision: proposed.revision })
    ).json();
    assert.equal(approved.status, 'approved');
    const deployed = await (
      await call(operator, base + '/execute', { revision: approved.revision })
    ).json();
    assert.equal(deployed.status, 'deployed');
    assert.equal(mock.applyCount, 1);
    const observed = await (await call(editor, base)).json();
    assert.equal(observed.record.revision, deployed.revision);
    assert.equal(observed.drifted, false);
    const first = await (await call(editor, base + '?view=history&limit=1')).json();
    assert.equal(first.items.length, 1);
    assert.equal(first.items[0].revision, proposed.revision);
    assert.ok(first.next);
    const second = await (
      await call(editor, base + '?view=history&limit=100&cursor=' + encodeURIComponent(first.next))
    ).json();
    assert.equal(second.items.at(-1).revision, deployed.revision);
    assert.equal(second.next, null);
    assert.equal((await call(editor, base + '?view=history&limit=101')).status, 400);
    assert.equal(
      (
        await call(
          editor,
          base.replace('portal-app', 'foreign-app') +
            '?view=history&cursor=' +
            encodeURIComponent(first.next),
        )
      ).status,
      409,
    );
    assert.equal(
      (await call(editor, base.replace('staging', 'production') + '?view=history')).status,
      403,
    );
    assert.equal((await (await call(editor, base + '?view=health')).json()).status, 'healthy');
    assert.deepEqual(await (await call(editor, base + '?view=namespaces')).json(), [
      { namespace: 'portal-app', phase: 'Active' },
    ]);
    assert.equal(
      (
        await (
          await call(
            editor,
            base + '?view=rollback&expectedImage=' + encodeURIComponent(workload.image),
          )
        ).json()
      ).verified,
      true,
    );
    assert.equal(
      (await call(editor, base + '?view=remediation&revision=' + deployed.revision)).status,
      409,
    );
    assert.equal(mock.applyCount, 1);
    const key = JSON.stringify(['portal', 'staging', 'portal-app', 'api']);
    const stranded = {
      ...deployed,
      status: 'applying',
      revision: deployed.revision + 1,
      workerId: 'previous',
    };
    await store.infrastructure.compareAndSwap(key, deployed.revision, stranded);
    assert.equal((await (await call(operator, base)).json()).canFence, true);
    assert.equal(
      (await call(editor, base + '/recover-interrupted', { revision: stranded.revision })).status,
      403,
    );
    const uncertain = await (
      await call(operator, base + '/recover-interrupted', { revision: stranded.revision })
    ).json();
    assert.equal(uncertain.status, 'uncertain');
    assert.equal(uncertain.recoveredBy, 'operator');
    const recovered = await (
      await call(operator, base + '/reconcile', { revision: uncertain.revision })
    ).json();
    assert.equal(recovered.status, 'deployed');
    assert.equal(mock.applyCount, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});

test.skipIf(process.platform !== 'linux')(
  'kubectl inherits the local writer lock until it exits',
  async () => {
    const dir = mkdtempSync(join(tmpdir(), 'saplings-lock-'));
    const db = join(dir, 'db');
    writeFileSync(db, '');
    try {
      const first = acquireWriterLock(db);
      assert.equal(await first.fence({}, '', first.id), false);
      const run = createKubectlRunner({
        binary: process.execPath,
        kubeconfig: db,
        writerLockFd: first.fd,
      });
      const child = run(['-e', 'setTimeout(()=>{},200)']);
      first.close();
      assert.throws(() => acquireWriterLock(db), /writer lock/);
      await child;
      const second = acquireWriterLock(db);
      try {
        assert.equal(await second.fence({}, '', first.id), true);
        assert.equal(await second.fence({}, '', undefined), false);
      } finally {
        second.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

test('Infisical controller observation is exact-scope, read-only and strips secret data and messages', async () => {
  const target = {
    project: 'portal',
    environment: 'staging',
    namespace: 'portal-app',
    name: 'api',
  };
  const calls = [];
  const reader = createInfisicalStatusReader(
    async (args) => {
      calls.push(args);
      return {
        stdout: JSON.stringify({
          kind: 'InfisicalStaticSecret',
          metadata: { name: 'sync-api', namespace: target.namespace, generation: 2 },
          spec: { secret: 'private-fixture' },
          status: {
            observedGeneration: 2,
            conditions: [
              {
                type: 'Ready',
                status: 'True',
                message: 'private-fixture',
                lastTransitionTime: '2026-12-05T00:00:00Z',
              },
            ],
          },
        }),
      };
    },
    [{ target, context: 'fixture', syncName: 'sync-api' }],
  );
  const result = await reader(target);
  assert.equal(result.available, true);
  assert.equal(result.rotationVerified, false);
  assert.equal(result.conditions[0].type, 'Ready');
  assert.ok(!JSON.stringify(result).includes('private-fixture'));
  assert.equal(calls[0][5], 'infisicalstaticsecrets.secrets.infisical.com');
  assert.deepEqual(await reader({ ...target, environment: 'production' }), { configured: false });
  assert.equal(calls.length, 1);
  const failed = createInfisicalStatusReader(async () => {
    throw Error('private-fixture');
  }, [{ target, context: 'fixture', syncName: 'sync-api' }]);
  assert.equal((await failed(target)).available, false);
});
