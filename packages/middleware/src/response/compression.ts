import type { Middleware, Request, Response } from '../core/contracts.js';
import { isPrivateRequest } from '../cache/index.js';
import { boundedInteger } from '../reliability/budget.js';
import { getRequestRoute } from '../telemetry/request-logger.js';

export interface CompressionOptions {
  thresholdBytes?: number;
  /** When supplied, only these declared requestRoute templates may compress. */
  publicRoutes?: readonly string[];
  excludeRoutes?: readonly string[];
  /** Host classifies additional sensitive, callback, or streaming responses. */
  exclude?: (req: Request, res: Response) => boolean;
}
const prohibited = new WeakSet<Response>();
/** Mount on sensitive, streaming, SSE and callback routes before writing any bytes. */
export const disableCompression: Middleware = (_req, res, next) => {
  prohibited.add(res);
  next();
};

/** Optional Express peer, with explicit route allowlist and response-time exclusions. */
export async function compressionMiddleware(options: CompressionOptions = {}): Promise<Middleware> {
  const threshold = boundedInteger(
    options.thresholdBytes ?? 1024,
    1024 * 1024,
    'compression threshold',
    0,
  );
  const allow = options.publicRoutes && new Set(options.publicRoutes);
  const deny = new Set(options.excludeRoutes ?? []);
  const exclude = options.exclude;
  const name = 'compression';
  let compression;
  try {
    ({ default: compression } = await import(name));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ERR_MODULE_NOT_FOUND')
      throw new Error('Optional middleware peer "compression" is required; install compression', {
        cause: error,
      });
    throw error;
  }
  return compression({
    threshold,
    filter: (req: Request, res: Response) => {
      const route = getRequestRoute(req);
      const type = String(res.getHeader('Content-Type') ?? '').toLowerCase();
      const control = String(res.getHeader('Cache-Control') ?? '').toLowerCase();
      try {
        return (
          ['GET', 'HEAD'].includes(req.method ?? '') &&
          !prohibited.has(res) &&
          !isPrivateRequest(req) &&
          !res.hasHeader('Set-Cookie') &&
          !res.hasHeader('Content-Disposition') &&
          !res.hasHeader('Content-Range') &&
          !req.headers.range &&
          !type.includes('text/event-stream') &&
          !/(?:^|,)\s*(?:private|no-store|no-transform)\b/.test(control) &&
          (!allow || allow.has(route)) &&
          !deny.has(route) &&
          !exclude?.(req, res) &&
          compression.filter(req, res)
        );
      } catch {
        return false;
      }
    },
  });
}
