import assert from 'node:assert/strict';
import { test } from 'vitest';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import {
  createServices,
  starterScope,
  publicTenantId,
  releaseAuthorizationFor,
  advanceConfigReleases,
} from '../platforms/podium/templates/starter/backend/src/services/runtime.ts';
import { configPublicationHandler } from '../platforms/podium/templates/starter/backend/src/services/config-release-events.ts';

const scope = { ...starterScope, environment: 'production' };
const author = {
  ...scope,
  actorId: 'author',
  permissions: ['config:read', 'config:edit', 'config:public'],
};
const reviewer = {
  ...scope,
  actorId: 'reviewer',
  permissions: ['config:read', 'config:review', 'config:public'],
};
const policy = { enabled: true, percentage: 10, minimumVersion: '1.0.0', rules: [] };
const key = 'feature-rollout';
async function waitUntil(time) {
  while (Date.now() < time) await new Promise((resolve) => setTimeout(resolve, 5));
}
function fixture() {
  const store = new InMemoryStore();
  let current = true;
  const login = {
    async currentPrincipal(id) {
      return current && id === 'reviewer'
        ? {
            tenantId: scope.tenantId,
            userId: id,
            roles: ['reviewer'],
            permissions: reviewer.permissions,
          }
        : undefined;
    },
  };
  const services = createServices(store, {
    reviewPolicy: 'distinct-reviewer',
    releaseAuthorization: releaseAuthorizationFor(store, login, scope),
    canonicalOutbox: true,
    flagReferences: async () => [],
  });
  return {
    store,
    services,
    revoke() {
      current = false;
    },
  };
}
async function submit(config, actor, document, value, expected = 0) {
  const draft = await config.saveDraft(actor, document, value, expected);
  await config.submit(actor, document, draft.number);
  return draft.number;
}
test('IDP-08-029 worker advances a scheduled release once with two concurrent polling calls', async () => {
  const { store, services } = fixture();
  const revision = await submit(services.config, author, key, policy);
  const due = Date.now() + 50;
  await services.config.schedule(reviewer, key, revision, due, [{ at: due + 50, percentage: 50 }]);
  await waitUntil(due);
  await Promise.all([
    advanceConfigReleases(services, scope),
    advanceConfigReleases(services, scope),
  ]);
  assert.equal((await services.config.read(scope, key, 'signed-in')).revision, 1);
  await waitUntil(due + 50);
  await Promise.all([
    advanceConfigReleases(services, scope),
    advanceConfigReleases(services, scope),
  ]);
  assert.equal((await services.config.read(scope, key, 'signed-in')).revision, 2);
  assert.equal((await services.config.read(scope, key, 'signed-in')).value.percentage, 50);
  assert.equal((await store.list(scope.tenantId, 'outbox')).length, 2);
});
test('IDP-08-029 current scoped authorization revocation blocks worker publication', async () => {
  const { services, revoke } = fixture();
  const revision = await submit(services.config, author, key, policy);
  const due = Date.now() + 50;
  await services.config.schedule(reviewer, key, revision, due);
  revoke();
  await waitUntil(due);
  await advanceConfigReleases(services, scope);
  assert.equal(await services.config.read(scope, key, 'signed-in'), undefined);
  assert.equal((await services.config.releaseStatus(author, key)).state, 'blocked');
});
test('IDP-08-037 canonical publication handler rejects fabricated events and retries without duplicate inbox entries', async () => {
  const { store, services } = fixture();
  await submit(services.config, author, key, policy);
  await services.config.approve(reviewer, key, 1);
  const outbox = (await store.list(scope.tenantId, 'outbox'))[0];
  const handler = configPublicationHandler(store, scope);
  const ctx = { tenantId: scope.tenantId, actorId: 'starter-worker' };
  await assert.rejects(handler(ctx, { ...outbox.payload, recipientId: 'other' }), /authoritative/);
  await assert.rejects(handler({ ...ctx, tenantId: 'other' }, outbox.payload), /Invalid/);
  await Promise.all([handler(ctx, outbox.payload), handler(ctx, outbox.payload)]);
  const inbox = await store.list(scope.tenantId, 'inapp-notifications');
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].to, author.actorId);
  assert.match(inbox[0].body, /revision 1/);
});
test('IDP-08-037 public publication uses project namespace but not a synthetic recipient tenant', async () => {
  const { store, services } = fixture();
  await submit(services.config, { ...author, tenantId: publicTenantId }, 'welcome', {
    message: 'hello',
  });
  await services.config.approve({ ...reviewer, tenantId: publicTenantId }, 'welcome', 1);
  const outbox = (await store.list(publicTenantId, 'outbox'))[0];
  await configPublicationHandler(store, scope)(
    { tenantId: publicTenantId, actorId: 'starter-worker' },
    outbox.payload,
  );
  assert.equal((await store.list(publicTenantId, 'inapp-notifications')).length, 0);
  assert.equal((await store.list(scope.tenantId, 'inapp-notifications')).length, 1);
});
