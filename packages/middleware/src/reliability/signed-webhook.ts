import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { captureRawBody, getRawBody } from '../parsing/raw-body.js';
import { composeMiddleware } from '../core/compose.js';
import { boundedInteger, policyBudget, type PolicyBudgetOptions } from './budget.js';
import {
  SignedWebhookError,
  verifySignedWebhook,
  type VerifiedWebhook,
} from './signed-webhook-core.js';
const verified = new WeakMap<Request, VerifiedWebhook>();
export function getVerifiedWebhook(req: Request): VerifiedWebhook {
  const event = verified.get(req);
  if (!event)
    throw new HttpError('WEBHOOK_VERIFICATION_REQUIRED', 'Webhook verification required', 401);
  return event;
}
export interface SignedWebhookOptions extends PolicyBudgetOptions {
  maxBytes: number;
  maxAgeMs: number;
  maxFutureMs?: number;
  timestamp: (req: Request) => number;
  verify: (bytes: Uint8Array, req: Request, signal: AbortSignal) => boolean | Promise<boolean>;
}
/** Mount before any JSON parser. Provider verifier must verify raw bytes and signed timestamp. */
export function signedWebhook(options: SignedWebhookOptions): Middleware {
  const budget = policyBudget(options);
  const { maxBytes, maxAgeMs, maxFutureMs, timestamp, verify } = options;
  boundedInteger(maxAgeMs, 7 * 86400000, 'webhook max age');
  boundedInteger(maxFutureMs ?? 0, 7 * 86400000, 'webhook future skew', 0);
  if (typeof timestamp !== 'function' || typeof verify !== 'function')
    throw new TypeError('Webhook verification required');
  return composeMiddleware(captureRawBody({ maxBytes }), async (req, res, next) => {
    try {
      const bytes = getRawBody(req);
      if (!bytes) throw new HttpError('RAW_BODY_REQUIRED', 'Raw webhook body required');
      let event: VerifiedWebhook;
      try {
        event = await verifySignedWebhook({
          bytes,
          timestampMs: timestamp(req),
          maxBytes,
          maxAgeMs,
          maxFutureMs,
          verify: (raw) => budget(req, 'webhook.verify', (signal) => verify(raw, req, signal)),
        });
      } catch (error) {
        if (error instanceof SignedWebhookError)
          throw new HttpError(error.code, 'Signed webhook rejected', error.statusCode);
        if (error instanceof HttpError) throw error;
        throw new HttpError('WEBHOOK_UNAVAILABLE', 'Webhook verification unavailable', 503);
      }
      verified.set(req, event);
    } catch (error) {
      return next(error);
    }
    if (!res.destroyed && !res.writableEnded) next();
  });
}
