import { test } from 'vitest';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const domains = [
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
];

test('retired Siza Core has no workspace', () => {
  assert.equal(existsSync(new URL('../packages/siza-core', import.meta.url)), false);
});

for (const domain of domains) {
  test(`SDK exposes ${domain} and preserves documentation`, async () => {
    const canonical = await import(`@saplings/sdk/${domain}`);
    assert.ok(Object.keys(canonical).length > 0);
    for (const file of ['README.md', 'CHANGELOG.md', 'LICENSE']) {
      assert.ok(
        existsSync(new URL(`../packages/sdk/docs/domains/${domain}/${file}`, import.meta.url)),
      );
    }
  });
}
