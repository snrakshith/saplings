import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as aws from '@saplings/adapters/aws';
import { DrizzleStore } from '@saplings/adapters/database/drizzle';

test('hub exposes the PostgreSQL adapter and all migrations through package paths', async () => {
  assert.equal(typeof DrizzleStore, 'function');
  const first = fileURLToPath(
    import.meta.resolve('@saplings/adapters/migrations/drizzle/0001_sapling_records.sql'),
  );
  assert.match(first, /packages\/adapters\/migrations\/drizzle\/0001_sapling_records\.sql$/);
  const files = (await readdir('packages/adapters/migrations/drizzle'))
    .filter((name) => name.endsWith('.sql'))
    .sort();
  assert.deepEqual(files, [
    '0001_sapling_records.sql',
    '0002_rls_and_indexes.sql',
    '0003_integrity.sql',
    '0004_search.sql',
    '0005_miner.sql',
    '0006_resource_order.sql',
    '0007_audit_evidence.sql',
  ]);
  for (const name of files)
    assert.ok((await readFile('packages/adapters/migrations/drizzle/' + name, 'utf8')).length);
});

test('migrated S3 adapter preserves tenant-scoped object writes', async () => {
  const commands = [];
  const client = {
    async send(command) {
      commands.push(command);
      return { VersionId: 'version-1' };
    },
  };
  const storage = new aws.S3StorageAdapter(client, 'example-bucket');
  const result = await storage.put('tenant-a', 'docs/readme.txt', Buffer.from('hello'));
  assert.equal(result.version, 'version-1');
  assert.equal(commands[0].input.Bucket, 'example-bucket');
  assert.equal(
    commands[0].input.Key,
    `tenants/${Buffer.from('tenant-a').toString('base64url')}/docs/readme.txt`,
  );
  assert.equal(commands[0].input.ServerSideEncryption, 'AES256');
  await assert.rejects(() => storage.put('tenant-a', '../unsafe', Buffer.from('bad')), {
    code: 'BAD_OBJECT_KEY',
  });
});
