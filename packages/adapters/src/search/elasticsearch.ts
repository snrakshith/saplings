// Both providers implement the same bounded JSON Search API subset.
export { createOpenSearchAdapter as createElasticsearchAdapter } from './opensearch.js';
export type { SearchOptions } from './opensearch.js';
