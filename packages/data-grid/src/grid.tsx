import type { DataGridProps } from './types.js';
export type { Column, DataGridProps } from './types.js';

/** Semantic table. Server sorting, pagination and virtualization are application-owned. */
export function DataGrid<T>({
  rows,
  columns,
  rowKey,
  caption,
  emptyMessage = 'No results',
  selectedKeys,
  onSelect,
  sort,
  onSort,
}: DataGridProps<T>) {
  return (
    <table>
      <caption>{caption}</caption>
      <thead>
        <tr>
          {onSelect && <th scope="col">Select</th>}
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
              {onSelect && (
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Select ${rowKey(row)}`}
                    checked={selectedKeys?.has(rowKey(row)) ?? false}
                    onChange={(event) => onSelect(rowKey(row), event.target.checked)}
                  />
                </td>
              )}
              {columns.map((column) => (
                <td key={column.id}>{column.render(row)}</td>
              ))}
            </tr>
          ))
        ) : (
          <tr>
            <td colSpan={Math.max(1, columns.length + (onSelect ? 1 : 0))}>{emptyMessage}</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
