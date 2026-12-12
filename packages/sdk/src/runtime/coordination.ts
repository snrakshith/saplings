import type { ActorContext, Store } from '../types.js';
import { atomic, scope, text } from './primitives.js';
export { TransactionalLeaseService } from './worker-leases.js';
export {
  transactionalHttpOperation,
  TransactionalEventConsumer,
} from './transactional-processing.js';
export interface Versioned<T> {
  id: string;
  version: number;
  value: T;
}
/** Compare-and-set using the same tenant transaction boundary as the SDK. Trusted server use only. */
export class OptimisticStore<T> {
  constructor(
    private readonly store: Store,
    private readonly namespace: string,
  ) {
    text(namespace, 'namespace', 100);
  }
  private get collection() {
    return 'coordination:' + this.namespace;
  }
  async get(ctx: ActorContext, key: string) {
    scope(ctx);
    text(key, 'key', 200);
    return this.store.get<Versioned<T>>(ctx.tenantId, this.collection, key);
  }
  async put(ctx: ActorContext, key: string, value: T, expectedVersion = 0) {
    scope(ctx);
    text(key, 'key', 200);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0)
      throw new Error('Invalid version');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      const current = await tx.get<Versioned<T>>(ctx.tenantId, this.collection, key);
      if ((current?.version ?? 0) !== expectedVersion) throw new Error('Concurrency conflict');
      const next = { id: key, version: expectedVersion + 1, value: structuredClone(value) };
      await tx.put(ctx.tenantId, this.collection, next);
      return next;
    });
  }
}
/** Local backpressure only; not a distributed quota or lease. */
export class CapacityLimiter {
  private active = 0;
  constructor(readonly limit: number) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid limit');
  }
  async run<T>(job: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit) throw new Error('Backpressure: capacity exceeded');
    this.active++;
    try {
      return await job();
    } finally {
      this.active--;
    }
  }
}
