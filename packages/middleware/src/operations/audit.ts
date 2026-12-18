import { randomUUID } from 'node:crypto';
import type { Middleware } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { getVerifiedPrincipal } from '../auth/principal.js';
import { getRequestContext } from '../context/request-context.js';
import { policyBudget, type PolicyBudgetOptions } from '../reliability/budget.js';

export interface AuditIntent {
  readonly eventId: string;
  readonly requestId: string;
  readonly operation: string;
  readonly actorId: string;
  readonly tenantId: string;
  readonly impersonatorId?: string;
  readonly method: string;
  readonly occurredAt: number;
}
export interface AuditOutcome extends AuditIntent {
  readonly outcome: 'completed' | 'aborted';
  readonly status: number;
  readonly durationMs: number;
  readonly completedAt: number;
}
export interface AuditHooks {
  /** Resolve only after the domain's durable audit intent has been recorded. */
  intent(event: AuditIntent, signal: AbortSignal): void | Promise<void>;
  outcome(event: AuditOutcome, signal: AbortSignal): void | Promise<void>;
}
export interface AuditOptions extends PolicyBudgetOptions {
  operation: string;
  /** Required by default; explicitly optional only on non-regulated routes. */
  required?: boolean;
  onDeliveryFailure?: (failure: { operation: string; phase: 'intent' | 'outcome' }) => void;
}
/** Mount after verified identity + resource authorization, before any business side effect.
 * Records transport outcome, not business commit. Domain retains its authoritative event/transaction.
 */
export function auditMutation(hooks: AuditHooks, options: AuditOptions): Middleware {
  const { operation, onDeliveryFailure } = options,
    required = options.required !== false;
  if (
    !/^[A-Za-z0-9._:-]{1,100}$/.test(operation) ||
    typeof hooks.intent !== 'function' ||
    typeof hooks.outcome !== 'function'
  )
    throw new TypeError('Invalid audit policy');
  const budget = policyBudget(options, 2000);
  const seen = new WeakSet<object>();
  const notify = (phase: 'intent' | 'outcome') => {
    try {
      onDeliveryFailure?.({ operation, phase });
    } catch {}
  };
  return async (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method ?? ''))
      return next(new HttpError('AUDIT_METHOD_REQUIRED', 'Mutation method required', 405));
    const p = getVerifiedPrincipal(req);
    if (!p) return next(new HttpError('UNAUTHENTICATED', 'Authentication required', 401));
    if (seen.has(req)) return next();
    seen.add(req);
    const started = performance.now();
    const intent: AuditIntent = Object.freeze({
      eventId: randomUUID(),
      requestId: getRequestContext(req)?.requestId ?? randomUUID(),
      operation,
      actorId: p.userId,
      tenantId: p.tenantId,
      ...(p.impersonatorId ? { impersonatorId: p.impersonatorId } : {}),
      method: req.method!,
      occurredAt: Date.now(),
    });
    let installed = false,
      done = false;
    const finish = () => {
      if (done) return;
      done = true;
      res.removeListener('finish', finish);
      res.removeListener('close', finish);
      res.removeListener('error', finish);
      req.removeListener('aborted', finish);
      if (!installed) return;
      const completed = res.writableFinished;
      const outcome: AuditOutcome = Object.freeze({
        ...intent,
        outcome: completed ? 'completed' : 'aborted',
        status: completed ? res.statusCode : 499,
        durationMs: performance.now() - started,
        completedAt: Date.now(),
      });
      // Do not use aborted request signal: record the disconnect, independently bounded.
      void budget({}, 'audit.outcome', (signal) => hooks.outcome(outcome, signal)).catch(() =>
        notify('outcome'),
      );
    };
    res.once('finish', finish);
    res.once('close', finish);
    res.once('error', finish);
    req.once('aborted', finish);
    try {
      await budget(req, 'audit.intent', (signal) => hooks.intent(intent, signal));
      installed = true;
    } catch {
      notify('intent');
      if (required) {
        finish();
        if (!res.destroyed && !res.writableEnded)
          next(new HttpError('AUDIT_UNAVAILABLE', 'Required audit unavailable', 503));
        return;
      }
      installed = true;
    }
    // If intent resolved after disconnect, still emit an abort outcome for that persisted intent.
    if (done) {
      done = false;
      finish();
      return;
    }
    if (res.destroyed || res.writableEnded || req.aborted || req.saplingSignal?.aborted) {
      finish();
      return;
    }
    next();
  };
}
