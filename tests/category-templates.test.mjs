import assert from 'node:assert/strict';
import { test } from 'vitest';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, rmSync, readdirSync, mkdirSync, symlinkSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { applyGenerationPlan } from '../packages/mcp/src/apply.ts';
import { consoleScaffoldSnapshot } from '../scripts/console-scaffolds.mjs';
import { createCatalog } from '../packages/mcp/src/catalog.ts';
import { scaffoldingTools } from '../packages/mcp/src/tools/scaffolding/index.ts';

test(
  'category templates generate executable category workspaces and expose remaining scope',
  { timeout: 120000 },
  async () => {
    const root = fileURLToPath(new URL('../', import.meta.url));
    const tools = scaffoldingTools(createCatalog(consoleScaffoldSnapshot(root)));
    const list = tools.find((tool) => tool.name === 'list_category_templates');
    const create = tools.find((tool) => tool.name === 'create_category_application');
    const categories = await list.run({});
    const manifest = JSON.parse(
      readFileSync(join(root, 'platforms/podium/templates/manifest.json'), 'utf8'),
    );
    assert.deepEqual(
      categories.map(({ id }) => id).sort(),
      manifest.categories.map(({ id }) => id).sort(),
    );
    for (const removed of [
      'project-management',
      'white-label-saas',
      'ai-saas',
      'b2b-saas',
      'b2c-saas',
      'data-analytics-saas',
      'enterprise-saas',
    ]) {
      assert.ok(!categories.some(({ id }) => id === removed));
      assert.throws(() => create.run({ name: 'removed-template', category: removed }));
    }
    for (const category of categories) {
      const plan = await create.run({
        name: 'category-demo',
        category: category.id,
        foundation: 'local',
      });
      const paths = plan.files.map(({ path }) => path);
      assert.equal(paths.length, new Set(paths).size);
      assert.ok(paths.includes('pnpm-workspace.yaml'));
      assert.ok(paths.includes('apps/api/server.mjs'));
      assert.ok(paths.includes('packages/domain/index.mjs'));
      assert.ok(paths.includes('packages/domain/dashboard-profile.mjs'));
      assert.ok(paths.includes('packages/domain/dashboard.mjs'));
      assert.equal(paths.includes('apps/web/src/main.jsx'), category.layout === 'web');
      assert.equal(paths.includes('apps/mobile/App.js'), category.layout === 'mobile');
      assert.ok(plan.files.every(({ content }) => !content.includes('__SAPLINGS_SDK_VERSION__')));
      const parent = mkdtempSync(join(root, '.category-test-'));
      try {
        const dest = join(parent, 'app');
        await applyGenerationPlan(plan, dest);
        if (category.layout === 'mobile') {
          for (const path of [
            'apps/mobile/runtime.mjs',
            'apps/mobile/Workspace.tsx',
            'apps/mobile/tsconfig.json',
            'apps/mobile/metro.config.js',
            'apps/mobile/src/navigation/registry.ts',
            'apps/mobile/src/data/workspace.json',
            'apps/mobile/App.tsx',
            'apps/mobile/features.mjs',
            'scripts/native-init.mjs',
            '.github/workflows/native.yml',
            'maestro/welcome.yaml',
            '.npmrc',
            'scripts/quickstart.mjs',
            'docs/mobile-release.md',
          ])
            assert.ok(paths.includes(path));
          assert.equal(
            paths.filter((path) => /^apps\/mobile\/src\/screens\/[a-z]+\/.*Screen\.tsx$/.test(path))
              .length,
            27,
          );
          assert.ok(!paths.includes('apps/mobile/src/screens.tsx'));
          const mobilePackage = JSON.parse(
            readFileSync(join(dest, 'apps/mobile/package.json'), 'utf8'),
          );
          assert.ok(Object.hasOwn(mobilePackage.dependencies, 'react-native-keychain'));
          assert.ok(
            !Object.keys(mobilePackage.dependencies).some((name) => name.startsWith('expo')),
          );
          const prepared = spawnSync(
            process.execPath,
            ['scripts/quickstart.mjs', '--prepare-only'],
            {
              cwd: dest,
              encoding: 'utf8',
              timeout: 10000,
            },
          );
          assert.equal(prepared.status, 0, prepared.stderr);
          const grantPath = join(dest, 'apps/api/.env');
          const grants = readFileSync(grantPath, 'utf8');
          const values = grants
            .trim()
            .split('\n')
            .map((line) => line.split('=')[1]);
          assert.equal(values.length, 2);
          assert.notEqual(values[0], values[1]);
          assert.ok(values.every((value) => /^[A-Za-z0-9_-]{43}$/.test(value)));
          assert.ok(values.every((value) => !prepared.stdout.includes(value)));
          const reopened = spawnSync(
            process.execPath,
            ['scripts/quickstart.mjs', '--prepare-only'],
            {
              cwd: dest,
              encoding: 'utf8',
              timeout: 10000,
            },
          );
          assert.equal(reopened.status, 0, reopened.stderr);
          assert.equal(readFileSync(grantPath, 'utf8'), grants);
          mkdirSync(join(dest, 'apps/api/node_modules/@saplings'), { recursive: true });
          symlinkSync(
            join(root, 'packages/adapters'),
            join(dest, 'apps/api/node_modules/@saplings/adapters'),
            'junction',
          );
          mkdirSync(join(dest, 'apps/mobile/node_modules/@saplings'), { recursive: true });
          for (const pkg of ['sdk', 'uikit']) {
            symlinkSync(
              join(root, 'packages', pkg),
              join(dest, 'apps/mobile/node_modules/@saplings', pkg),
              'junction',
            );
            assert.ok(Object.hasOwn(mobilePackage.dependencies, '@saplings/' + pkg));
          }
        }
        const result = spawnSync(
          process.execPath,
          [
            '--test',
            'apps/api/server.test.mjs',
            'packages/domain/domain.test.mjs',
            ...(category.layout === 'mobile'
              ? [
                  'apps/mobile/secure-queue.test.mjs',
                  'apps/mobile/runtime.test.mjs',
                  'apps/mobile/features.test.mjs',
                  'apps/mobile/src/data/repository.test.mjs',
                  'apps/mobile/src/navigation/routes.test.mjs',
                  'scripts/native-icons.test.mjs',
                  'apps/api/mobile-local.test.mjs',
                ]
              : []),
          ],
          {
            cwd: dest,
            encoding: 'utf8',
            timeout: 20000,
          },
        );
        assert.equal(result.status, 0, category.id + ': ' + result.stdout + result.stderr);
      } finally {
        rmSync(parent, { recursive: true, force: true });
      }
      const evidence = JSON.parse(
        plan.files.find(({ path }) => path === 'docs/saas-category-plan.json').content,
      );
      assert.equal(evidence.category.id, category.id);
      assert.equal(evidence.productionReady, false);
      assert.ok(plan.notes.some((note) => note.includes(category.remaining)));
    }
    assert.throws(() => create.run({ name: 'demo', category: '../unsafe' }));
  },
);

