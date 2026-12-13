import type { Collection, Db, WithId } from 'mongodb';
import type { ConfigInput, ConfigVersion } from '../../../shared/contracts.ts';
import type { ConfigRepository } from '../../db/contracts.ts';
import { transactionOptions } from '../../db/transaction.ts';
import { HttpError } from '../../app/errors.ts';
import { nextVersion } from './version.ts';

type ConfigDocument = Omit<ConfigVersion, 'createdAt'> & { createdAt: Date; tenantId: string };
const present = (doc: WithId<ConfigDocument>): ConfigVersion => ({
  name: doc.name, data: doc.data, revision: doc.revision, version: doc.version, createdAt: doc.createdAt.toISOString(),
});
function duplicate(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}
export class MongoConfigRepository implements ConfigRepository {
  readonly collection: Collection<ConfigDocument>;
  constructor(db: Db) { this.collection = db.collection<ConfigDocument>('sap_tenant_config_versions'); }
  async initialize() {
    await this.collection.createIndex({ tenantId: 1, name: 1, revision: -1 }, { unique: true });
  }
  async list(tenantId: string): Promise<ConfigVersion[]> {
    const rows = await this.collection.aggregate<WithId<ConfigDocument>>([
      { $match: { tenantId } },
      { $sort: { name: 1, revision: -1 } },
      { $group: { _id: '$name', item: { $first: '$$ROOT' } } },
      { $replaceRoot: { newRoot: '$item' } },
      { $sort: { name: 1 } }, { $limit: 200 },
    ], transactionOptions()).toArray();
    return rows.map(present);
  }
  async latest(tenantId: string, name: string): Promise<ConfigVersion | null> {
    const row = await this.collection.findOne({ tenantId, name }, { ...transactionOptions(), sort: { revision: -1 } });
    return row ? present(row) : null;
  }
  async history(tenantId: string, name: string) {
    return (await this.collection.find({ tenantId, name }, transactionOptions()).sort({ revision: -1 }).limit(100).toArray()).map(present);
  }
  async create(tenantId: string, input: ConfigInput, expectedRevision?: number): Promise<ConfigVersion> {
    for (let attempt = 0; attempt < 8; attempt++) {
      const latest = await this.latest(tenantId, input.name);
      if (expectedRevision !== undefined && (latest?.revision ?? 0) !== expectedRevision) throw new HttpError(409, 'revision_conflict');
      const doc: ConfigDocument = { tenantId, name: input.name, data: input.data, revision: (latest?.revision ?? 0) + 1,
        version: nextVersion(latest?.version, input.bumpType), createdAt: new Date() };
      try {
        const result = await this.collection.insertOne(doc, transactionOptions());
        return present({ ...doc, _id: result.insertedId });
      } catch (error) {
        if (!duplicate(error)) throw error;
        if (transactionOptions().session) throw new HttpError(409, 'concurrent_update_retry');
      }
    }
    throw new HttpError(409, 'concurrent_update_retry');
  }
}
