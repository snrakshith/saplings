import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { getVerifiedPrincipal } from './principal.js';

export function requireAuth(): Middleware {
  return (req, _res, next) => {
    const principal = getVerifiedPrincipal(req) ?? req.sapling;
    if (!principal?.userId || !principal?.tenantId)
      return next(new HttpError('UNAUTHENTICATED', 'Authentication required', 401));
    next();
  };
}
export function authorize(check: (req: Request) => boolean | Promise<boolean>): Middleware {
  return async (req, _res, next) => {
    try {
      const principal = getVerifiedPrincipal(req) ?? req.sapling;
      if (!principal?.tenantId || !principal?.userId)
        throw new HttpError('UNAUTHENTICATED', 'Authentication required', 401);
      if (!(await check(req))) throw new HttpError('FORBIDDEN', 'Access denied', 403);
      next();
    } catch (e) {
      next(e);
    }
  };
}
export function requirePermissions(...permissions: string[]): Middleware {
  return authorize((req) =>
    permissions.every((p) => (getVerifiedPrincipal(req) ?? req.sapling)?.permissions?.includes(p)),
  );
}
