import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installIcons } from './native-icons.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const mobile = join(root, 'apps/mobile');
const android = join(mobile, 'android');
const ios = join(mobile, 'ios');
if (existsSync(android) && existsSync(ios)) {
  console.log('Native projects already exist; not overwriting them.');
  process.exit(0);
}
if (existsSync(android) || existsSync(ios))
  throw Error('Partial native project; resolve manually.');
const scratch = mkdtempSync(join(tmpdir(), 'saplings-native-'));
const target = join(scratch, 'SaplingsMobile');
try {
  const result = spawnSync(
    process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
    [
      'dlx',
      '@react-native-community/cli@20.0.0',
      'init',
      'SaplingsMobile',
      '--version',
      '0.88.1',
      '--directory',
      target,
      '--skip-install',
      '--install-pods',
      'false',
      '--skip-git-init',
      'true',
    ],
    { cwd: scratch, stdio: 'inherit', shell: process.platform === 'win32' },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error('React Native CLI initialization failed');
  for (const path of ['android', 'ios', 'Gemfile']) {
    if (!existsSync(join(target, path))) throw Error('Missing native asset: ' + path);
  }
  const name = JSON.parse(readFileSync(join(mobile, 'app.json'), 'utf8')).displayName;
  const strings = join(target, 'android/app/src/main/res/values/strings.xml');
  writeFileSync(
    strings,
    readFileSync(strings, 'utf8').replace(
      /(<string name="app_name">)[^<]*(<\/string>)/,
      '$1' + name + '$2',
    ),
  );
  installIcons(target);
  for (const path of ['android', 'ios', 'Gemfile'])
    cpSync(join(target, path), join(mobile, path), {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
  console.log('Native projects created. Review application IDs and signing before release.');
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
