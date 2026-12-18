import type { Middleware, Request, Response } from '../core/contracts.js';

/** Optional standard Express compression. Exclude SSE and sensitive routes from compression. */
export async function compressionMiddleware(): Promise<Middleware> {
  const name = 'compression';
  const { default: compression } = await import(name);
  return compression({
    filter: (req: Request, res: Response) =>
      !String(res.getHeader('Content-Type') ?? '').includes('text/event-stream') &&
      !req.headers.authorization &&
      !req.headers.cookie &&
      compression.filter(req, res),
  });
}
