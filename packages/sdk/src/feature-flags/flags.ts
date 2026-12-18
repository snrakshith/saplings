import { createHash, randomUUID } from 'node:crypto';
import { atomic, requireActiveTenant } from '../runtime/primitives.js';
import { transactionalHttpOperation } from '../runtime/transactional-processing.js';
import type { ActorContext, Store } from '../types.js';
import { AccessService } from '../kingsman/saas-access.js';
import { AuditService } from '../audit/audit.js';
import { SaplingError } from '../types.js';
export interface Flag {
  id: string;
  enabled: boolean;
  rollout: number;
  variants?: Record<string, number>;
  updatedAt: string;
  revision?: string;
}
export class FlagService {
  constructor(
    private store: Store,
    private access: AccessService,
    private audit: AuditService,
  ) {}
  async set(
    ctx: ActorContext,
    input: { key: string; enabled: boolean; rollout?: number; variants?: Record<string, number> },
  ) {
    await this.access.requireService(ctx, 'flags:write');
    const rollout = input.rollout ?? 100;
    if (rollout < 0 || rollout > 100 || !Number.isFinite(rollout))
      throw new SaplingError('BAD_FLAG', 'Rollout must be between 0 and 100');
    if (
      input.variants &&
      (Object.values(input.variants).some((v) => v < 0 || !Number.isFinite(v)) ||
        Math.abs(Object.values(input.variants).reduce((a, b) => a + b, 0) - 100) > 0.00001)
    )
      throw new SaplingError('BAD_FLAG', 'Variant weights must be nonnegative');
    const flag: Flag = {
      id: input.key,
      enabled: input.enabled,
      rollout,
      variants: input.variants,
      updatedAt: new Date().toISOString(),
      revision: randomUUID(),
    };
    if (!this.store.transaction) {
      await this.store.put(ctx.tenantId, 'flags', flag);
      await this.audit.record(ctx, 'flag.changed', 'flags', input.key);
      return flag;
    }
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      await this.access.requireService(ctx, 'flags:write', undefined, tx);
      await tx.put(ctx.tenantId, 'flags', flag);
      await this.audit.record(ctx, 'flag.changed', 'flags', input.key, undefined, tx);
      return flag;
    });
  }
  private version(flag: Flag | undefined): string | null {
    return flag
      ? (flag.revision ?? createHash('sha256').update(JSON.stringify(flag)).digest('hex'))
      : null;
  }
  async inspect(ctx: ActorContext, key: string) {
    await this.access.requireService(ctx, 'flags:read');
    const flag = await this.store.get<Flag>(ctx.tenantId, 'flags', key);
    return { flag, version: this.version(flag) };
  }
  /** Trusted application entry point: configuration-only change, fenced by the observed
   * runtime version. Receipts, audit and the flag mutation share a transaction. */
  async onboardingChange(
    ctx: ActorContext,
    scope: string,
    input: {
      action: 'apply' | 'rollback';
      key: string;
      enabled: boolean;
      rollout: number;
      expected: string | null;
      operationKey: string;
      priorOperationKey?: string;
    },
  ) {
    if (
      !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(input.key) ||
      typeof input.enabled !== 'boolean' ||
      !Number.isSafeInteger(input.rollout) ||
      input.rollout < 0 ||
      input.rollout > 100 ||
      !/^[a-f0-9-]{36}$/.test(input.operationKey) ||
      (input.expected !== null && !/^[a-f0-9-]{36}$|^[a-f0-9]{64}$/.test(input.expected)) ||
      !['apply', 'rollback'].includes(input.action) ||
      (input.action === 'rollback' && !/^[a-f0-9-]{36}$/.test(input.priorOperationKey ?? ''))
    )
      throw new SaplingError('INVALID_INPUT', 'Invalid onboarding flag change');
    const receiptId = (key: string) =>
      createHash('sha256')
        .update(JSON.stringify([scope, ctx.actorId, key]))
        .digest('hex');
    const result = await transactionalHttpOperation(
      this.store,
      ctx,
      {
        operation: 'onboarding:flag:' + scope,
        method: 'POST',
        key: input.operationKey,
        input: { ...input },
      },
      async (tx) => {
        const current = await tx.get<Flag>(ctx.tenantId, 'flags', input.key);
        if (this.version(current) !== input.expected)
          throw new SaplingError('CONFLICT', 'Flag changed; verify again before applying', 409);
        const id = receiptId(input.operationKey);
        if (input.action === 'rollback') {
          const prior = await tx.get<{ key: string; previous: Flag | null; version: string }>(
            ctx.tenantId,
            'onboarding-flag-changes',
            receiptId(input.priorOperationKey!),
          );
          if (
            !prior ||
            prior.key !== input.key ||
            !current ||
            prior.version !== this.version(current)
          )
            throw new SaplingError('CONFLICT', 'Rollback receipt is no longer current', 409);
          if (prior.previous) {
            await tx.put(ctx.tenantId, 'flags', {
              ...prior.previous,
              revision: randomUUID(),
              updatedAt: new Date().toISOString(),
            });
          } else {
            await tx.delete(ctx.tenantId, 'flags', input.key);
          }
        } else {
          const next: Flag = {
            id: input.key,
            enabled: input.enabled,
            rollout: input.rollout,
            ...(current?.variants && { variants: current.variants }),
            revision: randomUUID(),
            updatedAt: new Date().toISOString(),
          };
          await tx.put(ctx.tenantId, 'flags', next);
          await tx.put(ctx.tenantId, 'onboarding-flag-changes', {
            id,
            key: input.key,
            previous: current ? JSON.parse(JSON.stringify(current)) : null,
            version: next.revision,
          });
        }
        await this.audit.record(
          ctx,
          'flag.onboarding.' + input.action,
          'flags',
          input.key,
          undefined,
          tx,
        );
        const observed = await tx.get<Flag>(ctx.tenantId, 'flags', input.key);
        return {
          status: 200,
          body: { version: this.version(observed), operationKey: input.operationKey },
        };
      },
      (tx) => this.access.requireService(ctx, 'flags:write', undefined, tx),
    );
    return {
      ...(result.body as { version: string | null; operationKey: string }),
      replayed: result.replayed,
    };
  }
  private bucket(tenantId: string, key: string, subject: string) {
    const h = createHash('sha256').update([tenantId, key, subject].join(':')).digest();
    return (h.readUInt32BE(0) / 0x100000000) * 100;
  }
  async evaluate(
    ctx: ActorContext,
    key: string,
    subjectId = ctx.actorId,
  ): Promise<{ enabled: boolean; variant?: string }> {
    const f = await this.store.get<Flag>(ctx.tenantId, 'flags', key);
    if (!f?.enabled || this.bucket(ctx.tenantId, key, subjectId) >= f.rollout)
      return { enabled: false };
    if (!f.variants) return { enabled: true };
    const bucket = this.bucket(ctx.tenantId, key + ':variant', subjectId);
    let accumulated = 0;
    for (const [variant, weight] of Object.entries(f.variants)) {
      accumulated += weight;
      if (bucket < accumulated) return { enabled: true, variant };
    }
    return { enabled: true };
  }
}
