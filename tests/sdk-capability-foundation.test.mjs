import { describe, it, expect } from 'vitest';
import { InMemoryStore } from '../packages/sdk/dist/runtime/store.js';
import { WorkflowRunner } from '../packages/sdk/dist/workflows/state-machine.js';
import { AppendOnlyAuditLog } from '../packages/sdk/dist/audit/evidence.js';
import { DataLifecycle } from '../packages/sdk/dist/data/lifecycle.js';
import { GovernanceService } from '../packages/sdk/dist/data/governance.js';
import { QualityPolicyRegistry } from '../packages/sdk/dist/quality/policy-registry.js';
import { ServiceCatalog } from '../packages/sdk/dist/platform/developer-catalog.js';
import { ModelGateway } from '../packages/sdk/dist/ai-governance/index.js';
import { AuditService } from '../packages/sdk/dist/audit/audit.js';
const ctx = (tenantId = 'a', actorId = 'alice') => ({ tenantId, actorId });
const allow = async () => {};
describe('SDK foundation consolidation', () => {
  it('commits DB steps once and requires independent approval', async () => {
    const store = new InMemoryStore();
    let calls = 0;
    const w = new WorkflowRunner(
      store,
      {
        demo: {
          revision: '1',
          steps: [
            {
              id: 'one',
              approval: true,
              execute: async (state, tx, c) => {
                calls++;
                await tx.put(c.tenantId, 'demo', { id: 'x' });
                return { ...state, done: true };
              },
            },
          ],
        },
      },
      allow,
    );
    const r = await w.start(ctx(), 'demo', 'key', {});
    expect((await w.advance(ctx(), r.id)).status).toBe('awaiting-approval');
    await expect(w.approve(ctx(), r.id, 'one')).rejects.toThrow();
    await w.approve(ctx('a', 'reviewer'), r.id, 'one');
    await Promise.all([w.advance(ctx(), r.id), w.advance(ctx(), r.id)]);
    expect(calls).toBe(1);
    await expect(w.advance(ctx('b'), r.id)).rejects.toThrow();
  });
  it('rolls back step writes on failure', async () => {
    const store = new InMemoryStore();
    const w = new WorkflowRunner(
      store,
      {
        demo: {
          revision: '1',
          steps: [
            {
              id: 'bad',
              execute: async (_, tx, c) => {
                await tx.put(c.tenantId, 'demo', { id: 'x' });
                throw Error('failure');
              },
            },
          ],
        },
      },
      allow,
    );
    const r = await w.start(ctx(), 'demo', 'k', {});
    await expect(w.advance(ctx(), r.id)).rejects.toThrow('failure');
    expect(await store.get('a', 'demo', 'x')).toBeUndefined();
  });
  it('isolates audit chains and detects modified records', async () => {
    const store = new InMemoryStore();
    const log = new AppendOnlyAuditLog(store, allow);
    const input = {
      action: 'read',
      target: 'project',
      outcome: 'success',
      occurredAt: '2026-01-01',
    };
    const [r] = await Promise.all([log.append(ctx(), input), log.append(ctx(), input)]);
    await log.append(ctx('b'), input);
    expect(await log.verifyChain(ctx())).toBe(true);
    expect((await log.list(ctx('b'))).items).toHaveLength(1);
    await expect(store.put('a', 'audit-evidence', { ...r, target: 'changed' })).rejects.toThrow();
    await expect(store.delete('a', 'audit-evidence', r.id)).rejects.toThrow();
    await store.put('a', 'audit-evidence-head', { id: 'head', sequence: 2, hash: 'changed' });
    expect(await log.verifyChain(ctx())).toBe(false);
  });
  it('shares tenant legal hold with retention', async () => {
    const store = new InMemoryStore();
    const lifecycle = new DataLifecycle(store, allow);
    const g = new GovernanceService(store, allow);
    await lifecycle.register(ctx(), {
      id: 'a',
      owner: 'alice',
      classification: 'internal',
      retentionDays: 0,
      legalHold: false,
      createdAt: 0,
    });
    expect(await lifecycle.eligibleForDeletion(ctx(), 'a')).toBe(true);
    await g.setHold(ctx(), 'case');
    await expect(lifecycle.softDelete(ctx(), 'a')).rejects.toThrow();
    expect(await lifecycle.eligibleForDeletion(ctx('b'), 'a')).toBe(false);
  });
  it('handles upper-bound quality metrics and stale observations', async () => {
    const q = new QualityPolicyRegistry(new InMemoryStore(), allow);
    const g = {
      id: 'latency',
      kind: 'performance',
      owner: 'team',
      severity: 'blocker',
      threshold: 100,
      metric: 'p95',
      direction: 'max',
    };
    await q.register(ctx(), g);
    await q.record(ctx(), { gateId: g.id, value: 120, revision: 1, recordedAt: '2026-01-01' });
    expect((await q.evaluate(ctx())).items[0].status).toBe('fail');
    await q.register(ctx(), g, 1);
    expect((await q.evaluate(ctx())).items[0].status).toBe('unknown');
  });
  it('keeps ADRs tenant scoped and immutable', async () => {
    const c = new ServiceCatalog(new InMemoryStore(), allow);
    await c.register(ctx(), {
      id: 's',
      name: 's',
      owner: 'team',
      supportRoute: 'help',
      repository: 'repo',
      runbook: 'runbook',
      dependencies: [],
      lifecycle: 'active',
    });
    const adr = {
      id: 'adr',
      serviceId: 's',
      title: 'decision',
      decision: 'use sdk',
      owner: 'team',
      recordedAt: '2026-01-01',
    };
    await c.recordDecision(ctx(), adr);
    await expect(c.recordDecision(ctx(), adr)).rejects.toThrow();
    expect(await c.get(ctx('b'), 's')).toBeUndefined();
  });
  it('delegates AI to configured client and blocks unsafe output', async () => {
    const store = new InMemoryStore();
    let called = 0;
    const ai = new ModelGateway(
      {
        generate: async () => {
          called++;
          return { text: 'secret output', inputTokens: 2, outputTokens: 2 };
        },
      },
      { allowInput: async () => true, allowOutput: async () => false },
      new AuditService(store, true),
      allow,
    );
    await expect(
      ai.generate(ctx(), {
        model: 'm',
        promptVersion: 'v1',
        input: 'secret input',
        maxOutputTokens: 10,
      }),
    ).rejects.toThrow('Output blocked');
    expect(called).toBe(1);
    expect(JSON.stringify(await store.list('a', 'audit'))).not.toContain('secret input');
  });
});

