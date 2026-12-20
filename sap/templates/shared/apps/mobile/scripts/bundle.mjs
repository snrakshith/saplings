import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const cli = fileURLToPath(new URL('../node_modules/react-native/cli.js', import.meta.url));
for (const platform of ['android', 'ios']) {
  mkdirSync(new URL('../dist/' + platform + '/', import.meta.url), { recursive: true });
  const result = spawnSync(
    process.execPath,
    [
      cli,
      'bundle',
      '--platform',
      platform,
      '--dev',
      'false',
      '--entry-file',
      'index.js',
      '--bundle-output',
      'dist/' + platform + '/index.bundle',
      '--assets-dest',
      'dist/' + platform,
    ],
    { cwd, stdio: 'inherit' },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
