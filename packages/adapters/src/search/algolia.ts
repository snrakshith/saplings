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

import { indexScope, type IndexPolicy, type SearchIndexer } from './types.js';

/** Host must serialize each tenant/document sync through a durable ordered worker. */
export function createAlgoliaIndexer(
  options: HttpOptions &
    IndexPolicy & {
      applicationId: string;
      writeKey: () => string | Promise<string>;
    },
): SearchIndexer {
  if (!/^[A-Za-z0-9]{1,32}$/.test(options.applicationId))
    throw new Error('Invalid Algolia application ID');
  const app = options.applicationId;
  const scope = indexScope(options);
  const request = createHttp(options);
  return {
    async sync(actor, id, signal) {
      const { index, document } = await scope.resolve(actor, id);
      const response = await request(
        'https://' + app + '.algolia.net/1/indexes/' + index + '/' + id,
        {
          method: document === null ? 'DELETE' : 'PUT',
          headers: {
            'x-algolia-application-id': app,
            'x-algolia-api-key': credential(await options.writeKey()),
            'content-type': 'application/json',
          },
          ...(document === null ? {} : { body: JSON.stringify({ ...document, objectID: id }) }),
        },
        signal,
      );
      const result = await json(response);
      if (!Number.isSafeInteger(result.taskID)) throw new Error('Invalid Algolia indexing task');
      const task = await request(
        'https://' + app + '.algolia.net/1/indexes/' + index + '/task/' + result.taskID,
        {
          headers: {
            'x-algolia-application-id': app,
            'x-algolia-api-key': credential(await options.writeKey()),
          },
        },
        signal,
      );
      if ((await json(task)).status !== 'published')
        throw new Error('Algolia indexing task pending reconciliation');
    },
  };
}
