import type { RequestHandler, Response } from 'express';
import {
  requestContext as sharedContext, trustedIngress, MemoryRateLimitStore, rateLimit,
  captureRawBody, parseJsonBody, composeMiddleware,
} from './generated/middleware/dist/index.js';

export const requestContext: RequestHandler = sharedContext({
  onContext: (context, _req, res) => { (res as Response).locals.requestId = context.requestId; },
});

// SAP preview binds loopback only. Socket port is server metadata, never derived from Host.
export const ingress: RequestHandler = (req, res, next) => {
  const port = req.socket.localPort;
  const base = ['localhost', '127.0.0.1', '[::1]'];
  const gateway = /^\/api\/gateway\/harbor(?:\/|$)/i.test(req.path);
  return trustedIngress({
    allowedHosts: [...base, ...base.map(host => host + ':' + port)],
    maxBodyBytes: 360 * 1024,
    // Preserve the prior ignored-hint contracts without ever trusting identity or proxy headers.
    discardUntrustedHeaders: gateway ? ['x-forwarded-for'] : ['x-tenant-id'],
  })(req, res, next);
};
export function sapRateLimit(store: MemoryRateLimitStore, route: string, limit: number): RequestHandler {
  const shared = rateLimit({ store, namespace: 'sap-preview', route, scope: 'ip', maxRequests: limit, windowMs: 60_000 });
  return (req, res, next) => shared(req, res, error => {
    const reset = res.getHeader('RateLimit-Reset'), remaining = res.getHeader('RateLimit-Remaining');
    if (reset !== undefined && remaining !== undefined && !res.headersSent) {
      res.setHeader('RateLimit-Policy', limit + ';w=60');
      res.setHeader('RateLimit', 'limit=' + limit + ', remaining=' + remaining + ', reset=' + reset);
    }
    next(error);
  });
}
export function boundedJson(maxBytes: number): RequestHandler {
  const shared = composeMiddleware(captureRawBody({ maxBytes }), parseJsonBody());
  return (req, res, next) => {
    // Match Express JSON dispatch; the gateway and already parsed attachments remain untouched.
    if (req.body !== undefined) return next();
    if (req.readableEnded ||
        (!req.headers['transfer-encoding'] && (!req.headers['content-length'] || req.headers['content-length'] === '0')) ||
        !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
      // Express 4's JSON middleware initialized an empty object on skipped bodies.
      req.body = {};
      return next();
    }
    return shared(req, res, next);
  };
}
