/** Validate the domain layout while keeping the published SDK entry point at the root. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const root = 'packages/sdk/src';
const domains = {
  analytics: 'analytics.ts',
  audit: 'audit.ts',
  billing: 'billing.ts',
  capabilities: 'registry.ts',
  data: 'data.ts',
  'feature-flags': 'flags.ts',
  http: 'http.ts',
  identity: 'request-context.ts',
  kingsman: 'index.ts',
  harbor: 'index.ts',
  miner: 'index.ts',
  integrations: 'integrations.ts',
  payments: 'stripe-payment.ts',
  platform: 'provider-operations.ts',
  quality: 'policy-registry.ts',
  runtime: 'store.ts',
  security: 'security-state.ts',
  storage: 'storage.ts',
  tenancy: 'resources.ts',
  workflows: 'worker.ts',
};
Object.assign(domains, {
  branding: 'index.ts',
  collaboration: 'index.ts',
  'data-exchange': 'index.ts',
  documents: 'index.ts',
  growth: 'index.ts',
  offline: 'index.ts',
  realtime: 'index.ts',
  reporting: 'index.ts',
});
const entries = readdirSync(root, { withFileTypes: true });
const rootFiles = entries
  .filter((entry) => entry.isFile())
  .map((entry) => entry.name)
  .sort();
const failures = [];
if (existsSync('capabilities')) failures.push('Retired root capabilities package exists');
Object.assign(domains, {
  accessibility: 'index.ts',
  'ai-governance': 'index.ts',
  communications: 'index.ts',
  finops: 'index.ts',
  globalization: 'index.ts',
  search: 'index.ts',
});
for (const name of [
  'siza-core',
  'authorization',
  'billing',
  'branding',
  'collaboration',
  'data-exchange',
  'documents',
  'entitlements',
  'governance',
  'growth',
  'metering',
  'notifications',
  'offline',
  'realtime',
  'reporting',
  'tenancy',
  'webhooks',
  'workflows',
]) {
  if (existsSync(join('packages', name))) failures.push('Retired standalone SDK domain: ' + name);
}
if (rootFiles.join(',') !== 'config.ts,index.ts,types.ts')
  failures.push('Keep declarations, configuration and the entry point at the SDK source root');
if (existsSync(join(root, 'expanded'))) failures.push('Old expanded directory exists');
for (const [domain, entry] of Object.entries(domains)) {
  if (!existsSync(join(root, domain, entry)))
    failures.push('Missing SDK module ' + domain + '/' + entry);
}
const sdk = JSON.parse(readFileSync('packages/sdk/package.json', 'utf8'));
const capabilities = JSON.parse(
  readFileSync('packages/sdk/docs/capabilities/capabilities.json', 'utf8'),
);
for (const item of capabilities) {
  const target = sdk.exports['./' + item.package];
  if (
    !target ||
    !existsSync(
      join('packages/sdk', target.default.replace(/^\.\/dist\//, 'src/').replace(/\.js$/, '.ts')),
    )
  )
    failures.push('Missing capability export: ' + item.package);
  for (const name of ['README', 'HLD', 'LLD', 'ONBOARDING', 'GAPS-AND-IMPROVEMENTS'])
    if (!existsSync(join('packages/sdk/docs/capabilities', item.package, name + '.md')))
      failures.push('Missing capability documentation: ' + item.package + '/' + name);
  if (!existsSync(join('packages/sdk/docs/capabilities', item.source)))
    failures.push('Missing architecture brief: ' + item.source);
}
const retired =
  /@saplings\/capabilities(?:[/"'\s]|$)|(?:build|typecheck):capabilities|(?:^|[/"'\s])capabilities\/tsconfig\.json/;
const tracked = execFileSync('git', ['ls-files', '-z'], {
  encoding: 'utf8',
  maxBuffer: 16 * 1024 * 1024,
}).split('\0');
for (const file of tracked) {
  if (
    !/\.(?:[cm]?[jt]sx?|json|ya?ml|sh)$/.test(file) ||
    file === 'scripts/verify-sdk-root-refactor.mjs' ||
    file.startsWith('packages/sdk/docs/') ||
    file.startsWith('docs/')
  )
    continue;
  if (retired.test(readFileSync(file, 'utf8')))
    failures.push('Retired capability runtime reference: ' + file);
}
console.log(JSON.stringify({ domains: Object.keys(domains), failures }, null, 2));
if (failures.length) process.exitCode = 1;
