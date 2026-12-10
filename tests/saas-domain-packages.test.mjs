import assert from 'node:assert/strict';
import { test } from 'vitest';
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

test('SDK owns every retired Siza Core domain', async () => {
  for (const domain of domains) {
    assert.equal(
      existsSync(new URL('../packages/' + domain + '/package.json', import.meta.url)),
      false,
    );
    const exposed = await import('@saplings/sdk/' + domain);
    assert.ok(Object.keys(exposed).length > 0, domain);
  }
});
