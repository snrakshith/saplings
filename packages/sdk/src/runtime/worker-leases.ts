import { randomUUID } from 'node:crypto';
import type { ActorContext, Store } from '../types.js';
import { atomic, fail, hash, integer, requireActiveTenant, scope, text } from './primitives.js';

export interface Lease {
  readonly token: string;
  readonly fence: number;
  readonly expiresAt: number;
}

interface LeaseRow extends Lease {
  id: string;
  owner: string;
  released: boolean;
}

/** Trusted worker coordination using a durable serialized tenant store.
 * Keep fence records permanently; external systems must enforce the fence independently.
 */
export class TransactionalLeaseService {
  constructor(private readonly store: Store) {}

  async acquire(ctx: ActorContext, resource: string, ttlMs: number): Promise<Lease | undefined> {
    const id = this.key(ctx, resource);
    integer(ttlMs, 'lease TTL', 1, 300_000);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const previous = await tx.get<LeaseRow>(ctx.tenantId, 'worker-leases', id);
      const now = Date.now();
      if (previous && !previous.released && previous.expiresAt > now) return undefined;
      const fence = integer((previous?.fence ?? 0) + 1, 'fence', 1);
      const lease = { token: randomUUID(), fence, expiresAt: now + ttlMs };
      await tx.put(ctx.tenantId, 'worker-leases', {
        ...lease,
        id,
        owner: ctx.actorId,
        released: false,
      });
      return lease;
    });
  }

  async release(ctx: ActorContext, resource: string, lease: Lease): Promise<boolean> {
    const id = this.key(ctx, resource);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      const row = await tx.get<LeaseRow>(ctx.tenantId, 'worker-leases', id);
      if (!this.matches(row, ctx, lease) || row!.released) return false;
      await tx.put(ctx.tenantId, 'worker-leases', { ...row!, released: true });
      return true;
    });
  }

  /** Execute DB-only effects in the same transaction as the fence check. */
  async run<T>(
    ctx: ActorContext,
    resource: string,
    lease: Lease,
    work: (tx: Store) => Promise<T>,
  ): Promise<T> {
    const id = this.key(ctx, resource);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const row = await tx.get<LeaseRow>(ctx.tenantId, 'worker-leases', id);
      if (!this.matches(row, ctx, lease) || row!.released || row!.expiresAt <= Date.now())
        return fail('Stale worker lease', 'STALE_LEASE', 409);
      const result = await work(tx);
      if (row!.expiresAt <= Date.now()) return fail('Worker lease expired', 'STALE_LEASE', 409);
      return result;
    });
  }

  private key(ctx: ActorContext, resource: string) {
    scope(ctx);
    return hash(text(resource, 'lease resource', 200));
  }

  private matches(row: LeaseRow | undefined, ctx: ActorContext, lease: Lease) {
    return (
      row &&
      row.owner === ctx.actorId &&
      row.token === lease.token &&
      row.fence === lease.fence
    );
  }
}
