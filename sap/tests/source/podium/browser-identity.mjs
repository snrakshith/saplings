import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { DatabaseSync } from 'node:sqlite';
import { sqliteRateLimit } from '../dist/server/shared-rate-limit.js';
import { createConsoleApp } from '../dist/server/app.js';
import { browserAuthentication } from '../dist/server/browser-auth.js';
import { ConsoleStore } from '../dist/server/store.js';

const store = new ConsoleStore(':memory:');
const rateDb = new DatabaseSync(':memory:');
rateDb.exec('CREATE TABLE console_rate_windows(scope TEXT, subject TEXT, window INTEGER, hits INTEGER, PRIMARY KEY(scope,subject,window))');
let rateClock = 0;
const loginRateLimit = sqliteRateLimit(rateDb, 'browser-identity', () => rateClock);
const token = randomBytes(32).toString('base64url');
const bearer = randomBytes(32).toString('base64url');
let app;
let browser;
let challenge;
let nonce;
const issuer = 'https://identity.example/realms/console';
const jwksUri = 'https://identity.example/jwks';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
let claimOverrides = {};
let corruptSignature = false;
let fixtureRole = 'viewer';
let enforceMembership = false;
let membershipAllowed = true;
function signedIdentity() {
  const now = Math.floor(Date.now() / 1000);
  const message =
    b64({ alg: 'RS256', kid: 'fixture' }) +
    '.' +
    b64({ iss: issuer, aud: 'console', sub: 'fixture', nonce, iat: now, exp: now + 300, ...claimOverrides });
  return (
    message + '.' + (corruptSignature ? Buffer.alloc(256).toString('base64url') : sign('RSA-SHA256', Buffer.from(message), keys.privateKey).toString('base64url'))
  );
}
let exchanges = 0;
let active = true;
const server = createServer((req, res) => app(req, res));
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const verify = async (header, subject) =>
  active && header === 'Bearer ' + bearer && (subject === undefined || subject === 'fixture')
    ? { id: 'sso:fixture', role: fixtureRole, projects: ['north'], ...(enforceMembership && { organizationEnforced: true, projectEnvironments: {north:['staging']}, platformOrganizations:[{id:'fixture-org',name:'Fixture',role:'member',projects:['north']}] }) }
    : undefined;
