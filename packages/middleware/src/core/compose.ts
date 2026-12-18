import type { Middleware, Next, Request, Response } from './contracts.js';

const rejection = (reason: unknown) => {
  // Express treats falsy values and route/router strings as success or router control.
  // A failing composition must never skip a protected route.
  if (!reason || reason === 'route' || reason === 'router')
    return new Error('Middleware failed without a routable error');
  return reason;
};

/**
 * Compose callback-style middleware in declaration order. A stage advances only by
 * calling next(); resolving a promise alone is not a signal to advance.
 * The first next/throw/rejection wins for each stage. Later callbacks or rejections
 * are consumed, not dispatched twice. This is not an Express router (no route skipping).
 */
export function composeMiddleware<R extends Request = Request, S extends Response = Response>(
  ...middlewares: readonly Middleware<R, S>[]
): Middleware<R, S> {
  if (middlewares.some((middleware) => typeof middleware !== 'function'))
    throw new TypeError('Middleware must be a function');

  return (req, res, next) => {
    let cursor = 0;
    let finished = false;
    const fail = (error: unknown) => {
      if (finished || res.writableEnded || res.destroyed) return;
      finished = true;
      next(rejection(error));
    };
    const dispatch = () => {
      if (finished || res.writableEnded || res.destroyed || req.saplingSignal?.aborted) return;
      const middleware = middlewares[cursor++];
      if (!middleware) {
        finished = true;
        next();
        return;
      }

      let settled = false;
      const advance: Next = (error) => {
        if (settled || finished) return;
        settled = true;
        if (error != null) {
          fail(error);
        } else {
          // A deep synchronous chain cannot overflow the call stack.
          queueMicrotask(dispatch);
        }
      };
      const reject = (error: unknown) => advance(rejection(error));
      try {
        // The rejection handler also observes late rejections after a stage called next().
        void Promise.resolve(middleware(req, res, advance)).catch(reject);
      } catch (error) {
        reject(error);
      }
    };
    dispatch();
  };
}
