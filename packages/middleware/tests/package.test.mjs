import { test } from 'vitest';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = fileURLToPath(new URL('../', import.meta.url));
const manifest = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'));

test('packed package: every exported declaration and runtime file exists; clean consumer needs no peers', () => {
  const temporary = mkdtempSync(join(tmpdir(), 'saplings-middleware-pack-'));
  const npm = (args, cwd) =>
    execFileSync('npm', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

  try {
    const [packed] = JSON.parse(
      npm(['pack', '--json', '--ignore-scripts', '--pack-destination', temporary], packageRoot),
    );
    const paths = new Set(packed.files.map((entry) => entry.path));
    for (const entry of Object.values(manifest.exports)) {
      for (const path of Object.values(entry))
        assert.ok(paths.has(path.slice(2)), 'missing export: ' + path);
    }
    for (const path of [
      'README.md',
      'LICENSE',
      'CHANGELOG.md',
      'docs/ARCHITECTURE.md',
      'docs/MW01-CLOSURE.md',
      'docs/MW02-MW03-CLOSURE.md',
      'docs/MW04-CLOSURE.md',
      'docs/MW05-MW06-CLOSURE.md',
      'docs/MW07-MW08-CLOSURE.md',
      'docs/MW09-MW10-CLOSURE.md',
      'docs/MW11-MW12-CLOSURE.md',
    ])
      assert.ok(paths.has(path), 'missing package docs: ' + path);
    assert.ok([...paths].every((path) => !path.startsWith('src/') && !path.startsWith('tests/')));
    assert.deepEqual(manifest.dependencies, {});
    for (const peer of ['compression', 'multer'])
      assert.equal(manifest.peerDependenciesMeta[peer].optional, true);

    writeFileSync(
      join(temporary, 'package.json'),
      JSON.stringify({ private: true, type: 'module' }),
    );
    npm(
      [
        'install',
        '--offline',
        '--ignore-scripts',
        '--legacy-peer-deps',
        '--no-audit',
        '--no-fund',
        '--package-lock=false',
        join(temporary, packed.filename),
      ],
      temporary,
    );
    const imports = Object.keys(manifest.exports).map((entry) =>
      entry === '.' ? manifest.name : manifest.name + entry.slice(1),
    );
    const code = `
      import assert from 'node:assert/strict';
      import { createRequire } from 'node:module';
      const require = createRequire(import.meta.url);
      const modules = await Promise.all(${JSON.stringify(imports)}.map((entry) => import(entry)));
      const root = modules[0];
      const core = await import('@saplings/middleware/core');
      const auth = await import('@saplings/middleware/auth');
      assert.equal(root.HttpError, core.HttpError);
      assert.equal(root.requireAuth, auth.requireAuth);
      assert.equal(typeof root.composeMiddleware, 'function');
      assert.equal(typeof root.createMiddlewarePipeline, 'function');
      const reliability = await import('@saplings/middleware/reliability');
      assert.equal(root.rateLimit, reliability.rateLimit);
      assert.equal(root.requestDeadline, reliability.requestDeadline);
      assert.equal(root.concurrencyLimit, reliability.concurrencyLimit);
      assert.equal(root.durableIdempotentJson, reliability.durableIdempotentJson);
      assert.equal(root.signedWebhook, reliability.signedWebhook);
      assert.equal(typeof root.requestLifecycle,'function');
      assert.equal(typeof root.sendSuccess,'function');
      assert.throws(() => require.resolve('compression'), { code: 'MODULE_NOT_FOUND' });
      assert.throws(() => require.resolve('multer'), { code: 'MODULE_NOT_FOUND' });
      await assert.rejects(root.compressionMiddleware(), /install compression/);
      await assert.rejects(root.uploadSingle('file',{maxBytes:1024,allowedMimeTypes:['text/plain']}), /install multer/);
    `;
    writeFileSync(join(temporary, 'verify.mjs'), code);
    execFileSync(process.execPath, ['verify.mjs'], { cwd: temporary, stdio: 'pipe' });
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}, 30_000);
