# @saplings/data-grid

A semantic, generic React table and bounded client-side pagination helper.

## Install

```bash
npm install @saplings/data-grid react
```

## Quick start

```tsx
import { DataGrid, paginate } from '@saplings/data-grid';

const rows = [{ id: '1', name: 'Ada' }];
const view = <DataGrid caption="Members" rows={paginate(rows, 0, 25)} rowKey={(row) => row.id}
  columns={[{ id: 'name', header: 'Name', render: (row) => row.name }]} />;
```

## API and operational notes

The table renders a caption and column headers and supports custom cell rendering. Pagination is zero-based. Server-side filtering is application-owned; row selection can be controlled through selectedKeys and onSelect. Enforce authorization on the server.

## Validation

Run the workspace build and `pnpm test` after making changes. Confirm application-specific behavior and accessibility in the consuming environment.

## Sorting and virtual windows

```ts
import { sortRows, virtualWindow } from '@saplings/data-grid';

const rows = [{ id: 'a', name: 'Zoe' }, { id: 'b', name: 'Ada' }];
const sorted = sortRows(rows, (a, b) => a.name.localeCompare(b.name));
const visible = virtualWindow(sorted, 0, 400, 40);
```

`DataGrid` accepts controlled `sort` and `onSort` props and sortable
columns. Sorting and server fetching remain application-owned. The virtual
window helper calculates a fixed-height slice and spacer dimensions; it does
not render spacers or attach scrolling listeners. Use the viewport option below for measured variable-height rows.

## Remote data

`createGridController(provider)` runs application-provided server queries,
aborts superseded requests and discards stale responses. The provider receives
page, page size, optional sorting and filters plus an AbortSignal. It must
validate filters and enforce authentication and tenant isolation on the server.
The table remains controlled: pass the returned rows and current sort state.

## Remote pages and measured rows

```tsx
const [query, onQueryChange] = useState<GridQuery>({ page: 0, pageSize: 25 });
<RemoteDataGrid caption="Orders" provider={provider} query={query} onQueryChange={onQueryChange}
  columns={columns} rowKey={row => row.id} viewport={{ height: 400, estimatedRowHeight: 44 }} />
```

Import `RemoteDataGrid` and `GridQuery` from `@saplings/data-grid`. Keep the provider and query stable between renders. The provider returns `{ rows, total }` and receives an abort signal. The component handles sort, previous/next, errors and retry. A viewport enables windowing with measured row heights where ResizeObserver is available. The starter SDK catalog includes both the paged server route and its consumer.

Remote pagination requires safe integer offsets and page boundaries. Return a nonnegative safe-integer filtered total, no more rows than remain at the requested offset, and (if supplied) a safe-integer unfiltered total at least as large as the filtered total. Empty out-of-range pages remain valid when a dataset shrinks. Use a consistent server-side snapshot for rows and counts.

## Column visibility

Pass `hiddenColumnIds` as a controlled set of column IDs to omit their headers and cells. Selection, virtualization and remote paging remain available. This is presentation only: authorize and project sensitive fields at the server before sending data to the browser.

## Grouping and page selection

`groupRows(rows, keyOf)` groups supplied rows in first-seen order. `selectPage(rows, rowKey, current, selected)` returns a new selection set and preserves keys from other pages. These are headless operations; grouping display and selection controls remain application-owned. Server-wide selection requires a separate authorized server contract.

## Render a tenant-scoped list

1. Fetch authorized pages from your server, then provide stable row keys and semantic column definitions. Treat the selected row IDs as UI state, not proof of permission.
2. Use the controller for remote sorting and filtering; validate its input on the server. Avoid loading all tenant records to calculate a local page when data is large.
3. For virtualization, test row height, focus movement and assistive technology. Handle loading, empty and failed pages explicitly.
4. Verify rapid sort/filter changes, stale responses, selection across pages and forbidden rows at the API.
