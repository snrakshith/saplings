import type { Catalog } from '../catalog.js';
import type { GeneratedFile, GenerationPlan } from '../types.js';
import { starterCategoryApplication } from './starter-category.js';
import { categoryDashboard } from './category-dashboard.js';
import { addInfrastructureDependency, infrastructureConsumer } from './infrastructure-consumer.js';

type Layout = 'web' | 'api' | 'mobile';
interface Category {
  id: string;
  layout: Layout;
  scope: string;
  remaining: string;
  files: string[];
}

interface Manifest {
  schemaVersion: number;
  shared: Record<'common' | Layout, string[]>;
  categories: Category[];
}

const safePath = (path: string) =>
  typeof path === 'string' &&
  path.split('/').every((part) => /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(part));

function manifest(catalog: Catalog): Manifest | undefined {
  let files: GeneratedFile[];
  try {
    files = catalog.template('saas-category-templates');
    catalog.get('@saplings/sdk');
  } catch {
    return undefined;
  }
  if (files.length !== 1 || files[0].path !== 'templates/manifest.json')
    throw Error('Invalid category manifest asset');
  const value = JSON.parse(files[0].content) as Manifest;
  if (
    value.schemaVersion !== 2 ||
    !Array.isArray(value.categories) ||
    value.categories.length > 50 ||
    new Set(value.categories.map(({ id }) => id)).size !== value.categories.length
  )
    throw Error('Invalid category manifest');
  for (const layout of ['common', 'web', 'api', 'mobile'] as const) {
    if (!Array.isArray(value.shared?.[layout]) || !value.shared[layout].every(safePath))
      throw Error('Invalid shared assets');
  }
  for (const category of value.categories) {
    if (
      !/^[a-z][a-z0-9-]{0,63}$/.test(category.id) ||
      !['web', 'api', 'mobile'].includes(category.layout) ||
      typeof category.scope !== 'string' ||
      typeof category.remaining !== 'string' ||
      !Array.isArray(category.files) ||
      !category.files.length ||
      !category.files.every(safePath)
    )
      throw Error('Invalid category definition');
    catalog.expansionPlan(category.id);
  }
  return value;
}

function assets(catalog: Catalog, group: string, prefix: string, paths: string[]) {
  const files = catalog.template(group);
  return paths.map((path) => {
    const file = files.find((item) => item.path === prefix + path);
    if (!file) throw Error('Missing template asset: ' + path);
    return {
      path:
        path === 'gitignore.txt'
          ? '.gitignore'
          : path === 'ci.workflow.txt'
            ? '.github/workflows/ci.yml'
            : path === 'native.workflow.txt'
              ? '.github/workflows/native.yml'
              : path,
      content: file.content,
    };
  });
}

function starterAvailable(catalog: Catalog) {
  try {
    const sources = catalog.template('saas-starter-foundation');
    for (const app of ['backend', 'frontend']) {
      const file = sources.find(
        ({ path }) => path === 'templates/starter/' + app + '/package.json',
      );
      if (!file) return false;
      const manifest = JSON.parse(file.content);
      for (const dependencies of [manifest.dependencies, manifest.devDependencies ?? {}])
        for (const [name, version] of Object.entries(dependencies))
          if (version === 'workspace:*') catalog.get(name);
    }
    return sources.some(({ path }) => path === 'tests/starter-category-runtime.test.mjs');
  } catch {
    return false;
  }
}

export function categoryTemplates(catalog: Catalog) {
  const value = manifest(catalog);
  if (!value) return [];
  const hasStarter = starterAvailable(catalog);
  return value.categories
    .filter((category) => {
      try {
        if (category.layout === 'mobile') {
          catalog.get('@saplings/offline');
          catalog.get('@saplings/murph-appui');
          catalog.get('@saplings/client');
          catalog.get('@saplings/state');
          catalog.get('@saplings/i18n');
          catalog.get('@saplings/remote-config');
          catalog.get('@saplings/observability');
          catalog.get('@saplings/adapters');
        }
        assets(catalog, 'saas-category-shared', 'templates/_shared/', [
          ...value.shared.common,
          ...value.shared[category.layout],
        ]);
        assets(
          catalog,
          'category-' + category.id,
          'templates/' + category.id + '/',
          category.files,
        );
        return true;
      } catch {
        return false;
      }
    })
    .map((category) => ({
      ...category,
      defaultFoundation:
        category.layout !== 'mobile' && hasStarter ? ('starter' as const) : ('local' as const),
      foundations:
        category.layout !== 'mobile' && hasStarter
          ? (['starter', 'local'] as const)
          : (['local'] as const),
    }));
}

