import { useGridViewport } from './viewport.js';
import type { DataGridProps } from './types.js';
export type { Column, DataGridProps } from './types.js';

/** Semantic table. Server sorting, pagination and virtualization are application-owned. */
export function DataGrid<T>({
  rows,
  viewport,
  columns,
  hiddenColumnIds,
  rowKey,
  caption,
  emptyMessage = 'No results',
  selectedKeys,
  onSelect,
  sort,
  onSort,
}: DataGridProps<T>) {
  const view = useGridViewport(rows, rowKey, viewport);
  const visibleColumns = columns.filter((column) => !hiddenColumnIds?.has(column.id));
  const span = Math.max(1, visibleColumns.length + Number(Boolean(onSelect)));
  const spacer = (height: number) =>
    height > 0 && (
      <tr aria-hidden="true">
        <td colSpan={span} style={{ height, padding: 0, border: 0 }} />
      </tr>
    );
  const table = (
    <table ref={view.table} aria-rowcount={viewport ? rows.length + 1 : undefined}>
      <caption>{caption}</caption>
      <thead>
        <tr>
          {onSelect && <th scope="col">Select</th>}
          {visibleColumns.map((column) => (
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
        {spacer(view.top)}
        {rows.length ? (
          rows.slice(view.start, view.end).map((row, index) => (
            <tr
              key={rowKey(row)}
              data-row-key={rowKey(row)}
              aria-rowindex={viewport ? view.start + index + 2 : undefined}
            >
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
              {visibleColumns.map((column) => (
                <td key={column.id}>{column.render(row)}</td>
              ))}
            </tr>
          ))
        ) : (
          <tr>
            <td colSpan={span}>{emptyMessage}</td>
          </tr>
        )}
        {spacer(view.bottom)}
      </tbody>
    </table>
  );
  return viewport ? (
    <div
      role="region"
      aria-label={caption}
      tabIndex={0}
      style={{ height: viewport.height, overflow: 'auto' }}
      onScroll={(e) => view.setScroll(e.currentTarget.scrollTop)}
    >
      {table}
    </div>
  ) : (
    table
  );
}
