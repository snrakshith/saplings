import { test } from 'vitest';
import assert from 'node:assert/strict';
import { DynamoDbStore } from '../packages/adapters/dist/database/dynamodb.js';

test('DynamoDB store detects tenant revision conflicts and preserves staged records', async () => {
  const data = new Map();
  const key = (item) => JSON.stringify([item.pk, item.sk]);
  const transport = {
    async get({ Key }) {
      return { Item: data.get(key(Key)) };
    },
    async query({ ExpressionAttributeValues: values, ExclusiveStartKey: cursor, Limit }) {
      const rows = [...data.values()]
        .filter((item) => item.pk === values[':tenant'] && item.sk.startsWith(values[':prefix']))
        .filter((item) => !cursor || item.sk > cursor.sk)
        .sort((a, b) => (a.sk < b.sk ? -1 : a.sk > b.sk ? 1 : 0));
      return {
        Items: rows.slice(0, Limit),
        LastEvaluatedKey: rows.length > Limit ? rows[Limit - 1] : undefined,
      };
    },
    async transactWrite({ TransactItems }) {
      const first = TransactItems[0].Put ?? TransactItems[0].ConditionCheck;
      const current = data.get(key(first.Item ?? first.Key));
      if (first.ExpressionAttributeValues) {
        if (current?.revision !== first.ExpressionAttributeValues[':expected'])
          throw Error('Conflict');
      } else if (current) throw Error('Conflict');
      for (const write of TransactItems) {
        if (write.Put) data.set(key(write.Put.Item), write.Put.Item);
        if (write.Delete) data.delete(key(write.Delete.Key));
      }
    },
  };
  const a = new DynamoDbStore(transport, 'records', async () => {});
  const b = new DynamoDbStore(transport, 'records', async () => {});
  await a.transaction('a', async (tx) => {
    await tx.put('a', 'projects', { id: '1', name: 'A' });
    await tx.put('a', 'projects', { id: '2', name: 'B' });
    assert.deepEqual((await tx.page('a', 'projects', 1)).items, [{ id: '1', name: 'A' }]);
  });
  assert.equal(await b.get('b', 'projects', '1'), undefined);
  let release;
  let entered;
  const gate = new Promise((resolve) => (release = resolve));
  const started = new Promise((resolve) => (entered = resolve));
  const first = a.transaction('a', async (tx) => {
    await tx.put('a', 'projects', { id: 'stale' });
    entered();
    await gate;
  });
  await started;
  await b.put('a', 'projects', { id: 'winner' });
  release();
  await assert.rejects(first, /Conflict/);
  assert.equal(await a.get('a', 'projects', 'stale'), undefined);
  assert.ok(await a.get('a', 'projects', 'winner'));
  await a.put('a', 'audit', { id: 'event' });
  await assert.rejects(a.put('a', 'audit', { id: 'event' }), /append-only/);
  await assert.rejects(
    a.transaction('a', (tx) => tx.get('b', 'projects', '1')),
    /Cross-tenant/,
  );
});
