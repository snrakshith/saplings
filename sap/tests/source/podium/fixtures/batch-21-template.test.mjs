import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSourceArchive, createConsoleToolRunner } from '../../../../packages/mcp/dist/index.js';
import { consoleScaffoldSnapshot } from '../../../../scripts/console-scaffolds.mjs';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const hash = (data) => createHash('sha256').update(data).digest('hex');
const run = createConsoleToolRunner(consoleScaffoldSnapshot(root));

for (const profile of ['node', 'react', 'project-management', 'mobile-saas']) {
  test(
    'downloaded ' + profile + ' archive extracts exactly and matches canonical manifest',
    async () => {
      const plan =
        profile === 'mobile-saas'
          ? await run('create_category_application', {
              name: 'batch21-fixture',
              category: profile,
              foundation: 'local',
            })
          : await run('create_application', { name: 'batch21-fixture', profile });
      const artifact = createSourceArchive(plan);
      const directory = mkdtempSync(join(tmpdir(), 'console-template-'));
      try {
        const tar = join(directory, 'source.tar');
        const extracted = join(directory, 'source');
        mkdirSync(extracted);
        writeFileSync(tar, artifact.archive);
        execFileSync('tar', ['-xf', tar, '-C', extracted], { timeout: 10000 });
        const files = readdirSync(extracted, { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile())
          .map((entry) => join(entry.parentPath, entry.name).slice(extracted.length + 1))
          .sort();
        assert.deepEqual(
          files,
          [...plan.files.map((file) => file.path), 'saplings-source-manifest.json'].sort(),
        );
        const manifest = JSON.parse(
          readFileSync(join(extracted, 'saplings-source-manifest.json'), 'utf8'),
        );
        assert.deepEqual(manifest, artifact.manifest);
        assert.equal(manifest.planSha256, hash(JSON.stringify(plan)));
        for (const file of manifest.files)
          assert.equal(hash(readFileSync(join(extracted, file.path))), file.sha256);
        if (profile === 'node') {
          execFileSync(process.execPath, ['--test', 'health.test.mjs'], {
            cwd: extracted,
            timeout: 15000,
            stdio: 'pipe',
          });
        }
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    },
    30000,
  );
}
test('archive rejects cumulative byte excess and case-insensitive reserved paths', () => {
  assert.throws(
    () =>
      createSourceArchive({
        files: [
          { path: 'a', content: 'x'.repeat(600000) },
          { path: 'b', content: 'x'.repeat(600000) },
        ],
      }),
    /exceeds limit/,
  );
  assert.throws(
    () => createSourceArchive({ files: [{ path: 'SAPLINGS-SOURCE-MANIFEST.JSON', content: '' }] }),
    /Reserved/,
  );
});
