import type { GridQuery, GridPage, GridProvider } from './remote-types.js';
/** Cancel superseded requests and never commit stale rows. The provider enforces server authorization. */
export function createGridController<T>(provider: GridProvider<T>) {
  let sequence = 0;
  let active: AbortController | undefined;
  return {
    async load(query: GridQuery): Promise<GridPage<T> | undefined> {
      const { page: pageIndex, pageSize } = query;
      const offset = pageIndex * pageSize;
      if (
        !Number.isSafeInteger(pageIndex) ||
        pageIndex < 0 ||
        !Number.isSafeInteger(pageSize) ||
        pageSize < 1 ||
        pageSize > 500 ||
        !Number.isSafeInteger(offset) ||
        !Number.isSafeInteger(offset + pageSize)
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
          !page ||
          !Array.isArray(page.rows) ||
          !Number.isSafeInteger(page.total) ||
          page.total < 0 ||
          page.rows.length > Math.min(pageSize, Math.max(0, page.total - offset)) ||
          (page.unfilteredTotal !== undefined &&
            (!Number.isSafeInteger(page.unfilteredTotal) || page.unfilteredTotal < page.total))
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
