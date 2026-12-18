// Scoped, reproducible source-declaration snapshot reconciliation.
// Full TypeScript AST generation remains the independent canonical regeneration step.
import { detail, fence, renderDossier } from './feature-dossier-render.mjs';

export const movedHookTypes = new Set(['AsyncState', 'FetchOptions', 'StorageCodec']);
export function declarationSource(record) {
  const symbol = record.name.split(' (')[0];
  const original = record.source[0].replace(/:\d+$/, '');
  if (
    original === 'packages/uikit/src/utils/types.ts' &&
    record.acceptance.startsWith('Typecheck valid and invalid uses of ')
  ) {
    return {
      path: 'packages/types/src/utility.ts',
      symbol,
      reexport: original,
      entry: '@saplings/types/utility',
    };
  }
  if (['utils-es-toolkit-debounce', 'utils-es-toolkit-throttle'].includes(record.id)) {
    return {
      path: 'packages/utils/src/search/timing.ts',
      symbol,
      reexport: 'packages/uikit/src/utils/es-toolkit.ts',
      entry: '@saplings/utils/search/timing',
    };
  }
  if (original.startsWith('packages/uikit/src/hooks/') && movedHookTypes.has(symbol)) {
    return {
      path: 'packages/types/src/hooks.ts',
      symbol,
      reexport: original,
      entry: '@saplings/types/hooks',
    };
  }
  if (record.id === 'sse-transport')
    return { path: original, symbol: 'sse', entry: '@saplings/sdk/realtime' };
  if (record.id === 'zod-compat')
    return { path: original, symbol: 'zod', entry: '@saplings/uikit/validations' };
  const entry = original.startsWith('packages/sdk/')
    ? '@saplings/sdk/realtime'
    : original.includes('/validation/')
      ? '@saplings/uikit/validations/native'
      : original.includes('/hooks/')
        ? '@saplings/uikit/hooks'
        : original.includes('/utils/')
          ? '@saplings/uikit/utils/' + original.split('/').at(-1).replace(/\.ts$/, '')
          : '@saplings/uikit/utils';
  return { path: original, symbol, entry };
}

