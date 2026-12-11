import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createConsoleApp } from '../dist/server/app.js';
import { browserAuthentication } from '../dist/server/browser-auth.js';
import { ConsoleStore } from '../dist/server/store.js';

const store = new ConsoleStore(':memory:');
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
function signedIdentity() {
  const now = Math.floor(Date.now() / 1000);
  const message =
    b64({ alg: 'RS256', kid: 'fixture' }) +
    '.' +
    b64({ iss: issuer, aud: 'console', sub: 'fixture', nonce, iat: now, exp: now + 300 });
  return (
    message + '.' + sign('RSA-SHA256', Buffer.from(message), keys.privateKey).toString('base64url')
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
    ? { id: 'sso:fixture', role: 'viewer', projects: ['north'] }
    : undefined;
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
  const page = await browser.newPage();
  let callback;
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
  await page.goto(origin);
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
    await page.goto(destination);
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
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  store.close();
}
