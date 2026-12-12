import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { readFileSync, lstatSync } from 'node:fs';
import { resolve } from 'node:path';
const retired = [
  'martin/flow',
  'platforms/altair',
  'platforms/podium/runtime/flow',
  'platforms/podium/runtime/altair',
];
const current = ['platforms/podium/src/server/flow', 'platforms/podium/src/server/altair'];
const historical =
  /^(?:platforms\/podium\/docs\/(?:FLOW-ALTAIR-[^/]+\.md|reference\/.*\.md)|scripts\/podium-delivery-audit\.mjs|tests\/podium-delivery-audit\.test\.mjs)$/;
const isText =
  /\.(?:[cm]?[jt]sx?|json|ya?ml|toml|md|mdx|sh|bash|txt|xml|html|css|scss|tf|hcl|lock|properties|ini|conf|dockerfile|sql|graphql|gql|ps1|bat|cmd|py|rb|go|rs|java|kt|kts|gradle|swift|vue|svelte|jsonc|json5|csv|svg)$/i;
export function auditDeliveryPaths(files, read) {
  const oldPaths = [],
    references = [],
    unreadable = [],
    counts = Object.fromEntries(current.map((p) => [p, 0]));
  for (const file of files) {
    if (retired.some((p) => file === p || file.startsWith(p + '/'))) oldPaths.push(file);
    for (const root of current) if (file.startsWith(root + '/')) counts[root]++;
    if (
      historical.test(file) ||
      (!isText.test(file) &&
        !/(?:^|\/)(?:Dockerfile(?:\.[^/]+)?|Makefile|Jenkinsfile|Procfile|Gemfile|Brewfile|\.gitignore|\.dockerignore|\.npmrc)$/.test(
          file,
        ))
    )
      continue;
    let content;
    try {
      content = read(file);
    } catch {
      unreadable.push(file);
      continue;
    }
    if (content === null) {
      unreadable.push(file);
      continue;
    }
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++)
      for (const old of retired) {
        const escaped = old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (
          new RegExp('(^|[^a-zA-Z0-9_-])' + escaped + '(?=$|[^a-zA-Z0-9_-])').test(
            lines[i].replace(/\\/g, '/'),
          )
        )
          references.push({ file, line: i + 1, retired: old });
      }
  }
  return {
    trackedFiles: files.length,
    canonicalFiles: counts,
    oldPaths,
    references,
    unreadable,
    ok:
      !oldPaths.length &&
      !references.length &&
      !unreadable.length &&
      Object.values(counts).every((n) => n > 0),
  };
}
/** Strict parser for the canonical pnpm v9 lock importer block. The frozen install
 * remains the final lockfile validator; this checks active Podium ownership without
 * installing or importing the archived fixture dependencies. */