export function categoryApplication(
  catalog: Catalog,
  name: string,
  id: string,
  foundation?: 'starter' | 'local',
): GenerationPlan {
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name) || name.length > 64)
    throw Error('Invalid application name');
  const category = categoryTemplates(catalog).find((item) => item.id === id);
  if (!category) throw Error('Category template unavailable');
  const value = manifest(catalog)!;
  const selected = foundation ?? category.defaultFoundation;
  if (selected !== 'starter' && selected !== 'local') throw Error('Invalid category foundation');
  if (selected === 'starter') {
    if (!category.foundations.some((item) => item === 'starter'))
      throw Error('Starter foundation is unavailable for this category or catalog');
    return starterCategoryApplication(catalog, name, category, [
      ...assets(catalog, 'saas-category-shared', 'templates/_shared/', value.shared.common),
      ...assets(catalog, 'category-' + id, 'templates/' + id + '/', category.files),
    ]);
  }
  const version = catalog.get('@saplings/sdk').version;
  if (!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(version)) throw Error('Invalid SDK version');
  const files = [
    ...assets(catalog, 'saas-category-shared', 'templates/_shared/', [
      ...value.shared.common,
      ...value.shared[category.layout],
    ]),
    ...assets(catalog, 'category-' + id, 'templates/' + id + '/', category.files),
  ].map((file) => ({
    path: file.path,
    content: file.content
      .replaceAll('__SAPLINGS_APP_NAME__', name)
      .replaceAll('__SAPLINGS_SDK_VERSION__', version)
      .replaceAll('__SAPLINGS_MOBILE_ID__', 'app_' + name.replaceAll('-', '_'))
      .replaceAll(
        '__SAPLINGS_OFFLINE_VERSION__',
        category.layout === 'mobile' ? catalog.get('@saplings/offline').version : '',
      )
      .replaceAll(
        '__SAPLINGS_MURPH_VERSION__',
        category.layout === 'mobile' ? catalog.get('@saplings/murph-appui').version : '',
      )
      .replaceAll(
        '__SAPLINGS_CLIENT_VERSION__',
        category.layout === 'mobile' ? catalog.get('@saplings/client').version : '',
      )
      .replaceAll(
        '__SAPLINGS_STATE_VERSION__',
        category.layout === 'mobile' ? catalog.get('@saplings/state').version : '',
      )
      .replaceAll(
        '__SAPLINGS_I18N_VERSION__',
        category.layout === 'mobile' ? catalog.get('@saplings/i18n').version : '',
      )
      .replaceAll(
        '__SAPLINGS_REMOTE_CONFIG_VERSION__',
        category.layout === 'mobile' ? catalog.get('@saplings/remote-config').version : '',
      )
      .replaceAll(
        '__SAPLINGS_OBSERVABILITY_VERSION__',
        category.layout === 'mobile' ? catalog.get('@saplings/observability').version : '',
      ),
  }));
  files.push({
    path: 'packages/domain/dashboard-profile.mjs',
    content:
      'export const dashboardProfile = ' + JSON.stringify(categoryDashboard(id), null, 2) + ';\n',
  });
  if (category.layout === 'mobile') {
    const root = files.find(({ path }) => path === 'package.json')!;
    const pkg = JSON.parse(root.content);
    pkg.scripts.test += ' && pnpm --filter "./apps/mobile" test';
    pkg.scripts.quickstart = 'node scripts/quickstart.mjs';
    pkg.scripts['native:init'] = 'node scripts/native-init.mjs';
    files.push({
      path: '.npmrc',
      content: 'node-linker=isolated\npublic-hoist-pattern[]=@react-native/*\n',
    });
    const ignore = files.find(({ path }) => path === '.gitignore')!;
    ignore.content +=
      '\n**/android/.gradle/\n**/android/**/build/\n**/android/local.properties\n' +
      '**/ios/Pods/\n**/ios/build/\n**/ios/.xcode.env.local\n**/vendor/bundle/\n' +
      '*.jks\n*.p12\n*.mobileprovision\n';
    pkg.scripts.test += ' && node --test scripts/native-icons.test.mjs';
    root.content = JSON.stringify(pkg, null, 2) + '\n';
    const api = files.find(({ path }) => path === 'apps/api/package.json')!;
    const apiPkg = JSON.parse(api.content);
    apiPkg.scripts.dev = 'node --env-file-if-exists=.env --watch mobile-local.mjs';
    apiPkg.scripts.start = 'node --env-file-if-exists=.env mobile-local.mjs';
    apiPkg.scripts.test += ' mobile-local.test.mjs';
    apiPkg.dependencies['@saplings/adapters'] = catalog.get('@saplings/adapters').version;
    ignore.content += '**/.data/\n';
    api.content = JSON.stringify(apiPkg, null, 2) + '\n';
  }
  files.push({
    path: 'docs/saas-category-plan.json',
    content: JSON.stringify(
      { category, foundation: 'local', ...catalog.expansionPlan(id), productionReady: false },
      null,
      2,
    ),
  });
  const infrastructure = infrastructureConsumer(catalog, name);
  if (infrastructure.length) {
    const root = files.find(({ path }) => path === 'package.json')!;
    root.content = addInfrastructureDependency(catalog, root.content);
    files.push(...infrastructure);
  }
  if (new Set(files.map(({ path }) => path.toLowerCase())).size !== files.length)
    throw Error('Category path collision');
  return {
    files,
    commands:
      category.layout === 'mobile'
        ? ['pnpm quickstart', 'pnpm test', 'pnpm build']
        : ['pnpm install', 'pnpm test', 'pnpm build', 'pnpm dev'],
    notes: [
      'Runnable local category reference; configure random demo grants before starting. No production qualification.',
      'Use released SDK versions or locally packed workspace packages; native builds require the native toolchain.',
      'Remaining integration: ' + category.remaining,
    ],
  };
}
