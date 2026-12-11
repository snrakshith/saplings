import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  createReleaseHeadHost,
  requiredReleaseGates,
} from '../platforms/podium/src/server/release-quality.ts';
import { operatorMayAccess } from '../platforms/podium/src/server/middleware/operator-policy.ts';
const release = {
  id: '11111111-1111-4111-8111-111111111111',
  revision: 1,
  digest: 'd'.repeat(64),
  status: 'draft',
};
const binding = {
  project: 'alpha',
  release: release.id,
  revision: 1,
  digest: release.digest,
  repositoryId: '123',
  repository: 'owner/repo',
  ref: 'refs/heads/main',
};
const commit = 'a'.repeat(40);
test('release host binds immutable release identity and resolves a direct current GitHub ref', async () => {
  const requests = [];
  let mismatch = false;
  const host = createReleaseHeadHost(
    [binding],
    'fixture-token',
    async (url, options) => {
      requests.push(url);
      assert.equal(options.redirect, 'error');
      if (url.endsWith('/repositories/123'))
        return Response.json({ id: 123, full_name: 'owner/repo' });
      if (url.endsWith('/git/ref/heads/main'))
        return Response.json({ ref: binding.ref, object: { type: 'commit', sha: commit } });
      return Response.json({ sha: mismatch ? 'b'.repeat(40) : commit });
    },
    () => 1800000000000,
  );
  const result = await host('alpha', release);
  assert.equal(result.commit, commit);
  assert.equal(result.release, release.id);
  assert.equal(requests.length, 3);
  await assert.rejects(host('beta', release), (e) => e.status === 409);
  await assert.rejects(host('alpha', { ...release, revision: 2 }), (e) => e.status === 409);
  await assert.rejects(host('alpha', { ...release, status: 'archived' }), (e) => e.status === 409);
  mismatch = true;
  await assert.rejects(host('alpha', release), (e) => e.status === 502);
  assert.equal(requiredReleaseGates().length, 45);
});
test('delegates get scoped release reads and adapter preflight/impact only within grants', () => {
  const viewer = { id: 'v', role: 'viewer', projects: ['alpha'], environments: ['staging'] };
  const path = '/projects/alpha/scorecards/staging/release/' + release.id;
  assert.equal(operatorMayAccess(viewer, 'GET', path), true);
  assert.equal(operatorMayAccess(viewer, 'GET', path.replace('/alpha/', '/beta/')), false);
  assert.equal(operatorMayAccess(viewer, 'GET', path.replace('/staging/', '/production/')), false);
  assert.equal(operatorMayAccess(viewer, 'POST', path), false);
  const adapter = '/projects/alpha/tenants/acme/environments/staging/adapters/resend';
  assert.equal(operatorMayAccess(viewer, 'GET', adapter + '/replacement'), true);
  assert.equal(operatorMayAccess(viewer, 'POST', adapter + '/preflight'), false);
  assert.equal(
    operatorMayAccess({ ...viewer, role: 'editor' }, 'POST', adapter + '/preflight'),
    true,
  );
  assert.equal(
    operatorMayAccess({ ...viewer, role: 'operator' }, 'POST', adapter + '/deactivate'),
    true,
  );
  assert.equal(
    operatorMayAccess({ ...viewer, role: 'editor' }, 'POST', adapter + '/deactivate'),
    false,
  );
});
