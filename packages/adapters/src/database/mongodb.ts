import { createHash } from 'node:crypto';
import { ScopedRecordStore, type RecordSession, type StoredRow } from './scoped.js';

type Filter = Record<string, unknown>;
type Doc = Filter & { _id: string };
export interface MongoSession {
  startTransaction(options: {
    readConcern: { level: 'snapshot' };
    writeConcern: { w: 'majority' };
  }): void;
  commitTransaction(): Promise<void>;
  abortTransaction(): Promise<void>;
  endSession(): Promise<void>;
}
export interface MongoClient {
  startSession(): MongoSession;
}
export interface MongoCursor {
  sort(spec: { id: 1 }): MongoCursor;
  limit(n: number): MongoCursor;
  toArray(): Promise<unknown[]>;
}
export interface MongoCollection {
  findOne(filter: Filter, options: { session: MongoSession }): Promise<unknown>;
  find(
    filter: Filter,
    options: { session: MongoSession; collation: { locale: 'simple' } },
  ): MongoCursor;
  insertOne(doc: Doc, options: { session: MongoSession }): Promise<unknown>;
  updateOne(
    filter: Filter,
    update: Filter,
    options: { session: MongoSession; upsert?: boolean },
  ): Promise<unknown>;
  deleteOne(filter: Filter, options: { session: MongoSession }): Promise<{ deletedCount: number }>;
}
const digest = (parts: string[]) =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex');
function row(value: unknown): StoredRow {
  if (
    !value ||
    typeof value !== 'object' ||
    !('id' in value) ||
    !('body' in value) ||
    typeof value.id !== 'string' ||
    typeof value.body !== 'string'
  )
    throw new Error('Invalid MongoDB record');
  return { id: value.id, body: value.body };
}
/** Requires a replica set or sharded cluster; all operations participate in a tenant transaction. */
export class MongoStore extends ScopedRecordStore {
  constructor(options: {
    client: MongoClient;
    records: MongoCollection;
    locks: Pick<MongoCollection, 'updateOne'>;
    ping: () => Promise<void>;
  }) {
    super({
      health: options.ping,
      async transaction(tenant, work) {
        const session = options.client.startSession();
        const id = (collection: string, value: string) => digest([tenant, collection, value]);
        try {
          session.startTransaction({
            readConcern: { level: 'snapshot' },
            writeConcern: { w: 'majority' },
          });
          // A write to the same tenant lock document forces concurrent writers to conflict.
          await options.locks.updateOne(
            { _id: digest([tenant]) },
            { $inc: { revision: 1 } },
            { session, upsert: true },
          );
          const transport: RecordSession = {
            async get(collection, key) {
              const value = await options.records.findOne(
                { _id: id(collection, key), tenant, collection, id: key },
                { session },
              );
              return value == null ? undefined : row(value);
            },
            async put(collection, key, body, insertOnly) {
              const doc = { _id: id(collection, key), tenant, collection, id: key, body };
              if (insertOnly) await options.records.insertOne(doc, { session });
              else
                await options.records.updateOne(
                  { _id: doc._id, tenant, collection, id: key },
                  { $set: { tenant, collection, id: key, body } },
                  { session, upsert: true },
                );
            },
            async scan(collection, after, limit) {
              const result = await options.records
                .find(
                  { tenant, collection, ...(after === undefined ? {} : { id: { $gt: after } }) },
                  { session, collation: { locale: 'simple' } },
                )
                .sort({ id: 1 })
                .limit(limit)
                .toArray();
              return result.map(row);
            },
            async delete(collection, key) {
              const result = await options.records.deleteOne(
                { _id: id(collection, key), tenant, collection, id: key },
                { session },
              );
              return result.deletedCount === 1;
            },
          };
          const result = await work(transport);
          await session.commitTransaction();
          return result;
        } catch (error) {
          await session.abortTransaction().catch(() => undefined);
          throw error;
        } finally {
          await session.endSession();
        }
      },
    });
  }
}
