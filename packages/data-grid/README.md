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

The table renders a caption and column headers and supports custom cell rendering. Pagination is zero-based. Server-side filtering, sorting, virtualization and selection are not included; enforce authorization on the server and add those capabilities when required.

## Validation

Run the workspace build and `pnpm test` after making changes. Confirm application-specific behavior and accessibility in the consuming environment.
