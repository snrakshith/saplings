import type { Collection, Db } from 'mongodb';
import type { EventScope, ProductEvent, EventReceipt } from '../../../shared/contracts.ts';
import type { EventRepository } from '../../db/contracts.ts';
import { transactionOptions } from '../../db/transaction.ts';
import { HttpError } from '../../app/errors.ts';

type EventDocument = Omit<ProductEvent, 'receivedAt'> & { receivedAt: Date; tenantId: string };

export class MongoEventRepository implements EventRepository {
  readonly collection: Collection<EventDocument>;
  constructor(db: Db) { this.collection = db.collection<EventDocument>('sap_tenant_pulse_events'); }
  async initialize() {
    await this.collection.createIndex({ tenantId: 1, projectId: 1, environment: 1, eventId: 1 }, { unique: true });
    await this.collection.createIndex({ tenantId: 1, projectId: 1, environment: 1, receivedAt: -1, eventId: 1 });
  }
  async list(tenantId: string, scope: EventScope): Promise<ProductEvent[]> {
    const rows = await this.collection.find({ tenantId, projectId: scope.projectId, environment: scope.environment }, transactionOptions())
      .sort({ receivedAt: -1, eventId: 1 }).limit(100).toArray();
    return rows.map(({ projectId, environment, eventId, event, distinctId, properties, receivedAt }) =>
      ({ projectId, environment, eventId, event, distinctId, properties, receivedAt: receivedAt.toISOString() }));
  }
  async record(tenantId: string, item: ProductEvent): Promise<EventReceipt> {
    const { projectId, environment, eventId } = item;
    const filter = { tenantId, projectId, environment, eventId };
    const doc: EventDocument = { ...item, tenantId, receivedAt: new Date(item.receivedAt) };
    try {
      const result = await this.collection.updateOne(filter, { $setOnInsert: doc }, { ...transactionOptions(), upsert: true });
      if (result.upsertedCount) return { eventId, accepted: true };
    } catch (error) {
      if (!(typeof error === 'object' && error !== null && 'code' in error && error.code === 11000)) throw error;
      if (transactionOptions().session) throw new HttpError(409, 'event_retry');
    }
    const existing = await this.collection.findOne(filter, transactionOptions());
    if (!existing) throw new HttpError(409, 'event_retry');
    // A repeated ID cannot silently replace a different event.
    if (existing.event !== item.event || existing.distinctId !== item.distinctId ||
      canonical(existing.properties) !== canonical(item.properties)) throw new HttpError(409, 'event_id_conflict');
    return { eventId, accepted: false };
  }
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    return '{' + Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, item]) => JSON.stringify(key) + ':' + canonical(item)).join(',') + '}';
  }
  return JSON.stringify(value) ?? 'null';
}
