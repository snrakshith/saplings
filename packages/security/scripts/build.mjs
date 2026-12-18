import { execFileSync } from 'node:child_process';
import { cpSync, copyFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const src = new URL('../src/', import.meta.url);
const dist = new URL('../dist/', import.meta.url);
rmSync(dist, { recursive: true, force: true });
execFileSync(
  process.execPath,
  [
    require.resolve('typescript/bin/tsc'),
    '-p',
    fileURLToPath(new URL('../tsconfig.json', import.meta.url)),
  ],
  { stdio: 'inherit' },
);
for (const name of ['bcrypt', 'cors', 'dompurify', 'jwt']) {
  cpSync(new URL(name + '/', src), new URL(name + '/', dist), { recursive: true });
}
copyFileSync(new URL('helmet/UPSTREAM.md', src), new URL('helmet/UPSTREAM.md', dist));
