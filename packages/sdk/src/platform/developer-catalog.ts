import type { ActorContext, Store } from '../types.js';
import { atomic, fail, integer, requireActiveTenant, scope, text } from '../runtime/primitives.js';
export interface ServiceEntry {
  id: string;
  name: string;
  owner: string;
  supportRoute: string;
  repository: string;
  runbook: string;
  dependencies: readonly string[];
  lifecycle: 'active' | 'deprecated' | 'retired';
}
export interface ArchitectureDecision {
  id: string;
  serviceId: string;
  title: string;
  decision: string;
  owner: string;
  recordedAt: string;
}
export class ServiceCatalog {
  constructor(
    private readonly store: Store,
    private readonly authorize: (ctx: ActorContext, permission: string) => Promise<void>,
  ) {}
  async register(ctx: ActorContext, s: ServiceEntry) {
    scope(ctx);
    await this.authorize(ctx, 'catalog:write');
    for (const v of [s.id, s.name, s.owner, s.supportRoute, s.repository, s.runbook])
      text(v, 'service metadata', 500);
    if (
      !['active', 'deprecated', 'retired'].includes(s.lifecycle) ||
      !Array.isArray(s.dependencies) ||
      s.dependencies.length > 1000
    )
      return fail('Invalid service metadata');
    for (const dep of s.dependencies) text(dep, 'dependency', 200);
    await requireActiveTenant(this.store, ctx.tenantId);
    await this.store.put(ctx.tenantId, 'developer-services', structuredClone(s));
  }
  async recordDecision(ctx: ActorContext, a: ArchitectureDecision) {
    scope(ctx);
    await this.authorize(ctx, 'catalog:write');
    for (const v of [a.id, a.serviceId, a.title, a.owner, a.decision])
      text(v, 'decision metadata', 4096);
    if (!Number.isFinite(Date.parse(a.recordedAt))) return fail('Invalid decision date');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      if (!(await tx.get(ctx.tenantId, 'developer-services', a.serviceId)))
        return fail('Unknown service', 'NOT_FOUND', 404);
      if (await tx.get(ctx.tenantId, 'developer-decisions', a.id))
        return fail('Immutable ADR ID', 'CONFLICT', 409);
      await tx.put(ctx.tenantId, 'developer-decisions', structuredClone(a));
    });
  }
  async get(ctx: ActorContext, id: string) {
    scope(ctx);
    await this.authorize(ctx, 'catalog:read');
    return this.store.get<ServiceEntry>(
      ctx.tenantId,
      'developer-services',
      text(id, 'service', 200),
    );
  }
  async list(ctx: ActorContext, limit = 100, after?: string) {
    scope(ctx);
    await this.authorize(ctx, 'catalog:read');
    integer(limit, 'limit', 1, 500);
    if (!this.store.page) throw Error('Cursor pagination required');
    return this.store.page<ServiceEntry>(ctx.tenantId, 'developer-services', limit, after);
  }
  async listDecisions(ctx: ActorContext, serviceId: string, limit = 100, after?: string) {
    scope(ctx);
    await this.authorize(ctx, 'catalog:read');
    text(serviceId, 'service', 200);
    integer(limit, 'limit', 1, 500);
    if (!this.store.page) throw Error('Cursor pagination required');
    const batch = await this.store.page<ArchitectureDecision>(
      ctx.tenantId,
      'developer-decisions',
      limit,
      after,
    );
    return { ...batch, items: batch.items.filter((x) => x.serviceId === serviceId) };
  }
}

/** Project catalog projection for hosts with their own authoritative component repository. Never infer support routes or runbooks from absent metadata. */
export function projectCatalogOwnership(component: {
  id: string;
  name: string;
  owner: string;
  kind: string;
  status: string;
  documentation?: string | null;
  revision: number;
}) {
  const { id, name, owner, kind, status, documentation, revision } = component;
  for (const v of [id, name, owner, kind, status]) text(v, 'component metadata', 200);
  integer(revision, 'revision', 1);
  return {
    id,
    name,
    owner,
    kind,
    revision,
    lifecycle: status === 'archived' ? ('retired' as const) : ('active' as const),
    documentation: documentation ?? null,
    ownershipEvidence: 'declared' as const,
  };
}

export type CatalogDecision = ArchitectureDecision & { componentRevision: number };
/** The host owns the catalog. Decisions reference a verified current component revision; no parallel catalog inventory. */
export class ProjectCatalogDecisions {
  constructor(
    private readonly store: Store,
    private readonly authorize: (ctx: ActorContext, permission: string) => Promise<void>,
  ) {}
  async record(
    ctx: ActorContext,
    component: Parameters<typeof projectCatalogOwnership>[0],
    input: { id: string; title: string; decision: string; expectedRevision: number },
  ) {
    scope(ctx);
    await this.authorize(ctx, 'catalog:write');
    const projection = projectCatalogOwnership(component);
    if (projection.lifecycle !== 'active' || projection.revision !== input.expectedRevision)
      return fail('Stale or retired component', 'CONFLICT', 409);
    const row: CatalogDecision = {
      id: text(input.id, 'decision id', 200),
      serviceId: projection.id,
      title: text(input.title, 'title', 200),
      decision: text(input.decision, 'decision', 4096),
      owner: ctx.actorId,
      recordedAt: new Date().toISOString(),
      componentRevision: projection.revision,
    };
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      if (await tx.get(ctx.tenantId, 'developer-decisions', row.id))
        return fail('Immutable ADR ID', 'CONFLICT', 409);
      await tx.put(ctx.tenantId, 'developer-decisions', row);
      return row;
    });
  }
  async list(ctx: ActorContext, componentId: string, after?: string) {
    scope(ctx);
    await this.authorize(ctx, 'catalog:read');
    text(componentId, 'component', 200);
    if (!this.store.page) throw Error('Cursor pagination required');
    const page = await this.store.page<CatalogDecision>(
      ctx.tenantId,
      'developer-decisions',
      100,
      after,
    );
    return {
      ...page,
      items: page.items.filter(
        (row) => row.serviceId === componentId && Number.isSafeInteger(row.componentRevision),
      ),
    };
  }
}
