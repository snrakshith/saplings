export interface Facet<T> {
  field: (item: T) => readonly string[];
  selected?: readonly string[];
}

export interface SearchResult<T> {
  item: T;
  score: number;
}

export interface SearchOptions<T> {
  fields: (item: T) => readonly string[];
  limit?: number;
}
