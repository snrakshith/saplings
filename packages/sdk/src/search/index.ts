import type { ActorContext, Store } from '../types.js';
import { atomic, scope, text } from '../runtime/primitives.js';
export interface SearchDocument { id: string; version: number; text: string; allowedActorIds: readonly string[]; updatedAt: string }
/** Tenant-scoped reference search, not an external full-text indexing engine. Host must authorize writes. */
export class TenantSearchIndex {
  constructor(private readonly store: Store) {}
  async upsert(ctx: ActorContext, doc: SearchDocument) {
    scope(ctx); text(doc.id, 'id', 200);
    if (!Number.isSafeInteger(doc.version) || doc.version < 1 || !Number.isFinite(Date.parse(doc.updatedAt))) throw new Error('Invalid document revision');
    return atomic(this.store, ctx.tenantId, async tx => {
      const previous = await tx.get<SearchDocument>(ctx.tenantId, 'search-documents', doc.id);
      if (previous && previous.version >= doc.version) throw new Error('Stale search document');
      await tx.put(ctx.tenantId, 'search-documents', structuredClone(doc));
    });
  }
  async delete(ctx: ActorContext, id: string) { scope(ctx); text(id, 'id', 200); return this.store.delete(ctx.tenantId, 'search-documents', id); }
  async search(ctx: ActorContext, query: string, limit = 20) {
    scope(ctx);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('Invalid limit');
    const term = query.toLocaleLowerCase();
    return (await this.store.list<SearchDocument>(ctx.tenantId, 'search-documents'))
      .filter(d => d.allowedActorIds.includes(ctx.actorId) && d.text.toLocaleLowerCase().includes(term))
      .sort((a,b) => a.id.localeCompare(b.id)).slice(0, limit);
  }
}

/** Provider returns candidates only; authoritative Store ACL and revision are checked before disclosure. */
export interface SearchCandidateProvider {search(ctx:ActorContext,query:{text:string;limit:number},signal?:AbortSignal):Promise<{items:readonly {id:string;version:number}[]}>}
export async function searchWithProvider(store:Store,ctx:ActorContext,provider:SearchCandidateProvider,query:string,limit=20,signal?:AbortSignal){
  scope(ctx);text(query,'query',200);if(!Number.isSafeInteger(limit)||limit<1||limit>100)throw Error('Invalid limit');
  const result=await provider.search(ctx,{text:query,limit},signal);signal?.throwIfAborted();
  if(!Array.isArray(result.items)||result.items.length>100)throw Error('Invalid search candidates');
  const seen=new Set<string>(),out:SearchDocument[]=[];
  for(const item of result.items){if(typeof item.id!=='string'||seen.has(item.id))continue;seen.add(item.id);
    const row=await store.get<SearchDocument>(ctx.tenantId,'search-documents',item.id);
    if(row&&row.version===item.version&&row.allowedActorIds.includes(ctx.actorId))out.push(row);
    if(out.length===limit)break;
  }
  return out;
}
