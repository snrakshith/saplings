import { describe, it, expect } from 'vitest';
import { createSapling } from '@saplings/sdk';
import { CommunicationQueue } from '@saplings/sdk/communications';
import { TenantSearchIndex, searchWithProvider } from '@saplings/sdk/search';
import { CostLedger, ingestCostPage } from '@saplings/sdk/finops';
import { QualityPolicyRegistry, ingestQualityReport } from '@saplings/sdk/quality-engineering';
import { projectCatalogOwnership } from '@saplings/sdk/developer-platform';
import { requiredAriaAttributes } from '@saplings/sdk/accessibility';
import { InMemoryStore } from '../packages/sdk/dist/runtime/store.js';
import { hash } from '../packages/sdk/dist/runtime/primitives.js';
const ctx = (tenantId = 'a', actorId = 'alice') => ({ tenantId, actorId, permissions: ['*'] });
const allow = async () => {};
describe('SDK capability integration boundaries', () => {
  it('enforces tighter plan and tenant quota through canonical meter', async () => {
    const store = new InMemoryStore(),
      sdk = createSapling({ app: { id: 'test', environment: 'test' }, providers: { store } });
    const c = ctx();
    const plan = await sdk.billing.createPlan(c, {
      name: 'demo',
      priceMinor: 0,
      currency: 'USD',
      features: ['api'],
      quotas: { api: 2 },
    });
    await store.put('a', 'subscriptions', { id: 'sub', status: 'active', planId: plan.id });
    await sdk.billing.setQuota(c, 'api', 3);
    expect((await sdk.billing.meterSubscription(c, 'sub', 'api', 1, 'one')).limit).toBe(2);
    expect((await sdk.billing.meterSubscription(c, 'sub', 'api', 1, 'one')).replayed).toBe(true);
    await sdk.billing.meterSubscription(c, 'sub', 'api', 1, 'two');
    await expect(sdk.billing.meterSubscription(c, 'sub', 'api', 1, 'three')).rejects.toMatchObject({
      code: 'QUOTA_EXCEEDED',
    });
  });
  it('queues communication, rechecks opt-out and dispatches only approved intent', async () => {
    const store = new InMemoryStore();
    const seen = [];
    const sdk = createSapling({
      app: { id: 'test', environment: 'test' },
      providers: { store },
      services: {
        worker: {
          communicationDelivery: async (input) => {
            seen.push(input);
            return { id: 'receipt' };
          },
        },
      },
    });
    const q = new CommunicationQueue(store, allow),
      c = ctx();
    await store.put('a', 'notification-template-versions', {
      id: hash(JSON.stringify(['welcome', 1])),
      body: 'Hello {name}',
    });
    const input = {
      templateId: 'welcome',
      revision: 1,
      subjectId: 'bob',
      channel: 'email',
      variables: { name: 'Bob' },
    };
    const sent = await q.enqueue(c, 'one', input);
    await q.enqueue(c, 'one', input);
    await sdk.worker.tick([c]);
    expect(seen).toHaveLength(1);
    expect(seen[0].body).toBe('Hello Bob');
    expect((await store.get('a', 'communication-intents', sent.id)).status).toBe('sent');
    const suppressed = await q.enqueue(c, 'two', input);
    await store.put('a', 'notification-preferences', { id: hash('bob:email'), enabled: false });
    await sdk.worker.tick([c]);
    expect(seen).toHaveLength(1);
    expect((await store.get('a', 'communication-intents', suppressed.id)).status).toBe(
      'suppressed',
    );
  });
  it('revalidates untrusted search candidates against current ACL and revision', async () => {
    const store = new InMemoryStore(),
      index = new TenantSearchIndex(store);
    await index.upsert(ctx(), {
      id: 'doc',
      version: 2,
      text: 'hello',
      allowedActorIds: ['alice'],
      updatedAt: '2026-01-01',
    });
    const provider = { search: async () => ({ items: [{ id: 'doc', version: 2 }] }) };
    expect(await searchWithProvider(store, ctx(), provider, 'hello')).toHaveLength(1);
    expect(await searchWithProvider(store, ctx('a', 'bob'), provider, 'hello')).toEqual([]);
    expect(await searchWithProvider(store, ctx('b'), provider, 'hello')).toEqual([]);
  });
  it('ingests replay-safe provider cost pages', async () => {
    const store = new InMemoryStore();
    const provider = {
      id: 'fixture',
      read: async () => ({
        items: [
          {
            id: 'one',
            projectId: 'p',
            service: 'db',
            environment: 'test',
            currency: 'USD',
            amountMinor: 5,
            start: '2026-01-01',
            end: '2026-01-02',
          },
        ],
      }),
    };
    expect((await ingestCostPage(store, ctx(), provider, allow)).recorded).toBe(1);
    expect((await ingestCostPage(store, ctx(), provider, allow)).recorded).toBe(0);
    expect((await new CostLedger(store).summary(ctx(), 'USD')).actualMinor).toBe(5);
  });
  it('ingests existing runner metrics without treating skipped suites as passes', async () => {
    const q = new QualityPolicyRegistry(new InMemoryStore(), allow),
      c = ctx();
    await q.register(c, {
      id: 'p95',
      kind: 'performance',
      owner: 'team',
      severity: 'blocker',
      threshold: 100,
      metric: 'p95',
      direction: 'max',
    });
    const mapping = [{ gateId: 'p95', revision: 1, suite: 'backend:performance', metric: 'p95' }];
    expect(
      (
        await ingestQualityReport(
          q,
          c,
          {
            results: [
              { suite: 'backend:performance', status: 'skipped', metrics: { p95: { value: 10 } } },
            ],
          },
          mapping,
        )
      ).recorded,
    ).toBe(0);
    await ingestQualityReport(
      q,
      c,
      {
        results: [
          {
            suite: 'backend:performance',
            status: 'passed',
            finishedAt: '2026-01-01',
            metrics: { p95: { value: 120 } },
          },
        ],
      },
      mapping,
    );
    expect((await q.evaluate(c)).items[0].status).toBe('fail');
  });
  it('projects declared catalog ownership without fabricating evidence', () => {
    expect(
      projectCatalogOwnership({
        id: 'one',
        name: 'one',
        owner: 'team',
        kind: 'service',
        status: 'archived',
        revision: 1,
      }),
    ).toMatchObject({ ownershipEvidence: 'declared', lifecycle: 'retired', documentation: null });
  });
  it('requires explicit accessible names', () => {
    expect(
      requiredAriaAttributes({
        name: 'Save',
        accessibleName: true,
        keyboardActions: ['Enter'],
        focusStrategy: 'native',
        knownLimitations: [],
      }),
    ).toEqual({ 'aria-label': 'Save' });
    expect(() =>
      requiredAriaAttributes({
        name: '',
        accessibleName: false,
        keyboardActions: [],
        focusStrategy: '',
        knownLimitations: [],
      }),
    ).toThrow();
  });
});
