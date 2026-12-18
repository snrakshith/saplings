import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import {
  policyBudget,
  PolicyBudgetError,
  type PolicyBudgetOptions,
} from '../reliability/budget.js';
import { singletonHeader } from '../security/headers.js';
import { getCapturedTarget, getRawBody, requestTarget } from '../parsing/raw-body.js';
import { adoptVerifiedIdentity, clearVerifiedPrincipal } from './principal.js';

export interface VerifiedGatewayPrincipal {
  subject: string;
  tenantId?: string;
}

export interface GatewayAssertionOptions extends PolicyBudgetOptions {
  /** Inject Harbor's audience/issuer/expiry verifier using an atomic shared nonce store. */
  verify(
    token: string,
    request: { method: string; target: string; body?: Uint8Array },
    signal: AbortSignal,
  ): Promise<VerifiedGatewayPrincipal>;
  /** Default: bytes captured by captureRawBody. A host callback must supply exact bounded wire bytes. */
  rawBody?(req: Request): Uint8Array | undefined;
  maxBodyBytes?: number;
}

/** Mount after bounded raw-body capture and before application authorization. */
export function requireGatewayAssertion(options: GatewayAssertionOptions): Middleware {
  const run = policyBudget(options);
  const max = options.maxBodyBytes ?? 1_048_576;
  if (
    typeof options.verify !== 'function' ||
    !Number.isSafeInteger(max) ||
    max < 1 ||
    max > 32 * 1024 * 1024
  )
    throw new TypeError('Invalid gateway assertion configuration');
  const verify = options.verify;
  const supplied = options.rawBody;
  return async (req, res, next) => {
    const correlation = req.sapling?.correlationId;
    clearVerifiedPrincipal(req);
    try {
      const token = singletonHeader(req, 'x-sapling-assertion');
      const captured = getRawBody(req);
      const body = supplied ? supplied(req) : captured;
      const snapshot = getCapturedTarget(req);
      const method = snapshot?.method ?? req.method;
      const target = snapshot?.target ?? requestTarget(req);
      if (
        !token ||
        token.length > 16_384 ||
        !method ||
        !/^[A-Z]{1,20}$/.test(method) ||
        !target ||
        !(body instanceof Uint8Array) ||
        body.byteLength > max ||
        (captured && !captured.equals(Buffer.from(body))) ||
        singletonHeader(req, 'authorization') !== undefined ||
        singletonHeader(req, 'x-api-key') !== undefined
      )
        throw new Error('Missing or ambiguous signed gateway identity');
      const principal = await run(req, 'gateway-assertion', (signal) =>
        verify(token, { method, target, body: Uint8Array.from(body) }, signal),
      );
      if (!principal.tenantId) throw new Error('Tenant principal required');
      adoptVerifiedIdentity(
        req,
        { userId: principal.subject, tenantId: principal.tenantId },
        'gateway',
        correlation,
      );
    } catch (error) {
      clearVerifiedPrincipal(req);
      if (res.writableEnded || res.destroyed) return;
      return next(
        error instanceof PolicyBudgetError
          ? new HttpError('GATEWAY_VERIFIER_UNAVAILABLE', 'Gateway verifier unavailable', 503)
          : new HttpError('UNAUTHENTICATED', 'Invalid gateway identity', 401),
      );
    }
    next();
  };
}
