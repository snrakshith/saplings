import { test } from 'vitest';
import assert from 'node:assert/strict';
import { packageGuideLinks } from '../scripts/site-package-links.mjs';

test('package source links are valid after site relocation without rewriting code', () => {
  const input = [
    '[readiness](./ENGINEERING_READINESS.md#release)',
    '[secrets](./secrets/README.md)',
    '[directory](./secrets)',
    '[site](/packages/infra)',
    '[external](https://example.com)',
    '```md',
    '[literal](./missing.md)',
    '```',
  ].join('\n');
  const output = packageGuideLinks(input, 'infra', (path) =>
    path.endsWith('/secrets') ? 'tree' : 'blob',
  );
  assert.match(output, /blob\/main\/packages\/infra\/ENGINEERING_READINESS.md#release/);
  assert.match(output, /blob\/main\/packages\/infra\/secrets\/README.md/);
  assert.match(output, /tree\/main\/packages\/infra\/secrets/);
  assert.ok(output.includes('[site](/packages/infra)'));
  assert.ok(output.includes('[external](https://example.com)'));
  assert.ok(output.includes('[literal](./missing.md)'));
  assert.throws(() => packageGuideLinks('[missing](./missing.md)', 'infra', () => undefined));
  assert.throws(() => packageGuideLinks('[escape](../../../secret)', 'infra', () => 'blob'));
});
