import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&apos;',
      })[char],
  );
const safeName = /^[a-z0-9][a-z0-9-]*$/;
const short = (value, max = 34) => (value.length > max ? value.slice(0, max - 1) + '…' : value);

/** Exact workspace declarations, not inferred runtime data flow. */
export function packageArchitecture(root = '.') {
  const top = readdirSync(join(root, 'packages'), { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() && existsSync(join(root, 'packages', entry.name, 'package.json')),
    )
    .filter(({ name }) => name !== 'xlox-ui')
    .map(({ name }) => name);
  const nested = readdirSync(join(root, 'packages/uikit'), { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() && existsSync(join(root, 'packages/uikit', entry.name, 'package.json')),
    )
    .map(({ name }) => 'uikit/' + name);
  const packages = [...top, ...nested]
    .map((path) => {
      const name = path.split('/').at(-1);
      assert.match(name, safeName);
      const directory = join(root, 'packages', path);
      const manifest = readJson(join(directory, 'package.json'));
      assert.equal(manifest.name, '@saplings/' + name);
      const source = existsSync(join(directory, 'src'))
        ? readdirSync(join(directory, 'src'), { withFileTypes: true })
            .filter((entry) => entry.isDirectory() || /\.[cm]?tsx?$/.test(entry.name))
            .map((entry) => entry.name + (entry.isDirectory() ? '/' : ''))
            .sort()
        : [];
      const dependencies = Object.entries({
        ...Object.fromEntries(
          Object.keys(manifest.peerDependencies ?? {}).map((key) => [key, 'peer']),
        ),
        ...Object.fromEntries(
          Object.keys(manifest.optionalDependencies ?? {}).map((key) => [key, 'optional']),
        ),
        ...Object.fromEntries(
          Object.keys(manifest.dependencies ?? {}).map((key) => [key, 'dependency']),
        ),
      }).sort(([a], [b]) => a.localeCompare(b));
      return { name, manifest, source, dependencies, consumers: [] };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const known = new Map(packages.map((pkg) => [pkg.manifest.name, pkg]));
  const applications = [
    'platforms/podium',
    'templates/starter',
    'templates/starter/backend',
    'templates/starter/frontend',
  ]
    .filter((path) => existsSync(join(root, path, 'package.json')))
    .map((path) => {
      const manifest = readJson(join(root, path, 'package.json'));
      return {
        name: path,
        dependencies: Object.keys({
          ...manifest.dependencies,
          ...manifest.peerDependencies,
          ...manifest.optionalDependencies,
        }),
      };
    });
  for (const pkg of packages) {
    for (const [dependency] of pkg.dependencies) {
      if (dependency.startsWith('@saplings/')) {
        assert.ok(known.has(dependency), 'Unknown workspace dependency ' + dependency);
        known.get(dependency).consumers.push(pkg.manifest.name);
      }
    }
  }
  for (const app of applications)
    for (const dependency of app.dependencies)
      if (known.has(dependency)) known.get(dependency).consumers.push(app.name);
  for (const pkg of packages) pkg.consumers.sort();
  return packages;
}

function svg(title, description, body, height = 360) {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 ' +
    height +
    '" role="img" aria-labelledby="title desc">' +
    '<title id="title">' +
    escape(title) +
    '</title><desc id="desc">' +
    escape(description) +
    '</desc>' +
    '<rect width="960" height="' +
    height +
    '" rx="20" fill="#f5f8f7"/>' +
    '<defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#54766b"/></marker></defs>' +
    '<g font-family="Arial, sans-serif" fill="#173b32">' +
    '<text x="32" y="35" font-size="21" font-weight="700">' +
    escape(title) +
    '</text>' +
    body +
    '</g></svg>\n'
  );
}
const text = (x, y, value, size = 14, color = '#173b32') =>
  '<text x="' +
  x +
  '" y="' +
  y +
  '" font-size="' +
  size +
  '" fill="' +
  color +
  '">' +
  escape(value) +
  '</text>';
const box = (x, y, w, h, fill = '#ffffff', stroke = '#b7cec5') =>
  '<rect x="' +
  x +
  '" y="' +
  y +
  '" width="' +
  w +
  '" height="' +
  h +
  '" rx="10" fill="' +
  fill +
  '" stroke="' +
  stroke +
  '"/>';
const line = (x1, y1, x2, y2) =>
  '<path d="M' +
  x1 +
  ' ' +
  y1 +
  'L' +
  x2 +
  ' ' +
  y2 +
  '" stroke="#54766b" stroke-width="2" fill="none" marker-end="url(#arrow)"/>';
function displayList(values, max = 7) {
  return values.length > max
    ? [...values.slice(0, max), '+' + (values.length - max) + ' more; see table']
    : values;
}
export function contextSvg(pkg) {
  const inbound = displayList(pkg.consumers);
  const outbound = displayList(
    pkg.dependencies.map(([name, kind]) => name + (kind === 'dependency' ? '' : ' (' + kind + ')')),
  );
  let body =
    text(32, 65, 'Declared consumers') +
    text(366, 65, 'Published package') +
    text(666, 65, 'Declared dependencies');
  body +=
    box(24, 78, 280, 236) + box(350, 130, 260, 106, '#d9eee5', '#558a75') + box(656, 78, 280, 236);
  body +=
    text(367, 165, short(pkg.manifest.name, 29), 18) +
    text(367, 192, 'v' + pkg.manifest.version, 14);
  body += text(
    367,
    216,
    Object.keys(pkg.manifest.exports ?? { '.': 1 }).length + ' public export paths',
    13,
  );
  body += line(304, 183, 350, 183) + line(610, 183, 656, 183);
  for (const [i, value] of (inbound.length
    ? inbound
    : ['No declared workspace consumer']
  ).entries())
    body += text(38, 107 + i * 25, short(value));
  for (const [i, value] of (outbound.length ? outbound : ['No declared dependencies']).entries())
    body += text(670, 107 + i * 25, short(value));
  body += text(
    32,
    340,
    'Arrows represent package declarations, not observed calls or deployment topology.',
    13,
    '#45665b',
  );
  return svg(
    pkg.manifest.name + ' · context',
    'Consumers: ' +
      pkg.consumers.join(', ') +
      '; dependencies: ' +
      pkg.dependencies.map(([name, kind]) => name + ' ' + kind).join(', '),
    body,
  );
}
export function componentsSvg(pkg) {
  const exports = Object.keys(pkg.manifest.exports ?? { '.': 1 });
  const components = displayList(pkg.source, 11);
  const height = 110 + Math.max(1, Math.ceil(components.length / 3)) * 65 + 55;
  let body = text(
    32,
    62,
    'Public exports (' + exports.length + ') · source modules (' + pkg.source.length + ')',
    15,
  );
  for (const [i, label] of (components.length ? components : ['No src directory']).entries()) {
    const x = 24 + (i % 3) * 310,
      y = 83 + Math.floor(i / 3) * 65;
    body += box(x, y, 292, 49) + text(x + 12, y + 30, short(label, 35));
  }
  body += text(
    32,
    height - 22,
    'Inventory of immediate source entries; internal calls are not inferred.',
    13,
    '#45665b',
  );
  return svg(
    pkg.manifest.name + ' · source components',
    'Source entries: ' + pkg.source.join(', ') + '; exports: ' + exports.join(', '),
    body,
    height,
  );
}

export function writePackageArchitecture(destination, root = '.') {
  const packages = packageArchitecture(root);
  const directory = join(destination, 'assets', 'architecture');
  mkdirSync(directory, { recursive: true });
  for (const pkg of packages) {
    const prefix = '/assets/architecture/' + pkg.name;
    writeFileSync(join(directory, pkg.name + '-context.svg'), contextSvg(pkg));
    writeFileSync(join(directory, pkg.name + '-components.svg'), componentsSvg(pkg));
    const path = join(destination, 'packages', pkg.name + '.mdx');
    const guide = readFileSync(path, 'utf8');
    const rows = pkg.dependencies.map(([name, kind]) => '| ' + name + ' | ' + kind + ' |');
    const architecture = [
      '',
      '## Technical architecture',
      '',
      '![Declared package consumers and dependencies](' + prefix + '-context.svg)',
      '',
      '![Source component inventory](' + prefix + '-components.svg)',
      '',
      ...(pkg.name === 'infra'
        ? [
            '[Explore the eight operational architecture diagrams](/architecture/infrastructure).',
            '',
          ]
        : []),
      '### Integration points',
      '',
      'Declared workspace consumers: ' + (pkg.consumers.join(', ') || 'None') + '.',
      '',
      '| Dependency | Declaration |',
      '| --- | --- |',
      ...(rows.length ? rows : ['| None | — |']),
      '',
      '### Key source modules',
      '',
      pkg.source.length
        ? pkg.source.map((value) => '`' + value + '`').join(', ')
        : 'No immediate source modules.',
      '',
      'These diagrams are generated from this checkout; they do not assert runtime call order. See the [architecture directory](/architecture/package-diagrams) for the full visual catalog.',
      '',
    ].join('\n');
    // Lead with the curated integration architecture; keep source inventories in the technical reference.
    const marker = guide.indexOf('\n---\n', 4);
    assert.ok(marker > 0, 'Missing guide frontmatter: ' + pkg.name);
    const capability = 'assets/capabilities/' + pkg.name + '.svg';
    const overview = existsSync(join(destination, capability))
      ? `## Architecture overview\n\n![${pkg.manifest.name} component and integration architecture](/${capability})\n\n`
      : '';
    writeFileSync(
      path,
      guide.slice(0, marker + 5) +
        '\n' +
        overview +
        guide
          .slice(marker + 5)
          .trimStart()
          .trimEnd() +
        '\n' +
        architecture,
    );
  }
  const index = join(destination, 'architecture', 'package-diagrams.mdx');
  writeFileSync(
    index,
    readFileSync(index, 'utf8').trimEnd() +
      '\n\n| Package | Source modules | Declared dependencies |\n| --- | --- | --- |\n' +
      packages
        .map(
          (pkg) =>
            '| [' +
            pkg.manifest.name +
            '](/packages/' +
            pkg.name +
            ') | ' +
            pkg.source.length +
            ' | ' +
            pkg.dependencies.length +
            ' |',
        )
        .join('\n') +
      '\n',
  );
  return packages.length;
}
