import type { Middleware, Next, Request, Response } from './contracts.js';

export function asyncHandler(
  fn: (req: Request, res: Response, next: Next) => unknown | Promise<unknown>,
): Middleware {
  return async (req, res, next) => {
    let advanced = false;
    const forward: Next = (error) => {
      if (advanced || res.destroyed || res.writableEnded) return;
      advanced = true;
      next(error);
    };
    try {
      await fn(req, res, forward);
    } catch (error) {
      forward(
        !error || error === 'route' || error === 'router'
          ? new Error('Async handler failed')
          : error,
      );
    }
  };
}
