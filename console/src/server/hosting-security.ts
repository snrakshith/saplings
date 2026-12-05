import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import type { Request, RequestHandler } from 'express';
import type { Server } from 'node:http';

const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const safe = new Set(['GET', 'HEAD', 'OPTIONS']);
export const mutation = (method: string) => !safe.has(method);
export const csrfFor = (session: string) =>
  createHash('sha256').update('saplings-console-csrf:v1:' + session).digest('base64url');
export function validCsrf(session: string, token?: string) {
  return Boolean(session && token && /^[A-Za-z0-9_-]{43}$/.test(token) &&
    timingSafeEqual(Buffer.from(csrfFor(session)), Buffer.from(token)));
}

export function externalOrigin(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' ||
      url.search || url.hash || value !== url.origin || loopback.has(url.hostname) ||
      url.hostname === 'localhost' || url.hostname === '[::1]')
    throw Error('Configure an exact HTTPS console origin without a path');
  return url.origin;
}

export interface HostingConfig { origin: string; proxies: readonly string[] }
export function hostingConfig(origin: string, proxies: readonly string[]): HostingConfig {
  if (!Array.isArray(proxies) || proxies.length === 0 || proxies.length > 3 ||
      proxies.some(ip => typeof ip !== 'string' || !loopback.has(ip)))
    throw Error('Configure exact loopback ingress peers');
  return { origin: externalOrigin(origin), proxies: [...new Set(proxies)] };
}

export function trustedIngress(config: HostingConfig): RequestHandler {
  const url = new URL(config.origin);
  return (req, res, next) => {
    const peer = req.socket.remoteAddress ?? '';
    const forwarded = req.get('x-forwarded-for') ?? '';
    if (!config.proxies.includes(peer) || req.get('x-forwarded-proto') !== 'https' ||
        req.get('x-forwarded-host') !== url.host || !isIP(forwarded) ||
        req.get('forwarded') !== undefined) {
      res.status(403).json({ error: 'Trusted HTTPS ingress required.' });
      return;
    }
    next();
  };
}

export function requestOrigin(req: Request) {
  return req.app.locals.consoleOrigin as string | undefined ??
    ('http://' + req.get('host'));
}

export function browserBoundary(): RequestHandler {
  return (req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    });
    if (req.app.locals.consoleOrigin) res.set('Strict-Transport-Security', 'max-age=31536000');
    const origin = req.get('origin');
    const site = req.get('sec-fetch-site');
    const authNavigation = req.method === 'GET' && ['/auth/login', '/auth/callback'].includes(req.path);
    if (!authNavigation && ((origin && origin !== requestOrigin(req)) ||
      ((mutation(req.method) || /^\/(api|customer-api|auth)(\/|$)/.test(req.path)) &&
        site && site !== 'same-origin' && site !== 'none'))) {
      res.status(403).json({ error: 'Cross-origin request denied.' });
      return;
    }
    // Same-origin UI needs no CORS grants. Cross-origin credentialed access is never enabled.
    if (req.method === 'OPTIONS' && req.get('access-control-request-method')) {
      res.status(403).end();
      return;
    }
    next();
  };
}

export function requestLogs(write: (line: string) => void): RequestHandler {
  return (req, res, next) => {
    const id = randomUUID();
    const start = Date.now();
    res.set('X-Request-ID', id);
    const method = ['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS'].includes(req.method) ? req.method : 'OTHER';
    let emitted = false;
    const log = (completed: boolean) => {
      if (emitted) return;
      emitted = true;
      try { write(JSON.stringify({ event: 'console.http', requestId: id, method,
        status: completed ? res.statusCode : 499, durationMs: Math.max(0, Date.now() - start) })); } catch { /* logging cannot affect requests */ }
    };
    res.once('finish', () => log(true));
    res.once('close', () => log(res.writableFinished));
    next();
  };
}

export function configureTimeouts(server: Server) {
  server.headersTimeout = 10000;
  server.requestTimeout = 30000;
  server.keepAliveTimeout = 5000;
  server.setTimeout(15000, socket => socket.destroy());
}

export function lifecycle() {
  let draining = false;
  return {
    draining: () => draining,
    beginDrain() { draining = true; },
  };
}
