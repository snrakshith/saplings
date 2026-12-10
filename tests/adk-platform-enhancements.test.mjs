import { test } from 'vitest';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveLocale } from '../packages/uikit/dist/i18n/index.js';
import { BillingService } from '../packages/sdk/dist/index.js';
import { createSqsPublisher } from '../packages/adapters/dist/queues/sqs.js';
import { initializeQualityConfig } from '../packages/cli/dist/init.js';

test('locale negotiation preserves region and canonical aliases', () => {
  assert.equal(
    resolveLocale(['en-AU'], ['en-US', 'en-AU-u-ca-gregory'], 'en-US'),
    'en-AU-u-ca-gregory',
  );
  assert.equal(resolveLocale(['he'], ['en', 'iw'], 'en'), 'iw');
});

test('billing rejects ambiguous period keys and malformed entitlements', async () => {
  const access = { requireService: async () => {} };
  const billing = new BillingService({}, access, {});
  const actor = { tenantId: 'a', actorId: 'user' };
  await assert.rejects(billing.setQuota(actor, 'c', 10, 'a:b'), /period/);
  await assert.rejects(billing.getUsage(actor, 'c', 'a:b'), /period/);
  await assert.rejects(billing.setEntitlement(actor, 'feature', 'false'), /boolean/);
  await assert.rejects(
    billing.createPlan(actor, { name: 'Plan', priceMinor: 0, currency: 'bad', features: [] }),
    /currency/,
  );
});

test('SQS FIFO publisher preserves identity and rejects unacknowledged writes', async () => {
  const calls = [];
  const client = {
    async sendMessage(input) {
      calls.push(input);
      return { MessageId: 'ack' };
    },
  };
  const url = 'https://sqs.us-east-1.amazonaws.com/123456789012/jobs.fifo';
  assert.throws(() => createSqsPublisher(client, url), /configuration/);
  const publisher = createSqsPublisher(client, url, { groupId: 'tenant-a' });
  const message = { id: 'job-1', type: 'report', payload: { id: 1 } };
  await publisher.publish(message);
  assert.equal(calls[0].MessageGroupId, 'tenant-a');
  assert.equal(calls[0].MessageDeduplicationId, 'job-1');
  assert.deepEqual(JSON.parse(calls[0].MessageBody), message);
  const rejected = createSqsPublisher({ sendMessage: async () => ({}) }, url, {
    groupId: 'tenant-a',
  });
  await assert.rejects(rejected.publish(message), /acknowledge/);
});

test('CLI initializer writes runnable config and refuses overwrites', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'saplings-init-'));
  const path = join(directory, 'sapling.config.mjs');
  try {
    await initializeQualityConfig(path, 'http://127.0.0.1:3000');
    assert.match(await readFile(path, 'utf8'), /frontend:accessibility/);
    await assert.rejects(initializeQualityConfig(path), { code: 'EEXIST' });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
