import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const modules = [
  'client',
  'core',
  'forms',
  'hooks',
  'i18n',
  'react',
  'remote-config',
  'state',
  'storage',
  'support',
  'utils',
  'validation',
];
assert.equal(manifest.name, '@saplings/uikit');
for (const name of modules) {
  assert.ok(existsSync(join(root, 'src', name)), 'Missing source module: ' + name);
  assert.ok(!existsSync(join(root, name, 'package.json')), 'Nested manifest: ' + name);
}
assert.ok(!existsSync(join(root, 'validations', 'package.json')));
const retired = new Set([
  ...modules.filter((name) => !['core', 'utils'].includes(name)),
  'ui-core',
  'icons-core',
  'validations',
]);
for (const name of ['dependencies', 'devDependencies', 'optionalDependencies']) {
  for (const dependency of Object.keys(manifest[name] ?? {})) {
    assert.ok(
      !dependency.startsWith('@saplings/') || !retired.has(dependency.slice('@saplings/'.length)),
      'Old module dependency: ' + dependency,
    );
  }
}
function walk(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (entry.name === 'package.json') assert.fail('Nested package manifest: ' + path);
    else if (/\.[cm]?tsx?$/.test(entry.name)) {
      const content = readFileSync(path, 'utf8');
      assert.doesNotMatch(
        content,
        /['"]@saplings\/(?:ui-core|icons-core|client|forms|hooks|i18n|react|remote-config|state|storage|support|validations)(?:\/|['"])/,
        path,
      );
    }
  }
}
walk(join(root, 'src'));
console.log(
  'Verified one UI kit manifest, twelve source feature folders and no legacy internal workspace imports.',
);
