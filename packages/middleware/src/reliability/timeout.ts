import type { Middleware, Request } from '../core/contracts.js';
import { json } from '../response/json.js';
import { boundedInteger } from './budget.js';

export interface RequestDeadline {
  readonly deadlineAt: number;
  readonly signal: AbortSignal;
  remainingMs(): number;
}
const deadlines = new WeakMap<Request, RequestDeadline>();
export function getRequestDeadline(req: Request): RequestDeadline | undefined {
  return deadlines.get(req);
}

/** Cooperative cancellation. Mount early; downstream I/O must honor the signal before committing. */
export function requestDeadline(ms: number): Middleware {
  boundedInteger(ms, 3_600_000, 'request deadline');
  return (req, res, next) => {
    // Nested middleware must not extend or replace an earlier request deadline.
    if (deadlines.has(req)) return next();
    const controller = new AbortController();
    const parent = req.saplingSignal;
    const end = performance.now() + ms;
    const deadline = Object.freeze({
      deadlineAt: Date.now() + ms,
      signal: controller.signal,
      remainingMs: () => Math.max(0, Math.ceil(end - performance.now())),
    });
    req.saplingSignal = controller.signal;
    deadlines.set(req, deadline);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      res.removeListener('finish', finish);
      res.removeListener('close', disconnected);
      res.removeListener('error', disconnected);
      req.removeListener('aborted', disconnected);
      req.removeListener('close', requestClosed);
      parent?.removeEventListener('abort', cancelled);
    };
    const finish = () => {
      if (done) return;
      done = true;
      cleanup();
    };
    const disconnected = () => {
      if (done) return;
      finish();
      controller.abort(new Error('Client disconnected'));
    };
    const requestClosed = () => {
      if (!req.complete) disconnected();
    };
    const expire = (reason: unknown) => {
      if (done) return;
      finish();
      controller.abort(reason);
      if (res.destroyed || res.writableEnded) return;
      if (res.headersSent) res.destroy();
      else {
        res.setHeader('Cache-Control', 'no-store');
        if (!req.complete) res.setHeader('Connection', 'close');
        json(res, 504, {
          error: { code: 'REQUEST_TIMEOUT', message: 'Request deadline exceeded' },
          ...(res.getHeader('X-Request-ID')
            ? { correlationId: String(res.getHeader('X-Request-ID')) }
            : {}),
        });
      }
    };
    const cancelled = () => expire(parent?.reason ?? new Error('Request cancelled'));
    req.once('aborted', disconnected);
    req.once('close', requestClosed);
    res.once('finish', finish);
    res.once('close', disconnected);
    res.once('error', disconnected);
    if (req.aborted || res.destroyed) return disconnected();
    if (parent?.aborted) return cancelled();
    parent?.addEventListener('abort', cancelled, { once: true });
    timer = setTimeout(() => expire(new Error('Request deadline exceeded')), ms);
    timer.unref();
    next();
  };
}

/** Existing timeout API uses the same deadline and lifecycle implementation. */
export const requestTimeout = requestDeadline;
