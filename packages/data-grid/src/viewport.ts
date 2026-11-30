import { useState, useLayoutEffect, useMemo, useRef } from 'react';
import type { VirtualGridOptions } from './types.js';
export function useGridViewport<T>(
  rows: readonly T[],
  key: (row: T) => string,
  options?: VirtualGridOptions,
) {
  const table = useRef<HTMLTableElement>(null);
  const [scrollTop, setScroll] = useState(0);
  const [sizes, setSizes] = useState<ReadonlyMap<string, number>>(new Map());
  const offsets = useMemo(() => {
    if (!options) return [];
    if (
      !Number.isFinite(options.height) ||
      options.height <= 0 ||
      !Number.isFinite(options.estimatedRowHeight) ||
      options.estimatedRowHeight <= 0 ||
      !Number.isSafeInteger(options.overscan ?? 2) ||
      (options.overscan ?? 2) < 0
    )
      throw new Error('Invalid viewport');
    const positions = [0];
    for (const row of rows)
      positions.push(
        positions[positions.length - 1] + (sizes.get(key(row)) ?? options.estimatedRowHeight),
      );
    return positions;
  }, [rows, key, options, sizes]);
  function firstAt(pixel: number) {
    let lo = 0,
      hi = rows.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (offsets[mid + 1] <= pixel) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  const start = options ? Math.max(0, firstAt(scrollTop) - (options.overscan ?? 2)) : 0;
  const end = options
    ? Math.min(rows.length, firstAt(scrollTop + options.height) + 1 + (options.overscan ?? 2))
    : rows.length;
  useLayoutEffect(() => {
    if (!table.current || !options || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      setSizes((previous) => {
        let next: Map<string, number> | undefined;
        for (const entry of entries) {
          const node = entry.target as HTMLTableRowElement;
          const id = node.dataset.rowKey,
            height = node.getBoundingClientRect().height;
          if (id !== undefined && height > 0 && previous.get(id) !== height) {
            next ??= new Map(previous);
            next.set(id, height);
          }
        }
        return next ?? previous;
      });
    });
    table.current.querySelectorAll('tr[data-row-key]').forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [rows, key, start, end, options]);
  return {
    table,
    setScroll,
    start,
    end,
    top: offsets[start] ?? 0,
    bottom: (offsets[rows.length] ?? 0) - (offsets[end] ?? 0),
  };
}
