import type { Catalog } from '../catalog.js';
import type { GenerationPlan } from '../types.js';
import { createGenerators } from './index.js';
import { scaffoldFiles } from './scaffolds.js';

export function projectManagementPlan(catalog: Catalog, name: string): GenerationPlan {
  const generators = createGenerators(catalog);
  const web = generators.application(name + '-web', 'react');
  const api = generators.application(name + '-api', 'node');
  const version = (pkg: string) => catalog.get('@saplings/' + pkg).version;
  const dependencies = Object.fromEntries(
    ['sdk', 'kingsman', 'harbor', 'adapters', 'observability', 'validations'].map((pkg) => [
      '@saplings/' + pkg,
      version(pkg),
    ]),
  );
  const webPackage = JSON.parse(web.files.find((file) => file.path === 'package.json')!.content);
  webPackage.dependencies['@saplings/forms'] = version('forms');
  webPackage.dependencies['@saplings/client'] = version('client');
  const apiPackage = JSON.parse(api.files.find((file) => file.path === 'package.json')!.content);
  apiPackage.dependencies = {
    ...dependencies,
    'drizzle-orm': '^0.45.2',
    pg: '^8.0.0',
    '@opentelemetry/api': '^1.10.0',
    '@opentelemetry/sdk-node': '0.301.2',
    '@opentelemetry/resources': '3.1.1',
    '@opentelemetry/sdk-logs': '3.1.1',
    '@opentelemetry/exporter-logs-otlp-proto': '0.301.2',
  };
  apiPackage.scripts.test = 'node --test';
  apiPackage.scripts['start:production'] = 'node production.mjs api';
  apiPackage.scripts.worker = 'node production.mjs worker';
  const featureQueries = [
    'authentication',
    'tenant',
    'role',
    'billing',
    'audit',
    'notification',
    'project',
  ];
  const features = featureQueries.map((query) => ({
    query,
    matches: catalog.search(query, 8),
  }));
  const files = [
    ...web.files
      .filter((file) => file.path !== 'package.json' && file.path !== 'src/main.tsx')
      .map((file) => ({
        ...file,
        path: 'frontend/' + file.path,
      })),
    { path: 'frontend/package.json', content: JSON.stringify(webPackage, null, 2) + '\n' },
    ...api.files
      .filter((file) => file.path !== 'package.json' && file.path !== 'server.mjs')
      .map((file) => ({
        ...file,
        path: 'backend/' + file.path,
      })),
    { path: 'backend/package.json', content: JSON.stringify(apiPackage, null, 2) + '\n' },
    ...scaffoldFiles(catalog, 'project-management', name),
    {
      path: 'docs/capability-evidence.json',
      content: JSON.stringify({ packages: catalog.list(), features, verified: false }, null, 2),
    },
  ];
  return {
    files,
    commands: [
      'cd backend && npm install && npm test',
      'cd frontend && npm install && npm run build',
    ],
    notes: [
      'Working local reference, not a complete SaaS. Host-wired Kingsman and PostgreSQL integration factory included; live identity, payments and deployment evidence remain open.',
      'In-memory SDK tests do not establish production tenant isolation or payment compliance.',
    ],
  };
}
