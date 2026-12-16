import type { SearchProvider, SearchQuery, SearchPage } from './provider-types.js';
import type { SearchDocument, MemorySearchOptions } from './memory-types.js';

/** In-process indexed fixture. Production adapters must implement durable, server-authorized storage. */
export function createMemorySearchProvider<T, Context>(options: MemorySearchOptions<T, Context>) {
  const tenants = new Map<string, Map<string, SearchDocument<T>>>();
  function upsert(document: SearchDocument<T>) {
    if (!document.tenantId || !document.id) throw new Error('Tenant and id are required');
    let entries = tenants.get(document.tenantId);
    if (!entries) {
      entries = new Map();
      tenants.set(document.tenantId, entries);
    }
    entries.set(document.id, structuredClone(document));
  }
  function remove(tenantId: string, id: string) {
    return tenants.get(tenantId)?.delete(id) ?? false;
  }
  const provider: SearchProvider<T, Context> = {
    async search(
      context: Context,
      query: SearchQuery,
      signal?: AbortSignal,
    ): Promise<SearchPage<T>> {
      const tenant = options.tenant(context);
      if (!tenant) throw new Error('Tenant is required');
      if (
        query.text.length > 500 ||
        !Number.isSafeInteger(query.limit ?? 20) ||
        (query.limit ?? 20) < 1 ||
        (query.limit ?? 20) > 500
      )
        throw new Error('Invalid search query');
      const offset = query.cursor === undefined ? 0 : Number(query.cursor);
      if (
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        (query.cursor !== undefined && String(offset) !== query.cursor)
      )
        throw new Error('Invalid search cursor');
      const terms = query.text.toLocaleLowerCase().trim().split(/\s+/u).filter(Boolean);
      const entries = [...(tenants.get(tenant)?.values() ?? [])].sort((a, b) =>
        a.id.localeCompare(b.id),
      );
      const matched: SearchDocument<T>[] = [];
      for (const document of entries) {
        if (signal?.aborted) throw signal.reason;
        const allowed = await options.authorize(context, structuredClone(document));
        if (signal?.aborted) throw signal.reason;
        if (!allowed) continue;
        if (
          !terms.every((term) =>
            document.text.some((value) => value.toLocaleLowerCase().includes(term)),
          )
        )
          continue;
        if (
          !Object.entries(query.filters ?? {}).every(
            ([field, selected]) =>
              !selected.length ||
              selected.some((value) => document.facets?.[field]?.includes(value)),
          )
        )
          continue;
        matched.push(document);
      }
      if (signal?.aborted) throw signal.reason;
      const facets: Record<string, Record<string, number>> = Object.create(null);
      for (const document of matched)
        for (const [field, values] of Object.entries(document.facets ?? {})) {
          const counts = (facets[field] ??= Object.create(null));
          for (const value of new Set(values)) counts[value] = (counts[value] ?? 0) + 1;
        }
      const limit = query.limit ?? 20;
      const page = matched.slice(offset, offset + limit);
      return {
        items: structuredClone(page.map((document) => document.item)),
        facets,
        ...(offset + limit < matched.length ? { nextCursor: String(offset + limit) } : {}),
      };
    },
  };
  return { provider, upsert, remove };
}
