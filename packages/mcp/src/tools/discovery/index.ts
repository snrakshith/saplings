import { prepareDeveloperGuidance } from '../../developer-guidance.js';
import type { Catalog } from '../../catalog.js';
import { limit, object, schema, string, text } from '../../validation/index.js';
import type { ToolDefinition } from '../../types.js';

export function discoveryTools(catalog: Catalog): ToolDefinition[] {
  const packageSchema = schema({ package: text(128) }, ['package']);
  return [
    {
      name: 'search_reference',
      description:
        'Search bundled package README references or adapter metadata. No project files, credentials or live provider calls.',
      inputSchema: schema(
        {
          query: text(100),
          kind: { type: 'string', enum: ['documentation', 'integration'] },
          limit: { type: 'integer', minimum: 1, maximum: 50 },
          offset: { type: 'integer', minimum: 0, maximum: 1000 },
        },
        ['query', 'kind'],
      ),
      run: (args) => {
        const query = string(args, 'query', 100).trim().toLowerCase();
        if (!query) throw Error('Search term required');
        const terms = query.split(/\s+/);
        const kind = string(args, 'kind', 20);
        const take = Math.min(50, limit(args));
        const offset = typeof args.offset === 'number' ? args.offset : 0;
        const matches = (value: string) =>
          terms.every((term) => value.toLowerCase().includes(term));
        const rows =
          kind === 'documentation'
            ? catalog.list().flatMap((item) => {
                const entry = catalog.get(item.name);
                const heading = [item.name, item.description, ...item.exports].join(' ');
                if (!matches(heading + '\n' + entry.readme)) return [];
                const index = entry.readme.toLowerCase().indexOf(terms[0]!);
                const start = Math.max(0, index - 80);
                const snippet =
                  index < 0 ? entry.readme.slice(0, 240) : entry.readme.slice(start, start + 240);
                return [
                  {
                    id: item.name,
                    name: item.name,
                    description: item.description.slice(0, 300),
                    snippet,
                    version: item.version,
                    kind: 'documentation',
                  },
                ];
              })
            : catalog
                .adapters()
                .filter((item) =>
                  matches(
                    [
                      item.id,
                      item.category,
                      item.scope,
                      item.package ?? '',
                      item.entry ?? '',
                      item.status,
                    ].join(' '),
                  ),
                )
                .map((item) => ({
                  id: item.id,
                  name: item.id,
                  description: item.category + ' · ' + item.scope,
                  status: item.status,
                  liveVerified: item.liveVerified,
                  kind: 'integration',
                }));
        rows.sort((a, b) => a.id.localeCompare(b.id));
        const items = rows.slice(offset, offset + take);
        return {
          items,
          next: offset + take < rows.length && offset + take <= 1000 ? offset + take : null,
          source: 'bundled-catalog',
          total: rows.length,
        };
      },
    },
    {
      name: 'prepare_developer_guidance',
      description:
        'Prepare bounded public catalog evidence and a reviewable model prompt; never executes actions.',
      inputSchema: schema({ question: text(800), topic: text(80) }, ['question', 'topic']),
      run: (args) =>
        prepareDeveloperGuidance(catalog, string(args, 'question', 800), string(args, 'topic', 80)),
    },
    {
      name: 'list_expansion_candidates',
      description: 'List proposed SaaS domains and existing owners; not installable packages.',
      inputSchema: schema(),
      run: () => catalog.expansion(),
    },
    {
      name: 'plan_saas_expansion',
      description: 'Resolve proposed domain dependencies for an application profile; preview only.',
      inputSchema: schema({ profile: text(64) }, ['profile']),
      run: (args) => catalog.expansionPlan(string(args, 'profile', 64)),
    },
    {
      name: 'list_adapters',
      description:
        'List adapter expansion entries, with actual import paths and explicit limitations.',
      inputSchema: schema(),
      run: () => catalog.adapters(),
    },
    {
      name: 'search_adapters',
      description: 'Search adapter metadata by provider, category or supported scope.',
      inputSchema: schema({ query: text(128) }, ['query']),
      run: (args) => {
        const query = string(args, 'query', 128).toLowerCase();
        return catalog
          .adapters()
          .filter((item) => JSON.stringify(item).toLowerCase().includes(query));
      },
    },
    {
      name: 'get_adapter_contract',
      description:
        'Read an adapter entry, including exact package version and available declarations.',
      inputSchema: schema({ id: text(64) }, ['id']),
      run: (args) => {
        const adapter = catalog.adapters().find((item) => item.id === string(args, 'id', 64));
        if (!adapter) throw new Error('Unknown adapter');
        if (!adapter.package || !adapter.entry) return adapter;
        const pkg = catalog.get(adapter.package);
        return {
          ...adapter,
          version: pkg.version,
          importPath: adapter.entry === '.' ? pkg.name : pkg.name + adapter.entry.slice(1),
          declarations: pkg.declarationSnapshot?.files.map((file) => file.path) ?? [],
          incomplete: pkg.declarationSnapshot?.incomplete ?? true,
        };
      },
    },
    {
      name: 'configure_adapter',
      description:
        'Preview typed adapter wiring and host bindings, without accepting secrets or invoking providers.',
      inputSchema: schema({ id: text(64) }, ['id']),
      run: (args) => {
        const adapter = catalog.adapters().find((item) => item.id === string(args, 'id', 64));
        if (
          !adapter ||
          adapter.status !== 'implemented' ||
          !adapter.package ||
          !adapter.entry ||
          !adapter.setup
        )
          throw new Error('Adapter setup unavailable');
        const pkg = catalog.get(adapter.package);
        const setup = adapter.setup;
        if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(setup.symbol))
          throw new Error('Invalid adapter setup symbol');
        const importPath = adapter.entry === '.' ? pkg.name : pkg.name + adapter.entry.slice(1);
        const parameters = setup.kind === 'constructor' ? 'ConstructorParameters' : 'Parameters';
        const invoke = setup.kind === 'constructor' ? 'new ' + setup.symbol : setup.symbol;
        return {
          previewOnly: true,
          package: pkg.name,
          version: pkg.version,
          importPath,
          hostDependencies: setup.hostDependencies,
          requiredBindings: setup.requiredBindings,
          scope: adapter.scope,
          liveVerified: adapter.liveVerified,
          files: [
            {
              path: 'adapter-setup.ts',
              content: [
                'import { ' + setup.symbol + ' } from ' + JSON.stringify(importPath) + ';',
                'export function createAdapter(...args: ' +
                  parameters +
                  '<typeof ' +
                  setup.symbol +
                  '>) {',
                '  return ' + invoke + '(...args);',
                '}',
                '',
              ].join('\n'),
            },
          ],
          notes: [
            'Host supplies trusted clients, authorization and credential resolvers; no values are generated.',
            'Review exact provider SDK versions, infrastructure, scope and sandbox evidence before activation.',
          ],
        };
      },
    },
    {
      name: 'recommend_adapter_stack',
      description:
        'Preview a curated stack of visible implemented adapters for a deployment profile.',
      inputSchema: schema(
        {
          profile: { type: 'string', enum: ['aws', 'portable', 'managed'] },
        },
        ['profile'],
      ),
      run: (args) => {
        const profiles: Record<string, string[]> = {
          aws: ['dynamodb', 'bedrock', 'opensearch'],
          portable: ['mysql', 'minio', 'keycloak', 'kafka', 'vault', 'elasticsearch', 'nodemailer'],
          managed: [
            'mongodb',
            'auth0',
            'resend',
            'twilio',
            'paypal',
            'algolia',
            'anthropic',
            'datadog',
          ],
        };
        const profile = string(args, 'profile', 32);
        const selected = profiles[profile];
        if (!selected) throw new Error('Unknown adapter profile');
        const visible = catalog.adapters().filter((item) => item.status === 'implemented');
        return {
          previewOnly: true,
          profile,
          adapters: selected.map((id) => visible.find((item) => item.id === id)).filter(Boolean),
          unavailable: selected.filter((id) => !visible.some((item) => item.id === id)),
          notes: [
            'Curated expansion providers, not a complete production architecture.',
            'AWS-native profile also requires host-selected existing AWS storage, notification and queue adapters.',
            'Provider-specific limitations and live validation remain mandatory.',
          ],
        };
      },
    },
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
  ];
}
