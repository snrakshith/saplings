import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createEventBridgePublisher } from '../packages/adapters/dist/aws/eventbridge.js';
import { createKmsCipher } from '../packages/adapters/dist/aws/kms.js';
import { createSecretResolver } from '../packages/adapters/dist/aws/secrets.js';

test('EventBridge preserves event identity and rejects failed entries', async () => {
  const calls = [];
  let response = { FailedEntryCount: 0, Entries: [{ EventId: 'accepted' }] };
  const publisher = createEventBridgePublisher(
    {
      putEvents: async (input) => {
        calls.push(input);
        return response;
      },
    },
    { bus: 'application', source: 'saplings.app' },
  );
  const message = { id: 'event-1', type: 'project.created', payload: { id: 'p1' } };
  await publisher.publish(message);
  assert.deepEqual(JSON.parse(calls[0].Entries[0].Detail), message);
  response = { FailedEntryCount: 1, Entries: [{ ErrorCode: 'InternalFailure' }] };
  await assert.rejects(publisher.publish(message), /acknowledge/);
  await assert.rejects(publisher.publish({ ...message, id: '' }), /Invalid message/);
  assert.equal(calls.length, 2);
});

test('KMS binds both operations to the configured key and tenant-purpose context', async () => {
  const calls = [];
  const cipher = createKmsCipher(
    {
      encrypt: async (input) => {
        calls.push(input);
        return { CiphertextBlob: Uint8Array.of(8) };
      },
      decrypt: async (input) => {
        calls.push(input);
        if (input.EncryptionContext.tenantId !== 'a') throw Error('context mismatch');
        return { Plaintext: Uint8Array.of(1) };
      },
    },
    'alias/application',
  );
  const encrypted = await cipher.encrypt('a', 'profile', Uint8Array.of(1));
  assert.deepEqual(await cipher.decrypt('a', 'profile', encrypted), Uint8Array.of(1));
  assert.deepEqual(calls[0].EncryptionContext, calls[1].EncryptionContext);
  assert.equal(calls[1].KeyId, 'alias/application');
  await assert.rejects(cipher.decrypt('b', 'profile', encrypted), /context mismatch/);
  await assert.rejects(cipher.encrypt('a', 'profile', new Uint8Array(4097)), /length/);
  assert.equal(calls.length, 3);
});

test('secret resolver snapshots the allowlist and reads current values only', async () => {
  const calls = [];
  const names = { database: 'configured/database' };
  const resolver = createSecretResolver(
    {
      getSecretValue: async (input) => {
        calls.push(input);
        return { SecretString: 'fixture' };
      },
    },
    names,
  );
  names.database = 'different';
  assert.equal(new TextDecoder().decode(await resolver.read('database')), 'fixture');
  assert.deepEqual(calls, [{ SecretId: 'configured/database', VersionStage: 'AWSCURRENT' }]);
  await assert.rejects(resolver.read('constructor'), /unavailable/);
  assert.equal(calls.length, 1);
});
