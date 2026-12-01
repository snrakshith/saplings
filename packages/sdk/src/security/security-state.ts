import type { Store } from '../types.js';
import { atomic, hash } from '../runtime/primitives.js';
import type { RateState } from '@saplings/security';
/** Distributed if backed by a transactional shared database. Prefer a Valkey implementation at high RPS. */
export class StoreRateState implements RateState {
  constructor(
    private store: Store,
    private shards = 128,
  ) {}
  private scope(key: string) {
    return `__sapling_security:${parseInt(hash(key).slice(0, 8), 16) % this.shards}`;
  }
  async increment(key: string, windowMs: number) {
    const tenant = this.scope(key);
    return atomic(this.store, tenant, async (tx) => {
      const at = Date.now();
      const old = await tx.get<{ id: string; count: number; resetAt: number }>(
        tenant,
        'rate-windows',
        key,
      );
      const r = {
        id: key,
        count: old && old.resetAt > at ? old.count + 1 : 1,
        resetAt: old && old.resetAt > at ? old.resetAt : at + windowMs,
      };
      await tx.put(tenant, 'rate-windows', r);
      return { count: r.count, resetAt: r.resetAt };
    });
  }
  /** Sweep one bounded page of expired security records; rotate the returned cursor in a worker. */
  async pruneExpired(cursor = { shard: 0, collection: 0, after: undefined as string | undefined }) {
    const collections = ['rate-windows', 'alert-cooldowns'];
    if (
      !Number.isInteger(cursor.shard) ||
      cursor.shard < 0 ||
      cursor.shard >= this.shards ||
      !Number.isInteger(cursor.collection) ||
      cursor.collection < 0 ||
      cursor.collection >= collections.length
    )
      throw new Error('Invalid rate-state cleanup cursor');
    if (!this.store.page) throw new Error('Paged store required for rate-state cleanup');
    const tenant = `__sapling_security:${cursor.shard}`;
    const collection = collections[cursor.collection];
    const at = Date.now();
    const page = await this.store.page<{ id: string; resetAt?: number; expires?: number }>(
      tenant,
      collection,
      100,
      cursor.after,
    );
    const expired = (row: { resetAt?: number; expires?: number }) => {
      const expiry = cursor.collection === 0 ? row.resetAt : row.expires;
      return typeof expiry === 'number' && Number.isFinite(expiry) && expiry <= at;
    };
    await atomic(this.store, tenant, async (tx) => {
      for (const candidate of page.items) {
        if (!expired(candidate)) continue;
        const row = await tx.get<typeof candidate>(tenant, collection, candidate.id);
        if (row && expired(row)) await tx.delete(tenant, collection, row.id);
      }
    });
    if (page.next) return { ...cursor, after: page.next };
    const next = cursor.collection + 1;
    return {
      shard: next === collections.length ? (cursor.shard + 1) % this.shards : cursor.shard,
      collection: next % collections.length,
      after: undefined,
    };
  }
  async claimAlert(key: string, ttlMs: number) {
    const tenant = this.scope(key);
    return atomic(this.store, tenant, async (tx) => {
      const at = Date.now();
      const old = await tx.get<{ id: string; expires: number }>(tenant, 'alert-cooldowns', key);
      if (old && old.expires > at) return false;
      await tx.put(tenant, 'alert-cooldowns', { id: key, expires: at + ttlMs });
      return true;
    });
  }
}
