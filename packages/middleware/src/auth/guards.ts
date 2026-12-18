import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';

export function requireAuth(): Middleware {
  return (req, _res, next) => {
    if (!req.sapling?.userId || !req.sapling?.tenantId)
      return next(new HttpError('UNAUTHENTICATED', 'Authentication required', 401));
    next();
  };
}
export function authorize(check: (req: Request) => boolean | Promise<boolean>): Middleware {
  return async (req, _res, next) => {
    try {
      if (!req.sapling?.tenantId || !req.sapling?.userId)
        throw new HttpError('UNAUTHENTICATED', 'Authentication required', 401);
      if (!(await check(req))) throw new HttpError('FORBIDDEN', 'Access denied', 403);
      next();
    } catch (e) {
      next(e);
    }
  };
}
export function requirePermissions(...permissions: string[]): Middleware {
  return authorize((req) => permissions.every((p) => req.sapling?.permissions?.includes(p)));
}
