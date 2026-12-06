import type { ActorContext, Store, JsonRecord } from '../types.js';
import type { ProviderOperations } from '../platform/provider-operations.js';
import { atomic, fail, hash, scope, text, object, now } from '../runtime/primitives.js';
import { randomUUID } from 'node:crypto';
export interface ProviderWorkflowDefinition {
  steps: readonly {
    kind: string;
    input: (ctx: ActorContext, params: Readonly<JsonRecord>) => JsonRecord;
    /** Must only undo resources owned by the original operation; safe after partial failure. */
    compensation?: {
      kind: string;
      input: (
        ctx: ActorContext,
        params: Readonly<JsonRecord>,
        originalOperationId: string,
      ) => JsonRecord;
    };
  }[];
  revision: string;
}
type State = {
  id: string;
  actorId: string;
  name: string;
  revision: string;
  params: JsonRecord;
  fingerprint: string;
  step: number;
  operationId?: string;
  state: 'running' | 'succeeded' | 'failed';
  lease?: string;
  leaseUntil: number;
  updatedAt: string;
  completedOperations?: string[];
  compensation?: {
    step: number;
    state: 'running' | 'succeeded' | 'failed';
    operationId?: string;
    lease?: string;
    leaseUntil: number;
  };
};
/** Trusted definitions, fixed revision, one persisted provider operation per step. Unknown effects are reconciled, never blindly retried. Rollback is an explicit separately approved workflow. */
export class ProviderWorkflow {
  constructor(
    private store: Store,
    private operations: ProviderOperations,
    private definitions: Readonly<Record<string, ProviderWorkflowDefinition>>,
    private authorize: (ctx: ActorContext, name: string) => Promise<void>,
    private authorizeCompensation?: (ctx: ActorContext, name: string) => Promise<void>,
  ) {}
  private definition(name: string) {
    if (!Object.hasOwn(this.definitions, name))
      return fail('Workflow not configured', 'CONFIG_REQUIRED', 503);
    const d = this.definitions[name];
    if (!d.steps.length || d.steps.length > 30) return fail('Invalid workflow definition');
    text(d.revision, 'revision', 100);
    return d;
  }
  async start(ctx: ActorContext, name: string, key: string, params: JsonRecord) {
    scope(ctx);
    await this.authorize(ctx, name);
    const d = this.definition(name);
    text(key, 'key', 200);
    const raw = JSON.stringify(object(params));
    if (Buffer.byteLength(raw) > 100000) return fail('Workflow input too large');
    const id = hash(JSON.stringify([ctx.actorId, name, key])),
      fingerprint = hash(raw);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      const old = await tx.get<State>(ctx.tenantId, 'provider-workflows', id);
      if (old) {
        if (old.fingerprint !== fingerprint || old.revision !== d.revision)
          return fail('Workflow key conflict', 'CONFLICT', 409);
        return this.view(old);
      }
      const row: State = {
        id,
        actorId: ctx.actorId,
        name,
        revision: d.revision,
        params: JSON.parse(raw),
        fingerprint,
        step: 0,
        completedOperations: [],
        state: 'running',
        leaseUntil: 0,
        updatedAt: now(),
      };
      await tx.put(ctx.tenantId, 'provider-workflows', row);
      return this.view(row);
    });
  }
  private view(row: State) {
    return {
      id: row.id,
      state: row.state,
      step: row.step,
      operationId: row.operationId,
      revision: row.revision,
      ...(row.compensation && {
        compensation: {
          step: row.compensation.step,
          state: row.compensation.state,
          operationId: row.compensation.operationId,
        },
      }),
    };
  }
  async get(ctx: ActorContext, id: string) {
    scope(ctx);
    text(id, 'workflow id', 200);
    const row = await this.store.get<State>(ctx.tenantId, 'provider-workflows', id);
    if (!row || row.actorId !== ctx.actorId) return fail('Workflow not found', 'NOT_FOUND', 404);
    await this.authorize(ctx, row.name);
    return this.view(row);
  }
  async advance(ctx: ActorContext, id: string, reconcileOnly = false) {
    scope(ctx);
    const original = await this.store.get<State>(ctx.tenantId, 'provider-workflows', id);
    if (!original || original.actorId !== ctx.actorId)
      return fail('Workflow not found', 'NOT_FOUND', 404);
    await this.authorize(ctx, original.name);
    const d = this.definition(original.name);
    if (d.revision !== original.revision) return fail('Workflow revision changed', 'CONFLICT', 409);
    const lease = randomUUID(),
      claim = await atomic(this.store, ctx.tenantId, async (tx) => {
        const row = await tx.get<State>(ctx.tenantId, 'provider-workflows', id);
        if (!row || row.actorId !== ctx.actorId)
          return fail('Workflow not found', 'NOT_FOUND', 404);
        if (row.state !== 'running' || row.leaseUntil > Date.now()) return { row, claimed: false };
        const next = { ...row, lease, leaseUntil: Date.now() + 60000 };
        await tx.put(ctx.tenantId, 'provider-workflows', next);
        return { row: next, claimed: true };
      });
    if (!claim.claimed) return this.view(claim.row);
    const step = d.steps[claim.row.step];
    if (!step) return fail('Invalid workflow step');
    // The operation claim is persisted before dispatch. Even if the workflow crashed
    // before storing operationId, its deterministic provider operation ID is recoverable.
    const operationId =
      claim.row.operationId ??
      (reconcileOnly
        ? hash(JSON.stringify([ctx.tenantId, ctx.actorId, step.kind, `${id}:${claim.row.step}`]))
        : undefined);
    let op: Awaited<ReturnType<ProviderOperations['submit']>>;
    if (reconcileOnly && operationId) {
      try {
        await this.operations.get(ctx, operationId);
      } catch (error) {
        // A missing claim means no dispatch occurred for this step. Release only
        // our own lease; never create a new operation during recovery.
        await atomic(this.store, ctx.tenantId, async (tx) => {
          const row = await tx.get<State>(ctx.tenantId, 'provider-workflows', id);
          if (row?.lease === lease)
            await tx.put(ctx.tenantId, 'provider-workflows', {
              ...row,
              lease: undefined,
              leaseUntil: 0,
              updatedAt: now(),
            });
        });
        throw error;
      }
      op = await this.operations.reconcile(ctx, operationId);
    } else
      op = claim.row.operationId
        ? await this.operations.reconcile(ctx, claim.row.operationId)
        : await this.operations.submit(
            ctx,
            step.kind,
            `${id}:${claim.row.step}`,
            step.input(ctx, structuredClone(claim.row.params)),
          );
    return atomic(this.store, ctx.tenantId, async (tx) => {
      const row = await tx.get<State>(ctx.tenantId, 'provider-workflows', id);
      if (!row || row.lease !== lease || row.leaseUntil < Date.now())
        return this.view(row ?? claim.row);
      const success = op.state === 'succeeded',
        nextStep = success ? row.step + 1 : row.step;
      const next: State = {
        ...row,
        step: nextStep,
        ...(success &&
          row.completedOperations && { completedOperations: [...row.completedOperations, op.id] }),
        operationId: success ? undefined : op.id,
        state:
          op.state === 'failed' ? 'failed' : nextStep === d.steps.length ? 'succeeded' : 'running',
        lease: undefined,
        leaseUntil: 0,
        updatedAt: now(),
      };
      await tx.put(ctx.tenantId, 'provider-workflows', next);
      return this.view(next);
    });
  }
  /** Explicitly authorized reverse recovery of a failed workflow. No automatic destructive action.
   * A failed step is included because it may have made partial changes. Unknown forward effects
   * must first be reconciled to a terminal result. Every inverse driver must enforce ownership.
   */
  async compensate(ctx: ActorContext, id: string) {
    scope(ctx);
    text(id, 'workflow id', 200);
    if (ctx.impersonatorId || !this.authorizeCompensation)
      return fail('Compensation is not configured', 'FORBIDDEN', 403);
    const original = await this.store.get<State>(ctx.tenantId, 'provider-workflows', id);
    if (!original || original.actorId !== ctx.actorId)
      return fail('Workflow not found', 'NOT_FOUND', 404);
    await this.authorize(ctx, original.name);
    await this.authorizeCompensation(ctx, original.name);
    const d = this.definition(original.name);
    if (original.revision !== d.revision) return fail('Workflow revision changed', 'CONFLICT', 409);
    const lease = randomUUID();
    const claim = await atomic(this.store, ctx.tenantId, async (tx) => {
      const row = await tx.get<State>(ctx.tenantId, 'provider-workflows', id);
      if (!row || row.actorId !== ctx.actorId) return fail('Workflow not found', 'NOT_FOUND', 404);
      if (
        row.state !== 'failed' ||
        row.leaseUntil > Date.now() ||
        !row.operationId ||
        !row.completedOperations ||
        row.completedOperations.length !== row.step ||
        !d.steps.slice(0, row.step + 1).every((s) => s.compensation)
      )
        return fail(
          'Reconcile failure and configure all inverse steps before compensation',
          'CONFLICT',
          409,
        );
      const current = row.compensation ?? {
        step: row.step,
        state: 'running' as const,
        leaseUntil: 0,
      };
      if (current.state !== 'running' || current.leaseUntil > Date.now())
        return { row, claimed: false as const };
      const compensation = { ...current, lease, leaseUntil: Date.now() + 60000 };
      const next = { ...row, compensation, updatedAt: now() };
      await tx.put(ctx.tenantId, 'provider-workflows', next);
      return { row: next, claimed: true as const };
    });
    if (!claim.claimed) return this.view(claim.row);
    const current = claim.row.compensation!,
      step = d.steps[current.step]!.compensation!;
    const originalOperationId =
      current.step === claim.row.step
        ? claim.row.operationId!
        : claim.row.completedOperations![current.step]!;
    const op = current.operationId
      ? await this.operations.reconcile(ctx, current.operationId)
      : await this.operations.submit(
          ctx,
          step.kind,
          id + ':compensate:' + current.step,
          step.input(ctx, structuredClone(claim.row.params), originalOperationId),
        );
    return atomic(this.store, ctx.tenantId, async (tx) => {
      const row = await tx.get<State>(ctx.tenantId, 'provider-workflows', id);
      if (!row || row.actorId !== ctx.actorId) return fail('Workflow not found', 'NOT_FOUND', 404);
      const old = row.compensation;
      if (!old || old.lease !== lease || old.leaseUntil < Date.now()) return this.view(row);
      const success = op.state === 'succeeded',
        nextStep = success ? old.step - 1 : old.step;
      const next: State = {
        ...row,
        updatedAt: now(),
        compensation: {
          step: nextStep,
          state: op.state === 'failed' ? 'failed' : nextStep < 0 ? 'succeeded' : 'running',
          operationId: success ? undefined : op.id,
          leaseUntil: 0,
        },
      };
      await tx.put(ctx.tenantId, 'provider-workflows', next);
      return this.view(next);
    });
  }
}
