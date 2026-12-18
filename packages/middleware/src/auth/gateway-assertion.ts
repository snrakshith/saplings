import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';

export interface VerifiedGatewayPrincipal {
  subject: string;
  tenantId?: string;
}

export interface GatewayAssertionOptions {
  verify(
    token: string,
    request: { method: string; target: string; body?: Uint8Array },
  ): Promise<VerifiedGatewayPrincipal>;
  /** Supply the exact captured wire bytes, including empty bytes for an empty body. */
  rawBody(req: Request): Uint8Array | undefined;
}

/** Mount after bounded raw-body capture and before application authorization. */
export function requireGatewayAssertion(options: GatewayAssertionOptions): Middleware {
  return async (req, _res, next) => {
    const previous = req.sapling;
    req.sapling = undefined;
    try {
      const token = req.headers['x-sapling-assertion'];
      const body = options.rawBody(req);
      if (
        typeof token !== 'string' ||
        !token ||
        !req.method ||
        !req.url ||
        !(body instanceof Uint8Array)
      )
        throw new Error('Missing signed gateway identity or raw request bytes');
      const principal = await options.verify(token, {
        method: req.method,
        target: req.url,
        body,
      });
      if (!principal.subject || !principal.tenantId) throw new Error('Tenant principal required');
      req.sapling = {
        userId: principal.subject,
        tenantId: principal.tenantId,
        correlationId: previous?.correlationId,
      };
    } catch {
      next(new HttpError('UNAUTHENTICATED', 'Invalid gateway identity', 401));
      return;
    }
    next();
  };
}
