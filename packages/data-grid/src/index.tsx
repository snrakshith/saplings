import type { ReactNode } from 'react';

export interface Column<T> {
  id: string;
  header: ReactNode;
  render: (row: T) => ReactNode;
}
export interface DataGridProps<T> {
  rows: readonly T[];
  columns: readonly Column<T>[];
  rowKey: (row: T) => string;
  caption: string;
  emptyMessage?: string;
}
/** Semantic table. Server sorting, pagination and virtualization are application-owned. */
export function DataGrid<T>({
  rows,
  columns,
  rowKey,
  caption,
  emptyMessage = 'No results',
}: DataGridProps<T>) {
  return (
    <table>
      <caption>{caption}</caption>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column.id} scope="col">
              {column.header}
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
