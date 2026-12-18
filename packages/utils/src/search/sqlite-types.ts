/** Minimal synchronous SQLite interface compatible with node:sqlite DatabaseSync. */
export interface SearchDatabase {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...args: string[]): unknown;
    all(...args: string[]): Record<string, unknown>[];
  };
}
export interface SearchScope {
  tenantId: string;
  reader: string;
}
export interface IndexedDocument<T> {
  tenantId: string;
  id: string;
  text: string;
  item: T;
  readers: readonly string[];
  facets?: Readonly<Record<string, readonly string[]>>;
}
