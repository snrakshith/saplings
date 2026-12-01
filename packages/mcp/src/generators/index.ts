import type { Catalog } from '../catalog.js';
import type { GenerationPlan } from '../types.js';

const plan = (
  files: GenerationPlan['files'],
  commands: string[] = [],
  notes: string[] = [],
): GenerationPlan => ({ files, commands, notes });

export function createGenerators(catalog: Catalog) {
  const version = (name: string) => catalog.get('@saplings/' + name).version;
  return {
    application(name: string, profile: string): GenerationPlan {
      const react = profile === 'react';
      const dependencies = react
        ? {
            react: '^19.0.0',
            'react-dom': '^19.0.0',
            '@saplings/data-grid': version('data-grid'),
            '@saplings/charts': version('charts'),
          }
        : { '@saplings/client': version('client') };
      const pkg = {
        name,
        private: true,
        type: 'module',
        scripts: react
          ? { dev: 'vite', build: 'vite build' }
          : { start: 'node server.mjs', test: 'node --test' },
        dependencies,
        ...(react && { devDependencies: { vite: '^7.0.0', typescript: '^5.9.0' } }),
      };
      const base = [{ path: 'package.json', content: JSON.stringify(pkg, null, 2) + '\n' }];
      if (react) {
        return plan(
          [
            ...base,
            {
              path: 'index.html',
              content:
                '<!doctype html><html lang="en"><meta charset="utf-8"><title>App</title><div id="root"></div><script type="module" src="/src/main.tsx"></script></html>\n',
            },
            {
              path: 'src/main.tsx',
              content: `import React from 'react';
import { createRoot } from 'react-dom/client';
import { DataGrid } from '@saplings/data-grid';
import { BarChart } from '@saplings/charts';
const rows = [{ id: '1', name: 'Example' }];
createRoot(document.getElementById('root')!).render(<main>
  <h1>${name}</h1>
  <DataGrid caption="Projects" rows={rows} rowKey={row => row.id}
    columns={[{ id: 'name', header: 'Name', render: row => row.name }]} />
  <BarChart title="Projects" data={[{ label: 'Active', value: rows.length }]} />
</main>);
`,
            },
          ],
          ['npm install', 'npm run dev', 'npm run build'],
          [
            'Local UI starter with synthetic data; connect authenticated tenant-scoped APIs before release.',
          ],
        );
      }
      return plan(
        [
          ...base,
          {
            path: 'server.mjs',
            content: `import { createServer } from 'node:http';
import { health } from './health.mjs';
createServer((req, res) => {
  if (req.method !== 'GET' || req.url !== '/health') {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(health()));
}).listen(3000, '127.0.0.1');
`,
          },
          { path: 'health.mjs', content: "export const health = () => ({ status: 'ok' });\n" },
          {
            path: 'health.test.mjs',
            content: `import { test } from 'node:test';
import assert from 'node:assert/strict';
import { health } from './health.mjs';
test('health', () => assert.deepEqual(health(), { status: 'ok' }));
`,
          },
        ],
        ['npm install', 'npm test', 'npm start'],
        ['Local health-only service; use the SDK starter for authenticated business APIs.'],
      );
    },
    component(name: string, kind: string): GenerationPlan {
      const component = name
        .split('-')
        .map((part) => part[0].toUpperCase() + part.slice(1))
        .join('');
      const content =
        kind === 'grid'
          ? `import React from 'react';
import { DataGrid } from '@saplings/data-grid';
type Row = { id: string; name: string };
export function ${component}({ rows }: { rows: readonly Row[] }) {
  return <DataGrid caption="Results" rows={rows} rowKey={row => row.id}
    columns={[{ id: 'name', header: 'Name', render: row => row.name }]} />;
}
`
          : `import React from 'react';
import { BarChart } from '@saplings/charts';
export function ${component}({ data }: { data: readonly { label: string; value: number }[] }) {
  return <BarChart title="Summary" data={[...data]} />;
}
`;
      const dependency = kind === 'grid' ? 'data-grid' : 'charts';
      return plan(
        [{ path: 'src/' + component + '.tsx', content }],
        ['npm install @saplings/' + dependency + '@' + version(dependency) + ' react'],
        ['The caller supplies authorized data and validates chart values.'],
      );
    },
    module(name: string): GenerationPlan {
      const content = `import type { ActorContext, SaplingSDK } from '@saplings/sdk';

export function createModule(sdk: SaplingSDK) {
  return {
    async read(actor: ActorContext, id: string) {
      await sdk.authorize(actor, '${name}:read');
      // The caller derives actor from verified server authentication.
      return { id };
    },
  };
}
`;
      return plan(
        [{ path: 'src/modules/' + name + '/index.ts', content }],
        ['npm install @saplings/sdk@' + version('sdk')],
        [
          'Authorization-first module skeleton; implement domain data access and resource policies.',
          'Never construct actor identity from unverified client headers.',
        ],
      );
    },
    api(name: string): GenerationPlan {
      return plan(
        [
          {
            path: 'src/api/' + name + '.ts',
            content: `import type { Endpoint } from '@saplings/client';
export const read: Endpoint<string, { id: string }> = {
  method: 'GET',
  path: id => '/api/${name}/' + encodeURIComponent(id),
  parse(value) {
    if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string')
      throw new Error('Invalid response');
    return { id: value.id };
  },
};
`,
          },
        ],
        ['npm install @saplings/client@' + version('client')],
        [
          'Typed client contract only. Implement server authorization, tenant filtering and validation.',
        ],
      );
    },
    tests(name: string, kind: string): GenerationPlan {
      const content =
        kind === 'e2e'
          ? `import { test, expect } from '@playwright/test';
test('health endpoint', async ({ request }) => {
  const response = await request.get('/health');
  expect(response.ok()).toBeTruthy();
  expect(await response.json()).toEqual({ status: 'ok' });
});
`
          : `import { test, expect } from 'vitest';
import { createMockFetch, jsonResponse } from '@saplings/testing';
test('request fixture', async () => {
  const mock = createMockFetch(() => jsonResponse({ status: 'ok' }));
  expect(await (await mock.fetch('https://example.test/health')).json()).toEqual({ status: 'ok' });
});
`;
      return plan(
        [{ path: 'tests/' + name + (kind === 'e2e' ? '.spec.ts' : '.test.ts'), content }],
        [
          kind === 'e2e'
            ? 'npm install -D @playwright/test'
            : 'npm install -D vitest @saplings/testing@' + version('testing'),
          kind === 'e2e' ? 'npx playwright test' : 'npx vitest run',
        ],
        [
          'Configure the Playwright baseURL and webServer for E2E. Add application-specific negative cases.',
        ],
      );
    },
    pipeline(): GenerationPlan {
      return plan(
        [
          {
            path: '.github/workflows/ci.yml',
            content: `name: CI
on: [push, pull_request]
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1
        with:
          persist-credentials: false
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1
        with:
          node-version: '22'
      - run: npm ci
      - run: npm audit --omit=dev --audit-level=high
      - run: npm test
`,
          },
        ],
        [],
        [
          'Requires committed npm lockfile and test script. Add SAST, DAST and deployment gates separately.',
        ],
      );
    },
  };
}
