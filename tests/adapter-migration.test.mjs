import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as aws from '../packages/adapters/dist/aws/index.js';
import * as awsLegacy from '../packages/adapter-aws/dist/index.js';
import * as drizzle from '../packages/adapters/dist/database/drizzle.js';
import * as drizzleLegacy from '../packages/adapter-drizzle/dist/index.js';

test('existing AWS and Drizzle packages re-export the same adapter implementations', () => {
  assert.deepEqual(Object.keys(awsLegacy).sort(), Object.keys(aws).sort());
  assert.deepEqual(Object.keys(drizzleLegacy).sort(), Object.keys(drizzle).sort());
  for (const name of Object.keys(aws)) assert.equal(awsLegacy[name], aws[name]);
  for (const name of Object.keys(drizzle)) assert.equal(drizzleLegacy[name], drizzle[name]);
});

test('hub ships the same PostgreSQL migrations through a resolvable package path', async () => {
  const first = fileURLToPath(
    import.meta.resolve('@saplings/adapters/migrations/drizzle/0001_sapling_records.sql'),
  );
  assert.match(first, /packages\/adapters\/migrations\/drizzle\/0001_sapling_records\.sql$/);
  const files = (await readdir('packages/adapters/migrations/drizzle'))
    .filter((name) => name.endsWith('.sql'))
    .sort();
  const legacy = (await readdir('packages/adapter-drizzle/migrations'))
    .filter((name) => name.endsWith('.sql'))
    .sort();
  assert.deepEqual(files, legacy);
  assert.ok(files.length > 0);
  for (const name of files)
    assert.equal(
      await readFile('packages/adapters/migrations/drizzle/' + name, 'utf8'),
      await readFile('packages/adapter-drizzle/migrations/' + name, 'utf8'),
    );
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
