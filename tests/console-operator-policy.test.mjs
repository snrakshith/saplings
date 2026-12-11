import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'vitest';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';
import { consoleGrants } from '../platforms/podium/src/server/middleware/operator-policy.ts';

const token = () => randomBytes(32).toString('base64url');
const admin = token();
const viewer = token();
const editor = token();
const operator = token();
const scoped = token();
const grant = (id, role, secret) => ({
  id,
  role,
  projects: ['portal'],
  tokenSha256: createHash('sha256').update(secret).digest('hex'),
});
const operators = [
  grant('read-only', 'viewer', viewer),
  grant('draft-editor', 'editor', editor),
  grant('live-operator', 'operator', operator),
  { ...grant('staging-editor', 'editor', scoped), environments: ['staging'] },
];

test('operator grants reject invalid roles and duplicate credentials', () => {
  assert.throws(() => consoleGrants(admin, [grant('bad', 'admin', viewer)]));
  assert.throws(() => consoleGrants(admin, [grant('bad', 'viewer', admin)]));
  assert.throws(() =>
    consoleGrants(admin, [{ ...grant('bad', 'viewer', viewer), environments: ['*'] }]),
  );
  assert.throws(() => consoleGrants(admin, [...operators, grant('duplicate', 'viewer', viewer)]));
});

