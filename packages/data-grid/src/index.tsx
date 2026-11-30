import type { ReactNode } from 'react';

export interface Column<T> {
  id: string;
  header: ReactNode;
  render: (row: T) => ReactNode;
  sortable?: boolean;
}
export interface DataGridProps<T> {
  rows: readonly T[];
  columns: readonly Column<T>[];
  rowKey: (row: T) => string;
  caption: string;
  emptyMessage?: string;
  sort?: { columnId: string; direction: SortDirection };
  onSort?: (columnId: string, direction: SortDirection) => void;
}
/** Semantic table. Server sorting, pagination and virtualization are application-owned. */
export function DataGrid<T>({
  rows,
  columns,
  rowKey,
  caption,
  emptyMessage = 'No results',
  sort,
  onSort,
}: DataGridProps<T>) {
  return (
    <table>
      <caption>{caption}</caption>
      <thead>
        <tr>
          {columns.map((column) => (
            <th
              key={column.id}
              scope="col"
              aria-sort={sort?.columnId === column.id ? sort.direction : undefined}
            >
              {column.sortable && onSort ? (
                <button
                  type="button"
                  onClick={() =>
                    onSort(
                      column.id,
                      sort?.columnId === column.id && sort.direction === 'ascending'
                        ? 'descending'
                        : 'ascending',
                    )
                  }
                >
                  {column.header}
                </button>
              ) : (
                column.header
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.length ? (
          rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((column) => (
                <td key={column.id}>{column.render(row)}</td>
              ))}
            </tr>
          ))
        ) : (
          <tr>
            <td colSpan={Math.max(1, columns.length)}>{emptyMessage}</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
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

export type SortDirection = 'ascending' | 'descending';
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
