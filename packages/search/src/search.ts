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
      const matches = terms.map((term) => values.filter((value) => value.includes(term)).length);
      const score = matches.reduce((sum, count) => sum + count, 0);
      return { item, score, index, matchesAll: matches.every((count) => count > 0) };
    })
    .filter(({ matchesAll }) => matchesAll)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map(({ item, score }) => ({ item, score }));
}
