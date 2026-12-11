import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'vitest';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';

test('team HTTP routes bind authenticated principals and enforce project, role, revision and token fences', async () => {
  const store = new ConsoleStore(':memory:');
  store.addProject({ id: 'alpha', name: 'Alpha' });
  store.addProject({ id: 'beta', name: 'Beta' });
  const credentials = ['owner', 'member', 'viewer', 'foreign'].map((id) => {
    const token = randomBytes(32).toString('base64url');
    return {
      token,
      id,
      role: id === 'viewer' ? 'viewer' : 'editor',
      projects: [id === 'foreign' ? 'beta' : 'alpha'],
      environments: ['shared'],
      tokenSha256: createHash('sha256').update(token).digest('hex'),
    };
  });
  const [owner, member, viewer, foreign] = credentials.map((item) => item.token);
  const server = createConsoleApp({
    store,
    token: randomBytes(32).toString('base64url'),
    operators: credentials.map(({ token: _token, ...grant }) => grant),
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port + '/api';
  const base = '/projects/alpha/developer-teams';
  const team = base + '/platform';
  const request = (token, path, body) =>
    fetch(origin + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  try {
    assert.equal((await request(viewer, base, { id: 'platform', name: 'Platform' })).status, 403);
    assert.equal((await request(foreign, base)).status, 403);
    assert.equal((await request(owner, base, { id: 'platform', name: 'Platform' })).status, 201);
    assert.equal((await request(member, team)).status, 403);
    const response = await request(owner, team + '/invite', { recipient: 'member', ttlHours: 1 });
    assert.equal(response.status, 201);
    const invite = await response.json();
    const accept = { invitationId: invite.id, token: invite.token, decision: 'accept' };
    assert.equal((await request(viewer, team + '/invite-decision', accept)).status, 409);
    assert.equal((await request(member, team + '/invite-decision', accept)).status, 200);
    assert.equal((await request(member, team + '/invite-decision', accept)).status, 409);
    assert.equal((await request(member, team)).status, 200);
    assert.equal(
      (
        await request(member, team + '/role-create', {
          roleId: 'x',
          name: 'X',
          rules: { allow: ['invite'], deny: [] },
        })
      ).status,
      403,
    );
    const role = await request(owner, team + '/role-create', {
      roleId: 'inviter',
      name: 'Inviter',
      rules: { allow: ['invite'], deny: [] },
    });
    assert.equal(role.status, 201);
    assert.equal(
      (
        await request(owner, team + '/role-assign', {
          principal: 'member',
          roleId: 'inviter',
          revision: 2,
        })
      ).status,
      200,
    );
    assert.equal(
      (await request(member, team + '/invite', { recipient: 'viewer', ttlHours: 1 })).status,
      201,
    );
    assert.equal(
      (await request(member, team + '/member-remove', { principal: 'owner', revision: 3 })).status,
      403,
    );
    const change = {
      roleId: 'inviter',
      revision: 1,
      rules: { allow: ['read'], deny: ['invite'] },
    };
    assert.equal((await request(member, team + '/role-preview', change)).status, 403);
    assert.equal((await request(foreign, team + '/role-preview', change)).status, 403);
    const preview = await request(owner, team + '/role-preview', change);
    assert.equal(preview.status, 200);
    const review = await preview.json();
    assert.deepEqual(review.affected, ['member']);
    assert.equal(
      (await request(owner, team + '/role-update', { ...change, reviewDigest: 'invalid' })).status,
      409,
    );
    assert.equal(
      (await request(owner, team + '/role-update', { ...change, reviewDigest: review.digest }))
        .status,
      200,
    );
    assert.equal(
      (await request(owner, team + '/role-update', { ...change, reviewDigest: review.digest }))
        .status,
      409,
    );
    assert.equal(
      (await request(member, team + '/invite', { recipient: 'foreign', ttlHours: 1 })).status,
      403,
    );
    assert.equal(
      (await request(owner, team + '/role-archive', { roleId: 'inviter', revision: 2 })).status,
      409,
    );
    assert.equal(
      (
        await request(owner, team + '/role-assign', {
          principal: 'member',
          roleId: null,
          revision: 3,
        })
      ).status,
      200,
    );
    assert.equal(
      (await request(owner, team + '/role-archive', { roleId: 'inviter', revision: 2 })).status,
      200,
    );
    assert.equal(
      (await request(member, team + '/rename', { name: 'Renamed', revision: 4 })).status,
      403,
    );
    assert.equal(
      (await request(foreign, team + '/rename', { name: 'Renamed', revision: 4 })).status,
      403,
    );
    const beforeRename = await (await request(owner, team)).json();
    const renamed = await request(owner, team + '/rename', {
      name: 'Platform Engineering',
      revision: beforeRename.team.revision,
    });
    assert.equal(renamed.status, 200);
    const next = await renamed.json();
    assert.equal(next.id, 'platform');
    assert.equal(next.name, 'Platform Engineering');
    assert.equal(next.owner, 'owner');
    assert.equal(next.revision, beforeRename.team.revision + 1);
    assert.equal(
      (
        await request(owner, team + '/rename', {
          name: 'Stale',
          revision: beforeRename.team.revision,
        })
      ).status,
      409,
    );
    assert.ok(
      store
        .consoleAudit({ project: 'alpha' })
        .some((row) => row.action === 'developer.team.operation'),
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});
