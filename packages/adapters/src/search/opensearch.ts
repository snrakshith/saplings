import {
  createHttp,
  credential,
  identifier,
  json,
  record,
  type HttpOptions,
} from '../internal/http.js';
import { searchScope, type SearchAdapter, type SearchPolicy } from './types.js';

export interface SearchOptions extends HttpOptions, SearchPolicy {
  origin: string;
  /** Trusted authorization header resolver, e.g. Basic or API key; not supplied by a caller. */
  authorization: () => string | Promise<string>;
}
/** Shared JSON Search API subset, for OpenSearch and Elasticsearch. */
export function createOpenSearchAdapter(options: SearchOptions): SearchAdapter {
  const origin = new URL(options.origin);
  if (origin.protocol !== 'https:' || origin.origin !== options.origin)
    throw new Error('Invalid search endpoint');
  const scope = searchScope(options);
  const request = createHttp(options);
  return {
    async search(input, signal) {
      const { index, query, limit } = await scope.resolve(input);
      const response = await request(
        origin.origin + '/' + index + '/_search',
        {
          method: 'POST',
          headers: {
            authorization: credential(await options.authorization()),
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            size: limit,
            _source: scope.fields,
            query: { multi_match: { query, fields: scope.fields } },
          }),
        },
        signal,
      );
      const hits = record((await json(response)).hits).hits;
      if (!Array.isArray(hits) || hits.length > limit) throw new Error('Invalid search hits');
      return hits.map((hit) => {
        const row = record(hit);
        if (row._index !== index) throw new Error('Unexpected search index');
        return { id: identifier(row._id), document: scope.project(record(row._source)) };
      });
    },
  };
}
