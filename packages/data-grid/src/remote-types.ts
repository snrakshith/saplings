export interface GridQuery {
  page: number;
  pageSize: number;
  sort?: { columnId: string; direction: 'ascending' | 'descending' };
  filters?: Readonly<Record<string, string>>;
}
export interface GridPage<T> {
  rows: readonly T[];
  total: number;
  unfilteredTotal?: number;
}
export interface GridProvider<T> {
  load(query: GridQuery, signal: AbortSignal): Promise<GridPage<T>>;
}
export interface RemoteGridProps<T> extends Omit<
  import('./types.js').DataGridProps<T>,
  'rows' | 'sort' | 'onSort'
> {
  provider: GridProvider<T>;
  query: GridQuery;
  renderSummary?(page: GridPage<T>): import('react').ReactNode;
  onQueryChange(query: GridQuery): void;
}
