// Conservative manifest checks. Unsupported syntax is never reported as compatible.
function parseVersion(s) {
  return typeof s === 'string' && /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.test(s)
    ? s.split('.').map(Number)
    : null;
}

function cmp(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
}

function tokenMatches(token, v) {
  if (token === '*' || /^x$/i.test(token)) return true;
  const m = /^(\^|~|>=|<=|>|<|=)?((?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8}|[xX*])){0,2})$/.exec(
    token,
  );
  if (!m) return null;
  const op = m[1] ?? '',
    parts = m[2].split('.'),
    wild = parts.findIndex((p) => /^[xX*]$/.test(p));
  if (wild >= 0 && parts.slice(wild).some((p) => !/^[xX*]$/.test(p))) return null;
  const count = wild < 0 ? parts.length : wild;
  const low = [0, 0, 0];
  for (let i = 0; i < count; i++) low[i] = Number(parts[i]);
  const c = cmp(v, low);
  if (['>=', '<=', '>', '<', '='].includes(op)) {
    if (wild >= 0) return null;
    if (count !== 3) {
      const upper = count === 1 ? [low[0] + 1, 0, 0] : [low[0], low[1] + 1, 0];
      return op === '>='
        ? c >= 0
        : op === '<='
          ? cmp(v, upper) < 0
          : op === '>'
            ? cmp(v, upper) >= 0
            : op === '<'
              ? c < 0
              : low.slice(0, count).every((n, i) => v[i] === n);
    }
    return op === '>='
      ? c >= 0
      : op === '<='
        ? c <= 0
        : op === '>'
          ? c > 0
          : op === '<'
            ? c < 0
            : c === 0;
  }
  if (op === '^' || op === '~') {
    if (wild >= 0 || count !== 3) return null;
    const upper =
      op === '~'
        ? [low[0], low[1] + 1, 0]
        : low[0] > 0
          ? [low[0] + 1, 0, 0]
          : low[1] > 0
            ? [0, low[1] + 1, 0]
            : [0, 0, low[2] + 1];
    return c >= 0 && cmp(v, upper) < 0;
  }
  return count === 3 ? c === 0 : low.slice(0, count).every((n, i) => v[i] === n);
}

export function checkRange(range, version) {
  if (range === null || range === undefined) return 'not-declared';
  const v = parseVersion(version);
  if (!v || typeof range !== 'string' || range.length > 200 || !range.trim())
    return 'review-required';
  const groups = range
    .trim()
    .split('||')
    .map((g) => g.trim().split(/\s+/));
  const results = groups.map((group) => group.map((t) => tokenMatches(t, v)));
  if (results.some((g) => g.some((x) => x === null))) return 'review-required';
  return results.some((g) => g.every(Boolean)) ? 'matches' : 'incompatible';
}

export function checkPackageRange(range, version) {
  if (range === 'workspace:*') return parseVersion(version) ? 'workspace' : 'review-required';
  if (typeof range === 'string' && range.startsWith('workspace:')) return 'review-required';
  return checkRange(range, version);
}

export function checkPackageManager(declaration, version) {
  if (declaration === null || declaration === undefined) return 'not-declared';
  if (typeof declaration !== 'string') return 'review-required';
  const m = /^pnpm@(\d+\.\d+\.\d+)(?:\+sha(?:224|256|384|512)\.[a-fA-F0-9]+)?$/.exec(declaration);
  return m ? checkRange(m[1], version) : 'review-required';
}

export function capabilityProjection(plan) {
  const result = new Map();
  for (const file of plan.files) {
    if (!/(^|\/)package\.json$/.test(file.path)) continue;
    const m = JSON.parse(file.content);
    if (!m || typeof m !== 'object' || Array.isArray(m)) throw Error('Invalid package manifest');
    for (const field of [
      'dependencies',
      'devDependencies',
      'peerDependencies',
      'optionalDependencies',
    ]) {
      const entries = m[field] ?? {};
      if (!entries || typeof entries !== 'object' || Array.isArray(entries))
        throw Error('Invalid dependencies');
      for (const [name, range] of Object.entries(entries)) {
        if (!name.startsWith('@saplings/')) continue;
        if (typeof range !== 'string' || !range.trim()) throw Error('Invalid package requirement');
        const kind =
          field === 'devDependencies'
            ? 'development'
            : field === 'optionalDependencies' ||
                (field === 'peerDependencies' &&
                  m.peerDependenciesMeta?.[name]?.optional === true) ||
                (field === 'dependencies' && Object.hasOwn(m.optionalDependencies ?? {}, name))
              ? 'optional'
              : 'required';
        const row = result.get(name) ?? { name, requirements: [] };
        row.requirements.push({ path: file.path, kind, range });
        result.set(name, row);
      }
    }
  }
  return [...result.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((row) => ({
      ...row,
      kind: row.requirements.some((r) => r.kind === 'required')
        ? 'required'
        : row.requirements.some((r) => r.kind === 'optional')
          ? 'optional'
          : 'development',
    }));
}
