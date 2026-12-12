import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  auditDeliveryPaths,
  auditWorkspaceBoundary,
  auditPodiumLock,
} from '../scripts/podium-delivery-audit.mjs';
test('delivery audit catches old paths, references and incomplete reads without confusing current paths', () => {
  const roots = [
    'platforms/podium/src/server/flow/website-plan.ts',
    'platforms/podium/src/server/altair/postgres-provisioner.ts',
  ];
  const contents = new Map(roots.map((p) => [p, '{}']));
  assert.equal(auditDeliveryPaths(roots, (p) => contents.get(p)).ok, true);
  const files = [
    ...roots,
    'martin/flow/package.json',
    'scripts/build.mjs',
    'docs/guide.md',
    'broken.json',
  ];
  contents.set('martin/flow/package.json', '{}');
  contents.set('scripts/build.mjs', 'const path="platforms/altair/apps/api";');
  contents.set('docs/guide.md', 'Use platforms/podium/runtime/altair.');
  const r = auditDeliveryPaths(files, (p) => {
    if (!contents.has(p)) throw Error();
    return contents.get(p);
  });
  assert.deepEqual(r.oldPaths, ['martin/flow/package.json']);
  assert.deepEqual(r.references, [
    { file: 'scripts/build.mjs', line: 1, retired: 'platforms/altair' },
    { file: 'docs/guide.md', line: 1, retired: 'platforms/podium/runtime/altair' },
  ]);
  assert.deepEqual(r.unreadable, ['broken.json']);
  assert.equal(r.ok, false);
});

test('workspace boundary rejects legacy lock importers, direct fixture imports and retired workspace references', () => {
  const files = new Map([
    ['pnpm-workspace.yaml', "packages:\n  - 'platforms/podium'\n"],
    [
      'pnpm-lock.yaml',
      "importers:\n  platforms/podium:\n    dependencies:\n      '@saplings/types':\n        specifier: workspace:*\n        version: link:../../packages/types\n      '@saplings/sdk':\n        specifier: workspace:*\n        version: link:../../packages/sdk\n      '@saplings/infra':\n        specifier: workspace:*\n        version: link:../../packages/infra\n",
    ],
    ['package.json', JSON.stringify({ packageManager: 'pnpm@10.11.0' })],
    [
      'platforms/podium/package.json',
      JSON.stringify({
        dependencies: {
          '@saplings/types': 'workspace:*',
          '@saplings/sdk': 'workspace:*',
          '@saplings/infra': 'workspace:*',
        },
      }),
    ],
    [
      'platforms/podium/src/server/flow/example.ts',
      "import type {RuntimeScope} from '@saplings/types/delivery';",
    ],
  ]);
  for (const name of ['types', 'sdk', 'infra'])
    files.set('packages/' + name + '/package.json', '{}');
  const audit = () => auditWorkspaceBoundary([...files.keys()], (p) => files.get(p));
  assert.equal(audit().ok, true);
  files.set(
    'platforms/podium/src/server/flow/example.ts',
    "router.get('/projects/:id/delivery-platform/runtime/flow/profiles',handler);",
  );
  assert.equal(audit().ok, true);
  files.set(
    'platforms/podium/src/server/flow/example.ts',
    "import {x} from '../../runtime/flow/apps/api';",
  );
  assert.match(audit().errors.join(' '), /Legacy fixture import/);
  files.set(
    'platforms/podium/src/server/flow/example.ts',
    "import {MobileDeliveryClient} from '@mobile/sdk';",
  );
  assert.equal(audit().ok, false);
  assert.match(audit().errors.join(' '), /Legacy fixture import/);
  files.set(
    'pnpm-lock.yaml',
    'importers:\n  platforms/podium:\n  platforms/podium/runtime/flow/apps/api:\n',
  );
  assert.match(audit().errors.join(' '), /Legacy fixture importer/);
  files.set('pnpm-workspace.yaml', "packages:\n  - 'platforms/podium/runtime/flow/**'\n");
  assert.match(audit().errors.join(' '), /Retired workspace reference/);
});

test('root lock importer requires exact manifest specifiers, real workspace targets and no stale dependencies', () => {
  const manifest = {
    dependencies: { '@saplings/types': 'workspace:*', express: '^5.1.0' },
    devDependencies: { vite: '^7.1.10' },
  };
  const lock =
    "importers:\n  platforms/podium:\n    dependencies:\n      '@saplings/types':\n        specifier: workspace:*\n        version: link:../../packages/types\n      express:\n        specifier: ^5.1.0\n        version: 5.3.0\n    devDependencies:\n      vite:\n        specifier: ^7.1.10\n        version: 7.3.8\n  other:\n";
  const files = ['packages/types/package.json'];
  const result = auditPodiumLock(lock, manifest, files);
  assert.equal(result.ok, true);
  assert.equal(result.entries, 3);
  assert.equal(result.workspaceLinks, 1);
  assert.equal(auditPodiumLock(lock.replace('^5.1.0', '^4.1.0'), manifest, files).ok, false);
  assert.equal(auditPodiumLock(lock, manifest, []).ok, false);
  assert.equal(auditPodiumLock(lock, { dependencies: manifest.dependencies }, files).ok, false);
});

test('audit covers SQL, Docker variants, extensionless build files and Windows paths', () => {
  const files = [
    'platforms/podium/src/server/flow/a.ts',
    'platforms/podium/src/server/altair/a.ts',
    'db/schema.sql',
    'Dockerfile.dev',
    'Jenkinsfile',
    'scripts/setup.ps1',
  ];
  const refs = new Map(files.map((p) => [p, '']));
  refs.set('db/schema.sql', '-- platforms/altair');
  refs.set('Dockerfile.dev', 'COPY martin/flow /app');
  refs.set('Jenkinsfile', 'dir("platforms/podium/runtime/flow")');
  refs.set(
    'scripts/setup.ps1',
    ['platforms', 'podium', 'runtime', 'altair'].join(String.fromCharCode(92)),
  );
  const result = auditDeliveryPaths(files, (p) => refs.get(p));
  assert.equal(result.ok, false);
  assert.deepEqual(
    result.references.map((r) => r.file),
    files.slice(2),
  );
});
