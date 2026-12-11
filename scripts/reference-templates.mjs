import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readInfrastructureAssets } from '../packages/infra/scripts/assets.mjs';

/** Canonical checked-in reference assets shared by the MCP and console builds. */
export function referenceTemplates(root) {
  const categoryManifest = JSON.parse(readFileSync(join(root, 'platforms/podium/templates/manifest.json'), 'utf8'));
  const safePath = (path) => {
    if (
      typeof path !== 'string' ||
      path.split('/').some((part) => !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(part))
    )
      throw Error('Invalid category asset path');
    return path;
  };
  const sharedPaths = [...new Set(Object.values(categoryManifest.shared).flat())].map(
    (file) => 'templates/_shared/' + safePath(file),
  );
  const categoryGroups = Object.fromEntries(
    categoryManifest.categories.map(({ id, files }) => {
      if (!/^[a-z][a-z0-9-]*$/.test(id)) throw Error('Invalid category ID');
      return ['category-' + id, files.map((file) => 'templates/' + id + '/' + safePath(file))];
    }),
  );
  const starter = JSON.parse(readFileSync(join(root, 'platforms/podium/templates/starter-assets.json'), 'utf8'));
  if (starter.schemaVersion !== 1 || !Array.isArray(starter.files) || starter.files.length > 160)
    throw Error('Invalid starter asset manifest');
  const starterFiles = starter.files.map((path) => {
    if (!['.env.example', '.node-version'].includes(path)) safePath(path);
    return 'templates/starter/' + path;
  });
  const infrastructure = readInfrastructureAssets(root);
  const groups = {
    'saas-starter-foundation': [
      'tsconfig.base.json',
      'scripts/check-starter-helm.sh',
      '.github/workflows/devsecops.yml',
      'tests/starter-category-runtime.test.mjs',
      'tests/starter-sandbox-machine.test.mjs',
      ...starterFiles,
    ],
    'saas-category-templates': ['templates/manifest.json'],
    'saas-category-shared': sharedPaths,
    ...categoryGroups,
    kingsman: ['starter/examples/platform/RealmConfig-full.json'],
    harbor: ['starter/examples/platform/GatewayConfig.json'],
    quality: [
      'starter/examples/configs/fullstack-quality-profile.ts',
      'starter/examples/configs/openapi.yaml',
    ],
    observability: [
      'starter/examples/observability/README.md',
      'starter/examples/observability/compose.yaml',
      'starter/examples/observability/grafana/dashboard.json',
      'starter/examples/observability/grafana/provider.yaml',
      'starter/examples/observability/prometheus/alerts.yaml',
      'starter/examples/observability/prometheus/prometheus.yaml',
      'starter/examples/observability/slos.md',
    ],
  };
  const templates = Object.fromEntries(
    Object.entries(groups).map(([name, paths]) => [
      name,
      paths.map((path) => {
        let content = readFileSync(
          join(
            root,
            path === 'templates/_shared/scripts/security-evidence.mjs'
              ? 'packages/infra/security/check-report.mjs'
              : path.startsWith('templates/starter/deploy/helm/')
                ? path.replace('templates/starter/deploy/helm/', 'packages/infra/helm/')
                : path.startsWith('starter/')
                  ? 'platforms/podium/templates/' + path
                  : path.startsWith('templates/')
                    ? 'platforms/podium/' + path
                    : path,
          ),
          'utf8',
        );
        // Preserve the logical path of exported legacy reference bundles.
        // Preserve reference bundle path conventions while the repository source moves.
        content = content.replaceAll('platforms/podium/templates/', 'templates/');
        if (path === 'templates/starter/backend/tsconfig.json' || path === 'templates/starter/frontend/tsconfig.json')
          content = content.replace('../../../../../tsconfig.base.json', '../../../tsconfig.base.json');
        if (path === 'templates/starter/scripts/deploy-helm.sh')
          content = content.replace('../../../../../packages/infra/', '../../../packages/infra/');
        if (path === 'templates/starter/scripts/compose.mjs')
          content = content.replace("new URL('../../../../../',", "new URL('../../../',");
        if (path.startsWith('starter/examples/'))
          content = content.replaceAll('templates/starter/examples/', 'starter/examples/');
        if (Buffer.byteLength(content) > 65536) throw Error('MCP template too large: ' + path);
        return { path, content };
      }),
    ]),
  );
  return {
    ...templates,
    ...infrastructure,
    quality: [...templates.quality, ...infrastructure.quality],
  };
}
