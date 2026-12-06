function assert(ok, message = 'Invalid batch 9 request') {
  if (!ok) throw new Error(message);
}

function object(v) {
  assert(v !== null && typeof v === 'object' && !Array.isArray(v));
  return v;
}

function key(v) {
  assert(typeof v === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(v));
  return v;
}

function version(v) {
  assert(typeof v === 'string' && /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(v));
  return v;
}

function label(v, max = 200) {
  assert(typeof v === 'string' && v.trim().length > 0 && v.length <= max);
  return v.trim();
}

export function schemaForTemplate(template) {
  return {
    name: {
      type: 'string',
      required: true,
      pattern: '^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$',
      maxLength: 64,
    },
    ...(template.category
      ? { foundation: { type: 'enum', options: template.foundations } }
      : { references: { type: 'multi', options: template.references } }),
  };
}

export function generationRequest(template, input) {
  object(input);
  assert(
    typeof input.name === 'string' &&
      input.name.length <= 64 &&
      /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(input.name),
    'Invalid application name',
  );
  const name = input.name;
  const id = key(template.id);
  if (template.category) {
    assert(
      Object.keys(input).every((k) => ['name', 'foundation'].includes(k)),
      'Unknown template parameter',
    );
    assert(
      input.foundation === undefined || template.foundations.includes(input.foundation),
      'Invalid foundation',
    );
    return {
      tool: 'create_category_application',
      arguments: {
        name,
        category: id,
        ...(input.foundation === undefined ? {} : { foundation: input.foundation }),
      },
    };
  }
  assert(
    Object.keys(input).every((k) => ['name', 'references'].includes(k)),
    'Unknown template parameter',
  );
  const refs = input.references ?? [];
  assert(
    Array.isArray(refs) &&
      refs.length <= template.references.length &&
      new Set(refs).size === refs.length &&
      refs.every((v) => template.references.includes(v)),
    'Invalid capabilities',
  );
  return {
    tool: 'create_application',
    arguments: {
      name,
      profile: id,
      references: template.references.filter((v) => refs.includes(v)),
    },
  };
}

export function searchTemplates(templates, query = '', tags = []) {
  assert(
    typeof query === 'string' &&
      query.length <= 200 &&
      Array.isArray(tags) &&
      tags.length <= 20 &&
      tags.every((t) => typeof t === 'string'),
  );
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return templates.filter((t) => {
    const hay = [t.id, t.description, ...t.tags].join(' ').toLowerCase();
    return terms.every((w) => hay.includes(w)) && tags.every((tag) => t.tags.includes(tag));
  });
}

export function documentation(plan) {
  return plan.files
    .filter(
      (f) =>
        /(^|\/)(readme|migration|changelog)(\.[a-z0-9]+)?$/i.test(f.path) ||
        /(^|\/)docs\/.*\.(md|mdx)$/i.test(f.path),
    )
    .map((f) => ({
      path: f.path,
      content: f.content.slice(0, 64000),
      truncated: f.content.length > 64000,
    }));
}

export function packageRequirements(plan) {
  const found = new Map();
  for (const f of plan.files) {
    if (!/(^|\/)package\.json$/.test(f.path)) continue;
    const manifest = object(JSON.parse(f.content));
    for (const field of [
      'dependencies',
      'devDependencies',
      'peerDependencies',
      'optionalDependencies',
    ])
      for (const [name, range] of Object.entries(object(manifest[field] ?? {}))) {
        if (!name.startsWith('@saplings/')) continue;
        assert(typeof range === 'string');
        const old = found.get(name) ?? new Set();
        old.add(range);
        found.set(name, old);
      }
  }
  return [...found]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, ranges]) => ({ name, ranges: [...ranges].sort() }));
}

export function compatibility(plan, packages) {
  const available = new Map(packages.map((p) => [p.name, p.version]));
  return packageRequirements(plan).map(({ name, ranges }) => {
    const installed = available.get(name);
    return {
      name,
      ranges,
      installed: installed ?? null,
      status: !installed
        ? 'missing'
        : ranges.every((r) => r === installed)
          ? 'exact'
          : ranges.every((r) => r === installed || r === 'workspace:*')
            ? 'workspace'
            : 'review-required',
    };
  });
}

export function dependencyGraph(plan, packages) {
  const byName = new Map(packages.map((p) => [p.name, p]));
  const roots = packageRequirements(plan).map((p) => p.name);
  const visited = new Set(),
    edges = [],
    nodes = [];
  function visit(name) {
    if (visited.has(name)) return;
    assert(visited.size < 1000, 'Dependency graph limit');
    visited.add(name);
    const p = byName.get(name);
    nodes.push({ name, version: p?.version ?? null });
    for (const [to, range] of Object.entries(p?.dependencies ?? {}).sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      if (!to.startsWith('@saplings/')) continue;
      edges.push({ from: name, to, range });
      assert(edges.length <= 5000, 'Dependency graph limit');
      visit(to);
    }
  }
  for (const root of roots) visit(root);
  return { roots, nodes, edges };
}

