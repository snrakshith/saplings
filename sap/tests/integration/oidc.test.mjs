import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { createRepositories } from '../../server/db/mongo.ts';
import { OidcService, configureOidc } from '../../server/identity/oidc.ts';

test('OIDC is optional, and unsafe issuer configuration is rejected', async () => {
  assert.equal(await configureOidc({}), undefined);
  await assert.rejects(configureOidc({ SAP_OIDC_ISSUER: 'http://example.invalid', SAP_OIDC_CLIENT_ID: 'client', SAP_OIDC_CLIENT_SECRET: 'secret', SAP_OIDC_REDIRECT_URI: 'http://127.0.0.1:5180/oidc/callback' }), /Invalid SAP OIDC endpoints/);
});
test('OIDC flow binds tenant, state, browser proof and one-use exchange to prelinked account', async t => {
  const dbClient = new MongoClient(process.env.SAP_TEST_MONGO_URI);
  await dbClient.connect();
  const db = dbClient.db('sap_test_' + randomUUID().replaceAll('-', ''));
  t.after(async () => { try { await db.dropDatabase(); } finally { await dbClient.close(); } });
  const repos = await createRepositories(db);
  await repos.identity.bootstrap('a', 'owner@example.invalid', 'example-only-password');
  const login = await repos.identity.login('a', 'owner@example.invalid', 'example-only-password');
  const issuer = 'https://issuer.example.invalid';
  await repos.transaction(() => repos.identity.linkOidc(login.principal, login.principal.userId, issuer, 'subject-a'));
  assert.equal(await repos.identity.resolve(login.token), null);
  const provider = {
    issuer,
    async authorize(state, nonce, verifier) { assert.ok(nonce && verifier); return 'https://issuer.example.invalid/authorize?state=' + state; },
    async exchange(code, state, nonce, verifier) { assert.ok(state && nonce && verifier); return code === 'linked' ? 'subject-a' : 'unknown'; },
  };
  const oidc = new OidcService(db, provider, repos.identity, repos.transaction);
  await oidc.initialize();
  const proof = 'a'.repeat(64);
  const start = async tenant => new URL((await oidc.start(tenant, proof)).url).searchParams.get('state');
  const state = await start('a');
  await assert.rejects(oidc.finish('linked', state, 'b'.repeat(64)), { code: 'oidc_invalid_state' });
  const session = await oidc.finish('linked', state, proof);
  assert.equal(session.principal.tenantId, 'a');
  assert.ok(await repos.identity.resolve(session.token));
  await assert.rejects(oidc.finish('linked', state, proof), { code: 'oidc_invalid_state' });
  await assert.rejects(oidc.finish('unknown', await start('a'), proof), { code: 'oidc_account_not_linked' });
  await assert.rejects(oidc.finish('linked', await start('b'), proof), { code: 'oidc_account_not_linked' });
});
