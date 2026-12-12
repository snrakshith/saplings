import { runtimeDomain, runtimeKinds } from '@saplings/types/delivery';
import type {
  OtaRolloutView,
  AltairServiceProfile,
  AltairServiceProfileInput,
  DeliveryPlatform,
  DeliveryDashboard,
  DeliveryObservation,
  DeliveryOperationDiagnostics,
  MobileProjectProfile,
  MobileProjectProfileInput,
  RuntimeDomain,
  RuntimeScope,
  RuntimeOperation,
  DomainRequest,
  RuntimeEvent,
  RuntimeInventory,
  RuntimeInventoryQuery,
  RuntimeInventoryPage,
  RuntimePreview,
  PostgresHealthView,
  WebsiteInventory,
  WebsiteInventoryQuery,
  WebsiteHistory,
  WebsiteRelease,
  WebsiteTarget,
  WebsiteDomain,
  WebsitePreview,
} from '@saplings/types/delivery';
export type * from '@saplings/types/delivery';
export type DeliveryTransport = <T>(
  path: string,
  method: 'GET' | 'POST',
  body?: unknown,
  signal?: AbortSignal,
) => Promise<T>;
const segment = (v: string) => {
  if (
    typeof v !== 'string' ||
    !v ||
    v.length > 200 ||
    /[\/\\\x00-\x20]/.test(v) ||
    v === '.' ||
    v === '..'
  )
    throw Error('Invalid delivery scope segment.');
  return encodeURIComponent(v);
};
/** Shared typed scoped client, with caller-provided authenticated transport (browser CSRF or trusted CLI). */
export function deliveryClient(scope: RuntimeScope, send: DeliveryTransport) {
  if (!['development', 'staging', 'production', 'test'].includes(scope.environment))
    throw Error('Invalid environment.');
  const base =
    '/projects/' +
    segment(scope.projectId) +
    '/tenants/' +
    segment(scope.tenantId) +
    '/environments/' +
    segment(scope.environment) +
    '/delivery-platform';
  const domainPath = (domain: RuntimeDomain) => {
    if (domain !== 'flow' && domain !== 'altair') throw Error('Invalid delivery domain.');
    return base + '/runtime/' + domain;
  };
  const sites = base + '/websites',
    id = (v: string) => {
      if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v))
        throw Error('Invalid operation ID.');
      return v;
    };
  const reconcile = (domain: RuntimeDomain, operationId: string, revision: number) => {
    if (!Number.isSafeInteger(revision) || revision < 1) throw Error('Invalid revision.');
    return send<RuntimeOperation>(
      domainPath(domain) + '/' + id(operationId) + '/reconcile',
      'POST',
      { revision },
    );
  };
  const websitesPage = (query: WebsiteInventoryQuery = {}, signal?: AbortSignal) => {
    const params = new URLSearchParams();
    if (query.status !== undefined) params.set('status', query.status);
    if (query.cursor !== undefined) params.set('cursor', query.cursor);
    return send<WebsiteInventory>(
      sites + (params.size ? '?' + params.toString() : ''),
      'GET',
      undefined,
      signal,
    );
  };
  const operationsPage = (
    domain: RuntimeDomain,
    query: RuntimeInventoryQuery = {},
    signal?: AbortSignal,
  ) => {
    const params = new URLSearchParams();
    if (query.kind !== undefined) params.set('kind', query.kind);
    if (query.status !== undefined) params.set('status', query.status);
    if (query.resourceId !== undefined) {
      if (domain !== 'altair') throw Error('Resource history is Altair-only.');
      params.set('resourceId', id(query.resourceId));
    }
    if (query.cursor !== undefined) params.set('cursor', query.cursor);
    return send<RuntimeInventory & RuntimeInventoryPage>(
      domainPath(domain) + (params.size ? '?' + params.toString() : ''),
      'GET',
      undefined,
      signal,
    );
  };
  const request = (domain: RuntimeDomain, plan: unknown, idempotencyKey: string) =>
    send<RuntimeOperation>(domainPath(domain), 'POST', { plan, idempotencyKey });
  return {
    discover: (signal?: AbortSignal) => send<DeliveryPlatform>(base, 'GET', undefined, signal),
    websitesPage,
    websites: (signal?: AbortSignal) => websitesPage({}, signal),
    requestWebsite: (plan: unknown, idempotencyKey: string) =>
      send<WebsiteRelease>(sites, 'POST', { plan, idempotencyKey }),
    approveWebsite: (releaseId: string) =>
      send<WebsiteRelease>(sites + '/' + id(releaseId) + '/approve', 'POST', {}),
    selectWebsite: (releaseId: string, revision: number) =>
      send<WebsiteTarget | WebsitePreview>(sites + '/' + id(releaseId) + '/select', 'POST', {
        revision,
      }),
    previewState: (preview: string, signal?: AbortSignal) => {
      if (!/^pr-[1-9][0-9]{0,9}$/.test(preview)) throw Error('Invalid preview.');
      return send<WebsitePreview>(sites + '/previews/' + preview, 'GET', undefined, signal);
    },
    retirePreview: (preview: string) => {
      if (!/^pr-[1-9][0-9]{0,9}$/.test(preview)) throw Error('Invalid preview.');
      return send<WebsitePreview>(sites + '/previews/' + preview + '/retire', 'POST', {});
    },
    websiteRelease: (releaseId: string, signal?: AbortSignal) =>
      send<WebsiteRelease>(sites + '/' + id(releaseId), 'GET', undefined, signal),
    websiteHistory: (releaseId: string, signal?: AbortSignal) =>
      send<WebsiteHistory>(sites + '/' + id(releaseId) + '/history', 'GET', undefined, signal),
    requestDomain: (domain: string) => send<WebsiteDomain>(sites + '/domains', 'POST', { domain }),
    verifyDomain: (domain: string) =>
      send<WebsiteDomain>(sites + '/domains/verify', 'POST', { domain }),
    altairServices: (signal?: AbortSignal) =>
      send<AltairServiceProfile[]>(domainPath('altair') + '/services', 'GET', undefined, signal),
    createAltairService: (profile: AltairServiceProfileInput) =>
      send<AltairServiceProfile>(domainPath('altair') + '/services', 'POST', profile),
    otaRollout: (operationId: string, signal?: AbortSignal) =>
      send<OtaRolloutView>(
        domainPath('flow') + '/' + id(operationId) + '/rollout',
        'GET',
        undefined,
        signal,
      ),
    selectOtaRollout: (operationId: string, revision: number, percent: number) => {
      if (
        !Number.isSafeInteger(revision) ||
        revision < 0 ||
        !Number.isSafeInteger(percent) ||
        percent < 0 ||
        percent > 100
      )
        throw Error('Invalid OTA rollout.');
      return send<OtaRolloutView>(domainPath('flow') + '/' + id(operationId) + '/rollout', 'POST', {
        revision,
        percent,
      });
    },
    mobileProfiles: (signal?: AbortSignal) =>
      send<MobileProjectProfile[]>(domainPath('flow') + '/profiles', 'GET', undefined, signal),
    createMobileProfile: (profile: MobileProjectProfileInput) =>
      send<MobileProjectProfile>(domainPath('flow') + '/profiles', 'POST', profile),
    diagnostics: (domain: RuntimeDomain, operationId: string, signal?: AbortSignal) =>
      send<DeliveryOperationDiagnostics>(
        domainPath(domain) + '/' + id(operationId) + '/diagnostics',
        'GET',
        undefined,
        signal,
      ),
    observations: (domain: RuntimeDomain, signal?: AbortSignal) =>
      send<DeliveryObservation>(domainPath(domain) + '/observations', 'GET', undefined, signal),
    dashboard: (domain: RuntimeDomain, signal?: AbortSignal) =>
      send<DeliveryDashboard>(domainPath(domain) + '/dashboard', 'GET', undefined, signal),
    operation: (domain: RuntimeDomain, operationId: string, signal?: AbortSignal) =>
      send<RuntimeOperation>(domainPath(domain) + '/' + id(operationId), 'GET', undefined, signal),
    requestDomainOperation: (plan: DomainRequest, idempotencyKey: string) => {
      if (!plan || !runtimeKinds.includes(plan.kind)) throw Error('Invalid runtime kind.');
      return request(runtimeDomain(plan.kind), plan, idempotencyKey);
    },
    operationsPage,
    operations: (domain: RuntimeDomain, signal?: AbortSignal) => operationsPage(domain, {}, signal),
    preview: (domain: RuntimeDomain, plan: unknown) =>
      send<RuntimePreview>(domainPath(domain) + '/preview', 'POST', plan),
    request,
    transition: (
      domain: RuntimeDomain,
      operationId: string,
      action: 'approve' | 'cancel',
      revision: number,
    ) => {
      if (action !== 'approve' && action !== 'cancel') throw Error('Invalid transition.');
      if (!Number.isSafeInteger(revision) || revision < 1) throw Error('Invalid revision.');
      return send<RuntimeOperation>(
        domainPath(domain) + '/' + id(operationId) + '/' + action,
        'POST',
        { revision },
      );
    },
    reconcile,
    reconcilePostgres: (operationId: string, expectedRevision: number) =>
      reconcile('altair', operationId, expectedRevision),
    postgresHealth: (operationId: string, signal?: AbortSignal) =>
      send<PostgresHealthView>(
        domainPath('altair') + '/' + id(operationId) + '/health',
        'GET',
        undefined,
        signal,
      ),
    history: (domain: RuntimeDomain, operationId: string, signal?: AbortSignal) =>
      send<RuntimeEvent[]>(
        domainPath(domain) + '/' + id(operationId) + '/history',
        'GET',
        undefined,
        signal,
      ),
  };
}

export type DeliveryClient = ReturnType<typeof deliveryClient>;
