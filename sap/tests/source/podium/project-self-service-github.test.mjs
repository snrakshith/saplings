import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPairSync } from 'node:crypto';
import { githubProvisioning, gitBlobHash } from '../dist/server/projects/provisioning/github.js';

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const input = {
  id: 'example-app',
  name: 'Example App',
  category: 'mobile-saas',
  foundation: 'local',
  owner: 'example-org',
  repository: 'example-app',
  visibility: 'private',
};
const config = { appId: '123', privateKey, installations: { 'example-org': '456' } };
const repo = '/repos/example-org/example-app';
const initial = 'a'.repeat(40),
  initialTree = 'b'.repeat(40),
  generatedTree = 'c'.repeat(40),
  generatedCommit = 'd'.repeat(40);
const files = [
  { path: 'README.md', content: 'reviewed source\n' },
  { path: 'src/index.ts', content: 'export {};\n' },
];
const remote = {
  id: 123,
  full_name: 'example-org/example-app',
  private: true,
  visibility: 'private',
  fork: false,
  default_branch: 'main',
};
const policy = {
  enforce_admins: { enabled: true },
  required_pull_request_reviews: {
    required_approving_review_count: 1,
    dismiss_stale_reviews: true,
  },
  allow_force_pushes: { enabled: false },
  allow_deletions: { enabled: false },
};

function fixture({ existing = false, denied = false, tampered = false, policyDrift = false } = {}) {
  const calls = [];
  let created = existing,
    tip = initial;
  const send = async (url, init) => {
    const u = new URL(url);
    assert.equal(u.origin, 'https://api.github.com');
    assert.equal(init.redirect, 'error');
    assert.ok(init.signal);
    assert.match(init.headers.authorization, /^Bearer /);
    const method = init.method,
      p = u.pathname + u.search;
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, p, body });
    const json = (v, status = 200) => new Response(JSON.stringify(v), { status });
    if (p === '/app/installations/456')
      return json({
        account: { type: 'Organization', login: 'example-org' },
        repository_selection: 'all',
        permissions: {
          administration: denied ? 'read' : 'write',
          contents: 'write',
          workflows: 'write',
        },
      });
    if (p === '/app/installations/456/access_tokens') return json({ token: 'fixture-token' }, 201);
    if (p === repo && method === 'GET') return created ? json(remote) : json({}, 404);
    if (p === '/orgs/example-org/repos' && method === 'POST') {
      assert.equal(body.private, true);
      assert.equal(body.auto_init, true);
      created = true;
      return json(remote, 201);
    }
    if (p === repo + '/git/ref/heads/main') return json({ object: { sha: tip } });
    if (p === repo + '/git/commits/' + initial)
      return json({ parents: [], tree: { sha: initialTree } });
    if (p === repo + '/git/trees/' + initialTree + '?recursive=1')
      return json({
        truncated: false,
        tree: [{ path: 'README.md', type: 'blob', mode: '100644', sha: gitBlobHash('initial') }],
      });
    if (p === repo + '/git/trees' && method === 'POST') {
      assert.deepEqual(body, { tree: files.map((f) => ({ ...f, mode: '100644', type: 'blob' })) });
      return json({ sha: generatedTree }, 201);
    }
    if (p === repo + '/git/commits' && method === 'POST') {
      assert.deepEqual(body.parents, [initial]);
      assert.equal(body.tree, generatedTree);
      return json({ sha: generatedCommit }, 201);
    }
    if (p === repo + '/git/refs/heads/main' && method === 'PATCH') {
      assert.equal(body.force, false);
      tip = body.sha;
      return json({ object: { sha: tip } });
    }
    if (p === repo + '/git/commits/' + generatedCommit)
      return json({ tree: { sha: generatedTree } });
    if (p === repo + '/git/trees/' + generatedTree + '?recursive=1')
      return json({
        truncated: false,
        tree: [
          { path: 'src', type: 'tree', mode: '040000', sha: initialTree },
          ...files.map((f) => ({
            path: f.path,
            type: 'blob',
            mode: '100644',
            sha: gitBlobHash(tampered ? 'tampered' : f.content),
          })),
        ],
      });
    if (p === repo + '/branches/main/protection' && method === 'PUT') {
      assert.equal(body.allow_force_pushes, false);
      return json(policy);
    }
    if (p === repo + '/branches/main/protection' && method === 'GET')
      return json(policyDrift ? { ...policy, allow_deletions: { enabled: true } } : policy);
    throw Error('Unexpected fixture request: ' + method + ' ' + p);
  };
  return { provider: githubProvisioning(config, send, () => 1700000000000), calls };
}

