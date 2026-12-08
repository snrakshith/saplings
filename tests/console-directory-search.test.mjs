import assert from 'node:assert/strict';
import { test } from 'vitest';
import { searchConsoleDirectory } from '../console/src/server/directory-search.ts';

test('directory search rechecks grant, environment, team and cursor scope on every page', async () => {
  const seen = [];
  const source = {
    projects: () => ['alpha', 'beta', 'foreign'].map((id) => ({
      id, name: id, tenants: [{ id: 'tenant', name: 'Demo tenant' }],
    })),
    catalogComponents: {
      list(project, query) {
        seen.push(project);
        assert.equal(query.search, 'api');
        return { items: [{ id: 'api', name: 'api', kind: 'service' }], next: null };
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
  const actor = { id: 'sso:dev', role: 'viewer', projects: ['alpha', 'beta'], environments: ['shared'] };
  const first = await searchConsoleDirectory(source, actor, { q: 'api', kind: 'component' });
  assert.equal(first.items[0].projectId, 'alpha');
  assert.ok(first.next);
  const second = await searchConsoleDirectory(source, actor, { q: 'api', kind: 'component', cursor: first.next });
  assert.equal(second.items[0].projectId, 'beta');
  assert.equal(second.next, null);
  assert.deepEqual(seen, ['alpha', 'beta']);
  const removed = await searchConsoleDirectory(source, { ...actor, projects: ['alpha'] }, { q: 'api', kind: 'component', cursor: first.next });
  assert.deepEqual(removed.items, []);
  const restricted = await searchConsoleDirectory(source, { ...actor, environments: ['production'] }, { q: 'api', kind: 'component' });
  assert.deepEqual(restricted.items, []);
  const team = await searchConsoleDirectory(source, actor, { q: 'api', kind: 'team' });
  assert.deepEqual(team.items, []);
  await assert.rejects(searchConsoleDirectory(source, actor, { q: 'other', kind: 'component', cursor: first.next }), /cursor/);
});
