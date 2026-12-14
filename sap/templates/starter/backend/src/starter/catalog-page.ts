import { RequestError } from '../services/auth.js';
import { searchCatalog } from './catalog-search.js';
export function catalogResult(input: unknown, query: Record<string, unknown>) {
  const rows = searchCatalog(input, query.q);
  if (query.page === undefined && query.pageSize === undefined) return rows;
  const number = (raw: unknown, max: number, min: number) => {
    const n = Number(raw);
    if (
      typeof raw !== 'string' ||
      String(n) !== raw ||
      !Number.isSafeInteger(n) ||
      n < min ||
      n > max
    )
      throw new RequestError('Invalid catalog pagination', 400);
    return n;
  };
  const page = number(query.page, 1000000, 0),
    size = number(query.pageSize, 100, 1);
  const field = query.sort ?? 'featureId',
    direction = query.direction ?? 'ascending';
  if (
    (field !== 'featureId' && field !== 'kind') ||
    (direction !== 'ascending' && direction !== 'descending')
  )
    throw new RequestError('Invalid catalog sort', 400);
  const sorted = rows
    .slice()
    .sort(
      (a, b) =>
        a[field].localeCompare(b[field]) * (direction === 'ascending' ? 1 : -1) ||
        a.featureId.localeCompare(b.featureId),
    );
  return {
    rows: sorted.slice(page * size, (page + 1) * size),
    total: rows.length,
    unfilteredTotal: Array.isArray(input) ? input.length : rows.length,
  };
}
