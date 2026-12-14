import { randomBytes, randomUUID } from 'node:crypto';
import {
  createSapling,
  InMemoryStorage,
  InMemoryStore,
  type ActorContext,
  type SaplingConfig,
} from '@saplings/sdk';
import type { OnboardingDomain, SetupValues } from '@saplings/types/console';

export type FixtureReport = {
  mode: 'fixture';
  passed: boolean;
  checks: { name: string; passed: boolean }[];
};
export const fixtureDomains = [
  'storage',
  'payments',
  'notifications',
  'workflows',
  'operations',
] as const;

/** No live credentials, application store, recipient, callback URL or driver is used.
 * Each invocation owns a fresh SDK and only local adapters. Never promotes live readiness. */
export async function onboardingFixture(
  domain: OnboardingDomain,
  values: SetupValues,
): Promise<FixtureReport> {
  if (!(fixtureDomains as readonly string[]).includes(domain))
    throw Error('Unsupported fixture domain.');
  const checks: FixtureReport['checks'] = [];
  const check = (name: string, passed: boolean) => checks.push({ name, passed });
  const ctx: ActorContext = {
    tenantId: 'fixture-a',
    actorId: 'fixture',
    permissions: [
      'storage:read',
      'storage:write',
      'storage:delete',
      'payments:write',
      'provider-operations:fixture.operation:submit',
      'provider-operations:fixture.operation:read',
      'provider-operations:fixture.operation:reconcile',
    ],
  };
  const other = { ...ctx, tenantId: 'fixture-b' };
  let orders = 0;
  let delivered = 0;
  let submissions = 0;
  let inspections = 0;
  const provider = String(values.provider ?? 'custom') as NonNullable<
    NonNullable<SaplingConfig['payments']>['provider']
  >;
  const config: SaplingConfig = {
    app: { id: 'onboarding-fixture', environment: 'test' },
    payments: { provider: domain === 'payments' ? provider : 'custom' },
    providers: {
      store: new InMemoryStore(),
      storage: new InMemoryStorage(),
      payments: {
        name: domain === 'payments' ? provider : 'custom',
        async createOrder() {
          orders++;
          return { id: 'fixture-order', status: 'created' };
        },
        async refund() {
          throw Error('Refund not supported by this fixture');
        },
      },
      notifications: {
        async send(message) {
          if (message.tenantId !== ctx.tenantId || message.to !== 'fixture-recipient')
            throw Error('Invalid fixture recipient');
          delivered++;
          return { id: 'fixture-delivery', status: 'sent' };
        },
      },
    },
    services: {
      providerOperations: {
        'fixture.operation': {
          async submit(_ctx, _id, input) {
            if (input.target !== 'fixture-target') throw Error('Invalid fixture target');
            submissions++;
            return { state: 'accepted', reference: 'fixture-reference' };
          },
          async inspect(_ctx, _id, reference) {
            inspections++;
            return { state: reference === 'fixture-reference' ? 'succeeded' : 'failed', reference };
          },
        },
      },
    },
  };
  const sdk = createSapling(config);
  try {
    if (domain === 'storage') {
      const key = String(values.object);
      const bytes = new TextEncoder().encode('onboarding fixture');
      const uploaded = await sdk.storage.upload(ctx, { key, data: bytes });
      const downloaded = await sdk.storage.download(ctx, key, uploaded.version);
      check(
        'Versioned upload/download',
        Boolean(downloaded && Buffer.from(downloaded.data).equals(bytes)),
      );
      check(
        'Cross-tenant read isolation',
        (await sdk.storage.download(other, key, uploaded.version)) === undefined,
      );
      check('Tenant inventory isolation', !(await sdk.storage.page(other, key, 20)).items.length);
      await sdk.storage.delete(ctx, key);
      check('Cleanup', (await sdk.storage.download(ctx, key)) === undefined);
    } else if (domain === 'payments') {
      const input = {
        amountMinor: 100,
        currency: 'USD',
        reference: 'fixture',
        idempotencyKey: 'fixture',
      };
      const first = await sdk.payments.createOrder(ctx, input);
      const again = await sdk.payments.createOrder(ctx, input);
      check('Mock order and idempotency', first.id === again.id && orders === 1);
      check(
        'Tenant order isolation',
        !(await sdk.store.get(other.tenantId, 'payment-orders', first.id)),
      );
      const secret = randomBytes(32).toString('hex');
      const payload = JSON.stringify({ id: first.id, type: 'fixture.payment' });
      const proof = sdk.webhooks.sign(payload, secret);
      check(
        'SDK webhook signature',
        sdk.webhooks.verify(payload, secret, proof.timestamp, proof.signature),
      );
      check(
        'Tampered payload rejected',
        !sdk.webhooks.verify(payload + ' ', secret, proof.timestamp, proof.signature),
      );
      const expired = sdk.webhooks.sign(payload, secret, proof.timestamp - 600);
      check(
        'Expired signature rejected',
        !sdk.webhooks.verify(payload, secret, expired.timestamp, expired.signature),
      );
    } else if (domain === 'notifications') {
      const channel = String(values.channel) as 'email' | 'sms' | 'push' | 'inapp';
      const result = await sdk.notifications.send(ctx, {
        channel,
        to: 'fixture-recipient',
        body: 'Synthetic onboarding message',
      });
      check('Mock notification acceptance', result.status === 'sent' && delivered === 1);
      check('Tenant audit isolation', (await sdk.audit.list(other)).length === 0);
    } else if (domain === 'workflows') {
      let ran = 0;
      const kind = String(values.job);
      sdk.jobs.register(kind, async () => {
        ran++;
      });
      const job = await sdk.jobs.enqueue(
        ctx,
        kind,
        {},
        { maxAttempts: Number(values.attempts), idempotencyKey: 'fixture' },
      );
      const replay = await sdk.jobs.enqueue(ctx, kind, {}, { idempotencyKey: 'fixture' });
      check('Job enqueue replay', job.id === replay.id);
      const completed = await sdk.jobs.workNext(ctx);
      check('Handler completion', completed?.status === 'completed' && ran === 1);
      const failureKind = 'fixture.failure.' + randomUUID();
      sdk.jobs.register(failureKind, async () => {
        throw Error('Synthetic failure');
      });
      await sdk.jobs.enqueue(ctx, failureKind, {}, { maxAttempts: 1 });
      check('Terminal failure handling', (await sdk.jobs.workNext(ctx))?.status === 'dead');
      check('Tenant job isolation', (await sdk.jobs.list(other)).length === 0);
    } else if (domain === 'operations') {
      const key = randomUUID();
      const first = await sdk.providerOperations.submit(ctx, 'fixture.operation', key, {
        target: 'fixture-target',
      });
      const replay = await sdk.providerOperations.submit(ctx, 'fixture.operation', key, {
        target: 'fixture-target',
      });
      check('Single provider submission', first.id === replay.id && submissions === 1);
      const reconciled = await sdk.providerOperations.reconcile(ctx, first.id);
      check('Provider reconciliation', reconciled.state === 'succeeded' && inspections === 1);
      let denied = false;
      try {
        await sdk.providerOperations.get(other, first.id);
      } catch {
        denied = true;
      }
      check('Cross-tenant operation isolation', denied);
    }
    return {
      mode: 'fixture',
      passed: checks.length > 0 && checks.every((item) => item.passed),
      checks,
    };
  } finally {
    await sdk.lifecycle.close();
  }
}
