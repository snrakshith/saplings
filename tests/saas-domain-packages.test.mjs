import assert from 'node:assert/strict';
import { test } from 'vitest';
import { readFileSync } from 'node:fs';

const domains = [
  'tenancy',
  'billing',
  'metering',
  'entitlements',
  'workflows',
  'webhooks',
  'notifications',
  'governance',
  'authorization',
  'storage',
  'data-exchange',
  'branding',
  'growth',
  'support',
  'reporting',
];
const standalone = new Set(['data-exchange', 'branding', 'growth', 'support', 'reporting']);
const sharedContracts = new Set(['billing', 'tenancy', 'notifications']);

test('all fifteen workspaces build real exports without competing implementations', async () => {
  for (const domain of domains) {
    const root = new URL('../packages/' + domain + '/', import.meta.url);
    const manifest = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
    assert.equal(manifest.name, '@saplings/' + domain);
    assert.deepEqual(
      manifest.dependencies,
      standalone.has(domain)
        ? {}
        : {
            '@saplings/sdk': 'workspace:*',
            ...(sharedContracts.has(domain) ? { '@saplings/types': 'workspace:*' } : {}),
          },
    );
    const exposed = await import(new URL('dist/index.js', root).href);
    const sdk = await import('@saplings/sdk/' + domain);
    assert.ok(Object.keys(exposed).length > 0);
    for (const name of Object.keys(sdk)) assert.equal(exposed[name], sdk[name]);
  }
});
