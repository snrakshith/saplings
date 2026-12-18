// Source-build package delivery for standalone application workspaces.
// Run from an allowlisted consumer, using that project's own installed compiler.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join, relative, resolve, dirname } from 'node:path';
import { mkdirSync, rmSync, writeFileSync, realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const repo = fileURLToPath(new URL('../', import.meta.url));
const cwd = realpathSync(process.cwd());
const consumers = new Set([
  'martin/api',
  'apps/siza/server',
  'apps/k12/server',
  'apps/ecommerce-site/server',
]);
if (!consumers.has(relative(repo, cwd).split('\\').join('/')))
  throw new Error('Run the middleware source build from a declared standalone API');
const require = createRequire(join(cwd, 'package.json'));
const compiler = require.resolve('typescript/bin/tsc');
const types = dirname(dirname(require.resolve('@types/node/package.json')));
const source = resolve(repo, 'packages/middleware/src');
const generated = join(cwd, 'generated/middleware');
const target = join(generated, 'dist');
rmSync(target, { recursive: true, force: true });
mkdirSync(generated, { recursive: true });
const result = spawnSync(
  process.execPath,
  [
    compiler,
    '--target',
    'ES2022',
    '--module',
    'NodeNext',
    '--moduleResolution',
    'NodeNext',
    '--strict',
    '--skipLibCheck',
    '--esModuleInterop',
    '--noEmitOnError',
    '--declaration',
    '--lib',
    'ES2022,DOM,DOM.Iterable',
    '--types',
    'node',
    '--typeRoots',
    types,
    '--rootDir',
    source,
    '--outDir',
    target,
    join(source, 'index.ts'),
  ],
  { cwd, stdio: 'inherit' },
);
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
// Source files are ESM even in a standalone project with no ESM manifest.
writeFileSync(
  join(target, 'package.json'),
  JSON.stringify({ private: true, type: 'module' }) + '\n',
);
