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
      inputSchema: schema({ query: text(), limit: { type: 'integer', minimum: 1, maximum: 100 } }, [
        'query',
      ]),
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
      description:
        'Read package metadata, exported entry points and bundled README; not full type declarations.',
      inputSchema: packageSchema,
      run: (args) => {
        const { declarationSnapshot: _files, ...entry } = catalog.get(string(args, 'package', 128));
        return entry;
      },
    },
    {
      name: 'get_package_contract',
      description: 'Read exact-version package metadata and available entry-point declarations.',
      inputSchema: schema({ package: text(128), version: text(64) }, ['package', 'version']),
      run: (args) => {
        const entry = catalog.get(string(args, 'package', 128));
        if (entry.version !== string(args, 'version', 64)) throw new Error('Version mismatch');
        const { declarationSnapshot, ...metadata } = entry;
        return {
          ...metadata,
          declarationFiles: declarationSnapshot?.files.map((file) => file.path) ?? [],
          incomplete: declarationSnapshot?.incomplete ?? true,
          declarationScope: 'Bundled package declarations; external dependencies are not included',
        };
      },
    },
    {
      name: 'get_package_declaration',
      description: 'Read one allowlisted declaration file from the exact-version build snapshot.',
      inputSchema: schema({ package: text(128), version: text(64), path: text(512) }, [
        'package',
        'version',
        'path',
      ]),
      run: (args) => {
        const entry = catalog.get(string(args, 'package', 128));
        if (entry.version !== string(args, 'version', 64)) throw new Error('Version mismatch');
        const path = string(args, 'path', 512);
        const file = entry.declarationSnapshot?.files.find((item) => item.path === path);
        if (!file) throw new Error('Declaration unavailable');
        return { package: entry.name, version: entry.version, ...file };
      },
    },
    {
      name: 'generate_aws_infra',
      description: 'Preview the checked-in OpenTofu AWS infrastructure; never provision resources.',
      inputSchema: schema(),
      run: () => ({
        files: catalog.template('aws'),
        commands: ['tofu fmt -check -recursive', 'tofu init -backend=false', 'tofu validate'],
        notes: ['Review costs, IAM, region, TLS, network isolation and plan before any apply.'],
      }),
    },
    {
      name: 'get_usage_examples',
      description: 'Read documented examples from a package guide.',
      inputSchema: packageSchema,
      run: (args) => ({
        examples: [
          ...catalog
            .get(string(args, 'package', 128))
            .readme.matchAll(/\x60\x60\x60[^\n]*\n([\s\S]*?)\x60\x60\x60/g),
        ]
          .slice(0, 12)
          .map((match) => match[1]),
        verified: false,
      }),
    },
    {
      name: 'create_application',
      description:
        'Return a preview of a minimal React dashboard or Node HTTP application. No writes.',
      inputSchema: schema({ name: text(64), profile: enumeration('react', 'node') }, [
        'name',
        'profile',
      ]),
      run: (args) => generators.application(identifier(args), string(args, 'profile')),
    },
    {
      name: 'generate_module',
      description: 'Preview an authorization-first TypeScript business module skeleton.',
      inputSchema: nameSchema,
      run: (args) => generators.module(identifier(args)),
    },
    {
      name: 'generate_component',
      description: 'Preview a reusable grid or chart component.',
      inputSchema: schema({ name: text(64), kind: enumeration('grid', 'chart') }, ['name', 'kind']),
      run: (args) => generators.component(identifier(args), string(args, 'kind')),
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
      name: 'configure_auth',
      description: 'Preview the actual Kingsman example realm and required integration guide.',
      inputSchema: schema(),
      run: () => ({
        files: catalog.template('kingsman'),
        guide: catalog.get('@saplings/kingsman').readme,
        notes: [
          'Development example only; replace sample values and configure durable identity providers.',
        ],
      }),
    },
    {
      name: 'configure_gateway',
      description: 'Preview the actual Harbor example gateway and integration guide.',
      inputSchema: schema(),
      run: () => ({
        files: catalog.template('harbor'),
        guide: catalog.get('@saplings/harbor').readme,
        notes: ['Configure TLS, shared rate limits, upstream allowlists and verified identity.'],
      }),
    },
    {
      name: 'configure_billing',
      description: 'Discover actual billing capability contracts and provider requirements.',
      inputSchema: schema(),
      run: () => ({
        features: catalog.search('billing', 100),
        guide: catalog.get('@saplings/sdk').readme,
        notes: [
          'Configure the application billing provider and test idempotency and webhook verification.',
        ],
      }),
    },
    {
      name: 'generate_helm_chart',
      description: 'Return the bundled Saplings quality runner Helm chart as an editable preview.',
      inputSchema: schema(),
      run: () => ({
        files: catalog.template('helm'),
        commands: [
          'helm lint infra/helm/sapling-quality',
          'helm template quality infra/helm/sapling-quality',
        ],
        notes: [
          'Replace placeholder image and environment values. Does not install or deploy the chart.',
        ],
      }),
    },
    {
      name: 'generate_kubernetes',
      description: 'Preview existing canonical Starter API and worker deployment manifests.',
      inputSchema: schema(),
      run: () => ({
        files: catalog.template('kubernetes'),
        notes: [
          'Requires a real image, managed secrets, network policy, TLS, migrations and staging validation.',
        ],
      }),
    },
    {
      name: 'generate_quality_config',
      description: 'Preview the actual full-stack quality configuration and dry-run command.',
      inputSchema: schema(),
      run: () => ({
        files: catalog.template('quality'),
        commands: [
          'sapling quality run --config examples/configs/fullstack-quality-profile.ts --profile pr --dry-run',
        ],
        notes: [
          'Review configured targets and engines before execution; the server does not execute them.',
        ],
      }),
    },
    {
      name: 'analyze_project',
      description:
        'Inspect supplied package manifest text for known Saplings packages and missing core building blocks.',
      inputSchema: schema({ manifest: text(24000) }, ['manifest']),
      run: (args) => {
        const manifest = object(JSON.parse(string(args, 'manifest', 24000)));
        const deps = {
          ...object(manifest.dependencies ?? {}),
          ...object(manifest.devDependencies ?? {}),
        };
        const installed = catalog.list().filter((entry) => Object.hasOwn(deps, entry.name));
        const recommended = ['sdk', 'security', 'observability', 'client', 'testing'];
        return {
          declared: installed.map((entry) => entry.name),
          candidates: recommended
            .map((name) => '@saplings/' + name)
            .filter((name) => !Object.hasOwn(deps, name)),
          verified: false,
          notes: ['Manifest-only analysis; package absence is not necessarily a defect.'],
        };
      },
    },
    {
      name: 'check_compatibility',
      description:
        'Compare supplied package versions against the bundled snapshot, not a live registry.',
      inputSchema: schema({ manifest: text(24000) }, ['manifest']),
      run: (args) => {
        const manifest = object(JSON.parse(string(args, 'manifest', 24000)));
        const deps = {
          ...object(manifest.dependencies ?? {}),
          ...object(manifest.devDependencies ?? {}),
        };
        return catalog
          .list()
          .filter((entry) => Object.hasOwn(deps, entry.name))
          .map((entry) => ({
            name: entry.name,
            requested: deps[entry.name],
            snapshot: entry.version,
            exactMatch: deps[entry.name] === entry.version,
            note: 'Exact string comparison only; resolve semver and peers with package manager.',
          }));
      },
    },
    {
      name: 'upgrade_packages',
      description:
        'Preview exact Saplings dependency version changes; never modify or install packages.',
      inputSchema: schema({ manifest: text(24000) }, ['manifest']),
      run: (args) => {
        const manifest = object(JSON.parse(string(args, 'manifest', 24000)));
        const changes = [];
        for (const field of ['dependencies', 'devDependencies']) {
          const deps = object(manifest[field] ?? {});
          for (const entry of catalog.list()) {
            if (Object.hasOwn(deps, entry.name) && deps[entry.name] !== entry.version)
              changes.push({
                field,
                name: entry.name,
                from: deps[entry.name],
                candidate: entry.version,
              });
          }
        }
        return {
          changes,
          applied: false,
          notes: [
            'Review compatibility, changelogs and npm availability before changing versions.',
          ],
        };
      },
    },
    {
      name: 'assess_production_readiness',
      description:
        'Return catalog reference coverage and required release evidence; no invented readiness score.',
      inputSchema: schema(),
      run: () => ({
        catalog: catalog.summary(),
        scanners: catalog.scanners(),
        gates: [
          'Tenant isolation',
          'Provider integration',
          'Security review',
          'Load testing',
          'Backup and recovery',
        ],
        verified: false,
      }),
    },
    {
      name: 'get_quality_commands',
      description:
        'Return existing Saplings CLI quality and scan commands for the developer to run locally.',
      inputSchema: schema(),
      run: () => ({
        commands: [
          'sapling quality --help',
          'sapling scan --path . --format sarif',
          'sapling doctor',
        ],
        executed: false,
      }),
    },
  ];
}