test('local project roles fence reads and mutations and audit request metadata', async () => {
  const store = new ConsoleStore(':memory:');
  const serviceTargets = ['staging', 'production'].map((environment) => ({
    origin: 'http://127.0.0.1:1',
    projectId: 'portal',
    tenantId: 'north',
    environment,
  }));
  const server = createConsoleApp({ store, token: admin, operators, serviceTargets }).listen(
    0,
    '127.0.0.1',
  );
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port + '/api';
  const call = (secret, path, method = 'GET', body) =>
    fetch(origin + path, {
      method,
      headers: { authorization: 'Bearer ' + secret, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  try {
    for (const id of ['portal', 'other']) {
      assert.equal((await call(admin, '/projects', 'POST', { id, name: id })).status, 201);
    }
    const tenant = {
      id: 'north',
      name: 'North',
      mode: 'new',
      issuerBase: 'https://auth.example.com',
    };
    const base = '/projects/portal/tenants';
    assert.equal((await call(viewer, base, 'POST', tenant)).status, 403);
    assert.equal((await call(operator, base, 'POST', tenant)).status, 403);
    assert.equal((await call(editor, base, 'POST', tenant)).status, 201);
    assert.equal((await call(editor, '/projects/other/tenants', 'POST', tenant)).status, 403);
    const list = await (await call(viewer, '/projects')).json();
    assert.deepEqual(
      list.map((project) => project.id),
      ['portal'],
    );
    assert.equal((await call(viewer, base + '/north')).status, 200);
    assert.equal((await call(viewer, '/projects/other/tenants/north')).status, 403);
    assert.equal((await call(viewer, '/projects/%6fther/tenants/north')).status, 403);
    const draft = base + '/north/environments/staging/setup/flags';
    const values = { flag: 'local-test', enabled: true, rollout: 10, subject: 'private-subject' };
    const input = { revision: 0, values };
    assert.equal((await call(editor, draft, 'PUT', input)).status, 200);
    assert.equal((await call(scoped, draft, 'PUT', { ...input, revision: 1 })).status, 200);
    assert.equal(
      (await call(scoped, draft.replace('staging', 'production'), 'PUT', input)).status,
      403,
    );
    assert.equal((await call(scoped, base + '/north/setup')).status, 403);
    assert.equal((await call(scoped, base + '/north', 'PUT', {})).status, 403);
    assert.deepEqual(await (await call(scoped, base + '/north/services/targets')).json(), {
      environments: ['staging'],
    });
    assert.equal((await call(scoped, base + '/north/services/operations/jobs')).status, 403);
    assert.equal((await call(operator, draft, 'PUT', input)).status, 403);
    assert.equal(
      (await call(editor, base + '/north/services/operations/jobs', 'POST', {})).status,
      403,
    );
    assert.equal((await call(viewer, '/console-audit')).status, 403);
    assert.deepEqual(await (await call(editor, '/session')).json(), {
      id: 'draft-editor',
      role: 'editor',
    });
    const platform = base + '/north/environments/staging/platform';
    const shared = await (await call(admin, base + '/north')).json();
    const pair = {
      kingsman: {
        ...shared.kingsman,
        metadata: { ...shared.kingsman.metadata, environment: 'staging' },
      },
      harbor: { ...shared.harbor, metadata: { ...shared.harbor.metadata, environment: 'staging' } },
    };
    assert.equal((await call(scoped, platform, 'PUT', { revision: 0, config: pair })).status, 200);
    const reviewPath = platform + '/review';
    const initial = await (await call(editor, reviewPath)).json();
    assert.equal(initial.canRequest, true);
    const digest = initial.digest;
    assert.equal(
      (await call(viewer, reviewPath, 'POST', { action: 'request', digest })).status,
      403,
    );
    assert.equal(
      (await call(admin, reviewPath, 'POST', { action: 'request', digest })).status,
      200,
    );
    assert.equal(
      (await call(admin, reviewPath, 'POST', { action: 'approve', digest })).status,
      403,
    );
    assert.equal(
      (await call(editor, reviewPath, 'POST', { action: 'approve', digest })).status,
      403,
    );
    assert.equal(
      (await call(operator, reviewPath, 'POST', { action: 'approve', digest })).status,
      200,
    );
    const approved = await (await call(viewer, platform + '/approved-export')).json();
    assert.equal(approved.digest, digest);
    assert.equal(approved.applied, false);
    const target = platform.replace('staging', 'development');
    const promotion = {
      source: 'staging',
      sourceDigest: digest,
      targetRevision: 0,
      config: {
        kingsman: {
          ...pair.kingsman,
          metadata: { ...pair.kingsman.metadata, environment: 'development' },
        },
        harbor: {
          ...pair.harbor,
          metadata: { ...pair.harbor.metadata, environment: 'development' },
        },
      },
    };
    assert.equal((await call(scoped, target + '/promote', 'POST', promotion)).status, 403);
    assert.equal((await call(viewer, target + '/promote', 'POST', promotion)).status, 403);
    assert.equal(
      (
        await call(editor, target + '/promote', 'POST', {
          ...promotion,
          sourceDigest: '0'.repeat(64),
        })
      ).status,
      409,
    );
    assert.equal((await call(editor, target + '/promote', 'POST', promotion)).status, 200);
    const promoted = await (await call(editor, target)).json();
    assert.equal(promoted.draft.revision, 1);
    assert.equal(promoted.promotion.sourceDigest, digest);
    assert.equal((await call(editor, target + '/approved-export')).status, 409);
    assert.equal((await call(editor, target + '/promote', 'POST', promotion)).status, 409);

    assert.equal((await call(scoped, platform, 'PUT', { revision: 1, config: pair })).status, 200);
    assert.equal((await call(viewer, platform + '/approved-export')).status, 409);
    assert.equal(
      (await call(editor, target + '/promote', 'POST', { ...promotion, targetRevision: 1 })).status,
      409,
    );
    assert.equal(
      (await call(operator, reviewPath, 'POST', { action: 'approve', digest })).status,
      409,
    );
    const preview = await (
      await call(scoped, '/access-preview?project=portal&tenant=north&environment=production')
    ).json();
    assert.equal(
      preview.checks.find((check) => check.label === 'Read runtime health').allowed,
      false,
    );
    assert.equal(
      preview.checks.find((check) => check.label === 'Edit environment draft').allowed,
      false,
    );
    const allowed = await (
      await call(scoped, '/access-preview?project=portal&tenant=north&environment=staging')
    ).json();
    assert.equal(
      allowed.checks.find((check) => check.label === 'Edit environment draft').allowed,
      true,
    );
    assert.equal(
      allowed.checks.find((check) => check.label === 'Request runtime mutation').allowed,
      false,
    );
    assert.equal(
      (await call(scoped, '/access-preview?project=bad%2Fpath&tenant=north&environment=staging'))
        .status,
      400,
    );
    const namePath = base + '/north/name';
    const current = await (await call(admin, base + '/north')).json();
    const rename = { name: 'North updated', revision: current.revision };
    assert.equal((await call(viewer, namePath, 'PUT', rename)).status, 403);
    assert.equal((await call(scoped, namePath, 'PUT', rename)).status, 403);
    assert.equal((await call(editor, namePath, 'PUT', rename)).status, 200);
    assert.equal((await call(editor, namePath, 'PUT', rename)).status, 409);
    assert.equal((await (await call(admin, base + '/north')).json()).name, 'North updated');
    const projectName = '/projects/portal/name';
    const projectRename = { name: 'Portal updated', expectedName: 'portal' };
    assert.equal((await call(editor, projectName, 'PUT', projectRename)).status, 403);
    assert.equal((await call(admin, projectName, 'PUT', projectRename)).status, 200);
    assert.equal((await call(admin, projectName, 'PUT', projectRename)).status, 409);
    const events = await (await call(admin, '/console-audit')).json();
    const filtered = await (
      await call(admin, '/console-audit?actor=draft-editor&project=portal')
    ).json();
    assert.ok(filtered.length > 0);
    assert.ok(
      filtered.every((event) => event.actor === 'draft-editor' && event.project === 'portal'),
    );
    const older = await (await call(admin, '/console-audit?before=' + events[0].id)).json();
    assert.ok(older.every((event) => event.id < events[0].id));
    assert.equal((await call(admin, '/console-audit?before=invalid')).status, 400);
    const saved = events.filter(
      (event) => event.actor === 'draft-editor' && event.action === 'setup.request',
    );
    assert.equal(saved.length, 2);
    assert.equal(saved[0].status, 200);
    assert.equal(saved[1].status, null);
    assert.equal(saved[0].requestId, saved[1].requestId);
    assert.equal(saved[0].environment, 'staging');
    assert.equal(JSON.stringify(events).includes('private-subject'), false);
    assert.equal(JSON.stringify(events).includes(editor), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});
