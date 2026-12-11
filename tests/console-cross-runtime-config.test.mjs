import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'vitest';
import express from 'express';
import { InMemoryStore, StoreRateState } from '../packages/sdk/dist/index.js';
import { createRemoteConfig } from '../packages/uikit/dist/remote-config/index.js';
import { configRoutes } from '../platforms/podium/templates/starter/backend/src/services/config-routes.ts';
import { createServiceAuth } from '../platforms/podium/templates/starter/backend/src/services/auth.ts';
import {
  runtimeTicketConfig,
  issueRuntimeTicket,
  verifyRuntimeTicket,
} from '../platforms/podium/templates/starter/backend/src/services/config-runtime-ticket.ts';
import { serviceRoutes } from '../platforms/podium/src/server/routes/services.ts';
import { operatorMayAccess } from '../platforms/podium/src/server/middleware/operator-policy.ts';

const source = { projectId: 'project', tenantId: 'tenant', environment: 'development' };
const target = { ...source, environment: 'production' };
const actor = {
  ...source,
  actorId: 'author',
  permissions: ['config:read', 'config:edit', 'config:review'],
};
const schema = {
  version: 1,
  owner: 'platform',
  namespace: 'private',
  fields: { enabled: { type: 'boolean', required: true } },
};
const definitions = { flag: { audience: 'signed-in', schema, validate: () => true } };
const token = 'fixture-operator-author-token',
  reviewerToken = 'fixture-operator-reviewer-token',
  foreignToken = 'fixture-operator-foreign-token';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const fromKeys = runtimeTicketConfig({
  SAPLINGS_CONFIG_RUNTIME_SIGNING_KEY: privateKey.export({ format: 'pem', type: 'pkcs8' }),
});
const toKeys = runtimeTicketConfig({
  SAPLINGS_CONFIG_RUNTIME_TRUSTED_KEYS: JSON.stringify({
    development: publicKey.export({ format: 'pem', type: 'spki' }),
  }),
});
const auth = createServiceAuth(
  {
    bearer: async (value) =>
      value === token
        ? { tenantId: source.tenantId, userId: 'author', permissions: actor.permissions, roles: [] }
        : value === reviewerToken
          ? {
              tenantId: source.tenantId,
              userId: 'reviewer',
              permissions: actor.permissions,
              roles: [],
            }
          : value === foreignToken
            ? { tenantId: 'foreign', userId: 'author', permissions: actor.permissions, roles: [] }
            : undefined,
    session: async () => undefined,
    signIn: async () => {
      throw Error('Not used');
    },
  },
  'fixture-secret-for-test-0123456789',
  false,
);
async function runtime(scope, keys, initial) {
  const store = new InMemoryStore();
  const config = createRemoteConfig({
    store,
    definitions,
    publicTenantId: 'public-project',
    reviewPolicy: 'distinct-reviewer',
  });
  const a = { ...actor, environment: scope.environment };
  const d = await config.saveDraft(a, 'flag', { enabled: initial }, 0);
  await config.submit(a, 'flag', d.number);
  await config.approve({ ...a, actorId: 'reviewer' }, 'flag', d.number);
  const app = express();
  app.use(express.json({ limit: '96kb' }));
  app.use(
    configRoutes(
      { config, definitions },
      auth,
      scope,
      'public-project',
      keys,
      new StoreRateState(store),
    ),
  );
  app.use((e, _req, res, _next) => res.status(e.status ?? 500).json({ error: e.message }));
  const server = app.listen(0, '127.0.0.1');
  if (!server.listening) await once(server, 'listening');
  return { config, server, origin: 'http://127.0.0.1:' + server.address().port, a };
}
const post = async (url, data, credential = token) => {
  const res = await fetch(url, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + credential, 'content-type': 'application/json' },
    body: JSON.stringify(data),
  });
  return { status: res.status, data: await res.json() };
};
test('separate runtime stores: signed source, scoped diff, target CAS and independent publication', async () => {
  const a = await runtime(source, fromKeys, true),
    b = await runtime(target, toKeys, false);
  try {
    const input = {
      target: 'production',
      operation: 'compare',
      requestId: 'compare-1',
      expectedSource: null,
      expectedTarget: 0,
      expectedPublished: null,
    };
    const signed = await post(a.origin + '/api/services/config/flag/runtime-source', input);
    assert.equal(signed.status, 200);
    const compare = await post(b.origin + '/api/services/config/flag/runtime-target', signed.data);
    assert.equal(compare.status, 200);
    assert.deepEqual(compare.data.fields, [{ key: 'enabled', state: 'changed' }]);
    assert.equal(compare.data.target.latest, 1);
    assert.equal(Object.hasOwn(compare.data, 'value'), false);
    assert.equal(
      (await post(b.origin + '/api/services/config/flag/runtime-target', signed.data, foreignToken))
        .status,
      403,
    );
    assert.equal(
      (
        await post(
          b.origin + '/api/services/config/flag/runtime-target',
          signed.data,
          reviewerToken,
        )
      ).status,
      403,
    );
    const changed = structuredClone(signed.data);
    changed.envelope.source.value.enabled = false;
    assert.equal(
      (await post(b.origin + '/api/services/config/flag/runtime-target', changed)).status,
      403,
    );
    const request = {
      ...input,
      operation: 'promote',
      requestId: 'promotion-1',
      expectedSource: compare.data.source.published,
      expectedDigest: compare.data.source.digest,
      expectedTarget: 1,
      expectedPublished: 1,
    };
    const ticket = await post(a.origin + '/api/services/config/flag/runtime-source', request);
    assert.equal(ticket.status, 200);
    const outcomes = await Promise.all([
      post(b.origin + '/api/services/config/flag/runtime-target', ticket.data),
      post(b.origin + '/api/services/config/flag/runtime-target', ticket.data),
    ]);
    assert.deepEqual(
      outcomes.map((x) => x.status),
      [200, 200],
    );
    assert.equal(outcomes.filter((x) => x.data.replayed).length, 1);
    assert.equal(outcomes[0].data.revision, 2);
    assert.equal((await b.config.read(target, 'flag', 'signed-in')).value.enabled, false);
    await b.config.submit(b.a, 'flag', 2);
    await assert.rejects(b.config.approve(b.a, 'flag', 2), /distinct/);
    await b.config.approve({ ...b.a, actorId: 'reviewer' }, 'flag', 2);
    assert.equal((await b.config.read(target, 'flag', 'signed-in')).value.enabled, true);
    const stale = await post(a.origin + '/api/services/config/flag/runtime-source', {
      ...request,
      requestId: 'promotion-2',
    });
    assert.equal(stale.status, 200);
    assert.equal(
      (await post(b.origin + '/api/services/config/flag/runtime-target', stale.data)).status,
      409,
    );
    const wrong = await post(a.origin + '/api/services/config/flag/runtime-source', {
      ...request,
      expectedDigest: '0'.repeat(64),
    });
    assert.equal(wrong.status, 409);
    const snapshot = await a.config.runtimeSnapshot(a.a, 'flag', 1),
      expired = issueRuntimeTicket(fromKeys, a.a, snapshot, request, 0);
    assert.throws(() => verifyRuntimeTicket(toKeys, b.a, 'flag', expired, 30000), /expired/);
  } finally {
    await Promise.all([a, b].map((x) => new Promise((resolve) => x.server.close(resolve))));
  }
});
test('Console orchestrates two independently authorized runtimes without returning signed payload', async () => {
  const a = await runtime(source, fromKeys, true),
    b = await runtime(target, toKeys, false);
  let server;
  try {
    const grant = { id: 'local-admin', role: 'admin', projects: [] };
    // currentOperator reads res.locals.consoleOperator (canonical access middleware).
    const app = express();
    app.use(express.json());
    app.use((_req, res, next) => {
      res.locals.consoleOperator = grant;
      next();
    });
    app.use(
      serviceRoutes([
        { ...source, origin: a.origin },
        { ...target, origin: b.origin },
      ]),
    );
    app.use((e, _req, res, _next) => res.status(e.status ?? 500).json({ error: e.message }));
    server = app.listen(0, '127.0.0.1');
    if (!server.listening) await once(server, 'listening');
    const url =
      'http://127.0.0.1:' +
      server.address().port +
      '/projects/project/tenants/tenant/services/config/flag/cross-runtime';
    const call = async (data, targetToken = token) => {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-saplings-environment': 'development',
          'x-saplings-operator': token,
          'x-saplings-target-operator': targetToken,
        },
        body: JSON.stringify(data),
      });
      return { status: response.status, data: await response.json() };
    };
    const input = {
      target: 'production',
      operation: 'compare',
      requestId: 'compare-2',
      expectedSource: null,
      expectedTarget: 0,
      expectedPublished: null,
    };
    const diff = await call(input);
    assert.equal(diff.status, 200);
    assert.equal(Object.hasOwn(diff.data, 'envelope'), false);
    assert.deepEqual(diff.data.fields, [{ key: 'enabled', state: 'changed' }]);
    assert.equal((await call(input, foreignToken)).status, 403);
    const result = await call({
      ...input,
      operation: 'promote',
      requestId: 'promotion-3',
      expectedSource: 1,
      expectedDigest: diff.data.source.digest,
      expectedTarget: 1,
      expectedPublished: 1,
    });
    assert.equal(result.status, 200);
    assert.equal(result.data.state, 'draft');
    assert.equal(
      operatorMayAccess(
        {
          id: 'viewer',
          role: 'viewer',
          projects: ['project'],
          environments: ['development', 'production'],
        },
        'POST',
        '/projects/project/tenants/tenant/services/config/flag/cross-runtime',
        'development',
      ),
      true,
    );
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await Promise.all([a, b].map((x) => new Promise((resolve) => x.server.close(resolve))));
  }
});
