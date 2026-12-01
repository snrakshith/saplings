import { randomUUID } from 'node:crypto';
import { ScopedRecordStore, type RecordSession, type StoredRow } from './scoped.js';

type Key = { pk: string; sk: string };
type Item = Key & { id?: string; body?: string; revision?: string };
type Write = Record<string, unknown>;
/** Inject the AWS SDK v3 DynamoDBDocument aggregate client, or a typed command wrapper. */
export interface DynamoDocumentTransport {
  get(input: { TableName: string; Key: Key; ConsistentRead: true }): Promise<{ Item?: Item }>;
  query(input: {
    TableName: string;
    ConsistentRead: true;
    KeyConditionExpression: string;
    ExpressionAttributeValues: Record<string, string>;
    ExclusiveStartKey?: Key;
    Limit: number;
  }): Promise<{ Items?: Item[]; LastEvaluatedKey?: Key }>;
  transactWrite(input: { TransactItems: Write[]; ClientRequestToken: string }): Promise<unknown>;
}
const versionKey = '!revision';
function prefix(collection: string) {
  return 'r:' + Buffer.from(collection).toString('base64url') + ':';
}
function recordKey(collection: string, id: string) {
  const result = prefix(collection) + Buffer.from(id).toString('hex');
  if (Buffer.byteLength(result) > 1024) throw new Error('DynamoDB sort key too large');
  return result;
}
function decode(item: Item): StoredRow {
  if (typeof item.id !== 'string' || typeof item.body !== 'string')
    throw new Error('Invalid DynamoDB record');
  return { id: item.id, body: item.body };
}

/**
 * Optimistic tenant transactions. All writers must use this adapter and its revision item.
 * Callbacks are not retried; reconcile ambiguous commit outcomes at the SDK operation layer.
 */
export class DynamoDbStore extends ScopedRecordStore {
  constructor(
    client: DynamoDocumentTransport,
    table: string,
    health: () => Promise<void>,
  ) {
    if (!/^[A-Za-z0-9_.-]{3,255}$/.test(table) || typeof health !== 'function')
      throw new Error('Invalid DynamoDB configuration');
    super({
      health,
      async transaction(tenant, work) {
        const pk = 'tenant:' + Buffer.from(tenant).toString('base64url');
        const version = { pk, sk: versionKey };
        const load = async (sk: string) =>
          (await client.get({ TableName: table, Key: { pk, sk }, ConsistentRead: true })).Item;
        const previous = await load(versionKey);
        if (previous && typeof previous.revision !== 'string')
          throw new Error('Invalid DynamoDB revision');
        const staged = new Map<string, Item | null>();
        const get = async (collection: string, id: string) => {
          const sk = recordKey(collection, id);
          const item = staged.has(sk) ? staged.get(sk) : await load(sk);
          if (!item) return undefined;
          if (item.pk !== pk || item.sk !== sk || item.id !== id)
            throw new Error('Unexpected DynamoDB record');
          return decode(item);
        };
        const stage = (sk: string, item: Item | null) => {
          staged.set(sk, item);
          if (staged.size > 99) throw new Error('DynamoDB transaction exceeds 99 record writes');
        };
        const session: RecordSession = {
          get,
          async put(collection, id, body, insertOnly) {
            if (Buffer.byteLength(body) > 300000) throw new Error('DynamoDB record too large');
            if (insertOnly && (await get(collection, id))) throw new Error('Audit is append-only');
            const sk = recordKey(collection, id);
            stage(sk, { pk, sk, id, body });
          },
          async delete(collection, id) {
            if (!(await get(collection, id))) return false;
            stage(recordKey(collection, id), null);
            return true;
          },
          async scan(collection, after, limit) {
            const start = after === undefined ? undefined : recordKey(collection, after);
            const namespace = prefix(collection);
            const found = new Map<string, Item>();
            let cursor = start ? { pk, sk: start } : undefined;
            // Fetch enough rows to accommodate staged deletions; limit query amplification.
            for (let page = 0; page < 32; page++) {
              const response = await client.query({
                TableName: table,
                ConsistentRead: true,
                KeyConditionExpression: 'pk = :tenant AND begins_with(sk, :prefix)',
                ExpressionAttributeValues: { ':tenant': pk, ':prefix': namespace },
                ExclusiveStartKey: cursor,
                Limit: Math.min(500, limit + staged.size),
              });
              for (const item of response.Items ?? []) {
                if (
                  item.pk !== pk ||
                  !item.sk.startsWith(namespace) ||
                  typeof item.id !== 'string' ||
                  item.sk !== recordKey(collection, item.id) ||
                  (start && item.sk <= start)
                )
                  throw new Error('Unexpected DynamoDB query result');
                found.set(item.sk, item);
              }
              const next = response.LastEvaluatedKey;
              if (!next || found.size >= limit + staged.size) break;
              if (
                next.pk !== pk ||
                !next.sk.startsWith(namespace) ||
                (cursor && next.sk <= cursor.sk) ||
                page === 31
              )
                throw new Error('DynamoDB query exceeded page budget or cursor did not advance');
              cursor = next;
            }
            for (const [sk, item] of staged) {
              if (!sk.startsWith(namespace) || (start && sk <= start)) continue;
              if (item) found.set(sk, item);
              else found.delete(sk);
            }
            return [...found.entries()]
              .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
              .slice(0, limit)
              .map(([, item]) => decode(item));
          },
        };
        const result = await work(session);
        const condition = previous
          ? {
              ConditionExpression: '#rev = :expected',
              ExpressionAttributeNames: { '#rev': 'revision' },
              ExpressionAttributeValues: { ':expected': previous.revision },
            }
          : { ConditionExpression: 'attribute_not_exists(pk)' };
        const items: Write[] = [];
        if (staged.size) {
          items.push({
            Put: {
              TableName: table,
              Item: { ...version, revision: randomUUID() },
              ...condition,
            },
          });
          for (const [sk, item] of staged) {
            items.push(
              item
                ? { Put: { TableName: table, Item: item } }
                : { Delete: { TableName: table, Key: { pk, sk } } },
            );
          }
        } else {
          items.push({ ConditionCheck: { TableName: table, Key: version, ...condition } });
        }
        if (Buffer.byteLength(JSON.stringify(items)) > 3500000)
          throw new Error('DynamoDB transaction exceeds byte budget');
        await client.transactWrite({ TransactItems: items, ClientRequestToken: randomUUID() });
        return result;
      },
    });
  }
}
