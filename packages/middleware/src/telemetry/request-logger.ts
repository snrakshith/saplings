import type { Middleware, MiddlewareConfig } from '../core/contracts.js';

export function requestLogger(log: NonNullable<MiddlewareConfig['log']>): Middleware {
  return (req, res, next) => {
    const start = performance.now();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      try {
        log({
          method: req.method ?? '',
          path: (req.url ?? '').split('?')[0].slice(0, 512),
          status: res.statusCode,
          durationMs: performance.now() - start,
          correlationId: String(res.getHeader('X-Request-ID') ?? ''),
        });
      } catch {
        /* do not alter response */
      }
    };
    res.once('finish', finish);
    res.once('close', finish);
    next();
  };
}
