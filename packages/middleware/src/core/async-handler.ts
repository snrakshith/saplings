import type { Middleware, Next, Request, Response } from './contracts.js';

export function asyncHandler(
  fn: (req: Request, res: Response, next: Next) => unknown | Promise<unknown>,
): Middleware {
  return async (req, res, next) => {
    try {
      await fn(req, res, next);
    } catch (e) {
      next(e);
    }
  };
}
