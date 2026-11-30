import type { SearchPage, SearchQuery, SearchProvider } from './provider-types.js';
export function createSearchService<T, Context>(provider: SearchProvider<T, Context>) {
  return {
    search(context: Context, query: SearchQuery, signal?: AbortSignal) {
      if (query.text.length > 500) throw new Error('Search query too long');
      if (
        query.limit !== undefined &&
        (!Number.isSafeInteger(query.limit) || query.limit < 1 || query.limit > 500)
      )
        throw new Error('Invalid search limit');
      if (query.cursor !== undefined && query.cursor.length > 2048)
        throw new Error('Invalid search cursor');
      return provider.search(context, query, signal);
    },
  };
}
