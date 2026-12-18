import { search } from '@saplings/utils/search';

import type { CatalogEntry } from './catalog-types.js';
/** The catalog is public metadata, not a tenant data search endpoint. */
export function searchCatalog(input: unknown, query: unknown) {
  if (typeof query !== 'string' || query.length > 200) throw new Error('Invalid catalog query');
  if (
    !Array.isArray(input) ||
    input.some(
      (entry) =>
        !entry ||
        typeof entry.featureId !== 'string' ||
        typeof entry.kind !== 'string' ||
        !Array.isArray(entry.actions) ||
        entry.actions.some((action: unknown) => typeof action !== 'string') ||
        (entry.note !== undefined && typeof entry.note !== 'string'),
    )
  )
    throw new Error('Invalid catalog');
  const entries = input as CatalogEntry[];
  return query.trim()
    ? search(entries, query, {
        fields: (entry) => [entry.featureId, entry.kind, entry.note ?? '', ...entry.actions],
        limit: 500,
      }).map((result) => result.item)
    : entries;
}