export function reconcileRecord(record, version, read, _baseline) {
  const loc = declarationSource(record);
  const source = read(loc.path);
  const owner = loc.path.split('/').slice(0, 2).join('/');
  const c = detail[record.group] ?? detail['validation-native'];
  const type = record.acceptance.startsWith('Typecheck valid and invalid uses of ');
  let sources, contract, behavior, requirement, purpose, deps, snapshot;
  const limit =
    'Source declaration retained; individual exhaustive production/conformance verification not established.' +
    (record.group === 'validation-native'
      ? ' Independent native parser, not upstream Zod API parity.'
      : '');
  if (record.id === 'zod-compat') {
    const manifest = JSON.parse(source);
    const keys = [
      './validations',
      './validations/v3',
      './validations/v4',
      './validations/v4/mini',
      './validations/v4/core',
      './validations/v4/locales',
      './validations/native',
    ];
    if (!manifest.dependencies?.zod || keys.some((key) => !manifest.exports?.[key]))
      throw Error('Missing compatibility export');
    sources = [loc.path];
    behavior =
      'Pinned upstream Zod entry points (v3/v4/Mini/Core/locales); native parser preserved.';
    purpose = record.name;
    requirement =
      'Install pinned dependency and verify every exported entry point, runtime identity, TS inference and locale imports with conformance suite.';
    contract =
      'Current package manifest declares Zod ' +
      manifest.dependencies.zod +
      ' and these compatibility entry points:\n\n' +
      keys.map((key) => '- ' + key).join('\n');
    deps = 'Use ' + loc.entry + ' and the matching export; install pinned workspace dependencies.';
    snapshot = {
      kind: 'exports',
      path: loc.path,
      dependency: manifest.dependencies.zod,
      exports: keys,
    };
  } else {
    const lines = source.split('\n');
    const declaration =
      record.id === 'sse-transport'
        ? /^\s+async sse\(/
        : /^export\s+(?:declare\s+)?(?:default\s+)?(?:async\s+)?(?:abstract\s+)?(?:type|interface|class|function\*?|const|let|var|enum)\s+([A-Za-z_$][\w$]*)\b/;
    const hits = lines.flatMap((line, i) => {
      const match = declaration.exec(line);
      return match && (record.id === 'sse-transport' || match[1] === loc.symbol) ? [i] : [];
    });
    if (!hits.length) throw Error('Missing declaration ' + loc.symbol + ' in ' + loc.path);
    const line = hits[0] + 1;
    sources = [loc.path + ':' + line, owner + '/package.json'];
    if (loc.reexport) {
      const forwarding = read(loc.reexport);
      const expected = loc.path.endsWith('/timing.ts')
        ? '@saplings/utils/search/timing'
        : loc.path.endsWith('/utility.ts')
          ? '@saplings/types/utility'
          : '@saplings/types/hooks';
      if (
        !forwarding.includes(expected) ||
        (!forwarding.includes(loc.symbol) && !forwarding.includes('export type *'))
      )
        throw Error('Unverified re-export: ' + loc.symbol);
      sources.push(loc.reexport, 'packages/uikit/package.json');
    }
    snapshot = {
      kind: 'declaration',
      path: loc.path,
      symbol: loc.symbol,
      line,
      declaration: lines[hits[0]].trim(),
    };
    const excerpt = hits
      .map((i) => {
        const end = Math.min(lines.length, i + 8);
        let stop = i + 1;
        while (stop < end && !/^export\s/.test(lines[stop]) && !/^\/\*\*/.test(lines[stop])) {
          if (lines[stop - 1].trimEnd().endsWith(';') || lines[stop - 1].trimEnd().endsWith('}'))
            break;
          stop++;
        }
        return lines.slice(i, stop).join('\n');
      })
      .join('\n\n');
    contract =
      'Exact declaration excerpt from the current source (bounded excerpt, not a complete signature or runtime proof). Read the full implementation at `' +
      loc.path +
      ':' +
      line +
      '`.\n\n' +
      fence(excerpt) +
      (loc.reexport
        ? '\n\nThe UIKit entry point re-exports the shared declaration from ' + loc.entry + '.'
        : '');
    behavior =
      record.id === 'sse-transport'
        ? 'Native server-sent events, reconnect cursor and bounded connection admission.'
        : 'Use ' +
          loc.symbol +
          ' through its supported package export; consult the current declaration and complete implementation for exact behavior.';
    purpose =
      record.id === 'sse-transport'
        ? record.name
        : 'Reusable ' +
          (type ? 'type-level contract' : 'public implementation') +
          ' declared in ' +
          loc.path +
          '.';
    requirement =
      record.id === 'sse-transport'
        ? 'Test proxy buffering, reconnect, authorization/revocation, expired cursor and multireplica durability.'
        : type
          ? 'Validate ' +
            loc.symbol +
            ' contract by compile-time positive and negative type fixtures, compatibility with consumers and declaration emit; ensure it accurately describes runtime constraints.'
          : c.requirement +
            ' For ' +
            loc.symbol +
            ', explicitly cover its documented arguments, output, error behavior and boundaries in the source declaration.';
    deps =
      'Use the matching ' +
      loc.entry +
      ' export/subpath and required peer/optional runtime dependencies from package.json. Verify exact public export availability for the declared symbol.';
  }
  const name =
    record.id === 'sse-transport' || record.id === 'zod-compat'
      ? record.name
      : loc.symbol + ' (' + loc.path.replace(/^packages\//, '').replace(/\.ts$/, '') + ')';
  const result = renderDossier(
    {
      group: record.group,
      id: record.id,
      name,
      actor: c.actor,
      purpose,
      behavior,
      requirement,
      acceptance: record.acceptance,
      limit: ['sse-transport', 'zod-compat'].includes(record.id)
        ? 'Implemented integration path; live verification and remaining feature-specific engineering open.'
        : limit,
      status: record.status,
      sources,
      contract,
      deps,
      flow: type
        ? 'Type-only contract: no runtime side effect by itself; verify implementing code observes the declared shape.'
        : c.flow,
      security: c.security,
      metrics: c.metrics,
      owner: record.owner,
    },
    version,
  );
  const { sourceReconciliation, ...prior } = record;
  result.record = { ...prior, ...result.record, declarationSnapshot: snapshot };
  return result;
}