export function auditPodiumLock(lock, podium, files) {
  const lines = lock.split('\n'),
    start = lines.indexOf('  platforms/podium:'),
    errors = [],
    entries = new Map();
  if (start < 0)
    return { entries: 0, workspaceLinks: 0, errors: ['Podium lock importer missing'], ok: false };
  let group = '',
    name = '';
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^  \S.*:$/.test(line) || /^\S/.test(line)) break;
    if (!line.trim()) continue;
    const g = /^    (dependencies|devDependencies|optionalDependencies):$/.exec(line);
    if (g) {
      group = g[1];
      name = '';
      continue;
    }
    const n = /^      (.+):$/.exec(line);
    if (n && group) {
      name = n[1].replace(/^['"]|['"]$/g, '');
      const key = group + '/' + name;
      if (entries.has(key)) errors.push('Duplicate lock dependency: ' + key);
      entries.set(key, {});
      continue;
    }
    const field = /^        (specifier|version): (.+)$/.exec(line);
    if (field && name) {
      const entry = entries.get(group + '/' + name);
      if (entry[field[1]] !== undefined) errors.push('Duplicate lock field: ' + name);
      entry[field[1]] = field[2].replace(/^['"]|['"]$/g, '');
      continue;
    }
    errors.push('Unrecognized Podium importer entry at line ' + (i + 1));
  }
  const expected = new Set();
  let workspaceLinks = 0;
  for (const group of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    for (const [name, specifier] of Object.entries(podium[group] ?? {})) {
      const key = group + '/' + name,
        entry = entries.get(key);
      expected.add(key);
      if (!entry || entry.specifier !== specifier || !entry.version) {
        errors.push('Lock dependency mismatch: ' + key);
        continue;
      }
      if (specifier === 'workspace:*') {
        const packageName = /^@saplings\/([a-z0-9-]+)$/.exec(name)?.[1];
        if (
          !packageName ||
          entry.version !== 'link:../../packages/' + packageName ||
          !files.includes('packages/' + packageName + '/package.json')
        )
          errors.push('Invalid workspace link: ' + name);
        else workspaceLinks++;
      } else if (entry.version.startsWith('link:') || entry.version.startsWith('file:'))
        errors.push('Unexpected local dependency: ' + name);
    }
  }
  for (const key of entries.keys())
    if (!expected.has(key)) errors.push('Stale lock dependency: ' + key);
  return { entries: entries.size, workspaceLinks, errors, ok: errors.length === 0 };
}
/** Check root package ownership and prevent active code from reimporting standalone
 * development clients. No third-party YAML parser is needed for the root's flat
 * package glob list. A missing or changed layout fails closed. */
export function auditWorkspaceBoundary(files, read) {
  const errors = [],
    workspace = read('pnpm-workspace.yaml'),
    lock = read('pnpm-lock.yaml'),
    root = JSON.parse(read('package.json')),
    podium = JSON.parse(read('platforms/podium/package.json'));
  for (const path of retired) {
    if (workspace.includes(path)) errors.push('Retired workspace reference: ' + path);
    if (files.some((file) => file === path || file.startsWith(path + '/')))
      errors.push('Retired executable tree: ' + path);
    if (
      lock
        .split('\n')
        .some((line) => line.startsWith('  ' + path + '/') || line === '  ' + path + ':')
    )
      errors.push('Legacy fixture importer in root lock: ' + path);
  }
  if (!/^  platforms\/podium:\s*$/m.test(lock)) errors.push('Podium lock importer missing');
  if (!/^pnpm@10\./.test(root.packageManager ?? '')) errors.push('Root package manager mismatch');
  for (const dep of ['@saplings/types', '@saplings/sdk', '@saplings/infra'])
    if (podium.dependencies?.[dep] !== 'workspace:*')
      errors.push('Missing canonical workspace dependency: ' + dep);
  const lockAudit = auditPodiumLock(lock, podium, files);
  errors.push(...lockAudit.errors);
  const active = files.filter(
    (p) =>
      /^(?:platforms\/podium\/src\/|packages\/(?:sdk|types)\/src\/)/.test(p) &&
      /\.[cm]?[jt]sx?$/.test(p),
  );
  for (const file of active) {
    let content;
    try {
      content = read(file);
    } catch {
      errors.push('Unreadable active source: ' + file);
      continue;
    }
    if (typeof content !== 'string') {
      errors.push('Unreadable active source: ' + file);
      continue;
    }
    if (
      /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)['"](?:@(?:mobile|dbaas)\/|[^'"\n]*runtime\/(?:flow|altair)\/)/.test(
        content,
      )
    )
      errors.push('Legacy fixture import: ' + file);
  }
  return {
    activeSources: active.length,
    lockEntries: lockAudit.entries,
    workspaceLinks: lockAudit.workspaceLinks,
    errors,
    ok: errors.length === 0,
  };
}
export function runDeliveryAudit() {
  const cwd = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const files = execFileSync('git', ['ls-files', '-z'], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  })
    .split('\0')
    .filter(Boolean);
  const read = (file) => {
    const path = resolve(cwd, file),
      st = lstatSync(path);
    if (!st.isFile() || st.size > 8 * 1024 * 1024) return null;
    const bytes = readFileSync(path);
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  };
  const paths = auditDeliveryPaths(files, read),
    workspace = auditWorkspaceBoundary(files, read);
  return { ...paths, workspace, ok: paths.ok && workspace.ok };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = runDeliveryAudit();
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}
