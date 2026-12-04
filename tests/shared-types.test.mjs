import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

test('shared contracts have no runtime exports or external dependencies', async () => {
  const manifest = JSON.parse(readFileSync('packages/types/package.json', 'utf8'));
  for (const key of ['dependencies', 'peerDependencies', 'optionalDependencies'])
    assert.deepEqual(manifest[key] ?? {}, {});
  assert.deepEqual(Object.keys(await import('@saplings/types')), []);
  for (const file of readdirSync('packages/types/src').filter((file) => file.endsWith('.ts'))) {
    const source = readFileSync('packages/types/src/' + file, 'utf8');
    assert.doesNotMatch(source, /from ['"](?:@|node:)/);
    assert.doesNotMatch(source, /^export (?:const|let|class|function|enum) /m);
  }
});
