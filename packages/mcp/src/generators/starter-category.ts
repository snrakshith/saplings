import type { Catalog } from '../catalog.js';
import type { GeneratedFile, GenerationPlan } from '../types.js';
import { categoryDashboard } from './category-dashboard.js';
import { addInfrastructureDependency, infrastructureConsumer } from './infrastructure-consumer.js';

const prefix = 'templates/starter/';
const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n';
const categorySteps: Record<string, string[]> = {
  'b2b-saas': [
    'Set up the workspace profile',
    'Prepare and accept a seat quote',
    'Exercise a simulated subscription and review invoice outcomes',
  ],
  'b2c-saas': [
    'Create a checkout quote',
    'Save or withdraw the quote',
    'Exercise the mock checkout before configuring a merchant',
  ],
  'ai-saas': [
    'Choose a sample text and output budget',
    'Generate a mock response',
    'Review token usage before enabling a real provider',
  ],
  'project-management': [
    'Create a planned project',
    'Move it to in progress',
    'Complete or cancel the project',
  ],
  'api-as-a-service': [
    'Sign in as author',
    'Create a 30-day scoped machine credential',
    'Meter a request, replay the key, and revoke the credential',
  ],
  'enterprise-saas': [
    'Create a governance request',
    'Review the retention policy and authorization boundaries',
    'Sign in as a distinct reviewer to approve or reject; execution is separate',
  ],
  'white-label-saas': [
    'Prepare a brand and domain draft',
    'Review the draft configuration',
    'Archive a superseded draft; DNS and TLS verification are separate',
  ],
  'data-analytics-saas': [
    'Enter a sample dataset',
    'Review the computed aggregates',
    'Configure reporting and retention before using customer data',
  ],
  'internal-enterprise-tools': [
    'Submit an internal request',
    'Review its approval threshold',
    'Sign in as a distinct reviewer to approve or reject the request',
  ],
};

function replace(source: string, target: string, replacement: string) {
  if (!source.includes(target)) throw Error('Starter source contract changed: ' + target);
  return source.replace(target, replacement);
}

