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
