import { generateKeyPairSync } from 'node:crypto';
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeAdapterProbe } from '../platforms/podium/src/server/adapters/adapter-probe-native.ts';
const scope = { project: 'project', tenant: 'tenant', environment: 'development' },
  signal = new AbortController().signal;
test('real SQLite read-only health requires exact tenant binding and existing schema', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'saplings-adapter-')),
    path = join(dir, 'store.sqlite'),
    db = new DatabaseSync(path);
  try {
    db.exec(
      'CREATE TABLE sapling_records(tenant_id TEXT NOT NULL,collection TEXT NOT NULL,id TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(tenant_id,collection,id))',
    );
    db.close();
    const bindings = { filename: 'env:SAPLINGS_ADAPTER_DB' },
      probe = nativeAdapterProbe([{ ...scope, adapter: 'sqlite', bindings }], {
        SAPLINGS_ADAPTER_DB: path,
      });
    assert.equal(await probe.resolve(scope, 'sqlite', bindings, signal), true);
    assert.equal(await probe.probe(scope, 'sqlite', bindings, signal), 'healthy');
    assert.equal(
      await probe.probe({ ...scope, tenant: 'foreign' }, 'sqlite', bindings, signal),
      'unauthorized',
    );
    assert.equal(
      await probe.resolve(scope, 'sqlite', { filename: 'env:SAPLINGS_ADAPTER_OTHER' }, signal),
      false,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test('Resend uses fixed read-only endpoint, checks sender-domain evidence and never sends mail', async () => {
  const bindings = {
    apiKey: 'env:SAPLINGS_ADAPTER_RESEND_KEY',
    from: 'env:SAPLINGS_ADAPTER_RESEND_FROM',
    authorize: 'host:tenant-notification-authorizer',
  };
  let status = 'verified',
    calls = 0;
  const p = nativeAdapterProbe(
    [{ ...scope, adapter: 'resend', bindings }],
    {
      SAPLINGS_ADAPTER_RESEND_KEY: 'x'.repeat(32),
      SAPLINGS_ADAPTER_RESEND_FROM: 'sender@example.invalid',
    },
    async (url, opts) => {
      calls++;
      assert.equal(url, 'https://api.resend.com/domains');
      assert.equal(opts.method, 'GET');
      assert.equal(opts.redirect, 'error');
      return Response.json({ data: [{ name: 'example.invalid', status }] });
    },
  );
  assert.equal(await p.probe(scope, 'resend', bindings, signal), 'healthy');
  status = 'pending';
  assert.equal(await p.probe(scope, 'resend', bindings, signal), 'unavailable');
  assert.equal(
    await p.probe(scope, 'resend', { ...bindings, from: 'env:SAPLINGS_ADAPTER_FOREIGN' }, signal),
    'unauthorized',
  );
  assert.equal(calls, 2);
});

test('OIDC probe verifies configured discovery and real public key without following advertised foreign URI', async () => {
  const issuer = 'https://identity.example.invalid/realm',
    jwks = issuer + '/keys';
  const bindings = {
    issuer: 'env:SAPLINGS_ADAPTER_ISSUER',
    audience: 'env:SAPLINGS_ADAPTER_AUDIENCE',
    jwksUrl: 'env:SAPLINGS_ADAPTER_JWKS',
    resolveMembership: 'host:tenant-membership-resolver',
  };
  const env = {
    SAPLINGS_ADAPTER_ISSUER: issuer,
    SAPLINGS_ADAPTER_AUDIENCE: 'api',
    SAPLINGS_ADAPTER_JWKS: jwks,
    SAPLINGS_ADAPTER_CLAIM: 'org',
  };
  const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const key = { ...publicKey.export({ format: 'jwk' }), kid: 'one', alg: 'RS256', use: 'sig' };
  let advertised = jwks,
    keys = [key],
    calls = [];
  const send = async (url, opts) => {
    calls.push(url);
    assert.equal(opts.method, 'GET');
    assert.equal(opts.redirect, 'error');
    if (url === issuer + '/.well-known/openid-configuration')
      return Response.json({ issuer, jwks_uri: advertised });
    assert.equal(url, jwks);
    return Response.json({ keys });
  };
  for (const id of ['auth0', 'workos', 'keycloak']) {
    const refs =
      id === 'keycloak'
        ? { ...bindings, organizationClaim: 'env:SAPLINGS_ADAPTER_CLAIM' }
        : bindings;
    const p = nativeAdapterProbe([{ ...scope, adapter: id, bindings: refs }], env, send);
    assert.equal(await p.resolve(scope, id, refs, signal), true);
    assert.equal(await p.probe(scope, id, refs, signal), 'healthy');
    assert.equal(await p.probe({ ...scope, tenant: 'foreign' }, id, refs, signal), 'unauthorized');
    advertised = 'https://foreign.example.invalid/keys';
    calls = [];
    assert.equal(await p.probe(scope, id, refs, signal), 'unavailable');
    assert.deepEqual(calls, [issuer + '/.well-known/openid-configuration']);
    advertised = jwks;
    keys = [{ ...key, n: 'AQ' }];
    assert.equal(await p.probe(scope, id, refs, signal), 'unavailable');
    keys = [key];
  }
  assert.throws(
    () =>
      nativeAdapterProbe(
        [{ ...scope, adapter: 'auth0', bindings }],
        { ...env, SAPLINGS_ADAPTER_JWKS: 'https://foreign.example.invalid/keys' },
        send,
      ),
    /Invalid OIDC/,
  );
});
