import type { ReactNode } from 'react';
export interface Column<T> {
  id: string;
  header: ReactNode;
  render: (row: T) => ReactNode;
  sortable?: boolean;
}

export interface DataGridProps<T> {
  rows: readonly T[];
  viewport?: VirtualGridOptions;
  columns: readonly Column<T>[];
  rowKey: (row: T) => string;
  caption: string;
  emptyMessage?: string;
  selectedKeys?: ReadonlySet<string>;
  onSelect?: (key: string, selected: boolean) => void;
  sort?: { columnId: string; direction: SortDirection };
  onSort?: (columnId: string, direction: SortDirection) => void;
}

export type SortDirection = 'ascending' | 'descending';
export interface VirtualGridOptions {
  height: number;
  estimatedRowHeight: number;
  overscan?: number;
}
