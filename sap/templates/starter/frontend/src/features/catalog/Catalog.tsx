import { useMemo, useState } from 'react';
import { useDebounce } from '@saplings/uikit/hooks/standard';
import { RemoteDataGrid, type GridQuery, type GridProvider } from '@saplings/data-grid';
import {
  createClient,
  starterCatalogPage,
  type CatalogRow as CatalogEntry,
} from '@saplings/uikit/client';

const provider: GridProvider<CatalogEntry> = {
  load(query, signal) {
    const sort = query.sort?.columnId ?? 'featureId';
    if (sort !== 'featureId' && sort !== 'kind') throw new Error('Unknown catalog column');
    return createClient({ baseUrl: window.location.origin }).request(
      starterCatalogPage,
      {
        text: query.filters?.text ?? '',
        page: query.page,
        pageSize: query.pageSize,
        sort,
        direction: query.sort?.direction,
      },
      signal,
    );
  },
};
const columns = [
  {
    id: 'featureId',
    header: 'Feature ID',
    sortable: true,
    render: (row: CatalogEntry) => row.featureId,
  },
  { id: 'kind', header: 'Kind', sortable: true, render: (row: CatalogEntry) => row.kind },
  { id: 'actions', header: 'Actions', render: (row: CatalogEntry) => row.actions.join(', ') },
  { id: 'note', header: 'Notes', render: (row: CatalogEntry) => row.note },
];
const rowKey = (row: CatalogEntry) => row.featureId;
export function Catalog() {
  const [text, setText] = useState('');
  const search = useDebounce(text, 180).trim();
  const [options, setOptions] = useState<GridQuery>({ page: 0, pageSize: 20 });
  const query = useMemo(
    () => ({
      ...options,
      page: options.filters?.text === search ? options.page : 0,
      filters: { text: search },
    }),
    [options, search],
  );
  return (
    <>
      <header className="page-intro">
        <h1>SDK catalog</h1>
        <p>Browse feature IDs, SDK actions, and runtime notes for this configuration.</p>
      </header>
      <label className="catalog-search">
        Search the SDK catalog
        <input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Feature ID or action"
        />
      </label>
      <div style={{ overflowX: 'auto' }}>
        <RemoteDataGrid
          caption="SDK features"
          viewport={{ height: 400, estimatedRowHeight: 64 }}
          renderSummary={(page) => page.total + ' of ' + page.unfilteredTotal + ' features'}
          columns={columns}
          rowKey={rowKey}
          provider={provider}
          query={query}
          onQueryChange={setOptions}
        />
      </div>
    </>
  );
}
