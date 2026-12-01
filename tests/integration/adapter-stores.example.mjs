// Copy outside the repository, install pinned provider clients in that host project,
// and use only disposable database endpoints. Replace imports with absolute built checkout
// paths or install the matching Saplings package release. Do not store real secrets here.
import mysql from 'mysql2/promise';
import { MongoClient } from 'mongodb';
import { DynamoDB } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocument } from '@aws-sdk/lib-dynamodb';
import { MySqlStore } from '@saplings/adapters/database/mysql';
import { MongoStore } from '@saplings/adapters/database/mongodb';
import { DynamoDbStore } from '@saplings/adapters/database/dynamodb';

const required = (name) => {
  if (!process.env[name]) throw new Error('Missing test setting: ' + name);
  return process.env[name];
};
export default {
  async mysql() {
    // Apply migrations/mysql/0001_records.sql before running.
    const url = required('ADAPTER_MYSQL_TEST_URL');
    const pools = [mysql.createPool(url), mysql.createPool(url)];
    return {
      store: new MySqlStore(pools[0]),
      replica: new MySqlStore(pools[1]),
      close: async () => Promise.all(pools.map((pool) => pool.end())),
    };
  },
  async mongodb() {
    // Create records and locks collections plus required compound index before running.
    const clients = [
      new MongoClient(required('ADAPTER_MONGO_TEST_URL')),
      new MongoClient(required('ADAPTER_MONGO_TEST_URL')),
    ];
    await Promise.all(clients.map((client) => client.connect()));
    const stores = clients.map((client) => {
      const db = client.db(required('ADAPTER_MONGO_TEST_DATABASE'));
      return new MongoStore({
        client,
        records: db.collection('records'),
        locks: db.collection('locks'),
        ping: async () => {
          await db.command({ ping: 1 });
        },
      });
    });
    return {
      store: stores[0],
      replica: stores[1],
      close: async () => Promise.all(clients.map((client) => client.close())),
    };
  },
  async dynamodb() {
    // Use DynamoDB Local, not a live AWS account. Precreate a pk/sk string-key table.
    const endpoint = required('ADAPTER_DYNAMO_TEST_ENDPOINT');
    const url = new URL(endpoint);
    if (!['localhost', '127.0.0.1'].includes(url.hostname))
      throw new Error('DynamoDB Local loopback required');
    const table = required('ADAPTER_DYNAMO_TEST_TABLE');
    const clients = [0, 1].map(
      () =>
        new DynamoDB({
          endpoint,
          region: 'us-east-1',
          credentials: { accessKeyId: 'local-fixture', secretAccessKey: 'local-fixture' },
        }),
    );
    const stores = clients.map(
      (client) =>
        new DynamoDbStore(DynamoDBDocument.from(client), table, async () => {
          await client.describeTable({ TableName: table });
        }),
    );
    return {
      store: stores[0],
      replica: stores[1],
      close: async () => clients.forEach((client) => client.destroy()),
    };
  },
};
