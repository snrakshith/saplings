import { lstatSync, readFileSync, readlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

assert.throws(() => lstatSync('starter'), { code: 'ENOENT' });
assert.ok(lstatSync('templates/starter').isDirectory());
assert.equal(readlinkSync('examples'), 'templates/starter/examples');
const manifest = JSON.parse(readFileSync('templates/starter-assets.json', 'utf8'));
for (const path of manifest.files)
  assert.ok(lstatSync('templates/starter/' + path).isFile(), 'Missing canonical asset: ' + path);
const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0');
assert.ok(!tracked.some((path) => path === 'starter' || path.startsWith('starter/')));
console.log('Canonical Starter exists; root compatibility alias is absent.');
