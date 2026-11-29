import { context, propagation, ROOT_CONTEXT, SpanKind, SpanStatusCode } from '@opentelemetry/api';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { createObservability } from './index.js';

type Observability = ReturnType<typeof createObservability>;
export interface HttpInstrumentationOptions<Request extends IncomingMessage> {
  telemetry: Observability;
  /** Return a bounded route template, never the raw URL or a user/tenant identifier. */
  route: (request: Request) => string | undefined;
  metricPrefix?: string;
  logEvent?: string;
  excludeRoutes?: readonly string[];
  /** Only enable for a trusted ingress that sanitizes incoming trace headers. */
  trustIncomingTrace?: boolean;
}
const allowedMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
/** Framework-neutral Node HTTP instrumentation. Mount before routes; avoid duplicate HTTP auto-instrumentation. */
export function createHttpInstrumentation<Request extends IncomingMessage>(
  options: HttpInstrumentationOptions<Request>,
) {
  const { telemetry } = options;
  const prefix = options.metricPrefix ?? 'http.server';
  const duration = telemetry.meter.createHistogram(`${prefix}.duration`, { unit: 's' });
  const requests = telemetry.meter.createCounter(`${prefix}.requests`);
  const excluded = new Set(options.excludeRoutes ?? []);
  return (req: Request, res: ServerResponse, next: () => void): void => {
    const rawMethod = req.method?.toUpperCase() ?? '';
    const method = allowedMethods.has(rawMethod) ? rawMethod : '_OTHER';
    const parent = options.trustIncomingTrace
      ? propagation.extract(ROOT_CONTEXT, req.headers)
      : context.active();
    context.with(parent, () =>
      telemetry.tracer.startActiveSpan('HTTP ' + method, { kind: SpanKind.SERVER }, (span) => {
        const scope = context.active();
        const started = performance.now();
        if (span.isRecording() && !res.headersSent)
          res.setHeader('X-Trace-Id', span.spanContext().traceId);
        res.once('close', () =>
          context.with(scope, () => {
            try {
              let suppliedRoute: string | undefined;
              try {
                suppliedRoute = options.route(req);
              } catch {
                suppliedRoute = undefined;
              }
              const route =
                typeof suppliedRoute === 'string' &&
                suppliedRoute.startsWith('/') &&
                suppliedRoute.length <= 200 &&
                !/[?#]/.test(suppliedRoute)
                  ? suppliedRoute
                  : 'unmatched';
              const status = res.writableFinished ? res.statusCode : 499;
              const attributes = {
                'http.request.method': method,
                'http.response.status_code': status,
                'http.route': route,
              };
              const elapsed = (performance.now() - started) / 1000;
              span.updateName(method + ' ' + route);
              span.setAttributes(attributes);
              if (status >= 500) span.setStatus({ code: SpanStatusCode.ERROR });
              requests.add(1, attributes);
              duration.record(elapsed, attributes);
              const requestId = res.getHeader('X-Request-ID');
              if (!excluded.has(route))
                void telemetry.log({
                  level: status >= 500 ? 'error' : 'info',
                  event: options.logEvent ?? 'http.completed',
                  fields: {
                    ...attributes,
                    duration_ms: Math.round(elapsed * 1000),
                    ...(typeof requestId === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(requestId)
                      ? { request_id: requestId }
                      : {}),
                  },
                });
            } finally {
              span.end();
            }
          }),
        );
        next();
      }),
    );
  };
}
