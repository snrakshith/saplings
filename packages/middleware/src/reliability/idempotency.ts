import { createHash } from 'node:crypto';
import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { json } from '../response/json.js';

export type IdempotencyResult = { fingerprint: string; status: number; body: unknown };
export interface IdempotencyStore {
  /** Must atomically reserve across replicas; pending claims must not be silently stolen. */ claim(
    key: string,
    fingerprint: string,
  ): Promise<
    { state: 'new' | 'pending' | 'conflict' } | { state: 'complete'; result: IdempotencyResult }
  >;
  complete(key: string, result: IdempotencyResult): Promise<void>;
}
export class MemoryIdempotencyStore implements IdempotencyStore {
  private entries = new Map<string, { fingerprint: string; result?: IdempotencyResult }>();
  constructor(private maxEntries = 10000) {}
  async claim(
    k: string,
    fingerprint: string,
  ): Promise<
    { state: 'new' | 'pending' | 'conflict' } | { state: 'complete'; result: IdempotencyResult }
  > {
    const v = this.entries.get(k);
    if (v) {
      if (v.fingerprint !== fingerprint) return { state: 'conflict' };
      return v.result
        ? { state: 'complete', result: structuredClone(v.result) }
        : { state: 'pending' };
    }
    if (this.entries.size >= this.maxEntries) throw Error('Idempotency store full');
    this.entries.set(k, { fingerprint });
    return { state: 'new' };
  }
  async complete(k: string, result: IdempotencyResult) {
    const v = this.entries.get(k);
    if (!v || v.fingerprint !== result.fingerprint || v.result) throw Error('Invalid reservation');
    v.result = structuredClone(result);
  }
}
/** Auth + validation must run first; route must be transactional or reconcile ambiguous failures. */
export function idempotentJson(
  store: IdempotencyStore | ((req: Request) => IdempotencyStore),
  operation: string,
  handler: (req: Request) => Promise<{ status: number; body: unknown }>,
  maxBytes = 65536,
): Middleware {
  return async (req, res, next) => {
    try {
      const p = req.sapling,
        key = req.headers['idempotency-key'];
      if (!p?.tenantId || !p.userId)
        throw new HttpError('UNAUTHENTICATED', 'Authentication required', 401);
      if (typeof key !== 'string' || !/^[\w.:-]{1,128}$/.test(key))
        throw new HttpError('INVALID_IDEMPOTENCY_KEY', 'Valid idempotency key required');
      const k = createHash('sha256')
        .update(JSON.stringify([p.tenantId, p.userId, operation, key]))
        .digest('hex');
      const payload = JSON.stringify([req.method, req.url, req.validated ?? req.body]);
      if (Buffer.byteLength(payload) > maxBytes)
        throw new HttpError('PAYLOAD_TOO_LARGE', 'Idempotent request too large', 413);
      const fingerprint = createHash('sha256').update(payload).digest('hex');
      const backend = typeof store === 'function' ? store(req) : store;
      const claim = await backend.claim(k, fingerprint);
      if (claim.state === 'conflict' || claim.state === 'pending')
        throw new HttpError(
          'IDEMPOTENCY_CONFLICT',
          'Request conflicts with an existing reservation',
          409,
        );
      if (claim.state === 'complete') {
        json(res, claim.result.status, claim.result.body);
        return;
      }
      const result = await handler(req);
      const encoded = JSON.stringify(result.body);
      if (
        !Number.isInteger(result.status) ||
        result.status < 200 ||
        result.status >= 600 ||
        encoded === undefined ||
        Buffer.byteLength(encoded) > maxBytes
      )
        throw Error('Invalid idempotent result');
      await backend.complete(k, { fingerprint, ...result });
      json(res, result.status, result.body);
    } catch (e) {
      next(e);
    }
  };
}
