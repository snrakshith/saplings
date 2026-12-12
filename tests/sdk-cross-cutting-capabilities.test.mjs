import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { InMemoryStore } from '../packages/sdk/dist/runtime/store.js';
import { OptimisticStore } from '../packages/sdk/dist/runtime/coordination.js';
import { createContext } from '../packages/sdk/dist/identity/request-context.js';
import { CostLedger } from '../packages/sdk/dist/finops/index.js';
import { TenantSearchIndex } from '../packages/sdk/dist/search/index.js';
import {
  evaluatePlanEntitlement,
  evaluatePlanQuota,
} from '../packages/sdk/dist/domains/entitlements.js';
import { renderCommunicationTemplate } from '../packages/sdk/dist/communications/index.js';
const actor = (tenantId, actorId = 'alice') => ({ tenantId, actorId });
describe('consolidated SDK capabilities', () => {
  it('resolves every A–R subpath', async () => {
    const list = JSON.parse(
      readFileSync(new URL('../packages/sdk/docs/capabilities/capabilities.json', import.meta.url)),
    );
    for (const item of list) expect(await import('@saplings/sdk/' + item.package)).toBeDefined();
  });
  it('prevents context option identity override', () => {
    expect(
      createContext({ tenantId: 'a', actorId: 'alice' }, { tenantId: 'b', actorId: 'mallory' }),
    ).toMatchObject({ tenantId: 'a', actorId: 'alice' });
  });
  it('serializes competing compare-and-set writes and isolates tenants', async () => {
    const store = new OptimisticStore(new InMemoryStore(), 'test');
    const results = await Promise.allSettled([
      store.put(actor('a'), 'key', 1),
      store.put(actor('a'), 'key', 2),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await store.get(actor('b'), 'key')).toBeUndefined();
  });
  it('uses explicit plan policy and rejects prototype properties', () => {
    const plan = { capabilities: { export: true }, quotas: { export: 5 } };
    expect(evaluatePlanEntitlement(plan, 'active', 'export').allowed).toBe(true);
    expect(evaluatePlanEntitlement(plan, 'suspended', 'export').allowed).toBe(false);
    expect(evaluatePlanEntitlement(plan, 'active', 'constructor').allowed).toBe(false);
    expect(evaluatePlanQuota(plan, 'export', 5).allowed).toBe(false);
  });
  it('scopes cost replay and rejects conflicting amounts', async () => {
    const ledger = new CostLedger(new InMemoryStore());
    const event = {
      id: 'one',
      projectId: 'p',
      service: 'db',
      environment: 'dev',
      currency: 'USD',
      amountMinor: 5,
      start: '2026-01-01',
      end: '2026-01-02',
      source: 'fixture',
    };
    expect(await ledger.record(actor('a'), event)).toBe(true);
    expect(await ledger.record(actor('a'), event)).toBe(false);
    await expect(ledger.record(actor('a'), { ...event, amountMinor: 6 })).rejects.toThrow(
      'Conflicting',
    );
    expect(await ledger.record(actor('b'), event)).toBe(true);
    expect((await ledger.summary(actor('a'), 'USD')).actualMinor).toBe(5);
  });
  it('isolates search tenant and actor', async () => {
    const search = new TenantSearchIndex(new InMemoryStore());
    await search.upsert(actor('a'), {
      id: 'one',
      version: 1,
      text: 'hello',
      allowedActorIds: ['alice'],
      updatedAt: '2026-01-01',
    });
    expect(await search.search(actor('a'), 'hello')).toHaveLength(1);
    expect(await search.search(actor('a', 'bob'), 'hello')).toEqual([]);
    expect(await search.search(actor('b'), 'hello')).toEqual([]);
  });
  it('rejects unbound and inherited template variables', () => {
    const template = { id: 'x', version: 1, locale: 'en', body: 'Hello {name}' };
    expect(renderCommunicationTemplate(template, { name: 'Alice' })).toBe('Hello Alice');
    expect(() => renderCommunicationTemplate(template, Object.create({ name: 'Alice' }))).toThrow(
      'Unbound',
    );
  });
});
