import type { ActorContext, Store, JsonRecord } from '../types.js';
import {
  atomic,
  fail,
  hash,
  object,
  requireActiveTenant,
  scope,
  text,
} from '../runtime/primitives.js';
import { AuditService } from '../audit/audit.js';
export { ProviderWorkflow } from './provider-workflow.js';

export type WorkflowStatus = 'pending' | 'running' | 'completed' | 'failed' | 'awaiting-approval';
export interface WorkflowStep {
  id: string;
  approval?: boolean;
  /** Database-only work; external side effects belong in ProviderWorkflow or the outbox. */
  execute(state: JsonRecord, tx: Store, ctx: ActorContext): Promise<JsonRecord>;
}
export interface WorkflowSnapshot {
  id: string;
  actorId: string;
  name: string;
  revision: string;
  fingerprint: string;
  status: WorkflowStatus;
  state: JsonRecord;
  completedSteps: string[];
  approvedSteps: string[];
}
export interface WorkflowDefinition {
  revision: string;
  steps: readonly WorkflowStep[];
}
export class WorkflowRunner {
  constructor(
    private readonly store: Store,
    private readonly definitions: Readonly<Record<string, WorkflowDefinition>>,
    private readonly authorize: (ctx: ActorContext, permission: string) => Promise<void>,
  ) {}
  private definition(name: string) {
    const d = Object.hasOwn(this.definitions, name) ? this.definitions[name] : undefined;
    if (
      !d ||
      !d.steps.length ||
      d.steps.length > 100 ||
      new Set(d.steps.map((x) => x.id)).size !== d.steps.length
    )
      return fail('Invalid workflow definition');
    text(d.revision, 'revision', 100);
    for (const step of d.steps) text(step.id, 'step', 100);
    return d;
  }
  async start(ctx: ActorContext, name: string, key: string, initial: JsonRecord) {
    scope(ctx);
    await this.authorize(ctx, 'workflows:write');
    const d = this.definition(name);
    const id = hash(JSON.stringify([ctx.actorId, name, text(key, 'key', 200)]));
    const raw = JSON.stringify(object(initial));
    if (Buffer.byteLength(raw) > 65536) return fail('Workflow state too large');
    const fingerprint = hash(raw);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const old = await tx.get<WorkflowSnapshot>(ctx.tenantId, 'workflow-snapshots', id);
      if (old) {
        if (old.revision !== d.revision || old.fingerprint !== fingerprint)
          return fail('Workflow key conflict', 'CONFLICT', 409);
        return old;
      }
      const row: WorkflowSnapshot = {
        id,
        actorId: ctx.actorId,
        name,
        revision: d.revision,
        fingerprint,
        status: 'pending',
        state: JSON.parse(raw),
        completedSteps: [],
        approvedSteps: [],
      };
      await tx.put(ctx.tenantId, 'workflow-snapshots', row);
      return row;
    });
  }
  async advance(ctx: ActorContext, id: string) {
    scope(ctx);
    await this.authorize(ctx, 'workflows:write');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const row = await tx.get<WorkflowSnapshot>(
        ctx.tenantId,
        'workflow-snapshots',
        text(id, 'workflow id', 200),
      );
      if (!row || row.actorId !== ctx.actorId) return fail('Workflow not found', 'NOT_FOUND', 404);
      const d = this.definition(row.name);
      if (row.revision !== d.revision) return fail('Workflow revision changed', 'CONFLICT', 409);
      if (row.status === 'completed' || row.status === 'failed') return row;
      const step = d.steps[row.completedSteps.length];
      if (!step) return fail('Invalid workflow checkpoint', 'CONFLICT', 409);
      if (step.approval && !row.approvedSteps.includes(step.id)) {
        const next: WorkflowSnapshot = { ...row, status: 'awaiting-approval' };
        await tx.put(ctx.tenantId, 'workflow-snapshots', next);
        return next;
      }
      const state = object(await step.execute(structuredClone(row.state), tx, ctx));
      if (Buffer.byteLength(JSON.stringify(state)) > 65536) return fail('Workflow state too large');
      const completedSteps = [...row.completedSteps, step.id];
      const next: WorkflowSnapshot = {
        ...row,
        state,
        completedSteps,
        status: completedSteps.length === d.steps.length ? 'completed' : 'running',
      };
      await tx.put(ctx.tenantId, 'workflow-snapshots', next);
      await new AuditService(tx, true).record(
        ctx,
        'workflow.step.completed',
        'workflow-snapshots',
        id,
        { step: step.id },
      );
      return next;
    });
  }
  async approve(ctx: ActorContext, id: string, expectedStep: string) {
    scope(ctx);
    await this.authorize(ctx, 'workflows:approve');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const row = await tx.get<WorkflowSnapshot>(
        ctx.tenantId,
        'workflow-snapshots',
        text(id, 'workflow id', 200),
      );
      if (!row || row.actorId === ctx.actorId || row.status !== 'awaiting-approval')
        return fail('Independent pending approval required', 'FORBIDDEN', 403);
      const d = this.definition(row.name),
        step = d.steps[row.completedSteps.length];
      if (d.revision !== row.revision || step?.id !== expectedStep || !step.approval)
        return fail('Stale approval', 'CONFLICT', 409);
      const next: WorkflowSnapshot = {
        ...row,
        status: 'running',
        approvedSteps: [...row.approvedSteps, expectedStep],
      };
      await tx.put(ctx.tenantId, 'workflow-snapshots', next);
      await new AuditService(tx, true).record(
        ctx,
        'workflow.step.approved',
        'workflow-snapshots',
        id,
        { step: expectedStep },
      );
      return { id, status: next.status };
    });
  }
}
