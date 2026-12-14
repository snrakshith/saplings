import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { MongoClient } from 'mongodb';
import { createRepositories } from '../../server/db/mongo.ts';
import { createApp } from '../../server/app/create-app.ts';
import { features } from '../../shared/siza.ts';

test('real Mongo identity, tenant isolation, RBAC, sessions and nine Siza workflows', async (t) => {
  const uri = process.env.SAP_TEST_MONGO_URI;
  assert.ok(uri);
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db('sap_test_' + randomUUID().replaceAll('-', ''));
  t.after(async () => { try { await db.dropDatabase(); } finally { await client.close(); } });
  const repos = await createRepositories(db);
  const password = 'example-only-password';
  await repos.identity.bootstrap('a', 'owner@example.invalid', password);
  await repos.identity.bootstrap('b', 'owner@example.invalid', password);
  const server = createApp(repos).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  let origin = 'http://127.0.0.1:' + server.address().port + '/api';
  const call = (path, token, body, headers = {}) => fetch(origin + path, {
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
  });
  const login = async (tenantId, email = 'owner@example.invalid') => {
    const res = await call('/identity/login', null, { tenantId, email, password });
    assert.equal(res.status, 200);
    return res.json();
  };
  const a = await login('a'), b = await login('b');
  const invite = await call('/identity/invite', a.token, { email: 'invite@example.invalid', role: 'viewer' });
  assert.equal(invite.status, 201);
  const { code } = await invite.json();
  assert.equal((await call('/identity/redeem', null, { tenantId: 'b', code, password })).status, 400);
  assert.equal((await call('/identity/redeem', null, { tenantId: 'a', code, password })).status, 200);
  assert.equal((await call('/identity/redeem', null, { tenantId: 'a', code, password })).status, 400);
  const invited = await login('a', 'invite@example.invalid');
  const recovery = await call('/identity/members/' + invited.principal.userId + '/recover', a.token, {});
  assert.equal(recovery.status, 200);
  assert.equal((await call('/identity/redeem', null, { tenantId: 'a', code: (await recovery.json()).code, password })).status, 200);
  assert.equal((await call('/identity/me', invited.token)).status, 401);
  assert.equal((await call('/identity/login', null, { tenantId: 'a', email: 'owner@example.invalid', password: 'wrong-password' })).status, 401);
  assert.equal((await call('/identity/members', a.token, { email: 'viewer@example.invalid', password, role: 'viewer' })).status, 201);
  const ungranted=await login('a','viewer@example.invalid');
  assert.equal((await call('/siza/features/forma',ungranted.token)).status,403);
  assert.equal((await call('/identity/members/'+ungranted.principal.userId+'/business-grants',a.token,{grants:{Forma:'read',LMS:'read'}})).status,200);
  const viewer = await login('a', 'viewer@example.invalid');
  const second = await login('a');
  const sessions = (await (await call('/identity/sessions', a.token)).json()).items;
  assert.equal(sessions.length, 2);
  assert.equal((await call('/identity/sessions/' + b.principal.sessionId + '/revoke', a.token, {})).status, 404);
  assert.equal((await call('/identity/sessions/' + second.principal.sessionId + '/revoke', a.token, {})).status, 204);
  assert.equal((await call('/identity/me', second.token)).status, 401);
  const members = (await (await call('/identity/members', a.token)).json()).items;
  assert.equal(members.length, 3);
  assert.ok(members.every(m => !('password' in m)));
  assert.equal((await call('/identity/members', viewer.token)).status, 403);
  assert.equal((await call('/siza/config', viewer.token, { name: 'alpha', data: {} })).status, 403);
  assert.equal((await call('/siza/config', a.token, { name: 'alpha', data: {} })).status, 201);
  assert.equal((await (await call('/siza/config', b.token, undefined, { 'x-tenant-id': 'a' })).json()).count, 0);
  const event = { projectId: 'demo', environment: 'development', event: 'visit', distinctId: 'user', eventId: 'e1' };
  assert.equal((await call('/pulse/events', a.token, event)).status, 202);
  assert.equal((await (await call('/pulse/events?projectId=demo&environment=development', b.token)).json()).items.length, 0);
  for (const feature of features) {
    const path = '/siza/features/' + feature.id;
    assert.equal((await call(path, viewer.token, { name: 'sample', data: feature.example })).status, 403);
    const created = await call(path, a.token, { name: 'sample', data: feature.id === 'forma' ? { ...feature.example, public: true } : feature.example });
    assert.equal(created.status, 201);
    const item = await created.json();
    assert.equal(item.state, feature.initial);
    assert.equal((await (await call(path, b.token)).json()).items.length, 0);
    const next = feature.states[1];
    assert.equal((await call(path + '/' + item.id + '/transition', b.token, { revision: 1, state: next })).status, 404);
    const changed = await call(path + '/' + item.id + '/transition', a.token, { revision: 1, state: next });
    assert.equal(changed.status, 200);
    assert.equal((await call(path + '/' + item.id + '/transition', a.token, { revision: 1, state: next })).status, 409);
    if (feature.id === 'flags') {
      assert.equal((await call(path + '/' + item.id + '/update', a.token, { revision: 2, name: 'sample', data: { description: 'Test', disabledAccounts: ['blocked'] } })).status, 200);
      assert.deepEqual(await (await call(path + '/' + item.id + '/evaluate?account=blocked', a.token)).json(), { enabled: false });
      assert.deepEqual(await (await call(path + '/' + item.id + '/evaluate?account=allowed', a.token)).json(), { enabled: true });
      assert.equal((await call(path + '/' + item.id + '/evaluate?account=allowed', b.token)).status, 404);
    }
    assert.equal((await (await call(path + '/' + item.id + '/history', a.token)).json()).items.length >= 2, true);
    if (feature.id === 'task-master') {
      assert.equal((await call(path + '/' + item.id + '/comments', a.token, { body: 'Review' })).status, 201);
      assert.equal((await (await call(path + '/' + item.id + '/comments', b.token)).json()).items.length, 0);
      assert.equal((await call(path + '/' + item.id + '/favorite', viewer.token, { favorite: true })).status, 200);
      assert.ok((await (await call(path + '/board', viewer.token)).json()).favorites.includes(item.id));
      assert.equal((await call(path + '/' + item.id + '/duplicate', a.token, { name: 'copy' })).status, 201);
    }
    if (feature.id === 'forma') {
      assert.equal((await call(path + '/' + item.id + '/submit', viewer.token, { answers: ['yes'] })).status, 201);
      assert.equal((await call(path + '/' + item.id + '/submit', b.token, { answers: ['yes'] })).status, 404);
      assert.equal((await (await call(path + '/' + item.id + '/submissions', a.token)).json()).items.length, 1);
      const publicPath = '/public/siza/a/forma/' + item.id;
      const publication = await (await call(publicPath, null)).json();
      assert.deepEqual(publication.content, feature.example.questions);
      assert.equal((await call(publicPath, null, { answers: ['public'], revision: publication.revision })).status, 201);
      assert.equal((await call('/public/siza/b/forma/' + item.id, null)).status, 404);
      assert.equal((await (await call(path + '/' + item.id + '/stats', a.token)).json()).total, 2);
    }
    if (feature.id === 'lms') {
      const learned = await call(path + '/' + item.id + '/learn', viewer.token, { lesson: 0 });
      assert.deepEqual(await learned.json(), { completed: [0] });
    }
  }
  // Phase two models a fresh API process using the same persisted database.
  // Keep the production rate limits enabled; the combined nine-workspace
  // acceptance journey otherwise exceeds the per-IP 120-request window.
  const lifecycleServer = createApp(repos).listen(0, '127.0.0.1');
  await once(lifecycleServer, 'listening');
  t.after(() => new Promise(resolve => { lifecycleServer.close(resolve); lifecycleServer.closeAllConnections(); }));
  origin = 'http://127.0.0.1:' + lifecycleServer.address().port + '/api';
  assert.equal((await call('/identity/members/' + viewer.principal.userId + '/change', a.token, { role: 'editor', active: false })).status, 200);
  assert.equal((await call('/identity/me', viewer.token)).status, 401);
  assert.ok((await (await call('/identity/audit', a.token)).json()).items.length > 10);
  await assert.rejects(repos.transaction(async () => { await repos.configs.create('a', { name: 'rollback', data: {} }); await repos.identity.record(a.principal, 'rollback.test', 'rollback'); throw Error('abort'); }), /abort/);
  assert.equal(await repos.configs.latest('a', 'rollback'), null);
  assert.ok(!(await repos.identity.audit('a')).some(x => x.action === 'rollback.test'));
  const pending = (await (await call('/identity/audit/outbox', a.token)).json()).items;
  assert.ok(pending.length > 10);
  assert.ok(!pending.some(x => x.action === 'rollback.test'));
  assert.equal((await call('/identity/audit/outbox/' + pending[0].id + '/ack', a.token, {})).status, 204);
  assert.ok(!(await repos.identity.pendingAudit('a')).some(x => x.id === pending[0].id));
  assert.equal((await call('/identity/password', b.token, { current: password, replacement: 'new-example-only-password' })).status, 200);
  assert.equal((await call('/identity/me', b.token)).status, 401);
  const b2 = await call('/identity/login', null, { tenantId: 'b', email: 'owner@example.invalid', password: 'new-example-only-password' });
  const bSession = await b2.json();
  assert.equal((await call('/identity/tenant/suspend', bSession.token, { confirmation: 'b' })).status, 204);
  assert.equal((await call('/identity/me', bSession.token)).status, 401);
  await repos.transaction(() => repos.identity.resume('b'));
  assert.equal((await call('/identity/me', bSession.token)).status, 401);
  assert.equal((await call('/identity/logout', a.token, {})).status, 204);
  assert.equal((await call('/identity/me', a.token)).status, 401);
});

// Independently exercise the unmodified production API rate limit, so splitting
// the workflow test does not reduce coverage of the protective boundary.
test('API request budget rejects excess requests and is not bypassed by tenant headers',async t=>{
  const client=new MongoClient(process.env.SAP_TEST_MONGO_URI);await client.connect();
  const db=client.db('sap_test_'+randomUUID().replaceAll('-',''));
  t.after(async()=>{try{await db.dropDatabase();}finally{await client.close();}});
  const repos=await createRepositories(db);
  const server=createApp(repos).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();}));
  const base='http://127.0.0.1:'+server.address().port+'/api/modules';
  // /api/modules traverses the general API limiter before authentication.
  for(let i=0;i<120;i++){
    const response=await fetch(base,{headers:{'x-tenant-id':'tenant-'+i}});
    assert.equal(response.status,401,'request '+(i+1));await response.arrayBuffer();
  }
  const limited=await fetch(base,{headers:{'x-tenant-id':'another-tenant'}});
  assert.equal(limited.status,429);assert.equal((await limited.json()).error,'rate_limited');
});
