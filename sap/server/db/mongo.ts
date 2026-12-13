import { MongoClient } from 'mongodb';
import type { Db } from 'mongodb';
import type { Repositories } from './contracts.ts';
import { MongoConfigRepository } from '../modules/siza/repository.ts';
import { MongoEventRepository } from '../modules/pulse/repository.ts';

export async function createRepositories(db: Db): Promise<Repositories> {
  const configs = new MongoConfigRepository(db);
  const events = new MongoEventRepository(db);
  await Promise.all([configs.initialize(), events.initialize()]);
  return { configs, events, async ping() { await db.command({ ping: 1 }); } };
}
export async function connectMongo(uri: string, database: string) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000, maxPoolSize: 20 });
  try {
    await client.connect();
    return { client, repositories: await createRepositories(client.db(database)) };
  } catch (error) {
    await client.close();
    throw error;
  }
}
