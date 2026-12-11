import assert from 'node:assert/strict';
import { test } from 'vitest';
import { searchConsoleDirectory } from '../platforms/podium/src/server/catalog/directory-search.ts';

test('directory search rechecks grant, environment, team and cursor scope on every page', async () => {
  const seen = [];
  const source = {
    projects: () =>
      ['alpha', 'beta', 'foreign'].map((id) => ({
        id,
        name: id,
        tenants: [{ id: 'tenant', name: 'Demo tenant' }],
      })),
    catalogComponents: {
      list(project, query) {
        seen.push(project);
        assert.equal(query.search, 'api');
        return { items: [{ id: 'api', name: 'api', kind: 'service' }], next: null };
      },
    },
    applications: {
      search() {
        throw Error('Unexpected application search');
      },
    },
    developerTeams: {
      list(project, actor, after, query) {
        seen.push(project);
        assert.equal(actor.id, 'sso:dev');
        assert.equal(query, 'api');
        return { items: [], next: null };
      },
    },
  };
  const actor = {
    id: 'sso:dev',
    role: 'viewer',
    projects: ['alpha', 'beta'],
    environments: ['shared'],
  };
  const first = await searchConsoleDirectory(source, actor, { q: 'api', kind: 'component' });
  assert.equal(first.items[0].projectId, 'alpha');
  assert.ok(first.next);
  const second = await searchConsoleDirectory(source, actor, {
    q: 'api',
    kind: 'component',
    cursor: first.next,
  });
  assert.equal(second.items[0].projectId, 'beta');
  assert.equal(second.next, null);
  assert.deepEqual(seen, ['alpha', 'beta']);
  const removed = await searchConsoleDirectory(
    source,
    { ...actor, projects: ['alpha'] },
    { q: 'api', kind: 'component', cursor: first.next },
  );
  assert.deepEqual(removed.items, []);
  const restricted = await searchConsoleDirectory(
    source,
    { ...actor, environments: ['production'] },
    { q: 'api', kind: 'component' },
  );
  assert.deepEqual(restricted.items, []);
  const team = await searchConsoleDirectory(source, actor, { q: 'api', kind: 'team' });
  assert.deepEqual(team.items, []);
  await assert.rejects(
    searchConsoleDirectory(source, actor, { q: 'other', kind: 'component', cursor: first.next }),
    /cursor/,
  );
});

test('application directory honors project-specific ceilings and rechecks continuation', async () => {
  const seen = [];
  const source = {
    projects: () => ['alpha', 'beta', 'foreign'].map((id) => ({ id, name: id, tenants: [] })),
    catalogComponents: {
      list() {
        throw Error('Unexpected catalog lookup');
      },
    },
    developerTeams: {
      list() {
        throw Error('Unexpected team lookup');
      },
    },
    applications: {
      search(project, actor, query, after) {
        seen.push(project);
        assert.deepEqual(actor.environments, ['shared']);
        assert.equal(query, 'api');
        return {
          items: [{ id: after ? 'api-two' : 'api-one', name: 'API', state: 'draft' }],
          next: after ? null : 'api-one',
        };
      },
    },
  };
  const actor = {
    id: 'sso:dev',
    role: 'viewer',
    projects: ['alpha', 'beta'],
    environments: ['shared', 'production'],
    projectEnvironments: { alpha: ['shared'], beta: ['production'] },
  };
  const first = await searchConsoleDirectory(source, actor, { q: 'API', kind: 'application' });
  assert.equal(first.items[0].detail, 'draft');
  assert.ok(first.next);
  const next = await searchConsoleDirectory(source, actor, {
    q: 'api',
    kind: 'application',
    cursor: first.next,
  });
  assert.equal(next.items[0].id, 'api-two');
  const end = await searchConsoleDirectory(source, actor, {
    q: 'api',
    kind: 'application',
    cursor: next.next,
  });
  assert.deepEqual(end, { items: [], next: null });
  assert.deepEqual(seen, ['alpha', 'alpha']);
  const revoked = await searchConsoleDirectory(
    source,
    { ...actor, projects: ['beta'] },
    { q: 'api', kind: 'application', cursor: first.next },
  );
  assert.deepEqual(revoked, { items: [], next: null });
  const malformed = Buffer.from(
    JSON.stringify({ q: 'api', kind: 'application', project: ['alpha'], after: '' }),
  ).toString('base64url');
  await assert.rejects(
    searchConsoleDirectory(source, actor, { q: 'api', kind: 'application', cursor: malformed }),
    /cursor/,
  );
});

test('mapped directory team search uses native authority without falling back to project-local rows', async () => {
  const source = {
    projects: () => [{ id: 'alpha', name: 'Alpha', tenants: [] }],
    developerTeams: {
      list() {
        throw Error('Local team source must not be queried');
      },
    },
  };
  const actor = { id: 'sso:dev', role: 'viewer', projects: ['alpha'], environments: ['shared'] };
  const page = await searchConsoleDirectory(
    source,
    actor,
    { q: 'plat', kind: 'team' },
    async () => true,
    {
      enabled: true,
      async search(project, q, after) {
        assert.deepEqual([project, q, after], ['alpha', 'plat', '']);
        return {
          items: [{ id: '11111111-1111-4111-8111-111111111111', name: 'Platform' }],
          next: null,
        };
      },
    },
  );
  assert.equal(page.items[0].name, 'Platform');
});
