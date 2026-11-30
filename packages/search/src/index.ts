export interface SearchResult<T> {
  item: T;
  score: number;
}
export interface SearchOptions<T> {
  fields: (item: T) => readonly string[];
  limit?: number;
}
export function search<T>(
  items: readonly T[],
  query: string,
  options: SearchOptions<T>,
): SearchResult<T>[] {
  const limit = options.limit ?? 20;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500)
    throw new Error('Invalid search limit');
  const terms = query.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  if (!terms.length) return [];
  return items
    .map((item, index) => {
      const values = options.fields(item).map((value) => value.toLocaleLowerCase());
      const score = terms.reduce(
        (sum, term) => sum + (values.some((value) => value.includes(term)) ? 1 : 0),
        0,
      );
      return { item, score, index };
    })
    .filter(({ score }) => score === terms.length)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map(({ item, score }) => ({ item, score }));
}

export interface Facet<T> {
  field: (item: T) => readonly string[];
  selected?: readonly string[];
}
export function filterFacets<T>(items: readonly T[], facets: readonly Facet<T>[]): T[] {
  return items.filter((item) =>
    facets.every(
      ({ field, selected }) =>
        !selected?.length || selected.some((value) => field(item).includes(value)),
    ),
  );
}
export function facetCounts<T>(
  items: readonly T[],
  field: (item: T) => readonly string[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items)
    for (const value of new Set(field(item))) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}
/** Debounce and throttle are shared with the utils package; cancel pending debounce work on teardown. */
export { debounce, throttle } from '@saplings/utils/es-toolkit';
