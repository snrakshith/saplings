import assert from 'node:assert/strict';
import { test } from 'vitest';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';
import { createSourceArchive } from '../packages/mcp/src/source-archive.ts';
import {
  createCatalogRepositoryHost,
  validCatalogCommit,
  projectLicense,
} from '../platforms/podium/src/server/catalog/catalog-repository-evidence.ts';
const plan = { files: [{ path: 'src/index.ts', content: 'export const x=1;\n' }] };
const draft = {
  name: 'api',
  owner: 'platform',
  version: '1.0.0',
  profile: 'node',
  fileCount: 1,
  digest: createHash('sha256').update(JSON.stringify(plan)).digest('hex'),
};
const actor = { id: 'owner', role: 'admin', projects: [] };
function setup(path = ':memory:') {
  const s = new ConsoleStore(path);
  s.addProject({ id: 'p', name: 'Project' });
  s.developerTeams.create('p', actor, { id: 'platform', name: 'Platform' });
  return s;
}
function component(s, id, owner = 'platform') {
  return s.catalogComponents.create('p', { id, name: id, owner, kind: 'service' });
}
function publish(s, release) {
  return s.softwareReleases.transition('p', release.id, 'operator', release.revision, 'publish');
}

test('IDP-02-036 exact source ref and repository configuration', () => {
  assert.equal(validCatalogCommit('a'.repeat(40)), true);
  assert.equal(validCatalogCommit('main'), false);
  assert.equal(validCatalogCommit('A'.repeat(40)), false);
  assert.throws(() =>
    createCatalogRepositoryHost(
      [{ project: 'p', component: 'api', id: '1', name: '../api' }],
      'token',
      async () => {},
    ),
  );
});
test('IDP-02-037 known license and unknown projection', () => {
  assert.equal(projectLicense('Apache-2.0'), 'Apache-2.0');
  for (const v of [null, undefined, 'NOASSERTION', 'NONE', 'Other', '<script>'])
    assert.equal(projectLicense(v), null);
});

