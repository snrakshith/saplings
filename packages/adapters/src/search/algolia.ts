import {
  createHttp,
  credential,
  identifier,
  json,
  record,
  type HttpOptions,
} from '../internal/http.js';
import { searchScope, type SearchAdapter, type SearchPolicy } from './types.js';

export function createAlgoliaAdapter(
  options: HttpOptions &
    SearchPolicy & {
      applicationId: string;
      /** Search-only key scoped to the approved tenant indexes; never an admin key. */
      apiKey: () => string | Promise<string>;
    },
): SearchAdapter {
  const app = options.applicationId;
  if (!/^[A-Za-z0-9]{1,32}$/.test(app)) throw new Error('Invalid Algolia application ID');
  const scope = searchScope(options);
  const request = createHttp(options);
  return {
    async search(input, signal) {
      const { index, query, limit } = await scope.resolve(input);
      const response = await request(
        'https://' + app + '-dsn.algolia.net/1/indexes/' + index + '/query',
        {
          method: 'POST',
          headers: {
            'x-algolia-application-id': app,
            'x-algolia-api-key': credential(await options.apiKey()),
            'content-type': 'application/json',
          },
          body: JSON.stringify({ query, hitsPerPage: limit, attributesToRetrieve: scope.fields }),
        },
        signal,
      );
      const hits = (await json(response)).hits;
      if (!Array.isArray(hits) || hits.length > limit) throw new Error('Invalid search hits');
      return hits.map((hit) => {
        const row = record(hit);
        return { id: identifier(row.objectID), document: scope.project(row) };
      });
    },
  };
}
