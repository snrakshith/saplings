import assert from 'node:assert/strict';
import { test } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('documented client quick start and query example typecheck against built public declarations', () => {
  const root = fileURLToPath(new URL('../../../../', import.meta.url));
  const guide = readFileSync(join(root, 'packages/uikit/docs/modules/client/README.md'), 'utf8');
  const dir = mkdtempSync(join(tmpdir(), 'saplings-guide-types-'));
  try {
    const scope = join(dir, 'node_modules/@saplings');
    mkdirSync(scope, { recursive: true });
    symlinkSync(join(root, 'packages/uikit'), join(scope, 'uikit'), 'junction');
    writeFileSync(join(dir, 'package.json'), '{"type":"module","private":true}');
    const files = [];
    for (const heading of ['Quick start', 'Query parameters']) {
      const section = guide.split('## ' + heading + '\n')[1]?.split('\n## ')[0];
      const code = section?.match(/```ts\n([\s\S]*?)```/)?.[1];
      assert.ok(
        code && code.includes('@saplings/uikit/client'),
        'Missing documented example: ' + heading,
      );
      const path = join(dir, heading.toLowerCase().replaceAll(' ', '-') + '.ts');
      writeFileSync(path, code);
      files.push(path);
    }
    execFileSync(
      process.execPath,
      [
        join(root, 'node_modules/typescript/bin/tsc'),
        '--noEmit',
        '--strict',
        '--skipLibCheck',
        '--module',
        'NodeNext',
        '--target',
        'ES2022',
        '--lib',
        'ES2022,DOM',
        ...files,
      ],
      { cwd: dir, timeout: 20000, stdio: 'pipe' },
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);
