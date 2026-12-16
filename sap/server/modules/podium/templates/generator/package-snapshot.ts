// Source package manifests after consolidation; not installed or registry-verified evidence.
export const packageSnapshot = [
  {
    name: '@saplings/adapters',
    version: '0.3.4',
    dependencies: {
      '@saplings/types': 'workspace:*',
      '@saplings/sdk': '^0.19.4',
    },
  },
  {
    name: '@saplings/ai',
    version: '0.2.0',
    dependencies: {},
  },
  {
    name: '@saplings/catalog',
    version: '0.18.0',
    dependencies: {},
  },
  {
    name: '@saplings/data-grid',
    version: '0.4.0',
    dependencies: {},
  },
  {
    name: '@saplings/infra',
    version: '0.2.3',
    dependencies: {
      '@saplings/types': 'workspace:*',
    },
  },
  {
    name: '@saplings/middleware',
    version: '0.18.0',
    dependencies: {},
  },
  {
    name: '@saplings/murph-appui',
    version: '0.18.3',
    dependencies: {
      '@saplings/ui-core': 'workspace:*',
    },
  },
  {
    name: '@saplings/murphi-ui',
    version: '1.0.0',
    dependencies: {
      '@saplings/ui-core': 'workspace:*',
      '@emotion/react': '^11.13.3',
      '@emotion/styled': '^11.13.0',
    },
  },
  {
    name: '@saplings/observability',
    version: '0.3.3',
    dependencies: {
      '@saplings/types': 'workspace:*',
      '@opentelemetry/api': '^1.10.0',
    },
  },
  {
    name: '@saplings/quality-browser-runtime',
    version: '0.18.0',
    dependencies: {
      'web-vitals': '^6.2.3',
    },
  },
  {
    name: '@saplings/quality-contracts',
    version: '0.17.2',
    dependencies: {},
  },
  {
    name: '@saplings/quality-node-diagnostics',
    version: '0.17.8',
    dependencies: {
      '@saplings/observability': 'workspace:*',
    },
  },
  {
    name: '@saplings/sdk',
    version: '0.19.4',
    dependencies: {
      '@saplings/catalog': 'workspace:*',
      '@saplings/middleware': 'workspace:*',
      '@saplings/observability': 'workspace:*',
      '@saplings/quality-contracts': 'workspace:*',
      '@saplings/security': 'workspace:*',
      '@saplings/types': 'workspace:*',
      '@saplings/uikit': 'workspace:*',
      yaml: '^2.8.1',
    },
  },
  {
    name: '@saplings/search',
    version: '0.3.4',
    dependencies: {
      '@saplings/uikit': 'workspace:*',
    },
  },
  {
    name: '@saplings/security',
    version: '0.17.6',
    dependencies: {
      '@saplings/types': 'workspace:*',
      '@saplings/catalog': 'workspace:*',
      jws: '4.0.1',
      'lodash.includes': '4.3.0',
      'lodash.isboolean': '3.0.3',
      'lodash.isinteger': '4.0.4',
      'lodash.isnumber': '3.0.3',
      'lodash.isplainobject': '4.0.6',
      'lodash.isstring': '4.0.1',
      'lodash.once': '4.1.1',
      ms: '2.1.3',
      'object-assign': '4.1.1',
      semver: '7.8.6',
      vary: '1.1.2',
    },
  },
  {
    name: '@saplings/types',
    version: '1.0.0',
    dependencies: {},
  },
  {
    name: '@saplings/ui-core',
    version: '1.0.0',
    dependencies: {
      '@saplings/types': 'workspace:*',
    },
  },
  {
    name: '@saplings/uikit',
    version: '0.2.0',
    dependencies: {
      '@saplings/types': 'workspace:*',
      'intl-messageformat': '12.2.1',
      zod: '4.6.7',
      '@saplings/sdk': 'workspace:^',
    },
  },
  {
    name: '@saplings/utils',
    version: '0.1.0',
    dependencies: {
      dijkstrajs: '1.0.2',
      pngjs: '5.0.0',
      depd: '~2.0.0',
      inherits: '~2.0.4',
      setprototypeof: '~1.2.0',
      statuses: '~2.0.2',
      toidentifier: '~1.0.1',
    },
  },
] as const;
