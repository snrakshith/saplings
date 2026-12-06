import { randomUUID } from 'node:crypto';
import { checkedTarget } from './runtime-tenant-bound.js';
import type { TenantRuntimeTarget } from './runtime-tenant.js';
import { InputError } from './input.js';
const key = (s: TenantRuntimeTarget) => JSON.stringify([s.projectId, s.tenantId, s.environment]);
const id = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(v);
const n = (v: unknown, max = Number.MAX_SAFE_INTEGER): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= max;
const obj = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== 'object' || Array.isArray(v))
    throw new InputError('Invalid runtime inspection response.', 502);
  return v as Record<string, unknown>;
};
type View = 'kingsman' | 'harbor';
export function projectInspection(view: View, raw: unknown, realm: string) {
  const r = obj(raw);
  if (view === 'kingsman') {
    if (
      r.realm !== realm ||
      !['active', 'inactive'].includes(String(r.state)) ||
      typeof r.issuer !== 'string' ||
      r.issuer.length > 2048 ||
      !Array.isArray(r.clients) ||
      r.clients.length > 200 ||
      r.refreshReuseDetection !== 'revoke-family' ||
      !n(r.observedAt)
    )
      throw new InputError('Invalid Kingsman runtime status.', 502);
    let issuer: URL;
    try {
      issuer = new URL(r.issuer);
    } catch {
      throw new InputError('Invalid runtime issuer.', 502);
    }
    if (
      issuer.protocol !== 'https:' ||
      issuer.username ||
      issuer.password ||
      issuer.search ||
      issuer.hash ||
      !issuer.pathname.endsWith('/realms/' + realm)
    )
      throw new InputError('Invalid runtime issuer.', 502);
    const clients = r.clients.map((v) => {
      const c = obj(v);
      if (
        !id(c.clientId) ||
        typeof c.enabled !== 'boolean' ||
        !['public', 'confidential'].includes(String(c.accessType)) ||
        typeof c.authorizationCode !== 'boolean' ||
        typeof c.refreshToken !== 'boolean' ||
        !n(c.redirectCount, 100)
      )
        throw new InputError('Invalid runtime client.', 502);
      return {
        clientId: c.clientId,
        enabled: c.enabled,
        accessType: c.accessType,
        authorizationCode: c.authorizationCode,
        refreshToken: c.refreshToken,
        redirectCount: c.redirectCount,
      };
    });
    if (new Set(clients.map((c) => c.clientId)).size !== clients.length)
      throw new InputError('Duplicate runtime clients.', 502);
    return {
      realm: r.realm,
      state: r.state,
      issuer: issuer.href,
      clients,
      refreshReuseDetection: r.refreshReuseDetection,
      observedAt: r.observedAt,
    };
  }
  if (
    r.mode !== 'live' ||
    typeof r.configDigest !== 'string' ||
    !/^[a-f0-9]{64}$/.test(r.configDigest) ||
    !id(r.instance) ||
    r.windowMinutes !== 60 ||
    !n(r.observedAt) ||
    !Array.isArray(r.routes) ||
    r.routes.length > 200
  )
    throw new InputError('Invalid Harbor traffic snapshot.', 502);
  const routes = r.routes.map((v) => {
    const x = obj(v);
    if (
      !id(x.service) ||
      !id(x.route) ||
      !n(x.requests, 60000000) ||
      !n(x.errors, x.requests) ||
      !n(x.latencyTotalMs, x.requests * 600000)
    )
      throw new InputError('Invalid Harbor traffic row.', 502);
    return {
      service: x.service,
      route: x.route,
      requests: x.requests,
      errors: x.errors,
      latencyTotalMs: x.latencyTotalMs,
    };
  });
  if (new Set(routes.map((r) => JSON.stringify([r.service, r.route]))).size !== routes.length)
    throw new InputError('Duplicate Harbor routes.', 502);
  return {
    mode: 'live',
    configDigest: r.configDigest,
    instance: r.instance,
    windowMinutes: 60,
    observedAt: r.observedAt,
    routes,
  };
}
export function runtimeInspectionHost(
  config: unknown,
  secret: (name: string) => string | undefined,
  send = fetch,
) {
  if (!Array.isArray(config) || config.length > 1000)
    throw Error('Invalid runtime inspection bindings');
  const registry = new Map<
    string,
    { origin: URL; token: string; realm: string; adminToken?: string }
  >();
  for (const raw of config) {
    const r = obj(raw);
    if (
      ![
        'credentialEnv,origin,realm,target',
        'adminCredentialEnv,credentialEnv,origin,realm,target',
      ].includes(Object.keys(r).sort().join(',')) ||
      typeof r.origin !== 'string' ||
      typeof r.credentialEnv !== 'string' ||
      !/^SAPLINGS_RUNTIME_[A-Z0-9_]{1,80}$/.test(r.credentialEnv) ||
      typeof r.realm !== 'string' ||
      !/^[-a-z0-9]{2,100}$/.test(r.realm)
    )
      throw Error('Invalid runtime inspection binding');
    const target = checkedTarget(r.target as TenantRuntimeTarget),
      origin = new URL(r.origin),
      token = secret(r.credentialEnv);
    if (
      origin.protocol !== 'https:' ||
      origin.username ||
      origin.password ||
      origin.pathname !== '/' ||
      origin.search ||
      origin.hash ||
      !token ||
      !/^[A-Za-z0-9._~-]{32,256}$/.test(token) ||
      registry.has(key(target))
    )
      throw Error('Invalid or duplicate runtime inspection binding');
    let adminToken: string | undefined;
    if (r.adminCredentialEnv !== undefined) {
      if (
        typeof r.adminCredentialEnv !== 'string' ||
        !/^SAPLINGS_RUNTIME_[A-Z0-9_]{1,80}$/.test(r.adminCredentialEnv)
      )
        throw Error('Invalid runtime admin credential reference');
      adminToken = secret(r.adminCredentialEnv);
      if (!adminToken || adminToken === token || !/^[A-Za-z0-9._~-]{32,256}$/.test(adminToken))
        throw Error('Separate admin credential required');
    }
    registry.set(key(target), { origin, token, realm: r.realm, adminToken });
  }
  return {
    configured: (s: TenantRuntimeTarget) => registry.has(key(s)),
    adminConfigured: (s: TenantRuntimeTarget) => !!registry.get(key(s))?.adminToken,
    async administer(
      target: TenantRuntimeTarget,
      actor: string,
      requestId: string,
      operation: Record<string, unknown>,
    ) {
      const b = registry.get(key(target));
      if (!b?.adminToken) throw new InputError('Runtime administration not configured.', 503);
      try {
        const response = await send(new URL('/api/runtime/kingsman-admin', b.origin), {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
          headers: { authorization: 'Bearer ' + b.adminToken, 'content-type': 'application/json' },
          body: JSON.stringify({ target, actor, requestId, operation }),
        });
        if ([400, 403, 404, 409, 503].includes(response.status))
          throw new InputError(
            'Runtime administration rejected. Refresh before retry.',
            response.status,
          );
        if (
          !response.ok ||
          !response.body ||
          !response.headers.get('content-type')?.startsWith('application/json')
        )
          throw Error('Invalid response');
        const reader = response.body.getReader(),
          chunks: Uint8Array[] = [];
        let size = 0;
        try {
          for (;;) {
            const part = await reader.read();
            if (part.done) break;
            size += part.value.byteLength;
            if (size > 512 * 1024) {
              await reader.cancel();
              throw Error('Response too large');
            }
            chunks.push(part.value);
          }
        } finally {
          reader.releaseLock();
        }
        const envelope = obj(JSON.parse(Buffer.concat(chunks).toString('utf8'))),
          s = obj(envelope.target),
          r = obj(envelope.result);
        if (
          envelope.realm !== b.realm ||
          envelope.requestId !== requestId ||
          s.projectId !== target.projectId ||
          s.tenantId !== target.tenantId ||
          s.environment !== target.environment
        )
          throw Error('Scope mismatch');
        if (operation.action !== 'status') {
          if (
            r.id !== (operation.clientId ?? operation.organizationId) ||
            !n(r.revision) ||
            r.revision !== Number(operation.revision) + 1
          )
            throw Error('Invalid receipt');
          return { id: r.id, revision: r.revision };
        }
        if (
          r.realm !== b.realm ||
          typeof r.organizationsEnabled !== 'boolean' ||
          !Array.isArray(r.clients) ||
          r.clients.length > 200 ||
          !Array.isArray(r.organizations) ||
          r.organizations.length > 200
        )
          throw Error('Invalid administration status');
        const clients = r.clients.map((v) => {
          const c = obj(v);
          if (
            !id(c.clientId) ||
            typeof c.enabled !== 'boolean' ||
            typeof c.managed !== 'boolean' ||
            !n(c.revision) ||
            !['public', 'confidential'].includes(String(c.accessType)) ||
            !Array.isArray(c.redirectUris) ||
            c.redirectUris.length > 100 ||
            c.redirectUris.some((u) => typeof u !== 'string' || u.length > 2048) ||
            c.managed !== c.revision > 0 ||
            (!c.managed && c.redirectUris.length)
          )
            throw Error('Invalid client');
          return {
            clientId: c.clientId,
            enabled: c.enabled,
            managed: c.managed,
            revision: c.revision,
            accessType: c.accessType,
            redirectUris: c.redirectUris,
          };
        });
        const organizations = r.organizations.map((v) => {
          const o = obj(v);
          if (
            !id(o.id) ||
            typeof o.name !== 'string' ||
            o.name.length > 100 ||
            !n(o.revision) ||
            !Array.isArray(o.members) ||
            o.members.length > 500
          )
            throw Error('Invalid organization');
          return {
            id: o.id,
            name: o.name,
            revision: o.revision,
            members: o.members.map((v) => {
              const m = obj(v);
              if (!id(m.userId) || !id(m.role)) throw Error('Invalid member');
              return { userId: m.userId, role: m.role };
            }),
          };
        });
        return {
          realm: r.realm,
          organizationsEnabled: r.organizationsEnabled,
          clients,
          organizations,
        };
      } catch (e) {
        if (e instanceof InputError) throw e;
        throw new InputError(
          'Runtime administration outcome unknown. Refresh status or retry the same operation ID.',
          502,
        );
      }
    },
    async read(target: TenantRuntimeTarget, view: View) {
      const b = registry.get(key(target));
      if (!b) throw new InputError('Runtime inspection not configured.', 503);
      const requestId = randomUUID();
      try {
        const response = await send(new URL('/api/runtime/inspection', b.origin), {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
          headers: { authorization: 'Bearer ' + b.token, 'content-type': 'application/json' },
          body: JSON.stringify({ target, requestId, view }),
        });
        if (
          !response.ok ||
          !response.body ||
          !response.headers.get('content-type')?.startsWith('application/json')
        )
          throw Error('Runtime response unavailable');
        const reader = response.body.getReader(),
          chunks: Uint8Array[] = [];
        let size = 0;
        try {
          for (;;) {
            const part = await reader.read();
            if (part.done) break;
            size += part.value.byteLength;
            if (size > 128 * 1024) {
              await reader.cancel();
              throw Error('Runtime response exceeds limit');
            }
            chunks.push(part.value);
          }
        } finally {
          reader.releaseLock();
        }
        const result = obj(JSON.parse(Buffer.concat(chunks).toString('utf8'))),
          scope = obj(result.target);
        if (
          result.requestId !== requestId ||
          result.view !== view ||
          scope.projectId !== target.projectId ||
          scope.tenantId !== target.tenantId ||
          scope.environment !== target.environment
        )
          throw Error('Runtime inspection scope mismatch');
        return projectInspection(view, result.result, b.realm);
      } catch {
        throw new InputError('Runtime inspection unavailable or response rejected.', 502);
      }
    },
  };
}
