import { createHash, randomBytes, verify } from 'node:crypto';
import {
  S3StorageAdapter,
  AwsNotificationsAdapter,
} from '../../../../packages/adapters/dist/aws/index.js';
import { InMemoryStore, InMemoryStorage } from '@saplings/sdk';
import { createFaultPlan, fixtureTenant } from './faults.mjs';

const sha = (value) => createHash('sha256').update(value).digest('hex');

/** Inject official AWS command objects into a bounded, isolated protocol transport. */
export function createAwsFixture() {
  const faults = createFaultPlan();
  const storage = new InMemoryStorage();
  const calls = [];
  const bucket = 'fixture-bucket';
  const client = {
    async send(command) {
      const { input } = command;
      const operation = command.constructor.name;
      faults.checkpoint('aws.' + operation.toLowerCase(), 'before');
      if (calls.length >= 20000) throw Error('Fixture command limit');
      calls.push(operation);
      if (input.Bucket !== bucket) throw Error('Unregistered fixture bucket');
      const path = input.Key ?? input.Prefix;
      const match = /^tenants\/([A-Za-z0-9_-]+)\/(.*)$/.exec(path);
      if (!match) throw Error('Fixture scope required');
      const tenant = fixtureTenant(Buffer.from(match[1], 'base64url').toString('utf8'));
      const key = match[2];
      switch (operation) {
        case 'PutObjectCommand': {
          const result = await storage.put(tenant, key, input.Body, input.Metadata);
          return { VersionId: result.version };
        }
        case 'GetObjectCommand': {
          const result = await storage.get(tenant, key, input.VersionId);
          if (!result) throw Object.assign(Error('Object absent'), { name: 'NoSuchKey' });
          return {
            VersionId: result.version,
            ContentLength: result.data.length,
            Metadata: result.metadata,
            Body: {
              transformToWebStream: () =>
                new ReadableStream({
                  start(controller) {
                    controller.enqueue(result.data);
                    controller.close();
                  },
                }),
            },
          };
        }
        case 'ListObjectsV2Command': {
          const root = 'tenants/' + match[1] + '/';
          if (input.StartAfter && !input.StartAfter.startsWith(root + key))
            throw Error('Invalid fixture cursor');
          const page = await storage.page(
            tenant,
            key,
            input.MaxKeys ?? 100,
            input.StartAfter?.slice(root.length),
          );
          return {
            Contents: page.items.map((row) => ({ Key: root + row.key, Size: row.size })),
            IsTruncated: Boolean(page.next),
          };
        }
        case 'DeleteObjectCommand':
          await storage.delete(tenant, key);
          return {};
        default:
          throw Error('Unsupported fixture command');
      }
    },
  };
  let receipt = 0;
  const notifications = new AwsNotificationsAdapter(
    {
      async send(command) {
        faults.checkpoint('aws.ses', 'before');
        if (
          command.input.Destination.ToAddresses.some(
            (address) => !address.endsWith('@example.invalid'),
          )
        )
          throw Error('Only fixture email addresses allowed');
        return { MessageId: 'fixture-ses-' + ++receipt };
      },
    },
    {
      async send() {
        faults.checkpoint('aws.sns', 'before');
        return { MessageId: 'fixture-sns-' + ++receipt };
      },
    },
    'fixture@example.invalid',
  );
  return {
    mode: 'mock',
    faults,
    storage: new S3StorageAdapter(client, bucket),
    notifications,
    calls,
  };
}

/** Signed receiver simulator with transactional replay ledger; handler runs inside the fixture transaction. */
export function createWebhookReceiver(webhooks, store = new InMemoryStore()) {
  const secret = randomBytes(32).toString('hex');
  const faults = createFaultPlan();
  return {
    mode: 'mock',
    faults,
    store,
    sign(event) {
      const payload = JSON.stringify(event);
      return { payload, ...webhooks.sign(payload, secret) };
    },
    async receive(tenantId, request) {
      fixtureTenant(tenantId);
      if (
        typeof request.payload !== 'string' ||
        request.payload.length > 16384 ||
        !webhooks.verify(request.payload, secret, request.timestamp, request.signature)
      )
        throw Error('Invalid fixture signature');
      const event = JSON.parse(request.payload);
      if (
        event.tenantId !== tenantId ||
        typeof event.id !== 'string' ||
        !/^[a-z0-9-]{1,80}$/.test(event.id)
      )
        throw Error('Invalid fixture event scope');
      return store.transaction(tenantId, async (tx) => {
        const old = await tx.get(tenantId, 'fixture-webhook-receipts', event.id);
        const digest = sha(request.payload);
        if (old) {
          if (old.digest !== digest) throw Error('Fixture replay conflict');
          return { duplicate: true };
        }
        faults.checkpoint('webhook.receive', 'before');
        await tx.put(tenantId, 'fixture-webhook-receipts', { id: event.id, digest });
        faults.checkpoint('webhook.receive', 'after');
        return { duplicate: false };
      });
    },
  };
}

/** A fixture-only verifier pins an independently supplied test key and exact artifact bytes. */
export function verifyFixtureAttestation(sample, trustedKey, commit, artifact) {
  if (!verify(null, sample.payload, trustedKey, sample.signature)) return false;
  try {
    const value = JSON.parse(sample.payload.toString('utf8'));
    return (
      value.mode === 'mock' &&
      value.commit === commit &&
      value.artifactDigest === 'sha256:' + sha(artifact)
    );
  } catch {
    return false;
  }
}
