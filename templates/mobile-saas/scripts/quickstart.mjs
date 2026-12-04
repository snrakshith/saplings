import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const env = join(root, 'apps/api/.env');
if (!existsSync(env)) {
  const token = () => randomBytes(32).toString('base64url');
  writeFileSync(env, 'DEMO_OWNER_TOKEN=' + token() + '\nDEMO_VIEWER_TOKEN=' + token() + '\n', {
    flag: 'wx',
    mode: 0o600,
  });
}
console.log('Local grants: apps/api/.env (never commit or copy to mobile environment variables).');
if (!process.argv.includes('--prepare-only')) {
  const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
  function run(args) {
    const result = spawnSync(pnpm, args, {
      cwd: root,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
  run(['native:init']);
  run(['install', ...(existsSync(join(root, 'pnpm-lock.yaml')) ? ['--frozen-lockfile'] : [])]);
  if (!process.argv.includes('--install-only')) {
    if (process.argv.includes('--with-api')) run(['dev']);
    else run(['--filter', './apps/mobile', 'dev']);
  }
}
