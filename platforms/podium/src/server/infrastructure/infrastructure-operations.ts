import { deploymentKey, type DeploymentTarget } from '@saplings/infra';
import { hostJson } from '../host-json.js';
import { InputError, object } from '../input.js';

export const metrics = ['availability', 'error-rate', 'latency-p95'] as const;
const codes = [
  'request-complete',
  'request-failed',
  'deployment',
  'rollback',
  'service-degraded',
  'service-recovered',
] as const;
const levels = ['info', 'warn', 'error'] as const;
export const readActions = [
  'secret-evidence',
  'secret-policy',
  'logs',
  'trace',
  'metrics',
  'slo',
  'incidents',
  'cost',
] as const;
export const writeActions = ['rotate-secret', 'configure-slo'] as const;
type Binding = {
  target: DeploymentTarget;
  tenant: string;
  references: string[];
  readers: string[];
  rotators: string[];
};
type Actor = { id: string; role: string };
type Request = {
  action: string;
  target: DeploymentTarget;
  tenant: string;
  actor: string;
  parameters: Record<string, unknown>;
};
export type OperationsTransport = (request: Request) => Promise<unknown>;
const invalid = () => new InputError('Invalid operations request or metadata.');
function key(x: unknown): string {
  if (typeof x !== 'string' || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(x)) throw invalid();
  return x;
}
function integer(x: unknown, min: number, max: number): number {
  if (typeof x !== 'number' || !Number.isSafeInteger(x) || x < min || x > max) throw invalid();
  return x;
}
function choice<T extends string>(x: unknown, values: readonly T[]): T {
  if (typeof x !== 'string' || !values.includes(x as T)) throw invalid();
  return x as T;
}
function time(x: unknown): string {
  if (
    typeof x !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x) ||
    !Number.isFinite(Date.parse(x)) ||
    new Date(x).toISOString() !== x
  )
    throw invalid();
  return x;
}
function correlation(x: unknown): string {
  if (typeof x !== 'string' || !/^[a-f0-9]{32}$/.test(x)) throw invalid();
  return x;
}
function keys(o: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(o).some((k) => !allowed.includes(k))) throw invalid();
}
function actorList(x: unknown): string[] {
  if (
    !Array.isArray(x) ||
    x.length > 100 ||
    x.some((v) => typeof v !== 'string' || !/^[a-zA-Z0-9_.:@-]{1,128}$/.test(v))
  )
    throw invalid();
  return [...x];
}
function rows(x: unknown, max: number): Record<string, unknown>[] {
  if (!Array.isArray(x) || x.length > max) throw invalid();
  return x.map(object);
}
function pageNumber(x: unknown, fallback: number, min: number, max: number) {
  if (x === undefined) return fallback;
  if (typeof x !== 'number' && (typeof x !== 'string' || !/^(0|[1-9][0-9]{0,4})$/.test(x)))
    throw invalid();
  return integer(Number(x), min, max);
}
function numeric(x: unknown, max: number): number {
  if (typeof x !== 'number' || !Number.isFinite(x) || x < 0 || x > max) throw invalid();
  return x;
}
function windowParameters(p: Record<string, unknown>, now: number) {
  const from = time(p.from),
    to = time(p.to);
  if (
    Date.parse(to) <= Date.parse(from) ||
    Date.parse(to) > now + 60000 ||
    Date.parse(to) - Date.parse(from) > 86400000
  )
    throw invalid();
  return { from, to };
}
function inWindow(at: unknown, p: Record<string, unknown>) {
  const stamp = time(at);
  if (stamp < String(p.from) || stamp > String(p.to)) throw invalid();
  return stamp;
}
function versionEvidence(o: Record<string, unknown>, now: number) {
  const checkedAt = time(o.checkedAt);
  if (Date.parse(checkedAt) > now + 60000) throw invalid();
  const state = choice(o.state, ['healthy', 'stale', 'unavailable'] as const);
  return {
    version: integer(o.version, 1, Number.MAX_SAFE_INTEGER),
    checkedAt,
    rotatedAt: o.rotatedAt === null ? null : time(o.rotatedAt),
    state: state === 'healthy' && now - Date.parse(checkedAt) > 300000 ? 'stale' : state,
  };
}
function metricValue(metric: string, x: unknown) {
  return numeric(x, metric === 'latency-p95' ? 3600000 : 100);
}
function slo(o: Record<string, unknown>) {
  const metric = choice(o.metric, metrics);
  return {
    metric,
    threshold: metricValue(metric, o.threshold),
    source: choice(o.source, ['prometheus'] as const),
    windowMinutes: integer(o.windowMinutes, 1, 1440),
    revision: integer(o.revision, 0, Number.MAX_SAFE_INTEGER),
  };
}
export function createInfrastructureOperations(
  bindings: unknown,
  transport: OperationsTransport,
  clock = Date.now,
) {
  if (!Array.isArray(bindings) || !bindings.length || bindings.length > 100) throw invalid();
  const registry = new Map<string, Binding>();
  for (const raw of bindings) {
    const b = object(raw);
    keys(b, ['target', 'tenant', 'references', 'readers', 'rotators']);
    const t = object(b.target);
    keys(t, ['project', 'environment', 'namespace', 'name']);
    const target = {
      project: key(t.project),
      environment: choice(t.environment, ['development', 'staging', 'production'] as const),
      namespace: key(t.namespace),
      name: key(t.name),
    };
    const id = deploymentKey(target);
    if (
      registry.has(id) ||
      !Array.isArray(b.references) ||
      !b.references.length ||
      b.references.length > 100
    )
      throw invalid();
    const references = b.references.map(key);
    if (new Set(references).size !== references.length) throw invalid();
    registry.set(id, {
      target,
      tenant: key(b.tenant),
      references,
      readers: actorList(b.readers),
      rotators: actorList(b.rotators),
    });
  }
  return async (actor: Actor, target: DeploymentTarget, action: string, input: unknown) => {
    const b = registry.get(deploymentKey(target));
    if (!b || !b.readers.includes(actor.id))
      throw new InputError('Operations scope unavailable.', 404);
    const p = object(input);
    const now = clock();
    let parameters: Record<string, unknown>;
    if (['secret-policy', 'secret-evidence', 'rotate-secret'].includes(action)) {
      keys(p, action === 'rotate-secret' ? ['reference', 'revision'] : ['reference']);
      const reference = key(p.reference);
      const read = b.references.includes(reference);
      const rotate =
        read && b.rotators.includes(actor.id) && ['admin', 'operator'].includes(actor.role);
      if (action === 'secret-policy') return { read, rotate };
      if (!read || (action === 'rotate-secret' && !rotate))
        throw new InputError('Secret reference access denied.', 403);
      parameters = {
        reference,
        ...(action === 'rotate-secret' && {
          revision: integer(p.revision, 1, Number.MAX_SAFE_INTEGER),
        }),
      };
    } else if (action === 'logs' || action === 'incidents') {
      keys(p, action === 'logs' ? ['from', 'to', 'level', 'offset', 'limit'] : ['from', 'to']);
      parameters = { ...windowParameters(p, now) };
      if (action === 'logs') {
        parameters.level = choice(p.level ?? 'all', ['all', ...levels] as const);
        parameters.offset = pageNumber(p.offset, 0, 0, 10000);
        parameters.limit = pageNumber(p.limit, 25, 1, 100);
      }
    } else if (action === 'trace') {
      keys(p, ['correlationId']);
      parameters = { correlationId: correlation(p.correlationId) };
    } else if (action === 'metrics') {
      keys(p, ['metric', 'from', 'to']);
      parameters = { ...windowParameters(p, now), metric: choice(p.metric, metrics) };
    } else if (action === 'configure-slo') {
      if (!['admin', 'operator'].includes(actor.role))
        throw new InputError('Operator required.', 403);
      keys(p, ['metric', 'threshold', 'source', 'windowMinutes', 'revision']);
      parameters = slo(p);
    } else if (action === 'slo' || action === 'cost') {
      keys(p, []);
      parameters = {};
    } else throw new InputError('Unknown operations action.', 404);
    // Never return provider messages, arbitrary labels, raw logs, secret values or exception details.
    try {
      const o = object(
        await transport({
          action,
          target: b.target,
          tenant: b.tenant,
          actor: actor.id,
          parameters,
        }),
      );
      if (
        o.tenant !== b.tenant ||
        deploymentKey(o.target as DeploymentTarget) !== deploymentKey(b.target)
      )
        throw invalid();
      if (o.status === 'stale') throw new InputError('Provider revision is stale.', 409);
      if (o.status !== 'ok') throw invalid();
      if (action === 'secret-evidence' || action === 'rotate-secret') {
        if (o.reference !== parameters.reference) throw invalid();
        const evidence = versionEvidence(o, now);
        if (action === 'rotate-secret' && evidence.version <= Number(parameters.revision))
          throw invalid();
        return { reference: parameters.reference, ...evidence };
      }
      if (action === 'logs' || action === 'incidents') {
        const items = rows(o.items, action === 'logs' ? Number(parameters.limit) : 100)
          .map((row) => {
            if (
              row.tenant !== b.tenant ||
              deploymentKey(row.target as DeploymentTarget) !== deploymentKey(b.target)
            )
              throw invalid();
            const level = choice(row.level, levels);
            if (action === 'logs' && parameters.level !== 'all' && level !== parameters.level)
              throw invalid();
            return {
              at: inWindow(row.at, parameters),
              level,
              code: choice(row.code, codes),
              correlationId: correlation(row.correlationId),
            };
          })
          .sort((a, b) => a.at.localeCompare(b.at));
        if (action === 'incidents') return { items };
        const next =
          o.next === null ? null : integer(o.next, Number(parameters.offset) + items.length, 10000);
        if (next !== null && (!items.length || next !== Number(parameters.offset) + items.length))
          throw invalid();
        return { items, next };
      }
      if (action === 'trace') {
        if (o.correlationId !== parameters.correlationId) throw invalid();
        return {
          correlationId: parameters.correlationId,
          spans: rows(o.spans, 100).map((row) => {
            if (
              row.tenant !== b.tenant ||
              deploymentKey(row.target as DeploymentTarget) !== deploymentKey(b.target)
            )
              throw invalid();
            return {
              code: choice(row.code, codes),
              at: time(row.at),
              durationMs: numeric(row.durationMs, 3600000),
            };
          }),
        };
      }
      if (action === 'metrics') {
        const metric = choice(o.metric, metrics);
        if (metric !== parameters.metric) throw invalid();
        return {
          metric,
          source: 'prometheus',
          points: rows(o.points, 1440).map((row) => ({
            at: inWindow(row.at, parameters),
            value: metricValue(metric, row.value),
          })),
        };
      }
      if (action === 'slo' || action === 'configure-slo') {
        const result = slo(object(o.slo));
        if (
          action === 'configure-slo' &&
          (result.revision !== Number(parameters.revision) + 1 ||
            ['metric', 'threshold', 'source', 'windowMinutes'].some(
              (k) => result[k as keyof typeof result] !== parameters[k],
            ))
        )
          throw invalid();
        return result;
      }
      return {
        currency: 'USD',
        monthlyEstimate: numeric(o.monthlyEstimate, 1e9),
        assumptions: { hours: integer(o.hours, 1, 744), replicas: integer(o.replicas, 1, 1000) },
        unknowns: ['data transfer', 'taxes', 'provider discounts'],
        kind: 'estimate-not-invoice',
      };
    } catch (error) {
      if (error instanceof InputError && error.status === 409)
        throw new InputError('Provider revision is stale.', 409);
      if (action === 'secret-evidence')
        return {
          reference: parameters.reference,
          state: 'unavailable',
          checkedAt: new Date(now).toISOString(),
          version: null,
          rotatedAt: null,
        };
      throw new InputError('Infrastructure operations provider unavailable.', 503);
    }
  };
}
export type InfrastructureOperations = ReturnType<typeof createInfrastructureOperations>;
export function hostInfrastructureOperations(settings: unknown, token: string) {
  const config = object(settings);
  keys(config, ['endpoint', 'bindings']);
  if (typeof config.endpoint !== 'string') throw invalid();
  return createInfrastructureOperations(config.bindings, hostJson(config.endpoint, token));
}
