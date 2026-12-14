import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readdirSync, readFileSync, lstatSync } from 'node:fs';
import { dirname, join, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { modules } from '../shared/modules.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const runtimeRoots = ['ui', 'server', 'shared'];
const forbiddenRoots = ['reference', 'legacy', 'atlas', 'apps', 'platforms', 'ports'];
const manifest = JSON.parse(readFileSync(join(root, 'docs/source-baseline.json'), 'utf8'));

function filesUnder(path) {
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const child = join(path, entry.name);
    assert.ok(!lstatSync(child).isSymbolicLink(), 'Runtime symlink: ' + child);
    return entry.isDirectory() ? (entry.name === '_source' ? [] : filesUnder(child)) : [child];
  });
}

test('greenfield module registry exposes only native product metadata', () => {
  assert.deepEqual(modules.map((m) => m.id).sort(), manifest.products.map((m) => m.id).sort());
  for (const module of modules) {
    assert.deepEqual(Object.keys(module).sort(), ['id', 'name', 'scope', 'status']);
    assert.ok(['planned', 'partial', 'implemented'].includes(module.status));
  }
  assert.equal(manifest.products.reduce((sum, item) => sum + item.files, 0), 1890);
});

test('runtime has no duplicate platform trees or compatibility source paths', () => {
  for (const dir of forbiddenRoots) assert.ok(!existsSync(join(root, dir)), 'Unexpected SAP directory: ' + dir);
  const files = runtimeRoots.flatMap((dir) => filesUnder(join(root, dir)));
  for (const path of files.filter((file) => /\.(?:[cm]?[jt]s|[jt]sx)$/.test(file))) {
    const source = readFileSync(path, 'utf8');
    // Detect static and literal dynamic imports, export-from and require.
    const imports = source.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)['"]([^'"]+)['"]/g);
    for (const [, specifier] of imports) {
      if (!specifier.startsWith('.') && !isAbsolute(specifier)) continue;
      const target = resolve(dirname(path), specifier);
      const rel = relative(root, target);
      assert.ok(rel && !rel.startsWith('..') && !isAbsolute(rel), path + ' escapes SAP: ' + specifier);
      assert.ok(runtimeRoots.includes(rel.split(/[\\/]/)[0]), path + ' imports non-runtime source: ' + specifier);
      assert.ok(!rel.split(/[\\/]/).includes('_source'), path + ' imports unadapted source: ' + specifier);
    }
    assert.doesNotMatch(source, /(?:sap\/reference\/|apps\/siza\/|platforms\/(?:atlas|podium|harbor|kingsmen|pulse|kubera)\/)/, 'Legacy path in ' + path);
    assert.doesNotMatch(source, /\b(?:node:child_process|http-proxy(?:-middleware)?)\b/, 'Legacy process/proxy dependency in ' + path);
  }
});

test('standalone package has one runtime and no legacy workspace dependencies', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.workspaces, undefined);
  assert.equal(pkg.scripts.start, pkg.scripts.server);
  for (const version of Object.values({ ...pkg.dependencies, ...pkg.devDependencies })) {
    assert.doesNotMatch(version, /^(?:file:|link:|workspace:)/);
  }
});
