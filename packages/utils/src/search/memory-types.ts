export interface SearchDocument<T> {
  id: string;
  tenantId: string;
  item: T;
  text: readonly string[];
  facets?: Readonly<Record<string, readonly string[]>>;
}
export interface MemorySearchOptions<T, Context> {
  tenant: (context: Context) => string;
  authorize: (context: Context, document: SearchDocument<T>) => boolean | Promise<boolean>;
}
