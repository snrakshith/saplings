// Synthetic metadata only. Never point this fixture at real infrastructure.
export const fixtureTime = Date.parse('2026-01-01T12:00:00.000Z');
export const fixtureTarget = {
  project: 'alpha',
  environment: 'staging',
  namespace: 'app',
  name: 'api',
};
export const fixtureActor = { id: 'operator-a', role: 'operator' };
export const fixtureBinding = {
  target: fixtureTarget,
  tenant: 'north',
  references: ['runtime'],
  readers: ['operator-a', 'viewer-a'],
  rotators: ['operator-a'],
};
export const fixtureCorrelation = 'a'.repeat(32);
export const secretSentinel = 'RAW-SECRET-MUST-NOT-ESCAPE';
export function createBatch27Fixture(clock = () => fixtureTime) {
  let version = 1,
    rotatedAt = null,
    failure = false,
    stale = false,
    wrongTenant = false;
  let slo = {
    metric: 'availability',
    threshold: 99.9,
    source: 'prometheus',
    windowMinutes: 60,
    revision: 0,
  };
  const calls = [];
  return {
    calls,
    fail(value) {
      failure = value;
    },
    stale(value) {
      stale = value;
    },
    wrongTenant(value) {
      wrongTenant = value;
    },
    async transport(request) {
      calls.push(structuredClone(request));
      if (failure) throw Error(secretSentinel);
      const { action, target, tenant, parameters: p } = request;
      const scope = { target, tenant: wrongTenant ? 'south' : tenant };
      const out = { ...scope, status: 'ok', raw: secretSentinel };
      const checkedAt = new Date(clock() - (stale ? 360000 : 0)).toISOString();
      const evidence = () => ({
        ...out,
        reference: p.reference,
        version,
        rotatedAt,
        checkedAt,
        state: 'healthy',
        value: secretSentinel,
      });
      const events = ['deployment', 'service-degraded', 'service-recovered', 'rollback'].map(
        (code, index) => ({
          ...scope,
          at: new Date(clock() - (4 - index) * 60000).toISOString(),
          code,
          level: index === 1 ? 'error' : 'info',
          correlationId: fixtureCorrelation,
          message: secretSentinel,
        }),
      );
      if (action === 'secret-evidence') return evidence();
      if (action === 'rotate-secret') {
        if (p.revision !== version) return { ...out, status: 'stale' };
        version++;
        rotatedAt = new Date(clock()).toISOString();
        return evidence();
      }
      if (action === 'logs' || action === 'incidents') {
        const selected = events.filter(
          (e) =>
            e.at >= p.from &&
            e.at <= p.to &&
            (action === 'incidents' || p.level === 'all' || e.level === p.level),
        );
        if (action === 'incidents') return { ...out, items: selected };
        const items = selected.slice(p.offset, p.offset + p.limit);
        return {
          ...out,
          items,
          next: p.offset + items.length < selected.length ? p.offset + items.length : null,
        };
      }
      if (action === 'trace')
        return {
          ...out,
          correlationId: fixtureCorrelation,
          spans: events.map((e) => ({ ...e, durationMs: 10 })),
        };
      if (action === 'metrics')
        return {
          ...out,
          metric: p.metric,
          points: [{ at: new Date(clock() - 60000).toISOString(), value: 97 }],
        };
      if (action === 'slo') return { ...out, slo };
      if (action === 'configure-slo') {
        if (p.revision !== slo.revision) return { ...out, status: 'stale' };
        slo = { ...p, revision: slo.revision + 1 };
        return { ...out, slo };
      }
      if (action === 'cost') return { ...out, monthlyEstimate: 37.25, hours: 730, replicas: 2 };
      throw Error('Unknown fixture action');
    },
  };
}
