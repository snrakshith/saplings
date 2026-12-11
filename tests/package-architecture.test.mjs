import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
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
  assert.ok(shared.consumers.includes('@saplings/uikit'));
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
      assert.ok(page.includes('## Technical architecture'));
      assert.ok(page.includes('Example'));
    }
  } finally {
    rmSync(destination, { recursive: true, force: true });
  }
});

test('checked-in operational diagrams are accessible, linked and preserved by package staging', () => {
  const source = 'docs/sites';
  const directory = join(source, 'assets', 'architecture');
  const packages = packageArchitecture();
  const referenced = new Set();
  const destination = mkdtempSync(join(tmpdir(), 'saplings-operational-'));
  try {
    mkdirSync(join(destination, 'packages'));
    mkdirSync(join(destination, 'architecture'));
    mkdirSync(join(destination, 'assets', 'architecture'), { recursive: true });
    mkdirSync(join(destination, 'assets', 'capabilities'), { recursive: true });
    writeFileSync(join(destination, 'architecture/package-diagrams.mdx'), '# Directory\n');
    for (const name of readdirSync(directory).filter((file) => file.endsWith('.svg'))) {
      const svg = readFileSync(join(directory, name), 'utf8');
      assert.match(name, /^[a-z0-9-]+\.svg$/);
      assert.match(svg, /<svg\b[^>]*role="img"[^>]*aria-labelledby="title desc"/);
      assert.match(svg, /<title id="title">[^<]+<\/title>/);
      assert.match(svg, /<desc id="desc">[^<]+<\/desc>/);
      assert.doesNotMatch(svg, /<(?:script|foreignObject)\b|\son\w+\s*=/i);
      writeFileSync(join(destination, 'assets', 'architecture', name), svg);
    }
    const priority = new Set(['kingsman', 'harbor', 'miner']);
    const moduleGuides = ['uikit', 'sdk-domains'].flatMap((group) =>
      readdirSync(join(source, group))
        .filter((file) => file.endsWith('.mdx'))
        .map((file) => ({ name: file.slice(0, -4), path: join(group, file) })),
    );
    const guides = [
      ...packages.map(({ name }) => ({ name, path: join('packages', name + '.mdx') })),
      ...moduleGuides,
    ];
    for (const group of ['uikit', 'sdk-domains']) mkdirSync(join(destination, group));
    for (const { name, path } of guides) {
      const guide = readFileSync(join(source, path), 'utf8');
      const links = [
        ...guide.matchAll(/!\[([^\]]+)\]\(\/assets\/architecture\/([a-z0-9-]+\.svg)\)/g),
      ];
      if (priority.has(name)) assert.ok(links.length >= 3, name);
      for (const [, alt, asset] of links) {
        assert.ok(alt.trim());
        assert.ok(asset.startsWith(name + '-'), asset);
        assert.ok(existsSync(join(directory, asset)), asset);
        referenced.add(asset);
      }
      const capability = name + '.svg';
      const capabilityPath = join(source, 'assets', 'capabilities', capability);
      assert.ok(existsSync(capabilityPath), name + ' is missing its architecture overview');
      const visual = readFileSync(capabilityPath, 'utf8');
      assert.match(visual, /<svg\b[^>]*role="img"[^>]*aria-labelledby="title desc"/);
      assert.match(visual, /<title id="title">[^<]+ architecture<\/title>/);
      assert.match(visual, /<desc id="desc">[^<]+<\/desc>/);
      assert.match(visual, /<rect[^>]+fill="#ffffff"/);
      assert.match(visual, /marker-end="url\(#arrow\)"/);
      assert.match(visual, /Ownership &amp; integration boundary/);
      assert.match(visual, /Conceptual integration view/);
      const blocks = [...visual.matchAll(/data-architecture-block="(\d+)"/g)].map((match) =>
        Number(match[1]),
      );
      const flows = [...visual.matchAll(/data-flow="(\d+)"/g)].map((match) => Number(match[1]));
      assert.ok(blocks.length >= 5 && blocks.length <= 10, name);
      assert.deepEqual(
        blocks,
        Array.from({ length: blocks.length }, (_, index) => index + 1),
      );
      assert.ok(flows.length >= blocks.length - 1, name);
      assert.deepEqual(
        flows,
        Array.from({ length: flows.length }, (_, index) => index + 1),
      );
      assert.match(visual, new RegExp(String(blocks.length) + ' architecture blocks'));
      assert.match(visual, /Flow reference/);
      if (['harbor', 'kingsman', 'miner', 'infra', 'sdk', 'adapters'].includes(name)) {
        assert.equal(blocks.length, 10, name);
      }
      assert.doesNotMatch(visual, /<(?:script|foreignObject)\b|\son\w+\s*=/i);
      writeFileSync(join(destination, 'assets', 'capabilities', capability), visual);
      writeFileSync(join(destination, path), guide);
    }
    const overviewAssets = readdirSync(join(source, 'assets', 'capabilities'))
      .filter((name) => name.endsWith('.svg'))
      .sort();
    assert.deepEqual(overviewAssets, [...new Set(guides.map(({ name }) => name + '.svg'))].sort());
    const infra = readFileSync(join(source, 'architecture/infrastructure.mdx'), 'utf8');
    for (const [, asset] of infra.matchAll(
      /!\[[^\]]+\]\(\/assets\/architecture\/([a-z0-9-]+\.svg)\)/g,
    )) {
      assert.ok(existsSync(join(directory, asset)), asset);
      referenced.add(asset);
    }
    const staticAssets = readdirSync(directory)
      .filter((name) => name.endsWith('.svg'))
      .sort();
    assert.deepEqual([...referenced].sort(), staticAssets);
    assert.ok(staticAssets.length >= 63);
    writePackageArchitecture(destination);
    for (const { name } of packages) {
      const path = join('packages', name + '.mdx');
      const original = readFileSync(join(source, path), 'utf8');
      const staged = readFileSync(join(destination, path), 'utf8');
      assert.ok(staged.includes('/assets/capabilities/' + name + '.svg'));
      assert.ok(staged.includes('## Architecture overview'));
      assert.ok(
        staged.indexOf('## Architecture overview') < staged.indexOf('## Technical architecture'),
      );
      assert.equal(
        readFileSync(join(destination, 'assets', 'capabilities', name + '.svg'), 'utf8'),
        readFileSync(join(source, 'assets', 'capabilities', name + '.svg'), 'utf8'),
      );
      for (const [link, , asset] of original.matchAll(
        /!\[([^\]]+)\]\(\/assets\/architecture\/([a-z0-9-]+\.svg)\)/g,
      )) {
        assert.ok(staged.includes(link));
        assert.equal(
          readFileSync(join(destination, 'assets', 'architecture', asset), 'utf8'),
          readFileSync(join(directory, asset), 'utf8'),
        );
      }
    }
  } finally {
    rmSync(destination, { recursive: true, force: true });
  }
});
