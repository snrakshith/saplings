import { test } from 'vitest';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  packageArchitecture,
  contextSvg,
  componentsSvg,
  writePackageArchitecture,
} from '../scripts/package-architecture.mjs';

test('every workspace package has evidence-derived architecture and valid SVG content', () => {
  const packages = packageArchitecture();
  const names = new Set(packages.map((pkg) => pkg.name));
  assert.ok(names.has('types'));
  assert.ok(names.has('infra'));
  for (const pkg of packages) {
    assert.ok(existsSync('docs/sites/packages/' + pkg.name + '.mdx'));
    assert.match(contextSvg(pkg), /<svg xmlns=/);
    assert.match(componentsSvg(pkg), /<desc id="desc">/);
    assert.doesNotMatch(contextSvg(pkg) + componentsSvg(pkg), /<script\b/i);
  }
  const shared = packages.find((pkg) => pkg.name === 'types');
  assert.deepEqual(shared.dependencies, []);
  assert.ok(shared.consumers.includes('@saplings/ui-core'));
  assert.ok(shared.consumers.includes('@saplings/hooks'));
  assert.ok(shared.consumers.includes('@saplings/sdk'));
});

test('site preparation generates both diagrams and links for every guide', () => {
  const destination = mkdtempSync(join(tmpdir(), 'saplings-diagrams-'));
  try {
    mkdirSync(join(destination, 'packages'));
    mkdirSync(join(destination, 'architecture'));
    writeFileSync(join(destination, 'architecture/package-diagrams.mdx'), '# Directory\n');
    const packages = packageArchitecture();
    for (const { name } of packages)
      writeFileSync(
        join(destination, 'packages', name + '.mdx'),
        '---\ntitle: "Test"\n---\n\nExample\n',
      );
    assert.equal(writePackageArchitecture(destination), packages.length);
    for (const { name } of packages) {
      const page = readFileSync(join(destination, 'packages', name + '.mdx'), 'utf8');
      for (const kind of ['context', 'components']) {
        const relative = 'assets/architecture/' + name + '-' + kind + '.svg';
        assert.ok(existsSync(join(destination, relative)));
        assert.ok(page.includes('/' + relative));
      }
      assert.ok(page.includes('## Architecture'));
      assert.ok(page.includes('Example'));
    }
  } finally {
    rmSync(destination, { recursive: true, force: true });
  }
});
