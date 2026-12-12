export interface ApiContract {
  name: string;
  version: string;
  owner: string;
  schema: Record<string, unknown>;
  deprecatedAt?: string;
  sunsetAt?: string;
}
export interface ApiError {
  code: string;
  message: string;
  correlationId?: string;
  details?: Record<string, unknown>;
}
export const apiError = (code: string, message: string, correlationId?: string): ApiError => ({
  code,
  message,
  correlationId,
});
export interface PageRequest {
  limit: number;
  cursor?: string;
}
export function normalizePage(input: PageRequest, maxLimit = 100): PageRequest {
  if (
    !Number.isSafeInteger(maxLimit) ||
    maxLimit < 1 ||
    !Number.isSafeInteger(input.limit) ||
    input.limit < 1
  )
    throw new Error('Invalid limit');
  return { limit: Math.min(input.limit, maxLimit), cursor: input.cursor };
}
import type { ActorContext, Store } from '../types.js';
import {
  atomic,
  fail,
  hash,
  integer,
  object,
  requireActiveTenant,
  scope,
  text,
} from '../runtime/primitives.js';
export { EventContractRegistry } from '../runtime/event-contracts.js';
/** Versioned immutable API metadata. Runtime schema validation remains a host responsibility. */
export class ContractRegistry {
  constructor(
    private readonly store: Store,
    private readonly authorize: (ctx: ActorContext, permission: string) => Promise<void>,
  ) {}
  private key(name: string, version: string) {
    text(name, 'contract name', 200);
    text(version, 'version', 100);
    if (!/^\d+\.\d+\.\d+$/.test(version)) return fail('Invalid contract version');
    return hash(JSON.stringify([name, version]));
  }
  async publish(ctx: ActorContext, contract: ApiContract) {
    scope(ctx);
    await this.authorize(ctx, 'contracts:write');
    const id = this.key(contract.name, contract.version);
    text(contract.owner, 'owner', 200);
    const schema = object(contract.schema);
    if (Buffer.byteLength(JSON.stringify(schema)) > 65536) return fail('Schema too large');
    for (const date of [contract.deprecatedAt, contract.sunsetAt])
      if (date !== undefined && !Number.isFinite(Date.parse(date)))
        return fail('Invalid lifecycle date');
    if (
      contract.deprecatedAt &&
      contract.sunsetAt &&
      Date.parse(contract.sunsetAt) < Date.parse(contract.deprecatedAt)
    )
      return fail('Sunset precedes deprecation');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      if (await tx.get(ctx.tenantId, 'api-contracts', id))
        return fail('Immutable contract version', 'CONFLICT', 409);
      const row = { id, ...contract, schema: structuredClone(schema) };
      await tx.put(ctx.tenantId, 'api-contracts', row);
      return row;
    });
  }
  async get(ctx: ActorContext, name: string, version: string) {
    scope(ctx);
    await this.authorize(ctx, 'contracts:read');
    return this.store.get<ApiContract>(ctx.tenantId, 'api-contracts', this.key(name, version));
  }
  async list(ctx: ActorContext, limit = 100, after?: string) {
    scope(ctx);
    await this.authorize(ctx, 'contracts:read');
    integer(limit, 'limit', 1, 500);
    if (!this.store.page) throw Error('Cursor pagination required');
    return this.store.page<ApiContract>(ctx.tenantId, 'api-contracts', limit, after);
  }
}
