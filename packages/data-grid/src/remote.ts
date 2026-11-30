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
/** Cancel superseded requests and never commit stale rows. The provider enforces server authorization. */
export function createGridController<T>(provider: GridProvider<T>) {
  let sequence = 0;
  let active: AbortController | undefined;
  return {
    async load(query: GridQuery): Promise<GridPage<T> | undefined> {
      if (
        !Number.isSafeInteger(query.page) ||
        query.page < 0 ||
        !Number.isSafeInteger(query.pageSize) ||
        query.pageSize < 1 ||
        query.pageSize > 500
      )
        throw Error('Invalid grid pagination');
      active?.abort();
      const controller = new AbortController();
      active = controller;
      const current = ++sequence;
      try {
        const page = await provider.load(query, controller.signal);
        if (current !== sequence || controller.signal.aborted) return undefined;
        if (
          !Number.isSafeInteger(page.total) ||
          page.total < 0 ||
          page.rows.length > query.pageSize
        )
          throw Error('Invalid grid response');
        return page;
      } catch (error) {
        if (current !== sequence || controller.signal.aborted) return undefined;
        throw error;
      } finally {
        if (current === sequence) active = undefined;
      }
    },
    cancel() {
      sequence++;
      active?.abort();
      active = undefined;
    },
  };
}
