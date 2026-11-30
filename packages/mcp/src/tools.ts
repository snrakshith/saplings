import type { Catalog } from './catalog.js';
import { createGenerators } from './generators.js';
import { enumeration, identifier, limit, object, schema, string, text } from './validation.js';
import type { ToolDefinition } from './types.js';

export function createTools(catalog: Catalog): ToolDefinition[] {
  const generators = createGenerators(catalog);
  const packageSchema = schema({ package: text(128) }, ['package']);
  const nameSchema = schema({ name: text(64) }, ['name']);
  return [
    {
      name: 'list_packages',
      description: 'List bundled Saplings package versions and exported entry points.',
      inputSchema: schema(),
      run: () => catalog.list(),
    },
    {
      name: 'search_capabilities',
      description: 'Search actual SaaS catalog features with delivery status and limitations.',
      inputSchema: schema(
        { query: text(), limit: { type: 'integer', minimum: 1, maximum: 100 } },
        ['query'],
      ),
      run: (args) => catalog.search(string(args, 'query'), limit(args)),
    },
    {
      name: 'get_feature',
      description: 'Read a canonical SaaS capability by ID.',
      inputSchema: schema({ id: text(32) }, ['id']),
      run: (args) => catalog.feature(string(args, 'id', 32)),
    },
    {
      name: 'get_package_api',
      description: 'Read package metadata, exported entry points and bundled README; not full type declarations.',
      inputSchema: packageSchema,
      run: (args) => catalog.get(string(args, 'package', 128)),
    },
    {
      name: 'get_usage_examples',
      description: 'Read documented examples from a package guide.',
      inputSchema: packageSchema,
      run: (args) => ({
        examples: [...catalog.get(string(args, 'package', 128)).readme.matchAll(/\x60\x60\x60[^\n]*\n([\s\S]*?)\x60\x60\x60/g)]
          .slice(0, 12)
          .map((match) => match[1]),
        verified: false,
      }),
    },
    {
      name: 'create_application',
      description: 'Return a preview of a minimal React dashboard or Node HTTP application. No writes.',
      inputSchema: schema({ name: text(64), profile: enumeration('react', 'node') }, ['name', 'profile']),
      run: (args) => generators.application(identifier(args), string(args, 'profile')),
    },
    {
      name: 'generate_api',
      description: 'Preview a typed Saplings client endpoint contract.',
      inputSchema: nameSchema,
      run: (args) => generators.api(identifier(args)),
    },
    {
      name: 'generate_data_grid',
      description: 'Preview a reusable React data grid using the published API.',
      inputSchema: nameSchema,
      run: (args) => generators.component(identifier(args), 'grid'),
    },
    {
      name: 'generate_dashboard',
      description: 'Preview a React chart component using the published API.',
      inputSchema: nameSchema,
      run: (args) => generators.component(identifier(args), 'chart'),
    },
    {
      name: 'generate_unit_tests',
      description: 'Preview a Vitest HTTP fixture test.',
      inputSchema: nameSchema,
      run: (args) => generators.tests(identifier(args), 'unit'),
    },
    {
      name: 'generate_e2e_tests',
      description: 'Preview a Playwright health endpoint test.',
      inputSchema: nameSchema,
      run: (args) => generators.tests(identifier(args), 'e2e'),
    },
    {
      name: 'generate_pipeline',
      description: 'Preview a pinned npm CI workflow; does not run it.',
      inputSchema: schema(),
      run: () => generators.pipeline(),
    },
    {
      name: 'check_compatibility',
      description: 'Compare supplied package versions against the bundled snapshot, not a live registry.',
      inputSchema: schema({ manifest: text(24000) }, ['manifest']),
      run: (args) => {
        const manifest = object(JSON.parse(string(args, 'manifest', 24000)));
        const deps = { ...object(manifest.dependencies ?? {}), ...object(manifest.devDependencies ?? {}) };
        return catalog.list().filter((entry) => Object.hasOwn(deps, entry.name)).map((entry) => ({
          name: entry.name,
          requested: deps[entry.name],
          snapshot: entry.version,
          exactMatch: deps[entry.name] === entry.version,
          note: 'Exact string comparison only; resolve semver and peers with package manager.',
        }));
      },
    },
    {
      name: 'assess_production_readiness',
      description: 'Return catalog reference coverage and required release evidence; no invented readiness score.',
      inputSchema: schema(),
      run: () => ({
        catalog: catalog.summary(),
        scanners: catalog.scanners(),
        gates: ['Tenant isolation', 'Provider integration', 'Security review', 'Load testing', 'Backup and recovery'],
        verified: false,
      }),
    },
    {
      name: 'get_quality_commands',
      description: 'Return existing Saplings CLI quality and scan commands for the developer to run locally.',
      inputSchema: schema(),
      run: () => ({
        commands: ['sapling quality --help', 'sapling scan --path . --format sarif', 'sapling doctor'],
        executed: false,
      }),
    },
  ];
}