test('web categories default to the mature starter runtime without duplicating its source', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const tools = scaffoldingTools(createCatalog(consoleScaffoldSnapshot(root)));
  const list = tools.find((tool) => tool.name === 'list_category_templates');
  const create = tools.find((tool) => tool.name === 'create_category_application');
  const categories = await list.run({});
  for (const category of categories.filter(({ layout }) => layout !== 'mobile')) {
    const plan = await create.run({ name: 'mature-demo', category: category.id });
    const files = new Map(plan.files.map(({ path, content }) => [path, content]));
    assert.ok(files.has('apps/api/src/deployment/runtime.ts'));
    assert.ok(files.has('apps/api/src/features/category.ts'));
    assert.ok(files.has('apps/api/test/category-runtime.test.mjs'));
    assert.ok(files.has('apps/web/src/features/category/CategoryPage.tsx'));
    assert.match(files.get('apps/web/src/features/category/dashboard-profile.ts'), /primary/);
    assert.ok(files.has('packages/domain/dashboard.mjs'));
    assert.ok(files.has('apps/api/src/services/miner-routes.ts'));
    assert.ok(files.has('apps/api/src/services/miner-notice-handler.ts'));
    assert.ok(files.has('deploy/compose.yaml'));
    assert.ok(files.has('deploy/helm/saplings-app/Chart.yaml'));
    assert.ok(files.has('scripts/deploy-helm.sh'));
    assert.match(
      files.get('deploy/helm/saplings-app/templates/availability.yaml'),
      /kind: PodDisruptionBudget/,
    );
    assert.ok(files.has('infra/opentofu/aws/flow-logs.tf'));
    assert.ok(files.has('infra/opentofu/aws/versions.tf'));
    assert.match(files.get('.github/workflows/ci.yml'), /helm-validation:/);
    assert.match(files.get('.github/workflows/devsecops.yml'), /runtime-security:/);
    assert.match(files.get('.github/workflows/devsecops.yml'), /pnpm run stack:prepare/);
    assert.match(
      files.get('.github/workflows/devsecops.yml'),
      /bash scripts\/deploy-helm.sh apply/,
    );
    assert.ok(files.has('scripts/security-evidence.mjs'));
    assert.doesNotMatch(files.get('.github/workflows/devsecops.yml'), /templates\/starter\//);
    assert.match(files.get('scripts/check-starter-helm.sh'), /chart=deploy\/helm\/saplings-app/);
    assert.ok(files.has('apps/api/test/sandbox-machine.test.mjs'));
    assert.ok(files.has('apps/web/src/features/onboarding/category-guide.ts'));
    assert.ok(files.has('packages/domain/index.mjs'));
    if (category.id === 'api-as-a-service')
      assert.match(files.get('apps/api/src/features/category-definition.ts'), /return true/);
    else
      assert.match(
        files.get('apps/api/src/features/category-definition.ts'),
        /@mature-demo\/domain/,
      );
    assert.match(files.get('apps/web/src/app/routes.ts'), /CategoryPage/);
    assert.equal(JSON.parse(files.get('docs/saas-category-plan.json')).foundation, 'starter');
    assert.ok(plan.files.length <= 256);
    assert.ok(Buffer.byteLength(JSON.stringify(plan)) < 1024 * 1024);
    const parent = mkdtempSync(join(root, '.mature-category-'));
    try {
      await applyGenerationPlan(plan, join(parent, 'app'));
      const result = spawnSync(process.execPath, ['--test', 'packages/domain/domain.test.mjs'], {
        cwd: join(parent, 'app'),
        encoding: 'utf8',
        timeout: 20000,
      });
      assert.equal(result.status, 0, category.id + ': ' + result.stdout + result.stderr);
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  }
});

test('starter foundation rejects snapshots beyond the manifest asset budget', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const snapshot = consoleScaffoldSnapshot(root);
  const sources = snapshot.templates['saas-starter-foundation'];
  assert.ok(sources.length <= 165);
  snapshot.templates['saas-starter-foundation'] = [
    ...sources,
    ...Array.from({ length: 166 - sources.length }, (_, index) => ({
      path: 'templates/starter/extra-' + index + '.txt',
      content: '',
    })),
  ];
  const tools = scaffoldingTools(createCatalog(snapshot));
  const list = tools.find((tool) => tool.name === 'list_category_templates');
  const create = tools.find((tool) => tool.name === 'create_category_application');
  const categories = await list.run({});
  const category = categories.find(({ layout }) => layout !== 'mobile');
  assert.ok(category);
  assert.throws(
    () => create.run({ name: 'oversized-demo', category: category.id, foundation: 'starter' }),
    /invalid source count 166/,
  );
});

