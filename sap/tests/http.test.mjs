import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../server/app/create-app.ts';
import { nextVersion } from '../server/modules/siza/version.ts';

const token = 'x'.repeat(43);
const actor = { userId: 'user', tenantId: 'local', email: 'owner@example.invalid', role: 'owner', sessionId: 'session' };

test('HTTP contract: authorization, native routes, errors, config, scoped events and readiness', async (t) => {
  const configs = [];
  const events = [];
  let ready = true;
  const repos = {
    transaction: work => work(),
    identity: { async record() {}, async tenantStatus(id) { return {id,active:true}; }, async resolve(value) { return value === token ? actor : null; } },
    siza: {},
    configs: {
      async list() { return configs.filter((x, i) => !configs.slice(i + 1).some((y) => y.name === x.name)); },
      async latest(_tenant, name) { return configs.findLast((x) => x.name === name) ?? null; },
      async create(tenant, input) {
        const previous = await this.latest(tenant, input.name);
        const doc = { name: input.name, data: input.data, revision: (previous?.revision ?? 0) + 1, version: nextVersion(previous?.version, input.bumpType), createdAt: new Date().toISOString() };
        configs.push(doc);
        return doc;
      },
    },
    events: {
      async list(_tenant, scope) { return events.filter((x) => x.projectId === scope.projectId && x.environment === scope.environment); },
      async record(_tenant, event) {
        const found = events.some((x) => x.projectId === event.projectId && x.environment === event.environment && x.eventId === event.eventId);
        if (!found) events.push(event);
        return { eventId: event.eventId, accepted: !found };
      },
    },
    async ping() { if (!ready) throw new Error('offline'); },
  };
  const server = createApp(repos).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const request = (path, body, authorized = true) => fetch(origin + path, {
    headers: { ...(authorized ? { Authorization: 'Bearer ' + token } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
  });
  assert.equal((await request('/api/health', undefined, false)).status, 200);
  assert.equal((await request('/api/ready', undefined, false)).status, 200);
  ready = false;
  assert.equal((await request('/api/ready', undefined, false)).status, 503);
  const denied = await request('/api/modules', undefined, false);
  assert.equal(denied.status, 401);
  assert.equal((await denied.json()).requestId, denied.headers.get('x-request-id'));
  assert.equal((await (await request('/api/modules')).json()).modules.length, 7);
  assert.equal((await request('/api/podium/projects',{})).status, 400);
  assert.equal((await (await request('/api/podium/templates')).json()).items.length,3);
  assert.equal((await request('/api/podium/templates',undefined,false)).status,401);
  assert.equal((await request('/api/pulse/flags',{projectId:'demo',environment:'development',flag:{},expectedVersion:0})).status,400);
  assert.equal((await request('/api/atlas')).status, 404);
  assert.equal((await request('/api/pulse/analytics/funnel',{projectId:'demo',environment:'development',steps:['one']})).status,400);
  assert.equal((await request('/api/kubera/orders',{quantity:0})).status,400);
  assert.equal((await request('/api/kingsman/workspace',undefined,false)).status,401);
  const workspace=await (await request('/api/kingsman/workspace')).json();assert.equal(workspace.tenant.id,actor.tenantId);assert.equal(workspace.principal.userId,actor.userId);
  assert.equal((await request('/api/siza/config', { name: {}, data: {} })).status, 400);
  assert.equal((await request('/api/siza/config', { name: 'alpha', data: { enabled: true } })).status, 201);
  assert.equal((await (await request('/api/siza/config', { name: 'alpha', data: {}, bumpType: 'minor' })).json()).version, '1.1.0');
  assert.equal((await (await request('/api/siza/config/alpha/latest')).json()).revision, 2);
  assert.equal((await request('/api/siza/config/missing/latest')).status, 404);
  const event = { projectId: 'demo', environment: 'development', event: 'visit', distinctId: 'user', eventId: 'e1' };
  assert.equal((await request('/api/pulse/events', event)).status, 202);
  assert.equal((await request('/api/pulse/events', event)).status, 200);
  assert.equal((await (await request('/api/pulse/events?projectId=demo&environment=development')).json()).items.length, 1);
  assert.equal((await (await request('/api/pulse/events?projectId=other&environment=development')).json()).items.length, 0);
  assert.equal((await request('/api/pulse/events?projectId=demo&environment=invalid')).status, 400);
});
