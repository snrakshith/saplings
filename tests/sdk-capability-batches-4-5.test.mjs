import { describe, it, expect } from 'vitest';
import { createSapling, InMemoryStore, AuditService } from '@saplings/sdk';
import { CommunicationQueue } from '@saplings/sdk/communications';
import { ProjectCatalogDecisions } from '@saplings/sdk/developer-platform';
import { QualityPolicyRegistry, qualityReportPublisher } from '@saplings/sdk/quality-engineering';
import { IndexedTenantSearch } from '@saplings/sdk/search';
import { createAwsCostProvider, ingestCostPage, CostLedger } from '@saplings/sdk/finops';
import { configureModelGateway } from '@saplings/sdk/ai-governance';
import { accessibleField } from '@saplings/sdk/accessibility';
import { ControlPlane, ProviderOperations } from '@saplings/sdk/control-plane';
import { hash } from '../packages/sdk/dist/runtime/primitives.js';
const ctx = (tenantId = 'a', actorId = 'alice') => ({ tenantId, actorId, permissions: ['*'] });
const allow = async () => {};
describe('SDK batch 4 and 5 integration', () => {
  it('delivers the durable job to the canonical native inbox without an external driver', async () => {
    const store = new InMemoryStore(),
      sdk = createSapling({ app: { id: 'test', environment: 'test' }, providers: { store } }),
      c = ctx();
    await store.put('a', 'notification-template-versions', {
      id: hash(JSON.stringify(['welcome', 1])),
      body: 'Hello {name}',
    });
    const q = new CommunicationQueue(store, allow);
    const input = {
      templateId: 'welcome',
      revision: 1,
      subjectId: 'bob',
      channel: 'inapp',
      variables: { name: 'Bob' },
    };
    await q.enqueue(c, 'same', input);
    await q.enqueue(c, 'same', input);
    await sdk.worker.tick([c]);
    expect(await store.list('a', 'inapp-notifications')).toMatchObject([
      { to: 'bob', body: 'Hello Bob', read: false },
    ]);
    expect(await store.list('b', 'inapp-notifications')).toEqual([]);
  });
  it('stores immutable project ADRs against the observed catalog revision', async () => {
    const store = new InMemoryStore(),
      service = new ProjectCatalogDecisions(store, allow);
    const component = {
      id: 'api',
      name: 'api',
      owner: 'team',
      kind: 'service',
      status: 'active',
      revision: 2,
    };
    const input = { id: 'adr', title: 'Storage', decision: 'Use SDK store', expectedRevision: 2 };
    await expect(
      service.record(ctx(), component, { ...input, expectedRevision: 1 }),
    ).rejects.toThrow();
    await service.record(ctx(), component, input);
    await expect(service.record(ctx(), component, input)).rejects.toThrow();
    expect((await service.list(ctx(), 'api')).items[0]).toMatchObject({
      owner: 'alice',
      componentRevision: 2,
    });
    expect((await service.list(ctx('b'), 'api')).items).toEqual([]);
  });
  it('explicitly fails a mapped gate when the runner fails', async () => {
    const registry = new QualityPolicyRegistry(new InMemoryStore(), allow),
      c = ctx();
    await registry.register(c, {
      id: 'latency',
      kind: 'performance',
      owner: 'team',
      severity: 'blocker',
      threshold: 100,
      metric: 'p95',
      direction: 'max',
    });
    const publish = qualityReportPublisher(registry, c, [
      { gateId: 'latency', revision: 1, suite: 'backend:performance', metric: 'p95' },
    ]);
    await publish({
      results: [
        {
          suite: 'backend:performance',
          status: 'passed',
          finishedAt: '2026-01-01',
          metrics: { p95: { value: 10 } },
        },
      ],
    });
    expect((await registry.evaluate(c)).items[0].status).toBe('pass');
    await publish({
      results: [{ suite: 'backend:performance', status: 'failed', finishedAt: '2026-01-02' }],
    });
    expect((await registry.evaluate(c)).items[0].status).toBe('fail');
  });
  it('projects search documents, repairs an index and revalidates revoked access', async () => {
    const store = new InMemoryStore(),
      rows = new Map();
    const index = {
      provider: { search: async () => ({ items: [...rows.values()] }) },
      upsert: (row) => {
        rows.set(row.id, row.item);
      },
      remove: (_, id) => {
        rows.delete(id);
      },
    };
    const search = new IndexedTenantSearch(store, index, allow);
    const doc = {
      id: 'p',
      version: 1,
      text: 'project',
      allowedActorIds: ['alice'],
      updatedAt: '2026-01-01',
    };
    await search.upsert(ctx(), doc);
    expect(await search.search(ctx(), 'project')).toHaveLength(1);
    rows.clear();
    expect(await search.rebuild(ctx())).toMatchObject({ indexed: 1 });
    await search.upsert(ctx(), { ...doc, version: 2, allowedActorIds: ['bob'] });
    expect(await search.search(ctx(), 'project')).toEqual([]);
    await search.delete(ctx(), 'p');
    expect(await search.search(ctx('a', 'bob'), 'project')).toEqual([]);
  });
  it('imports finalized AWS cost with a fixed tenant binding and rejects estimated data', async () => {
    const store = new InMemoryStore();
    let estimated = false;
    const client = {
      getCostAndUsage: async () => ({
        ResultsByTime: [
          {
            Estimated: estimated,
            TimePeriod: { Start: '2026-01-01', End: '2026-01-02' },
            Groups: [
              { Keys: ['EC2'], Metrics: { UnblendedCost: { Amount: '1.235', Unit: 'USD' } } },
            ],
          },
        ],
      }),
    };
    const provider = createAwsCostProvider(client, {
      tenantId: 'a',
      projectId: 'p',
      environment: 'test',
      tagKey: 'Project',
      tagValue: 'p',
      start: '2026-01-01',
      end: '2026-01-02',
    });
    expect((await ingestCostPage(store, ctx(), provider, allow)).recorded).toBe(1);
    expect((await ingestCostPage(store, ctx(), provider, allow)).recorded).toBe(0);
    expect((await new CostLedger(store).summary(ctx(), 'USD')).actualMinor).toBe(124);
    await expect(provider.read(ctx('b'))).rejects.toThrow();
    estimated = true;
    await expect(provider.read(ctx())).rejects.toThrow();
  });
  it('creates governed AI from a configured generation client factory', async () => {
    const store = new InMemoryStore();
    let received;
    const options = {
      models: ['m'],
      maxOutputTokens: 10,
      provider: { generate: async () => ({ text: 'ok', inputTokens: 1, outputTokens: 1 }) },
      budget: { reserve: async () => 'reservation', settle: async () => {} },
      authorize: () => true,
    };
    const gateway = configureModelGateway(
      (config) => ({
        generate: async (request) => {
          received = config;
          return config.provider.generate(request, new AbortController().signal);
        },
      }),
      options,
      { allowInput: async () => true, allowOutput: async () => true },
      new AuditService(store, true),
      allow,
    );
    expect(
      await gateway.generate(ctx(), {
        model: 'm',
        promptVersion: 'v1',
        input: 'hi',
        maxOutputTokens: 2,
      }),
    ).toMatchObject({ text: 'ok' });
    expect(received).toBe(options);
  });
  it('applies native accessible field description and error linkage', () => {
    expect(
      accessibleField('email', { invalid: true, descriptionId: 'help', errorId: 'error' }),
    ).toEqual({ id: 'email', 'aria-invalid': true, 'aria-describedby': 'help error' });
    expect(accessibleField('email', { invalid: false, errorId: 'error' })).not.toHaveProperty(
      'aria-describedby',
    );
  });
  it('retries a failed provider only after an explicit new revision', async () => {
    const store = new InMemoryStore();
    let calls = 0;
    const operations = new ProviderOperations(store, {
      fixture: {
        submit: async () => ({ state: ++calls === 1 ? 'failed' : 'succeeded' }),
        inspect: async () => ({ state: 'failed' }),
      },
    });
    const plane = new ControlPlane(store, operations, allow),
      c = ctx(),
      input = { id: 'r', region: 'test', kind: 'fixture', desiredState: 'ready' };
    await plane.request(c, input);
    expect((await plane.reconcile(c, 'r')).observedState).toBe('failed');
    await plane.request(c, input, 1);
    expect((await plane.reconcile(c, 'r')).observedState).toBe('ready');
    expect(calls).toBe(2);
  });
});
