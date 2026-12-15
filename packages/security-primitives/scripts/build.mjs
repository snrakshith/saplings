import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const src = new URL('../src/', import.meta.url);
const dist = new URL('../dist/', import.meta.url);
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

for (const { name } of readdirSync(src, { withFileTypes: true }).filter((entry) =>
  entry.isDirectory(),
)) {
  if (name !== 'helmet') {
    cpSync(new URL(name + '/', src), new URL(name + '/', dist), { recursive: true });
  }
}
const helmet = new URL('helmet/', src);
const helmetDist = new URL('helmet/', dist);
mkdirSync(helmetDist, { recursive: true });
copyFileSync(new URL('UPSTREAM.md', helmet), new URL('UPSTREAM.md', helmetDist));

function compile(name, entry, options) {
  const source = new URL(name + '/', src);
  const output = new URL(name + '/', dist);
  execFileSync(
    process.execPath,
    [
      require.resolve('typescript/bin/tsc'),
      '--target',
      'ES2022',
      '--declaration',
      '--skipLibCheck',
      '--esModuleInterop',
      '--noEmitOnError',
      '--rootDir',
      fileURLToPath(source),
      '--outDir',
      fileURLToPath(output),
      ...options,
      fileURLToPath(new URL(entry, source)),
    ],
    { stdio: 'inherit' },
  );
}

compile('helmet', 'index.ts', [
  '--module',
  'NodeNext',
  '--moduleResolution',
  'NodeNext',
  '--strict',
]);
for (const name of ['index.js', 'index.d.ts']) {
  copyFileSync(new URL('../src/' + name, import.meta.url), new URL(name, dist));
}