function manifest(catalog: Catalog, content: string, name: string, api: boolean) {
  const value = JSON.parse(content) as {
    name: string;
    dependencies: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  value.name = '@' + name + (api ? '/api' : '/web');
  for (const group of [value.dependencies, value.devDependencies ?? {}])
    for (const [key, version] of Object.entries(group))
      if (version === 'workspace:*') group[key] = catalog.get(key).version;
  if (api) value.dependencies['@' + name + '/domain'] = 'workspace:*';
  return json(value);
}

export function starterCategoryApplication(
  catalog: Catalog,
  name: string,
  category: { id: string; remaining: string },
  domainFiles: GeneratedFile[],
): GenerationPlan {
  const sdkVersion = catalog.get('@saplings/sdk').version;
  const sources = catalog.template('saas-starter-foundation');
  // The reference manifest allows 160 starter files plus five shared foundation assets.
  const maxFoundationFiles = 160 + 5;
  if (!sources.length || sources.length > maxFoundationFiles)
    throw Error('Starter foundation unavailable: invalid source count ' + sources.length);
  const files = new Map<string, string>();
  for (const source of sources) {
    if (
      source.path === 'tests/starter-category-runtime.test.mjs' ||
      source.path === 'tests/starter-sandbox-machine.test.mjs'
    ) {
      files.set(
        source.path.includes('sandbox-machine')
          ? 'apps/api/test/sandbox-machine.test.mjs'
          : 'apps/api/test/category-runtime.test.mjs',
        source.content
          .replace("from 'vitest'", "from 'node:test'")
          .replaceAll('../templates/starter/backend/src/', '../dist/')
          .replaceAll('/category.ts', '/category.js')
          .replaceAll('/routes.ts', '/routes.js')
          .replaceAll('/runtime.ts', '/runtime.js')
          .replaceAll('/sandbox.ts', '/sandbox.js')
          .replaceAll('/machine-routes.ts', '/machine-routes.js')
          .replaceAll('/auth.ts', '/auth.js'),
      );
      continue;
    }
    if (source.path === 'scripts/check-starter-helm.sh') {
      files.set(source.path, replace(source.content, 'packages/infra/helm/', 'deploy/helm/'));
      continue;
    }
    if (source.path === '.github/workflows/devsecops.yml') {
      files.set(
        source.path,
        source.content
          .replaceAll('packages/infra/helm/', 'deploy/helm/')
          .replaceAll('packages/infra/opentofu/', 'infra/opentofu/')
          .replaceAll('templates/starter/deploy/', 'deploy/')
          .replaceAll('templates/starter/scripts/', 'scripts/')
          .replaceAll('templates/starter/.starter/', '.starter/')
          .replaceAll('packages/infra/security/check-report.mjs', 'scripts/security-evidence.mjs')
          .replace('pnpm run starter:prepare', 'pnpm run stack:prepare'),
      );
      continue;
    }
    if (source.path === 'tsconfig.base.json') {
      files.set(source.path, source.content);
      continue;
    }
    if (!source.path.startsWith(prefix)) throw Error('Invalid starter asset');
    let path = source.path.slice(prefix.length);
    if (path.startsWith('backend/')) path = 'apps/api/' + path.slice(8);
    else if (path.startsWith('frontend/')) path = 'apps/web/' + path.slice(9);
    if (files.has(path)) throw Error('Duplicate starter asset');
    let content = source.content;
    if (path === 'apps/api/package.json' || path === 'apps/web/package.json')
      content = manifest(catalog, content, name, path.includes('/api/'));
    if (path.endsWith('/tsconfig.json'))
      content = replace(content, '../../../tsconfig.base.json', '../../tsconfig.base.json');
    if (path === 'apps/api/src/config/project.ts')
      content = replace(
        content,
        "id: 'saplings-starter', name: 'Saplings Starter'",
        'id: ' + JSON.stringify(name) + ', name: ' + JSON.stringify(name),
      );
    if (path === 'apps/web/src/features/category/dashboard-profile.ts')
      content = replace(
        content,
        'DashboardProfile | undefined = undefined;',
        'DashboardProfile | undefined = ' + JSON.stringify(categoryDashboard(category.id)) + ';',
      );
    if (path.startsWith('apps/web/'))
      content = content.replaceAll(
        '_shared/packages/domain/dashboard.mjs',
        'packages/domain/dashboard.mjs',
      );
    if (path === 'apps/web/src/app/routes.ts')
      content = replace(
        content,
        'export const routes = [',
        `export const routes = [
  { path: '/category', label: 'Application', Page: lazy(() => import('../features/category/CategoryPage.js').then(({ CategoryPage }) => ({ default: CategoryPage }))) },`,
      );
    if (path === 'apps/api/src/features/category-definition.ts')
      content = replace(
        content,
        '  return undefined;',
        '  return { title, fields, prepare, transitions };',
      );
    if (path === 'apps/api/src/features/category-definition.ts') {
      if (category.id === 'api-as-a-service') {
        content = replace(
          content,
          '  return { title, fields, prepare, transitions };',
          '  return undefined;',
        );
        content = replace(content, '  return false;', '  return true;');
      } else if (['enterprise-saas', 'internal-enterprise-tools'].includes(category.id)) {
        content = replace(
          content,
          '  return { title, fields, prepare, transitions };',
          '  return { title, fields, prepare, transitions, reviewTransitions };',
        );
        content =
          "import { title, fields, prepare, transitions, reviewTransitions } from '@" +
          name +
          "/domain';\n" +
          content;
      } else
        content =
          "import { title, fields, prepare, transitions } from '@" + name + "/domain';\n" + content;
    }
    if (
      category.id === 'api-as-a-service' &&
      path === 'apps/web/src/features/category/CategoryPage.tsx'
    )
      content = replace(content, '      <Application />', '      <h1>API administration</h1>');
    if (path === 'apps/web/src/features/onboarding/category-guide.ts')
      content =
        'export const categoryGuide: { title: string; steps: string[] } | undefined = ' +
        json({
          title: category.id.replaceAll('-', ' '),
          steps: categorySteps[category.id] ?? [
            'Review application configuration',
            'Create a reference record',
            'Verify authorization and deployment',
          ],
        }).trim() +
        ';\n';
    if (path.startsWith('apps/web/')) content = content.replaceAll('Saplings Starter', name);
    if (
      path.startsWith('deploy/') ||
      path.startsWith('scripts/') ||
      path.startsWith('examples/observability/')
    )
      content = content
        .replaceAll('templates/starter/deploy/', 'deploy/')
        .replaceAll('templates/starter/examples/', 'examples/')
        .replaceAll('templates/starter/.starter', '.starter');
    if (path === 'scripts/compose.mjs')
      content = replace(
        content,
        "new URL('../../../', import.meta.url)",
        "new URL('../', import.meta.url)",
      );
    files.set(path, content);
  }
  // Generated consumer Dockerfiles build the generated workspace rather than the Saplings repository.
  files.set(
    'deploy/Dockerfile.api',
    `FROM node:26.13.1-bookworm-slim AS build
WORKDIR /app
RUN npm install --global pnpm@10.11.0
COPY . .
RUN pnpm install --frozen-lockfile && pnpm --filter @${name}/api build
RUN pnpm --filter @${name}/api deploy --legacy --prod /out

FROM node:26.13.1-bookworm-slim
# Runtime needs Node, not the package manager or its bundled dependency tree.
RUN apt-get update && apt-get upgrade -y --no-install-recommends \\
    && rm -rf /var/lib/apt/lists/* /usr/local/lib/node_modules/npm \\
    && rm -f /usr/local/bin/npm /usr/local/bin/npx
WORKDIR /app
COPY --from=build --chown=node:node /out/ ./
ENV NODE_ENV=production PORT=3000 SAPLINGS_STARTER_PROFILE=durable
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
`,
  );
  files.set(
    'deploy/Dockerfile.web',
    `FROM node:26.13.1-bookworm-slim AS build
WORKDIR /app
RUN npm install --global pnpm@10.11.0
COPY . .
RUN pnpm install --frozen-lockfile && pnpm --filter @${name}/web build
FROM nginx:stable-alpine
RUN apk upgrade --no-cache
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 8443
`,
  );
  files.set(
    '.gitignore',
    'node_modules/\ndist/\n.env\n.env.*\n!.env.example\n.starter/\ncoverage/\n',
  );
  files.set(
    '.dockerignore',
    '**/node_modules\n**/dist\n.git\n.env\n.env.*\n**/.starter\ncoverage/\n',
  );
  files.set('pnpm-workspace.yaml', "packages:\n  - 'apps/*'\n  - 'packages/*'\n");
  files.set(
    'package.json',
    json({
      name,
      private: true,
      version: '0.1.0',
      type: 'module',
      packageManager: 'pnpm@10.11.0',
      engines: { node: '^26.13.1' },
      scripts: {
        dev: 'pnpm --parallel --filter "./apps/*" run dev',
        build: 'pnpm --filter "./apps/api" build && pnpm --filter "./apps/web" build',
        test: 'pnpm --filter "./packages/domain" test && pnpm --filter "./apps/api" build && node --test apps/api/test/*.test.mjs',
        'stack:prepare': 'node scripts/prepare-starter.mjs',
        'stack:up': 'node scripts/compose.mjs up',
        'stack:down': 'node scripts/compose.mjs down',
      },
      devDependencies: { typescript: '^5.9.3', '@types/node': '^26.0.0' },
    }),
  );
  for (const file of domainFiles) {
    if (file.path === '.github/workflows/ci.yml') {
      files.set(
        file.path,
        file.content +
          `  helm-validation:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1
        with:
          persist-credentials: false
      - run: bash scripts/check-starter-helm.sh
`,
      );
      continue;
    }
    if (!file.path.startsWith('packages/domain/') && file.path !== 'scripts/security-evidence.mjs')
      continue;
    if (files.has(file.path)) throw Error('Duplicate domain asset');
    files.set(
      file.path,
      file.content
        .replaceAll('__SAPLINGS_APP_NAME__', name)
        .replaceAll('__SAPLINGS_SDK_VERSION__', sdkVersion),
    );
  }
  let awsIncluded = false;
  try {
    const aws = catalog.template('aws');
    if (aws.length && aws.every(({ path }) => path.startsWith('infra/opentofu/aws/'))) {
      for (const file of aws) files.set(file.path, file.content);
      files.set(
        'infra/opentofu/aws/.gitignore',
        '.terraform/\n*.tfstate*\n*.tfplan\n*.tfvars\n*.tfvars.json\n',
      );
      awsIncluded = true;
    }
  } catch {
    /* Scoped catalogs may omit infrastructure assets. */
  }
  try {
    const bootstrap = catalog.template('aws-state-bootstrap');
    if (
      bootstrap.length &&
      bootstrap.every(({ path }) => path.startsWith('infra/opentofu/state-bootstrap/'))
    ) {
      for (const file of bootstrap) files.set(file.path, file.content);
      files.set(
        'infra/opentofu/state-bootstrap/.gitignore',
        '.terraform/\n*.tfstate*\n*.tfplan\n*.tfvars\n*.tfvars.json\n',
      );
    }
  } catch {
    /* Scoped catalogs may omit state bootstrap assets. */
  }
  if (!files.has('apps/api/test/category-runtime.test.mjs'))
    throw Error('Missing category runtime test');
  const domainManifest = JSON.parse(files.get('packages/domain/package.json') ?? '{}');
  domainManifest.exports = { '.': { types: './index.d.mts', import: './index.mjs' } };
  files.set('packages/domain/package.json', json(domainManifest));
  files.set(
    'packages/domain/index.d.mts',
    `export const title: string;
export const fields: { key: string; label: string; type: 'text' | 'integer'; sample: string | number }[];
export function prepare(input: unknown): Record<string, unknown>;
export const transitions: Readonly<Record<string, readonly string[]>>;
export const reviewTransitions: Readonly<Record<string, readonly string[]>>;
`,
  );
  files.set(
    'README.md',
    '# ' +
      name +
      '\n\nCategory: ' +
      category.id +
      '\n\n' +
      'Generated from the canonical Saplings Starter. Use Node 26 and pnpm 10.11.0. Run pnpm install, pnpm test, pnpm build, pnpm dev. Open http://localhost:5173 and use the member token printed by the local API, then open Application. Do not expose demo tokens publicly. The app includes the starter identity, configuration, analytics, billing/provider reference screens, worker and durable runtime. Category records are private to the verified user and tenant.\n\n' +
      'For the durable local stack run pnpm stack:prepare and pnpm stack:up (optionally --providers and --observability), then open https://localhost:8443. Commit the lockfile before building images. Review .starter account credentials securely. Use published versions or locally packed Saplings packages; clean external installs and deployed providers must be qualified. This is a reference, not a production approval.\n\n' +
      'Enable local mock workflows with SAPLINGS_SANDBOX=true pnpm dev, or use staging Compose with SAPLINGS_DEPLOYMENT_ENVIRONMENT=staging SAPLINGS_SANDBOX=true pnpm stack:up. Mock records never represent real charges or model usage. Production rejects this mode. Review deploy/helm/saplings-app/README.md before cluster deployment. Commit the generated lockfile before CI.\n\n' +
      'Remaining category work: ' +
      category.remaining +
      '.\n',
  );
  files.set(
    'docs/saas-category-plan.json',
    json({
      category,
      foundation: 'starter',
      ...catalog.expansionPlan(category.id),
      productionReady: false,
    }),
  );
  const infrastructure = infrastructureConsumer(catalog, name);
  if (infrastructure.length) {
    files.set('package.json', addInfrastructureDependency(catalog, files.get('package.json')!));
    for (const file of infrastructure) files.set(file.path, file.content);
  }
  return {
    files: [...files].map(([path, content]) => ({ path, content })),
    commands: ['pnpm install', 'pnpm test', 'pnpm build', 'pnpm dev'],
    notes: [
      'Starter-backed category app with local and durable runtime source; configure and verify provider credentials and deployment.',
      'Category API uses authenticated browser sessions, owner-scoped records and SDK transactions. Generated product still requires business-specific integration.',
      'Commit the generated lockfile before CI; CI verifies tests, builds, dependencies and secrets.',
      awsIncluded
        ? 'Includes AWS OpenTofu baseline and app Helm reference; review and validate before any cloud apply.'
        : 'AWS assets unavailable in this catalog; app Helm reference included.',
      'Remaining integration: ' + category.remaining,
    ],
  };
}
