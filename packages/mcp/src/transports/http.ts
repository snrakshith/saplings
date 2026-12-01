import { timingSafeEqual } from 'node:crypto';
import { createMcpExpressApp } from '@modelcontextprotocol/express';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { createMcpServer } from '../server.js';
import type { AuthorizedHttpOptions } from '../types.js';
import { resourceDiscovery } from '../authorization/discovery.js';

export function createOfficialHttpApp(token: string) {
  if (!/^[A-Za-z0-9._~-]{32,256}$/.test(token)) throw new Error('Random token required');
  const expected = Buffer.from('Bearer ' + token);
  const app = createMcpExpressApp({ host: '127.0.0.1' });
  app.disable('x-powered-by');
  const handler = toNodeHandler(createMcpHandler(() => createMcpServer()));
  let active = 0;
  app.all('/mcp', async (req, res) => {
    if (req.headers.origin !== undefined) {
      res.sendStatus(403);
      return;
    }
    const actual = Buffer.from(req.headers.authorization ?? '');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      res.sendStatus(401);
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    if (active >= 16) {
      res.sendStatus(503);
      return;
    }
    active++;
    try {
      await handler(req, res, req.body);
    } catch {
      if (!res.headersSent) res.sendStatus(503);
      else res.end();
    } finally {
      active--;
    }
  });
  return app;
}

/** Gateway-facing reference adapter. The host must bind to loopback and terminate TLS upstream. */
export function createAuthorizedHttpApp(options: AuthorizedHttpOptions) {
  const app = createMcpExpressApp({ host: '127.0.0.1' });
  app.disable('x-powered-by');
  const discovery = options.discovery && resourceDiscovery(options.discovery);
  if (discovery) app.get(discovery.path, (_req, res) => res.json(discovery.metadata));
  let active = 0;
  app.all('/mcp', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.headers.origin !== undefined) {
      res.sendStatus(403);
      return;
    }
    const credential = req.headers.authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
    if (!credential || credential.length > 16384) {
      res.setHeader('WWW-Authenticate', discovery?.challenge ?? 'Bearer');
      res.sendStatus(401);
      return;
    }
    if (active >= 16) {
      res.sendStatus(503);
      return;
    }
    active++;
    try {
      const principal = await options.authorize(credential);
      if (!principal?.actorId || !principal.tenantId) {
        res.setHeader('WWW-Authenticate', discovery?.challenge ?? 'Bearer');
        res.sendStatus(401);
        return;
      }
      // No tenant identifiers from request headers or tool arguments.
      const snapshot = await options.snapshotFor(Object.freeze({ ...principal }));
      const handler = toNodeHandler(createMcpHandler(() => createMcpServer(snapshot)));
      await handler(req, res, req.body);
    } catch {
      if (!res.headersSent) res.sendStatus(503);
      else res.end();
    } finally {
      active--;
    }
  });
  return app;
}