test('GitHub contract: private create, exact reviewed tree, non-force ref and policy read-back', async () => {
  const { provider, calls } = fixture();
  const receipt = await provider.create(input, 'operation');
  assert.deepEqual(receipt, {
    id: '123',
    url: 'https://github.com/example-org/example-app',
    branch: 'main',
  });
  const commit = await provider.publish(input, receipt, files);
  assert.equal(commit, generatedCommit);
  await provider.verify(input, receipt, commit, files);
  await provider.govern(input, receipt);
  await provider.verifyPolicy(input, receipt);
  assert.equal(
    calls.filter((c) => c.method === 'POST' && c.p === '/orgs/example-org/repos').length,
    1,
  );
});
test('GitHub contract: existing repository is never adopted or overwritten', async () => {
  const { provider, calls } = fixture({ existing: true });
  await assert.rejects(provider.create(input, 'operation'), /already exists/);
  assert.ok(!calls.some((c) => c.p === '/orgs/example-org/repos'));
});
test('GitHub contract: denied installation permission prevents remote mutation', async () => {
  const { provider, calls } = fixture({ denied: true });
  await assert.rejects(provider.create(input, 'operation'), /permissions/);
  assert.ok(!calls.some((c) => c.method === 'POST'));
});
test('GitHub contract: different tree or policy is rejected', async () => {
  const { provider } = fixture({ tampered: true, policyDrift: true });
  const receipt = await provider.create(input, 'operation');
  const commit = await provider.publish(input, receipt, files);
  await assert.rejects(provider.verify(input, receipt, commit, files), /differs/);
  await assert.rejects(provider.govern(input, receipt), /policy/);
});

test('required ownership review fails closed when remote protection does not enforce it', async () => {
  // Existing fixture intentionally lacks the ownership requirement; a required policy must reject it.
  const guarded = githubProvisioning({ ...config, requireCodeowners: true }, async (url, init) => {
    const p = new URL(url).pathname;
    const json = (value) => new Response(JSON.stringify(value));
    if (p === '/app/installations/456')
      return json({
        account: { type: 'Organization', login: 'example-org' },
        repository_selection: 'all',
        permissions: { administration: 'write', contents: 'write', workflows: 'write' },
      });
    if (p === '/app/installations/456/access_tokens') return json({ token: 'fixture-token' });
    if (p === repo) return json(remote);
    if (p === repo + '/branches/main/protection') return json(policy);
    throw Error('Unexpected call');
  });
  assert.ok(guarded.sourceBlockers(files).length);
  await assert.rejects(
    guarded.verifyPolicy(input, {
      id: '123',
      url: 'https://github.com/example-org/example-app',
      branch: 'main',
    }),
    /policy/,
  );
});

test('installation isolation, cached token expiration and revocation are fail closed', async () => {
  let time = 1700000000000,
    issued = 0,
    wrong = false,
    revoked = false;
  const secret = 'fixture-installation-secret';
  const provider = githubProvisioning(
    config,
    async (url, init) => {
      const p = new URL(url).pathname;
      const json = (value, status = 200) => new Response(JSON.stringify(value), { status });
      if (p === '/app/installations/456')
        return json({
          account: { type: 'Organization', login: wrong ? 'different-org' : 'example-org' },
          repository_selection: 'all',
          suspended_at: revoked ? '2026-01-01' : null,
          permissions: { administration: 'write', contents: 'write', workflows: 'write' },
        });
      if (p === '/app/installations/456/access_tokens') {
        issued++;
        return json({ token: secret, expires_at: new Date(time + 120000).toISOString() }, 201);
      }
      if (p === repo) return json({}, 404);
      throw Error('Unexpected call');
    },
    () => time,
  );
  assert.equal(await provider.availability(input), 'unconfirmed');
  assert.equal(issued, 1);
  assert.equal(await provider.availability(input), 'unconfirmed');
  assert.equal(issued, 1);
  time += 61000;
  assert.equal(await provider.availability(input), 'unconfirmed');
  assert.equal(issued, 2);
  wrong = true;
  assert.equal((await provider.readiness(input.owner)).status, 'denied');
  assert.equal(await provider.availability(input), 'unknown');
  wrong = false;
  revoked = true;
  assert.equal((await provider.readiness(input.owner)).status, 'denied');
  assert.ok(!JSON.stringify(await provider.readiness(input.owner)).includes(secret));
  assert.equal(issued, 2);
});
test('rate limit and ambiguous create failure never retry mutation internally', async () => {
  for (const kind of ['rate-limit', 'lost-response']) {
    let creates = 0;
    const provider = githubProvisioning(
      config,
      async (url, init) => {
        const p = new URL(url).pathname;
        const json = (value, status = 200, headers = {}) =>
          new Response(JSON.stringify(value), { status, headers });
        if (p === '/app/installations/456')
          return json({
            account: { type: 'Organization', login: 'example-org' },
            repository_selection: 'all',
            permissions: { administration: 'write', contents: 'write', workflows: 'write' },
          });
        if (p === '/app/installations/456/access_tokens')
          return json({ token: 'fixture-secret' }, 201);
        if (p === repo) return json({}, 404);
        if (p === '/orgs/example-org/repos' && init.method === 'POST') {
          creates++;
          if (kind === 'lost-response') throw Error('fixture-secret');
          return json({ message: 'fixture-secret' }, 429, { 'retry-after': '12' });
        }
        throw Error('Unexpected call');
      },
      () => 1700000000000,
    );
    await assert.rejects(provider.create(input, 'operation'), (error) => {
      assert.equal(error.outcome, kind === 'rate-limit' ? 'rate_limited' : 'unknown');
      if (kind === 'rate-limit') assert.equal(error.retryAfterMs, 12000);
      assert.ok(!error.message.includes('fixture-secret'));
      return true;
    });
    assert.equal(creates, 1);
  }
});
