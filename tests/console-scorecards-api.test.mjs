import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'vitest';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { evidenceFixture } from '../platforms/podium/tests/fixtures/scorecard-fixture.mjs';

test('scorecard routes enforce scoped grants and independent policy approval', async () => {
  const fixture = evidenceFixture(),
    now = Date.now();
  const store = new ConsoleStore(':memory:', [
    {
      id: 'local-test',
      source: 'runner',
      publicKey: fixture.publicKey,
      validFrom: now - 60000,
      validUntil: now + 60000,
    },
  ]);
  store.addProject({ id: 'alpha', name: 'Alpha' });
  store.addProject({ id: 'beta', name: 'Beta' });
  const credentials = ['editor', 'operator', 'viewer', 'foreign'].map((id) => {
    const token = randomBytes(32).toString('base64url');
    return {
      id,
      token,
      role: id === 'foreign' ? 'viewer' : id,
      projects: [id === 'foreign' ? 'beta' : 'alpha'],
      environments: ['staging'],
      tokenSha256: createHash('sha256').update(token).digest('hex'),
    };
  });
  const [editor, operator, viewer, foreign] = credentials.map((x) => x.token);
  const server = createConsoleApp({
    store,
    token: randomBytes(32).toString('base64url'),
    operators: credentials.map(({ token: _token, ...grant }) => grant),
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port + '/api',
    base = '/projects/alpha/scorecards/staging',
    sha = 'a'.repeat(40);
  const req = (token, path, body) =>
    fetch(origin + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const rules = [
    {
      metric: 'coverage.lines',
      source: 'runner',
      context: 'unit',
      threshold: 80,
      maxAgeMs: 60000,
      maxRegression: 5,
    },
  ];
  try {
    assert.equal((await req(foreign, base + '/policy')).status, 403);
    assert.equal(
      (await req(viewer, base.replace('staging', 'production') + '/policy')).status,
      403,
    );
    assert.equal((await req(viewer, base + '/draft', { expected: 0, rules })).status, 403);
    const draft = await req(editor, base + '/draft', { expected: 0, rules });
    assert.equal(draft.status, 201);
    const policy = await draft.json();
    assert.equal(
      (await req(operator, base + '/approve', { revision: 1, digest: policy.digest })).status,
      200,
    );
    assert.equal(
      (await (await req(viewer, base + '/report?commit=' + sha)).json()).status,
      'unknown',
    );
    const artifact = JSON.stringify({
      total: Object.fromEntries(
        ['lines', 'statements', 'branches', 'functions'].map((name) => [
          name,
          { covered: 85, total: 100 },
        ]),
      ),
    });
    const envelope = fixture.envelope(
      {
        project: 'alpha',
        environment: 'staging',
        commit: sha,
        source: 'runner',
        context: 'unit',
        keyId: 'local-test',
        observedAt: now - 1000,
        expiresAt: now + 30000,
      },
      artifact,
    );
    assert.equal((await req(viewer, base + '/ingest', envelope)).status, 403);
    assert.equal((await req(operator, base + '/ingest', envelope)).status, 200);
    assert.equal(
      (await (await req(viewer, base + '/report?commit=' + sha)).json()).status,
      'passed',
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});
