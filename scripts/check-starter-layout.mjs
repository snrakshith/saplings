import { lstatSync, readFileSync, readlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

for (const legacy of ['starter', 'examples', 'deploy', 'infra'])
  assert.throws(() => lstatSync(legacy), { code: 'ENOENT' });
assert.ok(lstatSync('platforms/podium/templates/starter').isDirectory());
assert.ok(lstatSync('platforms/podium/templates/starter/examples').isDirectory());
assert.ok(lstatSync('packages/infra').isDirectory());
const manifest = JSON.parse(readFileSync('platforms/podium/templates/starter-assets.json', 'utf8'));
for (const path of manifest.files)
  assert.ok(
    lstatSync(
      path.startsWith('deploy/helm/')
        ? 'packages/infra/' + path.slice('deploy/'.length)
        : 'platforms/podium/templates/starter/' + path,
    ).isFile(),
    'Missing canonical asset: ' + path,
  );
const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0');
for (const legacy of ['starter', 'examples', 'deploy', 'infra'])
  assert.ok(!tracked.some((path) => path === legacy || path.startsWith(legacy + '/')));
for (const path of [
  'packages/infra/kubernetes/api.example.yaml',
  'packages/infra/operations/postgres-backup.sh',
  'packages/infra/operations/postgres-restore-drill.sh',
  'packages/infra/helm/sapling-quality/templates/runner.yaml',
])
  assert.ok(tracked.includes(path), 'Missing infrastructure asset: ' + path);
assert.ok(!tracked.includes('packages/infra/kubernetes/runner-cronjob.yaml'));
assert.ok(!tracked.some((path) => path.startsWith('templates/')));
// During the internal migration the only permitted old entry is the relative symlink.
// The final layout audit requires it to be absent.
if (tracked.includes('templates')) {
  assert.ok(lstatSync('templates').isSymbolicLink());
  assert.equal(readlinkSync('templates'), 'platforms/podium/templates');
} else {
  assert.throws(() => lstatSync('templates'), { code: 'ENOENT' });
}
assert.ok(tracked.includes('platforms/podium/templates/manifest.json'));
assert.ok(tracked.includes('platforms/podium/templates/starter/package.json'));
for (const old of ['platforms/podium/test', 'platforms/podium/fixtures']) {
  assert.throws(() => lstatSync(old), { code: 'ENOENT' });
  assert.ok(!tracked.some((path) => path === old || path.startsWith(old + '/')));
}
assert.ok(lstatSync('platforms/podium/tests').isDirectory());
assert.ok(lstatSync('platforms/podium/tests/fixtures').isDirectory());
assert.ok(tracked.includes('platforms/podium/tests/fixtures/project-self-service-crash.mjs'));
console.log('Canonical Podium Starter and consolidated test directories verified.');