Object.assign(verify,{organizationAdminEnabled:true, async organizationOperation(_authorization,org,operation,projects){
  assert.equal(org,'fixture-org');assert.equal(operation.projectId,'north');assert.deepEqual(projects,['north']);
  return {status:200,data:{allowed:membershipAllowed}};
}});
const authentication = browserAuthentication(
  {
    authorizationEndpoint: 'https://identity.example/authorize',
    tokenEndpoint: 'https://identity.example/token',
    issuer,
    jwksUri,
    clientId: 'console',
    redirectUri: origin + '/auth/callback',
  },
  verify,
  async (url, init) => {
    if (String(url) === issuer + '/.well-known/openid-configuration')
      return Response.json({
        issuer,
        authorization_endpoint: 'https://identity.example/authorize',
        token_endpoint: 'https://identity.example/token',
        jwks_uri: jwksUri,
        id_token_signing_alg_values_supported: ['RS256'],
        response_types_supported: ['code'],
        code_challenge_methods_supported: ['S256'],
      });
    if (String(url) === jwksUri)
      return Response.json({
        keys: [{ ...keys.publicKey.export({ format: 'jwk' }), kid: 'fixture', alg: 'RS256' }],
      });
    assert.equal(String(url), 'https://identity.example/token');
    assert.equal(
      createHash('sha256').update(init.body.get('code_verifier')).digest('base64url'),
      challenge,
    );
    exchanges++;
    return Response.json({
      access_token: bearer,
      token_type: 'Bearer',
      expires_in: 300,
      id_token: signedIdentity(),
    });
  },
  Date.now,
  undefined,
  undefined,
  undefined,
  loginRateLimit,
);
store.addProject({ id: 'north', name: 'North workspace' });
store.addProject({ id: 'south', name: 'South workspace' });
app = createConsoleApp({
  store,
  token,
  webRoot: fileURLToPath(new URL('../dist/web/', import.meta.url)),
  browser: authentication,
  enterprise: verify,
});
try {
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  let page;
  let callback;
  async function freshBrowser() {
    // Close the old page and its context before starting a new identity scenario.
    // Clearing cookies on a live Console races with its startup session renewal.
    if (page) await page.context().close();
    page = await browser.newPage();
    await page.route(/^https:\/\/identity\.example\/authorize\?/, async (route) => {
      const url = new URL(route.request().url());
      challenge = url.searchParams.get('code_challenge');
      nonce = url.searchParams.get('nonce');
      assert.match(nonce, /^[A-Za-z0-9_-]{43}$/);
      callback = new URL(url.searchParams.get('redirect_uri'));
      callback.searchParams.set('state', url.searchParams.get('state'));
      callback.searchParams.set('code', 'fixture-code');
      await route.fulfill({ status: 303, headers: { location: callback.href } });
    });
    const status = await page.request.get(origin + '/auth/status');
    assert.equal(status.status(), 200, 'Fresh browser auth status');
    assert.deepEqual(await status.json(), { enabled: true, session: false });
    const navigation = await page.goto(origin);
    assert.equal(navigation?.status(), 200, 'Fresh browser document navigation');
    await page.getByRole('heading', { name: 'Open your workspace' }).waitFor();
  }
  await freshBrowser();
  async function login() {
    const link = page.getByRole('link', { name: 'Sign in with identity provider' });
    await link.waitFor();
    assert.equal(await link.getAttribute('href'), '/auth/login');
    // Keep the actual login response and cookie. Start a separate top-level navigation
    // so Playwright intercepts the provider rather than an intermediate redirect.
    const response = await page.request.get(origin + '/auth/login', { maxRedirects: 0 });
    assert.equal(response.status(), 303);
    const destination = response.headers().location;
    assert.equal(new URL(destination).origin, 'https://identity.example');
    return page.goto(destination);
  }
  await login();
  await page.getByRole('heading', { name: 'Platform overview' }).waitFor();
  assert.equal(exchanges, 1);
  assert.equal(await page.getByText('South workspace', { exact: true }).count(), 0);
  const cookies = await page.context().cookies();
  assert.equal(cookies.find((cookie) => cookie.name === 'saplings-console-session').httpOnly, true);
  assert.ok(!JSON.stringify(cookies).includes(bearer));
  await page.reload();
  await page.getByRole('heading', { name: 'Platform overview' }).waitFor();
  assert.equal(exchanges, 1);
  assert.equal((await page.request.get(callback.href, { maxRedirects: 0 })).status(), 403);
  await page.getByRole('button', { name: 'Lock console' }).click();
  await page.getByRole('heading', { name: 'Open your workspace' }).waitFor();
  await page.reload();
  await page.getByRole('heading', { name: 'Open your workspace' }).waitFor();
  await login();
  await page.getByRole('heading', { name: 'Platform overview' }).waitFor();
  active = false;
  await page.reload();
  await page.getByRole('heading', { name: 'Open your workspace' }).waitFor();
  assert.equal(exchanges, 2);

  // T02: signed local issuer failures must not create a usable session.
  active = true;
  await freshBrowser();
  const scopePath = '/api/projects/north/tenants/one/environments/staging/delivery-platform';
  const headers = {'x-saplings-console-session':'1'};
  store.addTenant('north',{id:'one',name:'Fixture tenant'},{kingsman:{},harbor:{}});
  store.addTenant('south',{id:'one',name:'Foreign tenant'},{kingsman:{},harbor:{}});
  for (const claims of [{iss:'https://wrong.example'},{aud:'wrong-audience'},{nonce:'wrong-nonce'},{exp:1}]){
    claimOverrides=claims;
    const result=await login();
    assert.equal(result.status(),401);
    assert.equal((await page.request.get(origin+scopePath,{headers})).status(),401);
    await page.goto(origin);
  }
  claimOverrides={};corruptSignature=true;
  assert.equal((await login()).status(),401);
  assert.equal((await page.request.get(origin+scopePath,{headers})).status(),401);
  corruptSignature=false;
  await page.goto(origin);

  fixtureRole='editor';
  enforceMembership=true;
  // An authenticated non-MFA session may read only its granted scope.
  await login();
  assert.equal((await page.request.get(origin+scopePath,{headers})).status(),200);
  assert.equal((await page.request.get(origin+scopePath.replace('/north/','/south/'),{headers})).status(),403);
  assert.equal((await page.request.get(origin+scopePath.replace('/staging/','/production/'),{headers})).status(),403);
  assert.equal((await page.request.get(origin+scopePath.replace('/one/','/missing/'),{headers})).status(),404);
  membershipAllowed=false;
  assert.equal((await page.request.get(origin+scopePath,{headers})).status(),403);
  membershipAllowed=true;
  const csrf=async()=> {
    const response=await page.request.get(origin+'/auth/csrf',{headers});
    assert.equal(response.status(),200);
    return {...headers,'x-saplings-csrf':(await response.json()).token};
  };
  const preview=scopePath+'/runtime/altair/preview';
  const plan={kind:'database',name:'fixture-db',spec:{engine:'postgres',plan:'dev'}};
  const nonMfa=await page.request.post(origin+preview,{headers:await csrf(),data:plan});
  assert.equal(nonMfa.status(),403);
  assert.match((await nonMfa.json()).error,/Fresh MFA/);
  assert.equal((await page.request.post(origin+preview,{headers:{authorization:'Bearer '+bearer},data:plan})).status(),403);

  // Start the next scenario in a fresh rate-limit window without changing the OIDC clock.
  rateClock += 60000;
  // Renew through a new signed browser session with explicit fresh MFA.
  await freshBrowser();
  claimOverrides={amr:['mfa'],auth_time:Math.floor(Date.now()/1000)};
  await login();
  const mfaHeaders=await csrf();
  const result=await page.request.post(origin+preview,{headers:mfaHeaders,data:plan});
  assert.equal(result.status(),200);
  assert.equal((await result.json()).applied,false);
  membershipAllowed=false;
  assert.equal((await page.request.post(origin+preview,{headers:mfaHeaders,data:plan})).status(),403);
  membershipAllowed=true;
  fixtureRole='admin';
  assert.equal((await page.request.post(origin+preview.replace('/delivery-platform/','/Delivery-Platform/'),{headers:mfaHeaders,data:plan})).status(),403);
  fixtureRole='editor';
  rateClock += 60000;
  // A valid signed ID token with stale MFA must not authorize delivery mutations.
  await freshBrowser();
  claimOverrides={amr:['mfa'],auth_time:Math.floor(Date.now()/1000)-600};
  await login();
  const stale=await page.request.post(origin+preview,{headers:await csrf(),data:plan});
  assert.equal(stale.status(),403);
  assert.match((await stale.json()).error,/Fresh MFA/);
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  store.close();
  rateDb.close();
}
