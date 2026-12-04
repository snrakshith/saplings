import { lstatSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

for (const legacy of ['starter', 'examples', 'deploy', 'infra'])
  assert.throws(() => lstatSync(legacy), { code: 'ENOENT' });
assert.ok(lstatSync('templates/starter').isDirectory());
assert.ok(lstatSync('templates/starter/examples').isDirectory());
assert.ok(lstatSync('packages/infra').isDirectory());
const manifest = JSON.parse(readFileSync('templates/starter-assets.json', 'utf8'));
for (const path of manifest.files)
  assert.ok(
    lstatSync(
      path.startsWith('deploy/helm/')
        ? 'packages/infra/' + path.slice('deploy/'.length)
        : 'templates/starter/' + path,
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
console.log('Canonical Starter exists; root aliases and duplicate infrastructure are absent.');
