/** Offline source consistency guard. Does NOT certify production, complete feature implementation or Vitest coverage. */
import fs from 'node:fs';
const read = (p) => fs.readFileSync(p, 'utf8'),
  manifest = JSON.parse(read('package.json')),
  errors = [];
const req = (ok, msg) => {
  if (!ok) errors.push(msg);
};
const pkgDirs = fs
  .readdirSync('packages')
  .filter((d) => d !== 'xlox-ui' && fs.existsSync(`packages/${d}/package.json`));
req(manifest.version === '0.17.0', 'Unexpected version');
const names = pkgDirs.map((d) => JSON.parse(read(`packages/${d}/package.json`)));
req(
  names.every((m) => m.name.startsWith('@saplings/')),
  'Reusable packages must use the @saplings scope',
);
const all = new Set(names.map((m) => m.name));
req(all.size === pkgDirs.length, 'Duplicate package name');
// Validate the actual durable package identities, not a historical count: legitimate
// consolidation (such as search into utils) changes the number of workspaces.
for (const name of [
  'adapters',
  'ai',
  'catalog',
  'charts',
  'cli',
  'data-grid',
  'icons-native',
  'icons-web',
  'infra',
  'mcp',
  'middleware',
  'murph-appui',
  'murphi-ui',
  'observability',
  'plugins',
  'quality',
  'sdk',
  'security',
  'testing',
  'types',
  'uikit',
  'utils',
])
  req(all.has('@saplings/' + name), 'Missing @saplings/' + name);
req(
  all.has('@saplings/icons-core') || fs.existsSync('packages/uikit/src/core/icons/types.ts'),
  'Shared icons core missing',
);
for (const n of [
  '@saplings/ui-core',
  '@saplings/search',
  '@sapling/gateway',
  '@sapling/identity-platform',
  '@saplings/gateway',
  '@saplings/identity-platform',
  '@saplings/quality-cli',
])
  req(!all.has(n), 'Old package name is still published: ' + n);
for (const [owner, module] of [
  ['uikit', 'core'],
  ['utils', 'search'],
]) {
  req(
    Object.hasOwn(JSON.parse(read(`packages/${owner}/package.json`)).exports, './' + module),
    'Missing migrated subpath: ' + owner + '/' + module,
  );
}
req(
  !Object.hasOwn(JSON.parse(read('packages/utils/package.json')).dependencies, '@saplings/uikit'),
  'Utils must not depend on UIKit',
);
req(
  names
    .filter((m) => m.bin)
    .map((m) => m.name)
    .join(',') === '@saplings/cli',
  'Only @saplings/cli should publish an executable',
);
for (const m of names)
  for (const [dependency, version] of Object.entries(m.dependencies ?? {}))
    if (all.has(dependency))
      req(
        version === 'workspace:*',
        'Not a pnpm workspace dependency ' + m.name + ':' + dependency,
      );
const retired = [
  'ui-core',
  'search',
  'chance',
  'http-errors',
  'security-primitives',
  'kingsman',
  'harbor',
  'miner',
  'backend-quality',
  'frontend-quality',
  'quality-core',
  'quality-contracts',
  'quality-browser-runtime',
  'quality-node-diagnostics',
];
for (const name of retired) {
  req(
    !fs.existsSync(`packages/${name}/package.json`) && !fs.existsSync(`packages/${name}/src`),
    'Retired workspace still exists: ' + name,
  );
  for (const pkg of [...names, manifest])
    for (const section of [
      'dependencies',
      'devDependencies',
      'peerDependencies',
      'optionalDependencies',
    ])
      req(
        !Object.hasOwn(pkg[section] ?? {}, '@saplings/' + name),
        'Retired dependency: ' + pkg.name + ':' + name,
      );
}
for (const [name, subpaths] of Object.entries({
  utils: ['chance', 'http-errors', 'search', 'search/timing'],
  uikit: ['core'],
  security: ['bcrypt', 'cors', 'jwt', 'helmet', 'dompurify', 'primitives'],
  sdk: ['harbor', 'kingsman', 'miner', 'miner/browser'],
  quality: ['core', 'backend', 'frontend', 'browser', 'react', 'node-diagnostics'],
})) {
  const exports = JSON.parse(read(`packages/${name}/package.json`)).exports;
  for (const subpath of subpaths)
    req(
      Object.hasOwn(exports, './' + subpath),
      'Missing consolidated export: ' + name + '/' + subpath,
    );
}
const expected = {
  access: 'saas-access',
  identity: 'saas-api-keys',
  accounts: 'saas-accounts',
  impersonation: 'saas-impersonation',
  totp: 'totp',
};
for (const [old, owned] of Object.entries(expected)) {
  const shim = `packages/sdk/src/identity/${old}.ts`,
    src = `packages/sdk/src/kingsman/${owned}.ts`;
  req(!fs.existsSync(shim) && fs.existsSync(src), 'IAM must use authoritative source: ' + old);
}
for (const f of ['saas-http.ts', 'index.ts', 'types.ts'])
  req(fs.existsSync(`packages/sdk/src/harbor/${f}`), 'Missing Harbor module ' + f);
req(!fs.existsSync('packages/sdk/src/expanded'), 'Old expanded SDK folder reintroduced');
req(
  /readonly harbor\?\s*:\s*Gateway/.test(read('packages/sdk/src/index.ts')) &&
    /readonly kingsman\?\s*:\s*IdentityPlatform/.test(read('packages/sdk/src/index.ts')),
  'Canonical SDK accessors missing',
);
req(
  read('packages/sdk/src/capabilities/registry.ts').includes('KingsmanMembership') &&
    read('packages/sdk/src/capabilities/registry.ts').includes('sdk.httpPolicies.envelope'),
  'Real capability delegates absent',
);
req(
  read('packages/sdk/src/harbor/index.ts').includes('requiredScopes'),
  'Harbor API key scope enforcement absent',
);
req(
  read('packages/sdk/src/types.ts').includes('gateway?:') &&
    read('packages/sdk/src/types.ts').includes('identity?:'),
  'Legacy platform config alias missing',
);
const ownership = JSON.parse(read('docs/architecture/FEATURE_OWNERSHIP_V017.json'));
req(
  ownership.version === manifest.version && ownership.total === 182,
  'Ownership manifest invalid',
);
const ids = new Set(ownership.features.map((f) => f.id));
req(ids.size === 182, 'Duplicate SaaS IDs');
for (let i = 1; i <= 182; i++)
  req(ids.has(`SAAS-${String(i).padStart(3, '0')}`), `Missing SaaS ID ${i}`);
req(
  ownership.counts['@saplings/sdk/kingsman'] === 23 &&
    ownership.counts['@saplings/sdk/harbor'] === 13 &&
    ownership.counts['@saplings/sdk'] === 146,
  'Ownership count inconsistent',
);
req(
  ownership.features.every((f) => f.actions.length > 0),
  'Action loss in ownership map',
);
const test = read('tests/v017.test.mjs');
req(test.includes("from 'vitest'"), 'Vitest test fixture missing');
for (const f of ['vitest.config.mts', 'vitest.integration.config.mts', 'vitest.quality.config.mts'])
  req(fs.existsSync(f), 'Missing Vitest config ' + f);
const result = {
  version: manifest.version,
  packages: names.length,
  saasFeatures: ownership.total,
  counts: ownership.counts,
  errors,
  checks: 'static only; not feature-complete or production validated',
};
console.log(JSON.stringify(result, null, 2));
if (errors.length) process.exitCode = 1;
