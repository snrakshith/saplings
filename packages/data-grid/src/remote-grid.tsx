'use client';
import { useEffect, useState } from 'react';
import { DataGrid } from './grid.js';
import { createGridController } from './remote.js';
import type { RemoteGridProps, GridPage } from './remote-types.js';
export function RemoteDataGrid<T>({
  provider,
  query,
  onQueryChange,
  renderSummary,
  ...grid
}: RemoteGridProps<T>) {
  const [result, setResult] = useState<{
    provider: typeof provider;
    query: typeof query;
    page?: GridPage<T>;
    failed?: boolean;
  }>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = createGridController(provider);
    let active = true;
    controller.load(query).then(
      (page) => {
        if (active && page) setResult({ provider, query, page });
      },
      () => {
        if (active) setResult({ provider, query, failed: true });
      },
    );
    return () => {
      active = false;
      controller.cancel();
    };
  }, [provider, query, attempt]);
  const current = result?.query === query && result.provider === provider ? result : undefined;
  if (current?.failed)
    return (
      <div role="alert">
        Unable to load rows.{' '}
        <button
          type="button"
          onClick={() => {
            setResult(undefined);
            retry((n) => n + 1);
          }}
        >
          Retry
        </button>
      </div>
    );
  if (!current?.page) return <p role="status">Loading rows…</p>;
  return (
    <>
      {renderSummary && <p role="status">{renderSummary(current.page)}</p>}
      <DataGrid
        {...grid}
        rows={current.page.rows}
        sort={query.sort}
        onSort={(columnId, direction) =>
          onQueryChange({ ...query, page: 0, sort: { columnId, direction } })
        }
      />
      <button
        type="button"
        disabled={query.page === 0}
        onClick={() => onQueryChange({ ...query, page: query.page - 1 })}
      >
        Previous
      </button>
      <button
        type="button"
        disabled={(query.page + 1) * query.pageSize >= current.page.total}
        onClick={() => onQueryChange({ ...query, page: query.page + 1 })}
      >
        Next
      </button>
    </>
  );
}