test('IDP-02-027 active application and last published component dependency block archive', () => {
  const s = setup();
  try {
    component(s, 'api');
    component(s, 'consumer');
    s.catalogComponents.setDependencies('p', 'consumer', { revision: 1, targets: ['api'] });
    const r = publish(s, s.softwareReleases.create('p', 'editor', draft, plan));
    assert.equal(s.softwareReleases.archivePreflight('p', r.id).allowed, false);
    assert.throws(
      () => s.softwareReleases.transition('p', r.id, 'operator', r.revision, 'archive'),
      /references/,
    );
    const next = publish(
      s,
      s.softwareReleases.create('p', 'editor', { ...draft, version: '2.0.0' }, plan),
    );
    assert.equal(s.softwareReleases.archivePreflight('p', r.id).allowed, true);
    assert.equal(
      s.softwareReleases.transition('p', r.id, 'operator', r.revision, 'archive').status,
      'archived',
    );
    assert.equal(s.softwareReleases.archivePreflight('p', next.id).allowed, false);
  } finally {
    s.close();
  }
});
test('IDP-02-028/029 append-only release history and bounded cursor', () => {
  const dir = mkdtempSync(join(tmpdir(), 'batch14-'));
  const path = join(dir, 'db');
  const s = setup(path);
  try {
    const r = publish(s, s.softwareReleases.create('p', 'editor', draft, plan));
    const db = new DatabaseSync(path);
    try {
      assert.throws(
        () => db.prepare('DELETE FROM software_release_events WHERE release_id=?').run(r.id),
        /append-only/,
      );
      assert.throws(
        () =>
          db
            .prepare('INSERT OR REPLACE INTO software_release_events VALUES(?,?,?,?,?,?)')
            .run('p', r.id, 1, 'archive', 'fake', '2026-01-01'),
        /append-only/,
      );
      assert.throws(
        () =>
          db
            .prepare('UPDATE software_release_events SET actor=? WHERE release_id=?')
            .run('tampered', r.id),
        /append-only/,
      );
      for (let i = 3; i <= 54; i++)
        db.prepare('INSERT INTO software_release_events VALUES(?,?,?,?,?,?)').run(
          'p',
          r.id,
          i,
          'archive',
          'fixture',
          '2026-01-01',
        );
    } finally {
      db.close();
    }
    const p = s.softwareReleases.history('p', r.id);
    assert.equal(p.items.length, 50);
    assert.equal(p.next, 50);
    assert.deepEqual(
      s.softwareReleases.history('p', r.id, p.next).items.map((e) => e.revision),
      [51, 52, 53, 54],
    );
    assert.throws(() => s.softwareReleases.history('p', r.id, -1));
  } finally {
    s.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test('IDP-02-030 verified team and published version filter', () => {
  const s = setup();
  try {
    component(s, 'api');
    component(s, 'legacy', 'unregistered');
    const r = s.softwareReleases.create('p', 'editor', draft, plan);
    assert.equal(
      s.catalogComponents.list('p', { team: 'platform', releaseVersion: '1.0.0' }).items.length,
      0,
    );
    publish(s, r);
    assert.deepEqual(
      s.catalogComponents
        .list('p', {
          team: 'platform',
          releaseVersion: '1.0.0',
          kind: 'service',
          status: 'active',
          name: 'api',
        })
        .items.map((c) => c.id),
      ['api'],
    );
    assert.throws(() => s.catalogComponents.list('p', { team: 'unregistered' }), /not found/);
  } finally {
    s.close();
  }
});
test('IDP-02-034/035 reverse pagination and missing/archived risk', () => {
  const dir = mkdtempSync(join(tmpdir(), 'batch14-deps-'));
  const path = join(dir, 'db');
  const s = setup(path);
  try {
    component(s, 'api');
    for (let i = 0; i < 52; i++) {
      const id = 'consumer-' + String(i).padStart(2, '0');
      component(s, id);
      s.catalogComponents.setDependencies('p', id, { revision: 1, targets: ['api'] });
    }
    const page = s.catalogComponents.dependencies('p', 'api', 'incoming');
    assert.equal(page.items.length, 50);
    assert.equal(
      s.catalogComponents.dependencies('p', 'api', 'incoming', page.next).items.length,
      2,
    );
    const db = new DatabaseSync(path, { enableForeignKeyConstraints: false });
    try {
      db.prepare(
        "UPDATE catalog_components SET status='archived' WHERE project_id='p' AND id='consumer-00'",
      ).run();
      db.prepare("DELETE FROM catalog_components WHERE project_id='p' AND id='consumer-01'").run();
    } finally {
      db.close();
    }
    const risks = s.catalogComponents.dependencies('p', 'api', 'incoming').items;
    assert.equal(risks[0].risk, 'archived');
    assert.equal(risks[1].risk, 'missing');
  } finally {
    s.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test('IDP-02-036/037 trusted evidence refresh, exact commit, license, CAS', async () => {
  const s = setup();
  try {
    component(s, 'api');
    const commit = 'a'.repeat(40),
      calls = [];
    const host = createCatalogRepositoryHost(
      [{ project: 'p', component: 'api', id: '123', name: 'fixture/api' }],
      'fixture-token',
      async (url, opts) => {
        calls.push(url);
        assert.equal(opts.redirect, 'error');
        if (url.endsWith('/repositories/123'))
          return Response.json({ id: 123, full_name: 'fixture/api' });
        if (url.endsWith('/commits/' + commit)) return Response.json({ sha: commit });
        return Response.json({ license: { spdx_id: 'MIT' } });
      },
      () => '2026-01-01T00:00:00Z',
    );
    s.catalogComponents.configureEvidenceHost(host);
    const result = await s.catalogComponents.refreshRepositoryEvidence('p', 'api', 'editor', {
      revision: 1,
      commit,
    });
    assert.equal(result.evidence.license, 'MIT');
    assert.equal(result.component.revision, 2);
    assert.ok(calls[2].endsWith('?ref=' + commit));
    await assert.rejects(
      s.catalogComponents.refreshRepositoryEvidence('p', 'api', 'editor', { revision: 1, commit }),
    );
    await assert.rejects(host('other', 'api', commit));
    assert.equal(calls.length, 3);
  } finally {
    s.close();
  }
});
test('IDP-02-042/043 source corruption denied and restart archive byte-identical', () => {
  const dir = mkdtempSync(join(tmpdir(), 'batch14-source-'));
  const path = join(dir, 'db');
  let s = setup(path);
  try {
    const r = s.softwareReleases.create('p', 'editor', draft, plan),
      before = createSourceArchive(s.softwareReleases.source('p', r.id).plan).archive;
    s.close();
    s = new ConsoleStore(path);
    assert.deepEqual(
      createSourceArchive(s.softwareReleases.source('p', r.id).plan).archive,
      before,
    );
    const db = new DatabaseSync(path);
    try {
      db.prepare('UPDATE software_release_sources SET plan=? WHERE release_id=?').run(
        '{"files":[]}',
        r.id,
      );
    } finally {
      db.close();
    }
    assert.throws(() => s.softwareReleases.source('p', r.id), /integrity/);
    assert.throws(() => publish(s, r), /integrity/);
  } finally {
    s.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test('IDP-02-044/045 two connections cannot publish one revision twice or self approve', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'batch14-race-'));
  const path = join(dir, 'db');
  const a = setup(path),
    b = new ConsoleStore(path);
  try {
    const r = a.softwareReleases.create('p', 'editor', draft, plan);
    assert.throws(
      () => a.softwareReleases.transition('p', r.id, 'editor', 1, 'publish'),
      /Independent/,
    );
    const outcomes = await Promise.allSettled([
      Promise.resolve().then(() => publish(a, r)),
      Promise.resolve().then(() => publish(b, r)),
    ]);
    assert.equal(outcomes.filter((o) => o.status === 'fulfilled').length, 1);
    assert.equal(
      a.softwareReleases.history('p', r.id).items.filter((e) => e.action === 'publish').length,
      1,
    );
  } finally {
    a.close();
    b.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('IDP-02-039 ownership summary is permission scoped and audited', async () => {
  const s = setup();
  component(s, 'api');
  s.addProject({ id: 'other', name: 'Other' });
  const admin = randomBytes(32).toString('hex'),
    viewer = randomBytes(32).toString('hex');
  const server = createConsoleApp({
    store: s,
    token: admin,
    operators: [
      {
        id: 'outsider',
        role: 'viewer',
        projects: ['p'],
        environments: ['shared'],
        tokenSha256: createHash('sha256').update(viewer).digest('hex'),
      },
    ],
  }).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const root = 'http://127.0.0.1:' + server.address().port + '/api/projects/';
    const read = (token, p) =>
      fetch(root + p + '/catalog-components/api/ownership', {
        headers: { authorization: 'Bearer ' + token },
      });
    const allowed = await (await read(admin, 'p')).json();
    assert.equal(allowed.state, 'verified');
    assert.equal(allowed.members[0].principal, 'owner');
    const denied = await (await read(viewer, 'p')).json();
    assert.equal(denied.state, 'unavailable');
    assert.deepEqual(denied.members, []);
    assert.equal((await read(viewer, 'other')).status, 403);
    assert.ok(
      s
        .consoleAudit({ project: 'p' })
        .some(
          (e) =>
            e.action === 'catalog.component.ownership' &&
            e.actor === 'outsider' &&
            e.status === 403,
        ),
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    s.close();
  }
});
