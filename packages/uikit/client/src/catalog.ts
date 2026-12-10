import { withQuery } from './query.js';
import type { CatalogPage, CatalogRequest, CatalogRow } from './catalog-types.js';
import type { Endpoint } from './types.js';
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object';
function row(value: unknown): value is CatalogRow {
  return (
    record(value) &&
    typeof value.featureId === 'string' &&
    typeof value.kind === 'string' &&
    Array.isArray(value.actions) &&
    value.actions.every((a) => typeof a === 'string') &&
    (value.note === undefined || typeof value.note === 'string')
  );
}
export const starterCatalogPage: Endpoint<CatalogRequest, CatalogPage> = {
  method: 'GET',
  path: ({ text, page, pageSize, sort, direction }) =>
    withQuery('/api/starter/catalog-search', { q: text, page, pageSize, sort, direction }),
  parse(value) {
    if (
      !record(value) ||
      !Array.isArray(value.rows) ||
      !value.rows.every(row) ||
      typeof value.total !== 'number' ||
      !Number.isSafeInteger(value.total) ||
      value.total < value.rows.length ||
      typeof value.unfilteredTotal !== 'number' ||
      !Number.isSafeInteger(value.unfilteredTotal) ||
      value.unfilteredTotal < value.total
    )
      throw new Error('Invalid catalog page');
    return { rows: value.rows, total: value.total, unfilteredTotal: value.unfilteredTotal };
  },
};
