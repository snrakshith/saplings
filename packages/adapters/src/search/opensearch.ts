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
            query: {
              bool: {
                must: [{ multi_match: { query, fields: scope.fields } }],
                must_not: [{ term: { saplings_deleted: true } }],
              },
            },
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

import { indexScope, type IndexPolicy, type SearchIndexer } from './types.js';

/** External versions prevent stale upserts. Use retained tombstones for deletion. */
export function createOpenSearchIndexer(options: SearchOptions & IndexPolicy): SearchIndexer {
  const origin = new URL(options.origin);
  if (origin.protocol !== 'https:' || origin.origin !== options.origin)
    throw new Error('Invalid search endpoint');
  const scope = indexScope(options);
  const request = createHttp(options);
  return {
    async sync(actor, id, signal) {
      const { index, document, version } = await scope.resolve(actor, id);
      const response = await request(
        origin.origin +
          '/' +
          index +
          '/_doc/' +
          id +
          '?version=' +
          version +
          '&version_type=external_gte',
        {
          method: 'PUT',
          headers: {
            authorization: credential(await options.authorization()),
            'content-type': 'application/json',
          },
          body: JSON.stringify({ ...document, saplings_deleted: document === null }),
        },
        signal,
        [409],
      );
      if (response.status === 409) {
        const data = await json(response);
        if (record(data.error).type !== 'version_conflict_engine_exception')
          throw new Error('Search write conflict');
        return; // A later version already won.
      }
      const result = await json(response);
      if (result._index !== index || result._id !== id || result._version !== version)
        throw new Error('Unexpected index acknowledgement');
    },
  };
}
