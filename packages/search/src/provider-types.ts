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
