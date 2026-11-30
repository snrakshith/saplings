# @saplings/search

An in-memory, field-selectable search helper for small local datasets.

## Install

```bash
npm install @saplings/search
```

## Quick start

```ts
import { search } from '@saplings/search';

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
