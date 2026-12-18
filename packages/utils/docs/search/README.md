# @saplings/utils/search

An in-memory, field-selectable search helper for small local datasets.

## Install

```bash
npm install @saplings/utils
```

## Quick start

```ts
import { search } from '@saplings/utils/search';

const results = search([{ title: 'First project' }], 'first', {
  fields: (item) => [item.title],
  limit: 10,
});
console.log(results[0]?.item.title);
```

## API and operational notes

All whitespace-separated terms must match at least one selected field. Results preserve input order on ties and default to at most 20 items. This helper is not an index, fuzzy search, a database query, or an authorization boundary. Apply tenant and access filtering before searching.

## Validation

Run the workspace build and `pnpm test` after making changes. Confirm application-specific behavior and accessibility in the consuming environment.

## Facets and input scheduling

```ts
import { filterFacets, facetCounts, debounce, throttle } from '@saplings/utils/search';

const items = [{ tags: ['blue', 'small'] }, { tags: ['red'] }];
const filtered = filterFacets(items, [{ field: (item) => item.tags, selected: ['blue'] }]);
const counts = facetCounts(items, (item) => item.tags);
const update = debounce((query: string) => console.log(query), 200);
update('blue');
update.cancel(); // Call when the component unmounts.
const onScroll = throttle(() => console.log('scroll'), 100);
```

Facets use OR within one field and AND across facets. Counts deduplicate each
item's values. Debounce and throttle reuse `@saplings/utils/search/timing`.
These helpers operate on already-authorized local data; they do not provide a
server index, durable pagination or tenant filtering.

## Server provider contract

`createSearchService(provider)` validates request limits and passes an
application-owned authorization context, query, cursor and cancellation signal
to the provider. The provider must enforce tenant isolation and permissions on
the server, and implement indexing and cursor semantics for its backend. This
contract does not itself supply a database index or authorize requests.

## Local tenant-isolated fixture

`createMemorySearchProvider({ tenant, authorize })` provides an in-process
provider with text matching, filtering, facets and offset cursors. Authorization
is applied before results and facet counts are computed. Insert synthetic
documents with `upsert`; supply the resulting provider to
`createSearchService`. The store is non-durable, and offset cursors can shift
when records change. Use a persistent backend and its authorization policy for
production.

## Durable tenant search with SQLite FTS5

```ts
import { DatabaseSync } from 'node:sqlite';
import { createSqliteSearch, type SearchScope } from '@saplings/utils/search';
const db = new DatabaseSync('catalog.sqlite');
const index = createSqliteSearch(db, (principal: SearchScope) => principal, String);
index.upsert({ tenantId: 'acme', id: 'guide', text: 'Getting started', item: 'Guide',
  readers: ['alice'], facets: { kind: ['guide'] } });
const page = await index.provider.search({ tenantId: 'acme', reader: 'alice' },
  { text: 'get', filters: { kind: ['guide'] }, limit: 20 });
db.close();
```

Run this adapter on the server with a trusted writer and an FTS5-enabled database. Resolve the scope from verified identity. Each read filters by tenant and reader before counting facets or paging by document ID. Writes update the index atomically. Replace a document’s reader list when access changes. The synchronous SQLite driver suits a single-node backend or worker; it performs local disk I/O on the calling thread.

## Choose a search implementation

1. For small already-authorized lists, use the local search helper with explicit fields and a result limit. Debounce UI input without treating it as a security measure.
2. Use the server provider contract for larger or durable indexes. Keep tenant and access filtering on the server and handle index synchronization and deletion explicitly.
3. Test empty queries, multiple terms, ties, facets and tenant isolation. Ensure a deleted or inaccessible record does not leak through stale search results.