/** Use installed checkout dependencies, not an unverified external npm installation. */
function linkDependencies(source, target, domain) {
  mkdirSync(target, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const from = join(source, entry.name);
    if (entry.name.startsWith('@')) {
      mkdirSync(join(target, entry.name), { recursive: true });
      for (const child of readdirSync(from)) {
        symlinkSync(join(from, child), join(target, entry.name, child), 'junction');
      }
    } else {
      symlinkSync(from, join(target, entry.name), 'junction');
    }
  }
  if (domain) {
    mkdirSync(join(target, '@compiled-demo'), { recursive: true });
    symlinkSync(domain, join(target, '@compiled-demo/domain'), 'junction');
  }
}

test(
  'generated mature internal tools app typechecks and builds with workspace dependencies',
  { timeout: 120000 },
  async () => {
    const root = fileURLToPath(new URL('../', import.meta.url));
    const tools = scaffoldingTools(createCatalog(consoleScaffoldSnapshot(root)));
    const create = tools.find((tool) => tool.name === 'create_category_application');
    const plan = await create.run({ name: 'compiled-demo', category: 'internal-enterprise-tools' });
    assert.ok(
      plan.files.some((file) => file.path === 'apps/api/src/services/console-domain-policies.ts'),
    );
    const parent = mkdtempSync(join(root, '.mature-build-'));
    const dest = join(parent, 'app');
    try {
      await applyGenerationPlan(plan, dest);
      linkDependencies(
        join(root, 'platforms/podium/templates/starter/backend/node_modules'),
        join(dest, 'apps/api/node_modules'),
        join(dest, 'packages/domain'),
      );
      linkDependencies(
        join(root, 'platforms/podium/templates/starter/frontend/node_modules'),
        join(dest, 'apps/web/node_modules'),
      );
      const tsc = join(root, 'node_modules/typescript/bin/tsc');
      for (const app of ['api', 'web']) {
        const result = spawnSync(process.execPath, [tsc, '-p', 'apps/' + app + '/tsconfig.json'], {
          cwd: dest,
          encoding: 'utf8',
          timeout: 45000,
        });
        assert.equal(result.status, 0, app + ': ' + result.stdout + result.stderr);
      }
      const runtime = spawnSync(
        process.execPath,
        [
          '--test',
          'apps/api/test/category-runtime.test.mjs',
          'apps/api/test/sandbox-machine.test.mjs',
        ],
        {
          cwd: dest,
          encoding: 'utf8',
          timeout: 20000,
        },
      );
      assert.equal(runtime.status, 0, runtime.stdout + runtime.stderr);
      const vite = join(
        root,
        'platforms/podium/templates/starter/frontend/node_modules/vite/bin/vite.js',
      );
      const build = spawnSync(process.execPath, [vite, 'build'], {
        cwd: join(dest, 'apps/web'),
        encoding: 'utf8',
        timeout: 45000,
      });
      assert.equal(build.status, 0, build.stdout + build.stderr);
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  },
);
