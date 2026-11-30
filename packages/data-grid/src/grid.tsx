import type { ReactNode } from 'react';
import type { SortDirection } from './operations.js';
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
