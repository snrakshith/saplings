import type { Middleware, MiddlewareConfig, Request } from '../core/contracts.js';
import { getRequestContext, validRequestId } from '../context/request-context.js';

const routes = new WeakMap<Request, string>();
const observed = new WeakSet<Request>();
const instrumented = new WeakSet<Request>();
const methods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
const routePattern =
  /^\/(?:[A-Za-z0-9_.~-]+|:[A-Za-z][A-Za-z0-9_]*)?(?:\/(?:[A-Za-z0-9_.~-]+|:[A-Za-z][A-Za-z0-9_]*))*$/;
export const getRequestRoute = (req: Request): string => routes.get(req) ?? 'unmatched';
/** Declare a constant router-owned template, not raw URL or interpolated actor identifiers. */
export function requestRoute(route: string): Middleware {
  if (route.length > 200 || !routePattern.test(route))
    throw new TypeError('Invalid route template');
  return (req, _res, next) => {
    routes.set(req, route);
    next();
  };
}
export interface RequestLifecycleEvent {
  readonly method: string;
  readonly route: string;
  readonly status: number;
  readonly outcome: 'completed' | 'aborted';
  readonly durationMs: number;
  readonly correlationId: string;
  readonly traceId?: string;
}
export interface RequestLifecycleOptions {
  onStart?: () => unknown;
  onComplete: (event: RequestLifecycleEvent) => unknown;
}
function observe(callback: () => unknown) {
  try {
    void Promise.resolve(callback()).catch(() => {});
  } catch {}
}
export function requestLifecycle(options: RequestLifecycleOptions): Middleware {
  return (req, res, next) => {
    if (observed.has(req)) return next();
    observed.add(req);
    const started = performance.now();
    observe(() => options.onStart?.());
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      res.removeListener('finish', finish);
      res.removeListener('close', finish);
      res.removeListener('error', finish);
      req.removeListener('aborted', finish);
      const complete = res.writableFinished;
      const supplied = res.getHeader('X-Request-ID'),
        trace = res.getHeader('X-Trace-Id');
      const event: RequestLifecycleEvent = Object.freeze({
        method: methods.has(req.method ?? '') ? req.method! : '_OTHER',
        route: getRequestRoute(req),
        status: complete ? res.statusCode : 499,
        outcome: complete ? 'completed' : 'aborted',
        durationMs: performance.now() - started,
        correlationId:
          getRequestContext(req)?.requestId ?? (validRequestId(supplied) ? supplied : ''),
        ...(typeof trace === 'string' && /^[a-f0-9]{32}$/.test(trace) ? { traceId: trace } : {}),
      });
      observe(() => options.onComplete(event));
    };
    res.once('finish', finish);
    res.once('close', finish);
    res.once('error', finish);
    req.once('aborted', finish);
    if (res.destroyed || res.writableFinished) finish();
    else next();
  };
}
/** Dependency inversion: inject Observability.createHttpInstrumentation({route:getRequestRoute,...}). */
export function instrumentRequest(instrumentation: Middleware): Middleware {
  return (req, res, next) => {
    if (instrumented.has(req)) return next();
    instrumented.add(req);
    return instrumentation(req, res, next);
  };
}
export function requestLogger(log: NonNullable<MiddlewareConfig['log']>): Middleware {
  return requestLifecycle({
    onComplete: (event) =>
      log({
        method: event.method,
        path: event.route,
        status: event.status,
        durationMs: event.durationMs,
        correlationId: event.correlationId,
      }),
  });
}
