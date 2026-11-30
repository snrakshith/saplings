export interface SearchPage<T> {
  items: T[];
  nextCursor?: string;
  facets: Record<string, Record<string, number>>;
}
export interface SearchQuery {
  text: string;
  filters?: Readonly<Record<string, readonly string[]>>;
  cursor?: string;
  limit?: number;
}
/** Provider must enforce identity and tenant authorization on the server. */
export interface SearchProvider<T, Context> {
  search(context: Context, query: SearchQuery, signal?: AbortSignal): Promise<SearchPage<T>>;
}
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
