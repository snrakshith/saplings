import { test } from 'vitest';
import assert from 'node:assert/strict';
import { buildDeliverySbom } from '../scripts/podium-delivery-sbom.mjs';
test('CycloneDX graph includes scoped transitive dependencies and Git evidence', () => {
  const root = {
    name: '@saplings/console',
    version: '0.1.0',
    dependencies: {
      '@saplings/sdk': { version: '0.1.0', dependencies: { zod: { version: '4.0.0' } } },
      zod: { version: '4.0.0' },
    },
  };
  const bom = buildDeliverySbom([root], 'a'.repeat(40));
  assert.equal(bom.bomFormat, 'CycloneDX');
  assert.equal(bom.components.length, 2);
  assert.equal(bom.dependencies.length, 3);
  assert.equal(bom.metadata.properties[0].value, 'a'.repeat(40));
  assert.throws(() =>
    buildDeliverySbom([{ ...root, dependencies: { missing: {} } }], 'a'.repeat(40)),
  );
});