import { ContractRegistry } from '../packages/sdk/dist/http/api-contracts.js';
import { ControlPlane } from '../packages/sdk/dist/platform/resource-reconciliation.js';
import { ProviderOperations } from '../packages/sdk/dist/platform/provider-operations.js';
describe('SDK capability contracts and provisioning', () => {
  it('persists immutable API versions per tenant', async () => {
    const store = new InMemoryStore(),
      c = new ContractRegistry(store, allow),
      contract = { name: 'project', version: '1.0.0', owner: 'team', schema: { type: 'object' } };
    await c.publish(ctx(), contract);
    await expect(c.publish(ctx(), contract)).rejects.toThrow();
    expect(await c.get(ctx('b'), 'project', '1.0.0')).toBeUndefined();
    expect((await new ContractRegistry(store, allow).get(ctx(), 'project', '1.0.0')).owner).toBe(
      'team',
    );
  });
  it('binds provider kind and deduplicates concurrent reconciliation', async () => {
    const store = new InMemoryStore();
    let calls = 0;
    const ops = new ProviderOperations(store, {
      fixture: {
        submit: async () => {
          calls++;
          return { state: 'succeeded' };
        },
        inspect: async () => ({ state: 'succeeded' }),
      },
    });
    const cp = new ControlPlane(store, ops, allow);
    await cp.request(ctx(), { id: 'r', region: 'test', kind: 'fixture', desiredState: 'ready' });
    await Promise.all([cp.reconcile(ctx(), 'r'), cp.reconcile(ctx(), 'r')]);
    expect(calls).toBe(1);
    expect((await cp.get(ctx(), 'r')).observedState).toBe('ready');
    await expect(
      cp.request(ctx(), { id: 'r', region: 'test', kind: 'other', desiredState: 'deleted' }, 1),
    ).rejects.toThrow();
    expect(await cp.get(ctx('b'), 'r')).toBeUndefined();
  });
});
