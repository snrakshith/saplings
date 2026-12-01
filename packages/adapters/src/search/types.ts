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

export interface IndexPolicy extends SearchPolicy {
  authorizeWrite(actor: ActorContext): boolean | Promise<boolean>;
  /** Trusted current source, including deletion tombstone and monotonic version. */
  resolveDocument(actor: ActorContext, id: string): Promise<{
    version: number;
    document: Record<string, unknown> | null;
  }>;
}
export interface SearchIndexer {
  sync(actor: ActorContext, id: string, signal?: AbortSignal): Promise<void>;
}
export function indexScope(policy: IndexPolicy) {
  const scope = searchScope({ ...policy, authorize: policy.authorizeWrite });
  return {
    async resolve(actor: ActorContext, id: string) {
      if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id))
        throw new Error('Invalid search document ID');
      const { index } = await scope.resolve({ actor, query: 'index' });
      const current = await policy.resolveDocument(actor, id);
      if (!current || !Number.isSafeInteger(current.version) || current.version < 1)
        throw new Error('Invalid source document version');
      const document = current.document === null ? null : scope.project(current.document);
      if (
        document &&
        (Object.values(document).some(
          (value) =>
            value !== null &&
            !['string', 'number', 'boolean'].includes(typeof value),
        ) ||
          Buffer.byteLength(JSON.stringify(document)) > 32768)
      )
        throw new Error('Invalid index document fields or size');
      return { index, document, version: current.version };
    },
  };
}
