import type { Middleware } from '../core/contracts.js';
import { json } from '../response/json.js';

/** Cooperative cancellation + response deadline. A timed out handler can still commit unless it honors the signal. */
export function requestTimeout(ms: number): Middleware {
  if (!Number.isSafeInteger(ms) || ms < 1 || ms > 3600000) throw Error('Invalid timeout');
  return (req, res, next) => {
    const controller = new AbortController();
    req.saplingSignal = controller.signal;
    const timer = setTimeout(() => {
      controller.abort(new Error('Request deadline exceeded'));
      if (res.headersSent) {
        if (!res.writableEnded) res.destroy();
      } else
        json(res, 504, {
          error: { code: 'REQUEST_TIMEOUT', message: 'Request deadline exceeded' },
        });
    }, ms);
    timer.unref();
    res.once('finish', () => clearTimeout(timer));
    res.once('close', () => {
      clearTimeout(timer);
      controller.abort();
    });
    next();
  };
}
