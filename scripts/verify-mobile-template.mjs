import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const scratch = mkdtempSync(join(tmpdir(), 'saplings-mobile-acceptance-'));
const app = join(scratch, 'workspace');
const packs = join(scratch, 'packs');
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
function run(args, cwd = app) {
  execFileSync(pnpm, args, { cwd, stdio: 'inherit', timeout: 900000 });
}
try {
  mkdirSync(packs);
  execFileSync(
    process.execPath,
    [
      join(root, 'packages/cli/dist/index.js'),
      'create',
      '--template',
      'mobile-saas',
      '--name',
      'mobile-acceptance',
      '--path',
      app,
      '--confirm',
    ],
    { cwd: root, stdio: 'inherit' },
  );
  const packages = new Map(
    ['packages', 'packages/uikit']
      .flatMap((base) =>
        readdirSync(join(root, base), { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map(({ name }) => join(root, base, name)),
      )
      .filter((directory) => existsSync(join(directory, 'package.json')))
      .map((directory) => {
        const manifest = read(join(directory, 'package.json'));
        return [manifest.name, { directory, manifest }];
      }),
  );
  const selected = new Set();
  function collect(manifest) {
    for (const group of [
      manifest.dependencies,
      manifest.optionalDependencies,
      manifest.peerDependencies,
      manifest.devDependencies,
    ]) {
      for (const name of Object.keys(group ?? {})) {
        if (!name.startsWith('@saplings/') || selected.has(name)) continue;
        const entry = packages.get(name);
        assert.ok(entry && !entry.manifest.private, 'Missing publishable package: ' + name);
        selected.add(name);
        collect(entry.manifest);
      }
    }
  }
  for (const directory of ['', 'apps/mobile', 'apps/api', 'packages/domain'])
    collect(read(join(app, directory, 'package.json')));
  const overrides = {};
  for (const name of [...selected].sort()) {
    const { directory, manifest } = packages.get(name);
    run(['pack', '--pack-destination', packs], directory);
    const archive = join(packs, name.slice(1).replace('/', '-') + '-' + manifest.version + '.tgz');
    assert.ok(existsSync(archive), 'Missing local archive: ' + name);
    overrides[name] = 'file:' + archive;
  }
  const manifestPath = join(app, 'package.json');
  const manifest = read(manifestPath);
  manifest.pnpm = { ...manifest.pnpm, overrides: { ...manifest.pnpm?.overrides, ...overrides } };
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  // Fresh generated project has no lockfile. Resolve only in the disposable workspace.
  run(['install', '--no-frozen-lockfile']);
  run(['install', '--frozen-lockfile']);
  run(['--filter', './apps/mobile', 'test']);
  run(['--filter', './apps/mobile', 'typecheck']);
  run(['--filter', './apps/mobile', 'build']);
  for (const platform of ['android', 'ios'])
    assert.ok(existsSync(join(app, 'apps/mobile/dist', platform, 'index.bundle')));
  console.log(
    'Generated mobile workspace, package installation, regression tests and Metro bundles passed.',
  );
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
