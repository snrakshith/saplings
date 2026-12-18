import type { Store } from '../types.js';
import {
  expiredReservation,
  ownedCompletion,
  reservationClaim,
  validateReservation,
  type DurableIdempotencyStore,
  type IdempotencyResult,
  type Reservation,
  type ReservationRecord,
} from '@saplings/middleware';
type Row = ReservationRecord & { id: string };
/** Tenant-bound atomic claims. Business effects must use a transaction and durable receipt. */
export class TenantIdempotencyStore implements DurableIdempotencyStore {
  constructor(
    private store: Store,
    private tenantId: string,
  ) {
    if (!tenantId || tenantId.toLowerCase().startsWith('__sapling_') || !store.transaction)
      throw Error('Tenant and transactional store required');
  }
  async claim(key: string, fingerprint: string) {
    return this.store.transaction!(this.tenantId, async (tx) => {
      const row = await tx.get<Row>(this.tenantId, 'http-idempotency', key);
      const claim = reservationClaim(row ?? undefined, fingerprint);
      if (claim.state === 'new')
        await tx.put(this.tenantId, 'http-idempotency', {
          id: key,
          fingerprint,
          createdAt: new Date().toISOString(),
        });
      return claim;
    });
  }
  async complete(key: string, result: IdempotencyResult) {
    await this.store.transaction!(this.tenantId, async (tx) => {
      const row = await tx.get<Row>(this.tenantId, 'http-idempotency', key);
      if (!row || row.owner || row.result || row.fingerprint !== result.fingerprint)
        throw Error('Invalid reservation');
      await tx.put(this.tenantId, 'http-idempotency', {
        ...row,
        result,
        completedAt: new Date().toISOString(),
      });
    });
  }
  async reserve(r: Reservation) {
    validateReservation(r);
    return this.store.transaction!(this.tenantId, async (tx) => {
      const row = await tx.get<Row>(this.tenantId, 'http-idempotency', r.key);
      const claim = reservationClaim(row ?? undefined, r.fingerprint);
      if (claim.state === 'new')
        await tx.put(this.tenantId, 'http-idempotency', {
          id: r.key,
          fingerprint: r.fingerprint,
          owner: r.owner,
          retentionMs: r.retentionMs,
          createdAt: new Date().toISOString(),
        });
      return claim;
    });
  }
  async commit(r: Reservation, result: IdempotencyResult) {
    await this.store.transaction!(this.tenantId, async (tx) => {
      const row = await tx.get<Row>(this.tenantId, 'http-idempotency', r.key);
      await tx.put(this.tenantId, 'http-idempotency', {
        id: r.key,
        ...ownedCompletion(row ?? undefined, r, result),
      });
    });
  }
  async inspect(key: string) {
    return (await this.store.get<Row>(this.tenantId, 'http-idempotency', key)) ?? undefined;
  }
  async pruneCompleted(key: string) {
    return this.store.transaction!(this.tenantId, async (tx) => {
      const row = await tx.get<Row>(this.tenantId, 'http-idempotency', key);
      if (!expiredReservation(row)) return false;
      return tx.delete(this.tenantId, 'http-idempotency', key);
    });
  }
  async reconcile(r: Reservation, result: IdempotencyResult) {
    await this.commit(r, result);
  }
}
