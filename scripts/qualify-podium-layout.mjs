import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const steps = [
  ['node', 'scripts/podium-layout-audit.mjs', '--check'],
  ['node', 'scripts/check-starter-layout.mjs'],
  ['pnpm', 'install', '--frozen-lockfile'],
  ['pnpm', 'run', 'build'],
  ['pnpm', 'run', 'build:console'],
  ['pnpm', 'run', 'build:starter'],
  ['pnpm', 'run', 'format:check'],
  ['pnpm', 'run', 'lint'],
  ['pnpm', 'run', 'test:console:fixtures'],
  ['pnpm', '--filter', '@saplings/console', 'run', 'test:engineering:node'],
  ['pnpm', '--filter', '@saplings/console', 'run', 'test:storage-broker'],
  ['pnpm', 'run', 'verify:starter'],
  ['pnpm', '--filter', '@saplings/console', 'run', 'test:project-self-service:browser'],
  ['pnpm', 'test'],
];

for (const [command, ...args] of steps) {
  console.log('\n> ' + [command, ...args].join(' '));
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    console.error('Qualification stopped at: ' + [command, ...args].join(' '));
    process.exit(result.status ?? 1);
  }
}
console.log('Podium layout qualification commands passed.');
