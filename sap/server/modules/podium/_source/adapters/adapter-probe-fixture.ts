import type { AdapterProbe } from './adapter-governance.js';

/** Local fixture only: explicit scoped references, no network or credential access. */
export function createAdapterProbeFixture(input: unknown): AdapterProbe {
  if (!Array.isArray(input) || input.length > 100) throw Error('Invalid adapter fixture settings.');
  const fixtures = new Map<
    string,
    {
      bindings: Record<string, string>;
      status: 'healthy' | 'unavailable' | 'unauthorized' | 'timeout';
    }
  >();
  const identity = (
    scope: { project: string; tenant: string; environment: string },
    adapter: string,
  ) => JSON.stringify([scope.project, scope.tenant, scope.environment, adapter]);
  for (const item of input) {
    if (
      !item ||
      typeof item !== 'object' ||
      Array.isArray(item) ||
      Object.keys(item).length !== 6 ||
      !['project', 'tenant', 'environment', 'adapter', 'bindings', 'status'].every((k) =>
        Object.hasOwn(item, k),
      ) ||
      !['project', 'tenant', 'adapter'].every(
        (k) => typeof item[k] === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(item[k]),
      ) ||
      !['development', 'staging', 'production', 'test'].includes(item.environment) ||
      !['healthy', 'unavailable', 'unauthorized', 'timeout'].includes(item.status) ||
      !item.bindings ||
      typeof item.bindings !== 'object' ||
      Array.isArray(item.bindings) ||
      Object.keys(item.bindings).length > 32 ||
      Object.entries(item.bindings).some(
        ([k, v]) =>
          k.length > 80 ||
          !/^[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)*$/.test(k) ||
          typeof v !== 'string' ||
          !/^(?:env:[A-Z_][A-Z0-9_]{0,79}|host:[a-zA-Z_][a-zA-Z0-9_.-]{0,79})$/.test(v),
      )
    )
      throw Error('Invalid adapter fixture settings.');
    const id = identity(item, item.adapter);
    if (fixtures.has(id)) throw Error('Duplicate adapter fixture scope.');
    fixtures.set(id, { bindings: { ...item.bindings }, status: item.status });
  }
  const matches = (expected: Record<string, string>, actual: Readonly<Record<string, string>>) =>
    Object.keys(expected).length === Object.keys(actual).length &&
    Object.entries(expected).every(([k, v]) => Object.hasOwn(actual, k) && actual[k] === v);
  return {
    mode: 'fixture',
    async resolve(scope, id, bindings) {
      const fixture = fixtures.get(identity(scope, id));
      return Boolean(fixture && matches(fixture.bindings, bindings));
    },
    async probe(scope, id, bindings, signal) {
      const fixture = fixtures.get(identity(scope, id));
      if (!fixture || !matches(fixture.bindings, bindings)) return 'unauthorized';
      if (fixture.status === 'timeout')
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, 120000);
          const abort = () => {
            clearTimeout(timer);
            reject(Error('Fixture aborted.'));
          };
          if (signal.aborted) abort();
          else signal.addEventListener('abort', abort, { once: true });
        });
      return fixture.status;
    },
  };
}
