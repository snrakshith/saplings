import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { ApplicationDriver, StageContext } from './application-lifecycle.js';

type Result = Awaited<ReturnType<ApplicationDriver['execute']>>;
/** Explicit opt-in simulated runtime. No cloud, shell, filesystem or network side effects.
 * Receipts are keyed by the same canonical operation key. Not a production provider.
 */
export function createGoldenPathMockDriver(
  now = Date.now,
  corruptProof = false,
): ApplicationDriver {
  const receipts = new Map<string, Result>();
  const fixtureKey = Buffer.from('saplings-golden-path-mock-only');
  function result(ctx: StageContext): Result {
    if (ctx.signal.aborted) throw Error('Cancelled');
    const receipt = createHash('sha256').update(ctx.idempotencyKey).digest('hex');
    if (
      ctx.stage !== 'connect' ||
      !ctx.environment ||
      !ctx.application.tenant ||
      !ctx.application.release
    )
      return { state: 'complete', evidence: receipt };
    const scope = {
      project: ctx.project,
      application: ctx.application.id,
      tenant: ctx.application.tenant,
      release: ctx.application.release,
      environment: ctx.environment,
    };
    // The deterministic fixture models a provider-authenticated challenge response.
    const challenge = JSON.stringify([scope, receipt]);
    const signed = createHmac('sha256', fixtureKey)
      .update(corruptProof ? challenge + '-invalid' : challenge)
      .digest();
    const expected = createHmac('sha256', fixtureKey).update(challenge).digest();
    if (!timingSafeEqual(signed, expected))
      return { state: 'permanent', recovery: 'invalid-runtime-proof' };
    return {
      state: 'complete',
      evidence: receipt,
      observation: {
        ...scope,
        authenticated: true,
        status: 'healthy',
        mode: 'mock',
        observedAt: now(),
        receipt,
      },
    };
  }
  return {
    async execute(ctx) {
      const previous = receipts.get(ctx.idempotencyKey);
      if (previous) return previous;
      const next = result(ctx);
      receipts.set(ctx.idempotencyKey, next);
      return next;
    },
    async reconcile(ctx) {
      return receipts.get(ctx.idempotencyKey) ?? { state: 'absent' };
    },
  };
}
