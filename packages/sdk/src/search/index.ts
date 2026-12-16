import type { ActorContext, Store } from '../types.js';
import { atomic, scope, text } from '../runtime/primitives.js';
export interface SearchDocument {
  id: string;
  version: number;
  text: string;
  allowedActorIds: readonly string[];
  updatedAt: string;
}
/** Tenant-scoped reference search, not an external full-text indexing engine. Host must authorize writes. */
export class TenantSearchIndex {
  constructor(private readonly store: Store) {}
  async upsert(ctx: ActorContext, doc: SearchDocument) {
    scope(ctx);
    text(doc.id, 'id', 200);
    if (
      typeof doc.text !== 'string' ||
      doc.text.length > 65536 ||
      !Array.isArray(doc.allowedActorIds) ||
      doc.allowedActorIds.length > 1000 ||
      doc.allowedActorIds.some((x) => typeof x !== 'string' || !x.trim() || x.length > 200)
    )
      throw Error('Invalid indexed document');
    if (
      !Number.isSafeInteger(doc.version) ||
      doc.version < 1 ||
      !Number.isFinite(Date.parse(doc.updatedAt))
    )
      throw new Error('Invalid document revision');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      const previous = await tx.get<SearchDocument>(ctx.tenantId, 'search-documents', doc.id);
      if (previous?.version === doc.version && JSON.stringify(previous) === JSON.stringify(doc))
        return;
      if (previous && previous.version >= doc.version) throw new Error('Stale search document');
      await tx.put(ctx.tenantId, 'search-documents', structuredClone(doc));
    });
  }
  async delete(ctx: ActorContext, id: string) {
    scope(ctx);
    text(id, 'id', 200);
    return this.store.delete(ctx.tenantId, 'search-documents', id);
  }
  async search(ctx: ActorContext, query: string, limit = 20) {
    scope(ctx);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('Invalid limit');
    const term = query.toLocaleLowerCase();
    return (await this.store.list<SearchDocument>(ctx.tenantId, 'search-documents'))
      .filter(
        (d) => d.allowedActorIds.includes(ctx.actorId) && d.text.toLocaleLowerCase().includes(term),
      )
      .sort((a, b) => a.id.localeCompare(b.id))
      .slice(0, limit);
  }
}

/** Provider returns candidates only; authoritative Store ACL and revision are checked before disclosure. */
export interface SearchCandidateProvider {
  search(
    ctx: ActorContext,
    query: { text: string; limit: number },
    signal?: AbortSignal,
  ): Promise<{ items: readonly { id: string; version: number }[] }>;
}
export async function searchWithProvider(
  store: Store,
  ctx: ActorContext,
  provider: SearchCandidateProvider,
  query: string,
  limit = 20,
  signal?: AbortSignal,
) {
  scope(ctx);
  text(query, 'query', 200);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw Error('Invalid limit');
  const result = await provider.search(ctx, { text: query, limit }, signal);
  signal?.throwIfAborted();
  if (!Array.isArray(result.items) || result.items.length > 100)
    throw Error('Invalid search candidates');
  const seen = new Set<string>(),
    out: SearchDocument[] = [];
  for (const item of result.items) {
    if (typeof item.id !== 'string' || seen.has(item.id)) continue;
    seen.add(item.id);
    const row = await store.get<SearchDocument>(ctx.tenantId, 'search-documents', item.id);
    if (row && row.version === item.version && row.allowedActorIds.includes(ctx.actorId))
      out.push(row);
    if (out.length === limit) break;
  }
  return out;
}

/** Interface implemented by the existing @saplings/utils/search createSqliteSearch index. */
export interface CandidateIndex {
  provider: SearchCandidateProvider;
  upsert(doc: {
    tenantId: string;
    id: string;
    text: string;
    item: { id: string; version: number };
    readers: readonly string[];
  }): void | Promise<void>;
  remove(tenantId: string, id: string): void | Promise<void>;
}
/** Rebuild/repair a derived index from the authoritative Store. Serialize rebuilds per tenant in the host.
 * Search always revalidates candidates so stale entries cannot disclose deleted or restricted content.
 */
export async function rebuildSearchPage(
  store: Store,
  ctx: ActorContext,
  index: CandidateIndex,
  authorize: (ctx: ActorContext, permission: string) => Promise<void>,
  after?: string,
) {
  scope(ctx);
  await authorize(ctx, 'search:write');
  if (!store.page) throw Error('Cursor pagination required');
  const page = await store.page<SearchDocument>(ctx.tenantId, 'search-documents', 100, after);
  for (const row of page.items)
    await index.upsert({
      tenantId: ctx.tenantId,
      id: row.id,
      text: row.text,
      item: { id: row.id, version: row.version },
      readers: row.allowedActorIds,
    });
  return { indexed: page.items.length, next: page.next };
}
export class IndexedTenantSearch {
  private readonly documents: TenantSearchIndex;
  constructor(
    private readonly store: Store,
    private readonly index: CandidateIndex,
    private readonly authorize: (ctx: ActorContext, permission: string) => Promise<void>,
  ) {
    this.documents = new TenantSearchIndex(store);
  }
  async upsert(ctx: ActorContext, doc: SearchDocument) {
    scope(ctx);
    await this.authorize(ctx, 'search:write');
    await this.documents.upsert(ctx, doc);
    // A failed projection does not roll back authoritative data. Rebuild repairs it.
    await this.index.upsert({
      tenantId: ctx.tenantId,
      id: doc.id,
      text: doc.text,
      item: { id: doc.id, version: doc.version },
      readers: doc.allowedActorIds,
    });
  }
  async delete(ctx: ActorContext, id: string) {
    scope(ctx);
    await this.authorize(ctx, 'search:write');
    await this.documents.delete(ctx, id);
    await this.index.remove(ctx.tenantId, id);
  }
  async search(ctx: ActorContext, query: string, limit = 20, signal?: AbortSignal) {
    scope(ctx);
    await this.authorize(ctx, 'search:read');
    return searchWithProvider(this.store, ctx, this.index.provider, query, limit, signal);
  }
  rebuild(ctx: ActorContext, after?: string) {
    return rebuildSearchPage(this.store, ctx, this.index, this.authorize, after);
  }
}
