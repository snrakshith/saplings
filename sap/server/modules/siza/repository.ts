import type { Collection, Db, WithId } from 'mongodb';
import type { ConfigInput, ConfigVersion, Environment } from '../../../shared/contracts.ts';
import type { ConfigRepository } from '../../db/contracts.ts';
import { transactionOptions } from '../../db/transaction.ts';
import { HttpError } from '../../app/errors.ts';
import { nextVersion } from './version.ts';

type ConfigDocument = Omit<ConfigVersion, 'createdAt'> & { createdAt: Date; tenantId: string; environment: Environment; projectId:string };
const present = (doc: WithId<ConfigDocument>): ConfigVersion => ({
  name: doc.name,...(doc.projectId&&doc.projectId!=='default'?{projectId:doc.projectId}:{}), environment: doc.environment ?? 'development', data: doc.data, revision: doc.revision, version: doc.version, createdAt: doc.createdAt.toISOString(),
});
function duplicate(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}
export class MongoConfigRepository implements ConfigRepository {
  readonly collection: Collection<ConfigDocument>;
  constructor(db: Db) { this.collection = db.collection<ConfigDocument>('sap_tenant_config_versions'); }
  async initialize() {
    await this.collection.updateMany({ environment: { $exists: false } }, { $set: { environment: 'development' } });
    await this.collection.updateMany({projectId:{$exists:false}},{$set:{projectId:'default'}});
    await this.collection.createIndex({ tenantId: 1, projectId:1, environment: 1, name: 1, revision: -1 }, { unique: true });
    // Drop the obsolete greenfield index only after the replacement is ready.
    const indexes = await this.collection.indexes();
    for(const old of ['tenantId_1_name_1_revision_-1','tenantId_1_environment_1_name_1_revision_-1'])if(indexes.some(x=>x.name===old))await this.collection.dropIndex(old);
  }
  async list(tenantId: string, environment: Environment = 'development',projectId='default'): Promise<ConfigVersion[]> {
    const rows = await this.collection.aggregate<WithId<ConfigDocument>>([
      { $match: { tenantId, projectId, environment } },
      { $sort: { name: 1, revision: -1 } },
      { $group: { _id: '$name', item: { $first: '$$ROOT' } } },
      { $replaceRoot: { newRoot: '$item' } },
      { $sort: { name: 1 } }, { $limit: 200 },
    ], transactionOptions()).toArray();
    return rows.map(present);
  }
  async latest(tenantId: string, name: string, environment: Environment = 'development',projectId='default'): Promise<ConfigVersion | null> {
    const row = await this.collection.findOne({ tenantId, projectId, name, environment }, { ...transactionOptions(), sort: { revision: -1 } });
    return row ? present(row) : null;
  }
  async revision(tenantId:string,name:string,revision:number,environment:Environment='development',projectId='default'){
    const row=await this.collection.findOne({tenantId,projectId,environment,name,revision},transactionOptions());
    return row?present(row):null;
  }
  async history(tenantId: string, name: string, environment: Environment = 'development',projectId='default') {
    return (await this.collection.find({ tenantId, projectId, name, environment }, transactionOptions()).sort({ revision: -1 }).limit(100).toArray()).map(present);
  }
  async create(tenantId: string, input: ConfigInput, expectedRevision?: number): Promise<ConfigVersion> {
    for (let attempt = 0; attempt < 8; attempt++) {
      const latest = await this.latest(tenantId, input.name, input.environment ?? 'development',input.projectId??'default');
      if (expectedRevision !== undefined && (latest?.revision ?? 0) !== expectedRevision) throw new HttpError(409, 'revision_conflict');
      const doc: ConfigDocument = { tenantId,projectId:input.projectId??'default', environment: input.environment ?? 'development', name: input.name, data: input.data, revision: (latest?.revision ?? 0) + 1,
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
