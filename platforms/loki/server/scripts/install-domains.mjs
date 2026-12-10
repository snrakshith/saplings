import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { domains } from '../src/domains.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
for (const domain of domains.filter(d => d.id !== 'platform')) {
  const cwd = path.resolve(root, domain.cwd);
  const command = existsSync(path.join(cwd, 'package-lock.json')) ? 'ci' : 'install';
  const result = spawnSync(npm, [command, '--include=dev', '--workspaces=false'], { cwd, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
