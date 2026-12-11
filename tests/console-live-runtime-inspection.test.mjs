import { test } from 'vitest';
import assert from 'node:assert/strict';
import { harborTraffic } from '../platforms/podium/templates/starter/backend/src/platform/harbor-traffic.ts';
import {
  runtimeInspectionHost,
  projectInspection,
} from '../platforms/podium/src/server/runtime-inspection.ts';
const config = {
  spec: {
    services: [
      { name: 'api', routes: [{ name: 'read' }] },
      { name: 'admin', routes: [{ name: 'read' }] },
    ],
  },
};
test('actual gateway event projection is bounded, service scoped, redacted and expires', () => {
  let now = 1700000000000;
  const stats = harborTraffic(config, () => now);
  stats.record({
    type: 'gateway.request',
    service: 'api',
    route: 'read',
    status: 200,
    latencyMs: 9,
    token: 'secret',
    url: '/private',
  });
  stats.record({
    type: 'gateway.request',
    service: 'admin',
    route: 'read',
    status: 503,
    latencyMs: 11,
  });
  stats.record({
    type: 'gateway.request',
    service: 'foreign',
    route: 'read',
    status: 200,
    latencyMs: 9,
  });
  const snap = stats.snapshot();
  assert.deepEqual(
    snap.routes.map((r) => [r.service, r.requests, r.errors]),
    [
      ['api', 1, 0],
      ['admin', 1, 1],
    ],
  );
  assert.ok(!JSON.stringify(snap).includes('secret'));
  now += 3600000;
  assert.equal(stats.snapshot().routes[0].requests, 0);
});
test('runtime inspector is pinned to exact target, realm and allowlisted projection', async () => {
  const target = { projectId: 'p', tenantId: 't', environment: 'staging' };
  const realm = 'test-realm',
    secret = 's'.repeat(40);
  const host = runtimeInspectionHost(
    [
      {
        target,
        origin: 'https://runtime.example.invalid',
        credentialEnv: 'SAPLINGS_RUNTIME_TOKEN',
        realm,
      },
    ],
    () => secret,
    async (url, init) => {
      assert.equal(url.href, 'https://runtime.example.invalid/api/runtime/inspection');
      assert.equal(init.headers.authorization, 'Bearer ' + secret);
      const b = JSON.parse(init.body);
      return Response.json({
        ...b,
        result: {
          realm,
          state: 'active',
          issuer: 'https://runtime.example.invalid/realms/test-realm',
          refreshReuseDetection: 'revoke-family',
          observedAt: 1,
          clients: [
            {
              clientId: 'web',
              enabled: true,
              accessType: 'public',
              authorizationCode: true,
              refreshToken: true,
              redirectCount: 1,
              secret: 'never-return',
            },
          ],
        },
      });
    },
  );
  const r = await host.read(target, 'kingsman');
  assert.equal(r.realm, realm);
  assert.ok(!JSON.stringify(r).includes('never-return'));
  await assert.rejects(host.read({ ...target, tenantId: 'other' }, 'kingsman'), /not configured/);
  assert.throws(() => projectInspection('kingsman', { ...r, realm: 'other' }, realm), /invalid/i);
});
