import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
/** CycloneDX 1.6 dependency graph from the installed frozen pnpm production dependency tree.
 * This is not a container/image or OS-package SBOM. Fail closed on missing version/graph data. */
export function buildDeliverySbom(tree, commit) {
  if (!Array.isArray(tree) || tree.length !== 1 || !/^[a-f0-9]{40}$/.test(commit))
    throw Error('Expected one Podium dependency tree and Git commit.');
  const root = tree[0],
    components = new Map(),
    edges = new Map(),
    active = new Set();
  let visits = 0;
  const encode = (s) => encodeURIComponent(s).replace(/%2F/g, '/');
  function walk(node, name, depth) {
    if (++visits > 100000 || depth > 100 || !node || typeof node !== 'object')
      throw Error('Dependency graph exceeds budget.');
    const actual = node.name ?? name,
      version = node.version;
    if (
      typeof actual !== 'string' ||
      !/^(@[a-z0-9_.-]+\/)?[a-z0-9_.-]+$/i.test(actual) ||
      typeof version !== 'string' ||
      !version ||
      version.length > 200 ||
      /[\x00-\x20]/.test(version)
    )
      throw Error('Incomplete dependency identity.');
    const purl = 'pkg:npm/' + encode(actual) + '@' + encode(version),
      ref = purl;
    if (!components.has(ref))
      components.set(ref, {
        type: depth === 0 ? 'application' : 'library',
        'bom-ref': ref,
        name: actual,
        version,
        purl,
      });
    if (!edges.has(ref)) edges.set(ref, new Set());
    if (active.has(ref)) return ref;
    active.add(ref);
    for (const field of ['dependencies', 'optionalDependencies']) {
      const deps = node[field] ?? {};
      if (typeof deps !== 'object' || Array.isArray(deps))
        throw Error('Invalid dependency collection.');
      for (const [n, child] of Object.entries(deps)) edges.get(ref).add(walk(child, n, depth + 1));
    }
    active.delete(ref);
    return ref;
  }
  const rootRef = walk(root, root.name, 0),
    rootComponent = components.get(rootRef);
  components.delete(rootRef);
  const dependencies = [...edges]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([ref, children]) => ({ ref, dependsOn: [...children].sort() }));
  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.6',
    serialNumber: 'urn:uuid:' + randomUUID(),
    version: 1,
    metadata: {
      timestamp: new Date().toISOString(),
      component: rootComponent,
      properties: [
        { name: 'saplings:git:commit', value: commit },
        { name: 'saplings:sbom:scope', value: 'installed-production-npm-graph' },
      ],
    },
    components: [...components.values()].sort((a, b) => a['bom-ref'].localeCompare(b['bom-ref'])),
    dependencies,
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const raw = execFileSync(
    'pnpm',
    ['--filter', '@saplings/console', 'list', '--prod', '--depth', 'Infinity', '--json'],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  const sbom = buildDeliverySbom(JSON.parse(raw), commit),
    out = resolve(process.argv[2] ?? 'quality-results/podium-delivery-sbom.json'),
    data = JSON.stringify(sbom, null, 2) + '\n';
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, data);
  writeFileSync(out + '.sha256', createHash('sha256').update(data).digest('hex') + '\n');
  console.log('Podium production dependency SBOM: ' + sbom.components.length + ' components.');
}
