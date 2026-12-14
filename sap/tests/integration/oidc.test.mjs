import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID, generateKeyPairSync, sign, createHash } from 'node:crypto';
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


test('configured OIDC validates discovery, PKCE, nonce and signed ID token through protocol transport', async () => {
  const issuer = 'https://identity.example.invalid';
  const {privateKey,publicKey} = generateKeyPairSync('rsa',{modulusLength:2048});
  const jwk = {...publicKey.export({format:'jwk'}),kid:'fixture-key',alg:'RS256',use:'sig'};
  const nonce='fixture-nonce', state='fixture-state', verifier='v'.repeat(64);
  const encoded = data => Buffer.from(JSON.stringify(data)).toString('base64url');
  const transport = async (input, options) => {
    const url = new URL(input instanceof Request ? input.url : input);
    assert.equal(url.origin,issuer);
    if(url.pathname==='/.well-known/openid-configuration') return Response.json({issuer,authorization_endpoint:issuer+'/authorize',token_endpoint:issuer+'/token',jwks_uri:issuer+'/jwks',response_types_supported:['code'],subject_types_supported:['public'],id_token_signing_alg_values_supported:['RS256'],token_endpoint_auth_methods_supported:['client_secret_post','client_secret_basic'],code_challenge_methods_supported:['S256'],grant_types_supported:['authorization_code']});
    if(url.pathname==='/jwks') return Response.json({keys:[jwk]});
    assert.equal(url.pathname,'/token');
    const form=new URLSearchParams(options?.body ?? (input instanceof Request ? await input.text() : ''));
    assert.equal(form.get('code_verifier'),verifier);
    assert.equal(form.get('grant_type'),'authorization_code');
    const now=Math.floor(Date.now()/1000),code=form.get('code');
    const unsigned=encoded({alg:'RS256',kid:'fixture-key'})+'.'+encoded({iss:issuer,aud:code==='wrong-audience'?'other-client':'fixture-client',sub:'subject-a',iat:code==='expired'?now-600:now,exp:code==='expired'?now-300:now+300,nonce:code==='wrong-nonce'?'incorrect':nonce});
    const signature=code==='bad-signature'?Buffer.alloc(256):sign('RSA-SHA256',Buffer.from(unsigned),privateKey);
    return Response.json({access_token:'fixture-access',token_type:'Bearer',id_token:unsigned+'.'+signature.toString('base64url')});
  };
  const provider=await configureOidc({SAP_OIDC_ISSUER:issuer,SAP_OIDC_CLIENT_ID:'fixture-client',SAP_OIDC_CLIENT_SECRET:randomUUID(),SAP_OIDC_REDIRECT_URI:'http://127.0.0.1:5180/oidc/callback'},transport);
  const auth=new URL(await provider.authorize(state,nonce,verifier));
  assert.equal(auth.searchParams.get('code_challenge'),createHash('sha256').update(verifier).digest('base64url'));
  assert.equal(auth.searchParams.get('code_challenge_method'),'S256');
  assert.equal(auth.searchParams.get('nonce'),nonce);
  assert.equal(await provider.exchange('valid',state,nonce,verifier),'subject-a');
  await assert.rejects(provider.exchange('wrong-nonce',state,nonce,verifier));
  await assert.rejects(provider.exchange('bad-signature',state,nonce,verifier));
  await assert.rejects(provider.exchange('wrong-audience',state,nonce,verifier));
  await assert.rejects(provider.exchange('expired',state,nonce,verifier));
});