export function registerVersion(existing, entry, actor, now) {
  assert(actor.role === 'admin', 'Admin required');
  key(entry.id);
  version(entry.version);
  assert(
    !existing.some((v) => v.id === entry.id && v.version === entry.version),
    'Version already registered',
  );
  assert(/^[a-f0-9]{64}$/.test(entry.digest), 'Invalid digest');
  return { ...entry, state: 'draft', createdBy: actor.id, createdAt: now, revision: 1 };
}

export function transitionVersion(entry, action, actor, expectedRevision, now, details = {}) {
  assert(actor.role === 'admin', 'Admin required');
  assert(entry.revision === expectedRevision, 'Stale version revision');
  object(details);
  const allowed = {
    draft: ['approve'],
    approved: ['deprecate'],
    deprecated: ['retire'],
    retired: [],
  };
  assert(allowed[entry.state]?.includes(action), 'Invalid lifecycle transition');
  if (action === 'approve')
    return {
      ...entry,
      state: 'approved',
      approvedBy: actor.id,
      approvedAt: now,
      revision: entry.revision + 1,
    };
  if (action === 'deprecate') {
    const guidance = label(details.guidance, 4000);
    const successor = details.successor === undefined ? null : version(details.successor);
    assert(successor !== entry.version, 'Invalid successor');
    return {
      ...entry,
      state: 'deprecated',
      guidance,
      successor,
      deprecatedAt: now,
      revision: entry.revision + 1,
    };
  }
  return { ...entry, state: 'retired', retiredAt: now, revision: entry.revision + 1 };
}

export function migrationGuidance(from, to) {
  assert(
    from.id === to.id && from.version !== to.version && to.state === 'approved',
    'Invalid migration target',
  );
  const old = new Map(packageRequirements(from.plan).map((p) => [p.name, p.ranges.join(', ')]));
  const next = new Map(packageRequirements(to.plan).map((p) => [p.name, p.ranges.join(', ')]));
  const packages = [...new Set([...old.keys(), ...next.keys()])]
    .sort()
    .filter((n) => old.get(n) !== next.get(n))
    .map((name) => ({ name, from: old.get(name) ?? null, to: next.get(name) ?? null }));
  const before = new Map(from.plan.files.map((f) => [f.path, f.content]));
  const after = new Map(to.plan.files.map((f) => [f.path, f.content]));
  const files = [...new Set([...before.keys(), ...after.keys()])]
    .sort()
    .filter((p) => before.get(p) !== after.get(p))
    .map((path) => ({
      path,
      change: !before.has(path) ? 'added' : !after.has(path) ? 'removed' : 'modified',
    }));
  return {
    guidance:
      from.guidance ??
      'Review changes, back up customizations, validate dependencies and test in a disposable workspace before adoption.',
    packages,
    files,
  };
}

export function telemetryEvent(id, ver, action) {
  key(id);
  version(ver);
  assert(['preview', 'download'].includes(action), 'Invalid telemetry action');
  return { id, version: ver, action };
}

export function createMutationGate({ now = () => Date.now(), ttl = 60000, maxPending = 100 } = {}) {
  const pending = new Map();
  return {
    issue(id, principal, operation, digest) {
      assert(
        typeof id === 'string' &&
          /^[a-f0-9]{32,128}$/.test(id) &&
          typeof principal === 'string' &&
          principal.length > 0 &&
          typeof operation === 'string' &&
          /^[a-z_]{1,64}$/.test(operation) &&
          /^[a-f0-9]{64}$/.test(digest),
      );
      for (const [k, v] of pending) if (v.expires <= now()) pending.delete(k);
      assert(pending.size < maxPending && !pending.has(id), 'Confirmation capacity exceeded');
      pending.set(id, { principal, operation, digest, expires: now() + ttl });
      return id;
    },
    consume(id, principal, operation, digest) {
      const v = pending.get(id);
      assert(
        v &&
          v.expires > now() &&
          v.principal === principal &&
          v.operation === operation &&
          v.digest === digest,
        'Mutation confirmation required',
      );
      pending.delete(id);
      return true;
    },
  };
}

export function createOperationBudget({
  maxOperations = 10,
  maxConcurrent = 2,
  now = () => Date.now(),
  durationMs = 30000,
} = {}) {
  assert(
    Number.isSafeInteger(maxOperations) &&
      maxOperations > 0 &&
      Number.isSafeInteger(maxConcurrent) &&
      maxConcurrent > 0 &&
      Number.isFinite(durationMs) &&
      durationMs > 0,
  );
  let used = 0,
    active = 0;
  const deadline = now() + durationMs;
  return {
    async run(operation, signal) {
      assert(
        !signal?.aborted && now() < deadline && used < maxOperations && active < maxConcurrent,
        'Operation budget exhausted or cancelled',
      );
      used++;
      active++;
      try {
        const value = await operation(signal);
        assert(!signal?.aborted && now() < deadline, 'Operation cancelled or expired');
        return value;
      } finally {
        active--;
      }
    },
    status() {
      return { used, active, remaining: Math.max(0, maxOperations - used), deadline };
    },
  };
}

export function untrustedPreview(plan) {
  return {
    kind: 'untrusted-template-data',
    files: plan.files.map(({ path, content }) => ({ path, content })),
    commands: [...plan.commands],
    notes: [...plan.notes],
  };
}
