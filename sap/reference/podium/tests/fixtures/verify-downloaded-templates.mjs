// Explicit local engineering acceptance; never called by a Console request.
// Requires built workspace packages, pnpm and the configured package registry.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSourceArchive, createConsoleToolRunner } from '../../../../packages/mcp/dist/index.js';
import { consoleScaffoldSnapshot } from '../../../../scripts/console-scaffolds.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const profiles = ['node', 'react', 'project-management', 'mobile-saas'];
const requested = process.argv.slice(2);
assert.ok(
  requested.length === 1 && (requested[0] === 'all' || profiles.includes(requested[0])),
  'Usage: node console/fixtures/verify-downloaded-templates.mjs node|react|project-management|mobile-saas|all',
);
const run = createConsoleToolRunner(consoleScaffoldSnapshot(root));
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
const pkgDirs = new Map(
  readdirSync(join(root, 'packages'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(root, 'packages', entry.name))
    .filter((dir) => existsSync(join(dir, 'package.json')))
    .map((dir) => {
      const manifest = read(join(dir, 'package.json'));
      return [manifest.name, { dir, manifest }];
    }),
);
const call = (args, cwd) => execFileSync(pnpm, args, { cwd, stdio: 'inherit', timeout: 600000 });
const results = [];
for (const profile of requested[0] === 'all' ? profiles : requested) {
  const scratch = mkdtempSync(join(tmpdir(), 'saplings-download-'));
  try {
    const plan =
      profile === 'mobile-saas'
        ? await run('create_category_application', {
            name: 'batch21-fixture',
            category: profile,
            foundation: 'local',
          })
        : await run('create_application', { name: 'batch21-fixture', profile });
    const artifact = createSourceArchive(plan);
    const tar = join(scratch, 'source.tar');
    const app = join(scratch, 'app');
    const packs = join(scratch, 'packs');
    mkdirSync(app);
    mkdirSync(packs);
    writeFileSync(tar, artifact.archive);
    execFileSync('tar', ['-xf', tar, '-C', app], { timeout: 10000 });
    const manifest = read(join(app, 'saplings-source-manifest.json'));
    assert.deepEqual(manifest, artifact.manifest);
    assert.equal(hash(JSON.stringify(plan)), manifest.planSha256);
    for (const file of manifest.files)
      assert.equal(hash(readFileSync(join(app, file.path))), file.sha256, file.path);
    const manifests =
      profile === 'project-management'
        ? ['backend/package.json', 'frontend/package.json']
        : profile === 'mobile-saas'
          ? [
              'package.json',
              'apps/api/package.json',
              'apps/mobile/package.json',
              'packages/domain/package.json',
            ]
          : ['package.json'];
    const selected = new Set();
    function collect(pkg) {
      for (const group of [
        pkg.dependencies,
        pkg.optionalDependencies,
        pkg.peerDependencies,
        pkg.devDependencies,
      ]) {
        for (const name of Object.keys(group ?? {})) {
          if (!name.startsWith('@saplings/') || selected.has(name)) continue;
          const entry = pkgDirs.get(name);
          assert.ok(
            entry && !entry.manifest.private,
            'Missing publishable workspace package: ' + name,
          );
          selected.add(name);
          collect(entry.manifest);
        }
      }
    }
    manifests.forEach((path) => collect(read(join(app, path))));
    // Same local-packing approach as scripts/verify-mobile-template.mjs.
    // The source artifact above is unchanged; only disposable manifest overlays
    // redirect exact-version dependencies to locally built package archives.
    const overrides = {};
    for (const name of [...selected].sort()) {
      const { dir, manifest: pkg } = pkgDirs.get(name);
      call(['pack', '--pack-destination', packs], dir);
      const packed = join(packs, name.slice(1).replace('/', '-') + '-' + pkg.version + '.tgz');
      assert.ok(existsSync(packed), 'Missing pack: ' + name);
      overrides[name] = 'file:' + packed;
    }
    const installDirs = profile === 'project-management' ? ['backend', 'frontend'] : [''];
    const locks = [];
    for (const directory of installDirs) {
      const cwd = resolve(app, directory);
      const pkgPath = join(cwd, 'package.json');
      const pkg = read(pkgPath);
      pkg.pnpm = { ...pkg.pnpm, overrides: { ...pkg.pnpm?.overrides, ...overrides } };
      writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
      // Resolve once in the private fixture; the second install must use the
      // exact generated lock without updating it. Not a published source lock.
      call(['install', '--lockfile-only', '--no-frozen-lockfile', '--ignore-scripts'], cwd);
      const lock = join(cwd, 'pnpm-lock.yaml');
      const digest = hash(readFileSync(lock));
      call(['install', '--frozen-lockfile', '--ignore-scripts'], cwd);
      assert.equal(hash(readFileSync(lock)), digest, 'Frozen install modified lockfile');
      locks.push({ directory: directory || '.', sha256: digest });
    }
    if (profile === 'node') {
      call(['test'], app);
    } else if (profile === 'react') {
      call(['build'], app);
      assert.ok(existsSync(join(app, 'dist/index.html')));
    } else if (profile === 'project-management') {
      call(['test'], join(app, 'backend'));
      call(['build'], join(app, 'frontend'));
      assert.ok(existsSync(join(app, 'frontend/dist/index.html')));
    } else {
      call(['--filter', './apps/mobile', 'test'], app);
      call(['--filter', './apps/mobile', 'typecheck'], app);
      call(['--filter', './apps/mobile', 'build'], app);
      for (const platform of ['android', 'ios'])
        assert.ok(existsSync(join(app, 'apps/mobile/dist', platform, 'index.bundle')), platform);
    }
    results.push({
      profile,
      sourceSha256: artifact.sha256,
      locks,
      accepted: true,
      qualification: 'local packed packages and fresh frozen fixture lock; native JS bundle only',
    });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
console.log(JSON.stringify(results, null, 2));
