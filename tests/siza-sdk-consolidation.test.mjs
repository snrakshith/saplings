import { test } from 'vitest';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const domains = [
  "authorization",
  "billing",
  "branding",
  "collaboration",
  "data-exchange",
  "documents",
  "entitlements",
  "governance",
  "growth",
  "metering",
  "notifications",
  "offline",
  "realtime",
  "reporting",
  "tenancy",
  "webhooks",
  "workflows"
];

for (const domain of domains) {
  test(`SDK owns ${domain} and preserves legacy exports`, async () => {
    const canonical = await import(`@saplings/sdk/${domain}`);
    const legacy = await import(`../packages/${domain}/dist/index.js`);
    assert.deepEqual(Object.keys(legacy).sort(), Object.keys(canonical).sort());
    for (const key of Object.keys(legacy)) assert.equal(legacy[key], canonical[key], key);
    for (const file of ['README.md', 'CHANGELOG.md', 'LICENSE']) {
      assert.ok(existsSync(new URL(`../packages/sdk/docs/domains/${domain}/${file}`, import.meta.url)));
    }
  });
}
