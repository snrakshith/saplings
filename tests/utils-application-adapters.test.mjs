import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { buildSchema } from 'graphql';
import sharp from 'sharp';
import { test } from 'vitest';
import { graphqlExecutor } from '@saplings/uikit/utils/graphql';
import { SharpTransformer } from '@saplings/uikit/utils/image';
import * as legacy from '@saplings/uikit/utils/adapter-app';
import * as root from '@saplings/uikit/utils';

test('application adapters are utils subpaths, not another workspace or browser-root export', () => {
  assert.equal(legacy.graphqlExecutor, graphqlExecutor);
  assert.equal(legacy.SharpTransformer, SharpTransformer);
  assert.equal(root.graphqlExecutor, undefined);
  assert.equal(root.SharpTransformer, undefined);
  assert.equal(existsSync(new URL('../packages/adapter-app/package.json', import.meta.url)), false);
  const manifest = JSON.parse(
    readFileSync(new URL('../packages/uikit/package.json', import.meta.url), 'utf8'),
  );
  assert.equal(manifest.peerDependenciesMeta.graphql.optional, true);
  assert.equal(manifest.peerDependenciesMeta.sharp.optional, true);
  assert.ok(manifest.files.includes('docs/modules'));
  assert.ok(
    existsSync(
      new URL('../packages/uikit/docs/modules/utils/ADAPTER_APP_README.md', import.meta.url),
    ),
  );
});

test('GraphQL adapter retains context, sanitizes resolver errors and rejects complexity', async () => {
  const schema = buildSchema(
    'type Query { tenant: String, secret: String, nested: Nested } type Nested { value: String }',
  );
  schema.getQueryType().getFields().tenant.resolve = (_, __, ctx) => ctx.tenantId;
  schema.getQueryType().getFields().secret.resolve = () => {
    throw Error('private resolver details');
  };
  const ctx = { tenantId: 'tenant-a', actorId: 'actor' };
  const executor = graphqlExecutor(schema, 1, 2);
  const query = (query) => executor.execute(ctx, { query, variables: {} });
  assert.equal((await query('{ tenant }')).data.tenant, 'tenant-a');
  assert.deepEqual((await query('{ secret }')).errors, [{ message: 'GraphQL operation failed' }]);
  await assert.rejects(() => query('{ nested { value } }'), /complexity/);
  await assert.rejects(
    () => query('{ ...Fields } fragment Fields on Query { tenant }'),
    /Fragments/,
  );
  assert.deepEqual((await query('{ unknown }')).errors, [{ message: 'Invalid operation' }]);
  assert.throws(() => graphqlExecutor(schema, 0), /Invalid/);
  await assert.rejects(
    () => executor.execute({ tenantId: '', actorId: 'a' }, { query: '{ tenant }', variables: {} }),
    /Invalid/,
  );
});

test('Sharp adapter performs actual bounded encoding without enlarging', async () => {
  const image = await sharp({
    create: { width: 40, height: 20, channels: 3, background: '#123456' },
  })
    .png()
    .toBuffer();
  const adapter = new SharpTransformer();
  const result = await adapter.transform(image, { width: 10, height: 10, format: 'webp' });
  const metadata = await sharp(result).metadata();
  assert.equal(metadata.format, 'webp');
  assert.equal(metadata.width, 10);
  assert.equal(metadata.height, 5);
  const original = await sharp(
    await adapter.transform(image, { width: 200, height: 200, format: 'png' }),
  ).metadata();
  assert.equal(original.width, 40);
  await assert.rejects(
    () => adapter.transform(image, { width: 0, height: 20, format: 'png' }),
    /Invalid/,
  );
  await assert.rejects(
    () => adapter.transform(new Uint8Array(), { width: 10, height: 10, format: 'png' }),
    /Invalid/,
  );
});
