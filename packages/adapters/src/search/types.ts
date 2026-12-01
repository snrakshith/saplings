import { createHash } from 'node:crypto';
import type { ActorContext } from '@saplings/sdk';

export interface SearchRequest {
  actor: ActorContext;
  query: string;
  limit?: number;
}
export interface SearchHit {
  id: string;
  document: Record<string, unknown>;
}
export interface SearchAdapter {
  search(request: SearchRequest, signal?: AbortSignal): Promise<SearchHit[]>;
}
export interface SearchPolicy {
  indexPrefix: string;
  /** Authorize the verified actor and ensure the index contains only tenant-visible records. */
  authorize(actor: ActorContext): boolean | Promise<boolean>;
  fields: readonly string[];
}
export function searchScope(policy: SearchPolicy) {
  const fields = [...new Set(policy.fields)];
  if (
    !/^[a-z][a-z0-9_-]{0,30}$/.test(policy.indexPrefix) ||
    !fields.length ||
    fields.length > 20 ||
    fields.some((field) => !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(field))
  )
    throw new Error('Invalid search configuration');
  const prefix = policy.indexPrefix;
  return {
    fields,
    async resolve(input: SearchRequest) {
      const { actor, query } = input;
      const limit = input.limit ?? 20;
      if (
        !actor.tenantId ||
        actor.tenantId.length > 200 ||
        !actor.actorId ||
        typeof query !== 'string' ||
        !query.trim() ||
        query.length > 512 ||
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 100
      )
        throw new Error('Invalid search request');
      if (!(await policy.authorize(actor))) throw new Error('Search denied');
      return {
        index: prefix + '-' + createHash('sha256').update(actor.tenantId).digest('hex'),
        query,
        limit,
      };
    },
    project(source: Record<string, unknown>) {
      return Object.fromEntries(
        fields
          .filter((field) => Object.hasOwn(source, field))
          .map((field) => [field, source[field]]),
      );
    },
  };
}
