import type { Catalog } from '../catalog.js';
import type { GenerationPlan } from '../types.js';
import { createGenerators } from './index.js';
import {
  projectApi,
  projectFixture,
  projectFrontend,
  projectVite,
} from './project-management-files.js';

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
  apiPackage.dependencies = dependencies;
  apiPackage.scripts.test = 'node --test';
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
    { path: 'backend/project-api.mjs', content: projectApi },
    { path: 'backend/server.mjs', content: projectFixture },
    { path: 'frontend/src/main.tsx', content: projectFrontend },
    { path: 'frontend/vite.config.ts', content: projectVite },
    {
      path: 'backend/projects.mjs',
      content: `// Pass a server-verified actor and configured Saplings SDK; never trust tenant headers.
export function projectService(sdk) {
  return {
    async list(actor) {
      await sdk.authorize(actor, 'projects:read');
      return sdk.projects.list(actor, { limit: 100 });
    },
    async create(actor, input) {
      await sdk.authorize(actor, 'projects:write');
      const name = typeof input?.name === 'string' ? input.name.trim() : '';
      if (!name || name.length > 120) throw new Error('Invalid project name');
      return sdk.projects.create(actor, { name });
    },
    async read(actor, id) {
      await sdk.authorize(actor, 'projects:read');
      return sdk.projects.get(actor, id);
    },
  };
}
`,
    },
    {
      path: 'backend/projects.test.mjs',
      content: `import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSapling, defineSaplingConfig } from '@saplings/sdk';
import { projectService } from './projects.mjs';
test('tenant separation and role enforcement in the SDK fixture', async () => {
  const sdk = createSapling(defineSaplingConfig({ app: { id: 'projects', environment: 'development' } }));
  const service = projectService(sdk);
  const a = { tenantId: 'a', actorId: 'owner', permissions: ['projects:read', 'projects:write'] };
  const b = { tenantId: 'b', actorId: 'viewer', permissions: ['projects:read'] };
  const project = await service.create(a, { name: 'Tenant A' });
  assert.equal((await service.list(a)).length, 1);
  assert.equal((await service.list(b)).length, 0);
  await assert.rejects(service.create(b, { name: 'Denied' }));
  assert.equal((await service.list(b)).length, 0);
  assert.ok(project.id);
});
`,
    },
    {
      path: 'docs/capability-evidence.json',
      content: JSON.stringify({ packages: catalog.list(), features, verified: false }, null, 2),
    },
    {
      path: 'README.md',
      content: `# ${name}

Saplings project-management development reference. The React UI connects to a loopback Node API.
Token-authenticated fixtures, SDK tenant/RBAC checks, project creation/listing, audit history,
a local subscription trial and in-app notification delivery are wired. The demo uses volatile
storage, cannot run in production, and does not collect payments.

## Workflow

1. Review docs/capability-evidence.json and exact-version declarations.
2. Replace the local fixture authenticator with Kingsman verified authentication and a durable SDK store.
3. Extend the existing project routes with domain-specific resource policies and idempotent writes.
4. Integrate billing plans, entitlements, provider subscription lifecycle and verified idempotent webhooks.
5. Connect the frontend form, grid and dashboard to authenticated endpoints. Keep tokens out of logs.
6. List tenant-filtered audit events and deliver notifications through durable workers.
7. Run Vitest/Playwright, source and dependency scanning, and negative tenant tests.
8. Adapt the bundled AWS, Helm and Kubernetes references; validate plans and obtain approval before apply.

Use the MCP tools configure_auth, configure_gateway, configure_billing, generate_quality_config,
generate_pipeline, generate_aws_infra, generate_helm_chart and generate_kubernetes to obtain
the canonical reference files. These are previews, not configured production resources.

## Local smoke

Run npm install and npm test in backend, then set PROJECT_DEMO_OWNER_TOKEN and
PROJECT_DEMO_VIEWER_TOKEN to distinct securely generated random values of at least 32 characters.
Run npm start in backend and npm install / npm run dev in frontend. Sign in with one of the
configured tokens; the owner and viewer belong to separate tenants. Do not expose the demo externally.
Verify npm versions exist before installing. No generated command executes automatically.
`,
    },
  ];
  return {
    files,
    commands: [
      'cd backend && npm install && npm test',
      'cd frontend && npm install && npm run build',
    ],
    notes: [
      'Working local reference, not a complete SaaS. Live identity, payments, durable storage and deployment remain open.',
      'In-memory SDK tests do not establish production tenant isolation or payment compliance.',
    ],
  };
}
