import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createHash } from 'node:crypto';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import { nativeIdentityProvider } from '../platforms/podium/src/server/native-identity-provider.ts';
import { validatePair } from '../platforms/podium/src/server/tenants/platform-config.ts';
const hash = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const target = { projectId: 'portal', tenantId: 'tenant', environment: 'development' };
// Canonical minimum validated configurations, not network calls.
const kingsman = {
  apiVersion: 'identity.sapling.dev/v1alpha1',
  kind: 'RealmConfig',
  metadata: { name: 'portal-tenant', environment: 'development' },
  spec: {
    state: 'active',
    frontend: { issuer: 'https://identity.example.invalid/realms/portal-tenant' },
    keys: {
      providers: [{ name: 'local', type: 'rsa-generated', algorithm: 'RS256', active: true }],
    },
    tokens: {
      defaultSignatureAlgorithm: 'RS256',
      accessToken: { ttl: '5m' },
      refreshToken: { ttl: '30d', rotate: true, reuseDetection: 'revoke-family' },
    },
    sessions: { sso: { idle: '30m', max: '10h' } },
    security: { passwordPolicy: { hashAlgorithm: 'argon2id', minLength: 12 } },
    clients: [],
  },
};
const harbor = {
  apiVersion: 'gateway.sapling.dev/v1alpha1',
  kind: 'GatewayConfig',
  metadata: { name: 'portal-tenant', workspace: 'portal', environment: 'development' },
  spec: {
    upstreams: [{ name: 'app', targets: [{ target: '127.0.0.1:3000' }] }],
    services: [
      {
        name: 'app',
        upstream: 'app',
        protocol: 'http',
        routes: [{ name: 'app', paths: ['/api'], pathMatch: 'prefix' }],
      },
    ],
  },
};
const scope = 'native-scope',
  binding = 'bound',
  actor = 'owner';
async function setup(config = { kingsman, harbor }) {
  const store = new InMemoryStore(),
    draft = { revision: 1, config: validatePair(config) },
    digest = hash([target.projectId, target.tenantId, target.environment, draft]);
  await store.put(scope, 'identity-provisioning-cases', {
    id: 'current',
    owner: actor,
    bindingDigest: binding,
    digest,
    revision: 1,
    name: 'Tenant',
    artifactSource: JSON.stringify({ draft, requestedBy: 'author', approvedBy: 'reviewer' }),
    approval: { approvedBy: 'reviewer', expires: 900001 },
  });
  let provider = nativeIdentityProvider(store, target, scope, binding, () => 1);
  const call = (kind, op, original) =>
    provider.dispatch(
      actor,
      {
        kind,
        operationId: op.repeat(64),
        action: 'submit',
        input: {
          configDigest: digest,
          configRevision: 1,
          ...(original ? { originalOperationId: original.repeat(64) } : { name: 'Tenant' }),
        },
      },
      new AbortController().signal,
    );
  return {
    store,
    digest,
    call,
    provider,
    restart() {
      provider = nativeIdentityProvider(store, target, scope, binding, () => 1);
      return provider;
    },
  };
}
test('native configuration resources and receipts commit, replay and consumption pin is irreversible', async () => {
  const s = await setup();
  assert.equal((await s.call('identity-create', 'a')).state, 'succeeded');
  assert.equal((await s.call('identity-create', 'a')).state, 'succeeded');
  assert.equal((await s.call('configuration-create', 'b')).state, 'succeeded');
  const provider = s.restart();
  assert.equal(
    (
      await provider.dispatch(
        actor,
        { kind: 'configuration-create', operationId: 'b'.repeat(64), action: 'inspect' },
        new AbortController().signal,
      )
    ).state,
    'succeeded',
  );
  const pair = await provider.pinForRuntime(actor, s.digest, 1);
  assert.equal(pair.kingsman.metadata.name, 'portal-tenant');
  assert.equal((await s.call('configuration-undo', 'c', 'b')).state, 'failed');
  assert.equal((await s.call('identity-undo', 'd', 'a')).state, 'failed');
  assert.ok(await s.store.get(scope, 'native-identity-resources', 'identity'));
});
test('pre-existing config survives failed create; only operation-owned effects can be removed', async () => {
  const s = await setup();
  assert.equal((await s.call('identity-create', 'a')).state, 'succeeded');
  await s.store.put(scope, 'native-identity-resources', {
    id: 'configuration',
    owner: 'foreign',
    originalOperationId: 'f'.repeat(64),
    digest: s.digest,
    revision: 1,
    content: '{}',
    contentDigest: hash({}),
    held: false,
  });
  assert.equal((await s.call('configuration-create', 'b')).state, 'failed');
  assert.equal((await s.call('configuration-undo', 'c', 'b')).state, 'succeeded');
  assert.equal((await s.call('identity-undo', 'd', 'a')).state, 'failed');
  assert.equal(
    (await s.store.get(scope, 'native-identity-resources', 'configuration')).owner,
    'foreign',
  );
});
test('reverse compensation removes only owned resources after independent review', async () => {
  const s = await setup();
  await s.call('identity-create', 'a');
  await s.call('configuration-create', 'b');
  assert.equal((await s.call('configuration-undo', 'c', 'b')).state, 'succeeded');
  assert.equal((await s.call('identity-undo', 'd', 'a')).state, 'succeeded');
  assert.equal((await s.call('identity-undo', 'd', 'a')).state, 'succeeded');
  assert.equal(await s.store.get(scope, 'native-identity-resources', 'identity'), undefined);
  assert.equal(await s.store.get(scope, 'native-identity-resources', 'configuration'), undefined);
});

test('failed configuration creation is reversed through the real workflow API', async () => {
  const { identityProvisioning } =
    await import('../platforms/podium/src/server/identity-provisioning.ts');
  const store = new InMemoryStore(),
    draft = {
      revision: 1,
      config: validatePair({
        kingsman,
        harbor: { ...harbor, metadata: { ...harbor.metadata, environment: 'test' } },
      }),
    };
  const digest = hash([target.projectId, target.tenantId, target.environment, draft]);
  const service = identityProvisioning(store, [{ target, provider: 'native' }], () => undefined);
  await service.start(target, actor, {
    name: 'Tenant',
    digest,
    revision: 1,
    artifact: { draft, requestedBy: 'author', approvedBy: 'reviewer' },
  });
  assert.equal((await service.advance(target, actor)).step, 1);
  assert.equal((await service.advance(target, actor)).state, 'failed');
  const request = await service.requestCompensation(target, actor, 'Gateway target mismatch');
  await assert.rejects(service.compensate(target, actor), /approval/);
  await service.approveCompensation(target, 'reviewer', request.id);
  assert.equal((await service.compensate(target, actor)).compensation.state, 'running');
  const restarted = identityProvisioning(store, [{ target, provider: 'native' }], () => undefined);
  assert.equal((await restarted.compensate(target, actor)).compensation.state, 'succeeded');
  assert.equal((await restarted.status(target, actor)).state.compensation.state, 'succeeded');
  await assert.rejects(restarted.pinNativeRuntime(target, actor, digest, 1), /Successful/);
});
