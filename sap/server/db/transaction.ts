import { AsyncLocalStorage } from 'node:async_hooks';
import type { ClientSession, Db } from 'mongodb';

const context = new AsyncLocalStorage<ClientSession>();
export const transactionOptions = () => ({ session: context.getStore() });
export type Transaction = <T>(work: () => Promise<T>) => Promise<T>;
export function transactionRunner(db: Db): Transaction {
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (context.getStore()) return work();
    const session = db.client.startSession();
    try {
      return await session.withTransaction(() => context.run(session, work), {
        readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' },
      });
    } finally { await session.endSession(); }
  };
}
