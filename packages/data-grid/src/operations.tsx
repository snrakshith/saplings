import type { SortDirection } from './types.js';
export type { SortDirection } from './types.js';
export function paginate<T>(rows: readonly T[], page: number, pageSize: number) {
  if (
    !Number.isSafeInteger(page) ||
    page < 0 ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 500
  )
    throw new Error('Invalid pagination');
  return rows.slice(page * pageSize, (page + 1) * pageSize);
}

/** Stable sort over a caller-supplied comparison; never mutates the input. */
export function sortRows<T>(
  rows: readonly T[],
  compare: (a: T, b: T) => number,
  direction: SortDirection = 'ascending',
): T[] {
  const multiplier = direction === 'ascending' ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => multiplier * compare(a.row, b.row) || a.index - b.index)
    .map(({ row }) => row);
}
/** Calculate a fixed-height visible slice; use only when all rows have the specified height. */
export function virtualWindow<T>(
  rows: readonly T[],
  scrollTop: number,
  viewportHeight: number,
  rowHeight: number,
  overscan = 2,
) {
  if (
    ![scrollTop, viewportHeight, rowHeight].every(Number.isFinite) ||
    scrollTop < 0 ||
    viewportHeight < 0 ||
    rowHeight <= 0 ||
    !Number.isSafeInteger(overscan) ||
    overscan < 0
  )
    throw new Error('Invalid virtual window');
  const start = Math.min(rows.length, Math.max(0, Math.floor(scrollTop / rowHeight) - overscan));
  const end = Math.min(rows.length, Math.ceil((scrollTop + viewportHeight) / rowHeight) + overscan);
  return {
    rows: rows.slice(start, Math.max(start, end)),
    start,
    offset: start * rowHeight,
    totalHeight: rows.length * rowHeight,
  };
}

/** Group rows in first-seen order without mutating input. Keys are application-defined. */
export function groupRows<T, K>(rows: readonly T[], keyOf: (row: T) => K) {
  const groups = new Map<K, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return [...groups].map(([key, items]) => ({ key, rows: items }));
}

/** Compute a new controlled selection for the supplied page, never for unseen server rows. */
export function selectPage<T>(
  rows: readonly T[],
  keyOf: (row: T) => string,
  current: ReadonlySet<string>,
  selected: boolean,
): Set<string> {
  const next = new Set(current);
  for (const row of rows) {
    const key = keyOf(row);
    if (selected) next.add(key);
    else next.delete(key);
  }
  return next;
}
