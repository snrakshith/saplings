export interface GridQuery {
  page: number;
  pageSize: number;
  sort?: { columnId: string; direction: 'ascending' | 'descending' };
  filters?: Readonly<Record<string, string>>;
}
export interface GridPage<T> {
  rows: readonly T[];
  total: number;
}
export interface GridProvider<T> {
  load(query: GridQuery, signal: AbortSignal): Promise<GridPage<T>>;
}
