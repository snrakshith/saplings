import { createHash } from 'node:crypto';
import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { json } from '../response/json.js';

export interface CacheStore {
  get(key: string): Promise<{ expiresAt: number; body: unknown } | undefined>;
  set(key: string, value: { expiresAt: number; body: unknown }): Promise<void>;
}
export class MemoryCache implements CacheStore {
  private data = new Map<string, { expiresAt: number; body: unknown }>();
  constructor(private maxEntries = 1000) {
    if (!Number.isSafeInteger(maxEntries) || maxEntries < 1) throw Error('Invalid cache capacity');
  }
  async get(k: string) {
    const v = this.data.get(k);
    if (v && v.expiresAt > Date.now()) return structuredClone(v);
    this.data.delete(k);
    return undefined;
  }
  async set(k: string, v: { expiresAt: number; body: unknown }) {
    const copy = structuredClone(v);
    if (!this.data.has(k) && this.data.size >= this.maxEntries)
      this.data.delete(this.data.keys().next().value!);
    this.data.set(k, copy);
  }
}
/** Explicitly public, anonymous GET endpoint only; never caches authenticated or personalized data. */
export function publicJsonCache(
  store: CacheStore,
  ttlMs: number,
  handler: (req: Request) => Promise<unknown>,
  vary: (req: Request) => string = () => '',
  maxBytes = 65536,
): Middleware {
  if (!Number.isSafeInteger(ttlMs) || ttlMs < 1 || !Number.isSafeInteger(maxBytes) || maxBytes < 1)
    throw Error('Invalid cache limits');
  return async (req, res, next) => {
    try {
      if (
        req.method !== 'GET' ||
        req.sapling?.userId ||
        req.headers.authorization ||
        req.headers.cookie
      )
        throw new HttpError('CACHE_NOT_PUBLIC', 'Public anonymous GET required', 400);
      const k = createHash('sha256')
        .update(JSON.stringify([req.url, vary(req)]))
        .digest('hex');
      const hit = await store.get(k);
      const value = hit && hit.expiresAt > Date.now() ? hit.body : await handler(req);
      const encoded = JSON.stringify(value);
      if (encoded === undefined || Buffer.byteLength(encoded) > maxBytes)
        throw new HttpError('RESPONSE_TOO_LARGE', 'Cache response too large', 500);
      if (!hit || hit.expiresAt <= Date.now())
        await store.set(k, { expiresAt: Date.now() + ttlMs, body: value });
      json(res, 200, value);
    } catch (e) {
      next(e);
    }
  };
}
