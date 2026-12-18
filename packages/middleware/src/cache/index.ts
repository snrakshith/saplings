import { createHash, randomUUID } from 'node:crypto';
import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { responseOpen } from '../response/json.js';
import { getVerifiedPrincipal } from '../auth/principal.js';
import { getIngressContext } from '../security/ingress.js';
import { appendVary, headerToken, singletonHeader } from '../security/headers.js';
import { requestTarget } from '../parsing/raw-body.js';
import { getApiVersion } from '../api/version.js';
import { getLocale } from '../api/locale.js';
import { boundedInteger, policyBudget, type PolicyBudgetOptions } from '../reliability/budget.js';

export interface CacheStore {
  get(key: string): Promise<{ expiresAt: number; body: unknown } | undefined>;
  set(key: string, value: { expiresAt: number; body: unknown }): Promise<void>;
}
export class MemoryCache implements CacheStore {
  private data = new Map<string, { expiresAt: number; body: unknown }>();
  constructor(private maxEntries = 1000) {
    boundedInteger(maxEntries, 100_000, 'cache capacity');
  }
  async get(k: string) {
    const v = this.data.get(k);
    if (v && v.expiresAt > Date.now()) return structuredClone(v);
    this.data.delete(k);
    return undefined;
  }
  async set(k: string, v: { expiresAt: number; body: unknown }) {
    const copy = structuredClone(v);
    if (!this.data.has(k) && this.data.size >= this.maxEntries)
      this.data.delete(this.data.keys().next().value!);
    this.data.set(k, copy);
  }
}

const credentialHeaders = [
  'authorization',
  'proxy-authorization',
  'cookie',
  'x-api-key',
  'x-sapling-assertion',
  'x-service-token',
  'x-tenant-id',
  'x-user-id',
  'x-actor-id',
  'x-sapling-tenant',
  'x-sapling-user',
  'x-forwarded-user',
  'x-forwarded-tenant',
  'x-remote-user',
];
export function isPrivateRequest(req: Request): boolean {
  return Boolean(
    getVerifiedPrincipal(req) ||
    req.sapling?.tenantId ||
    req.sapling?.userId ||
    req.sapling?.impersonatorId ||
    req.sapling?.roles?.length ||
    req.sapling?.permissions?.length ||
    credentialHeaders.some((name) => req.headers[name] !== undefined),
  );
}

export interface PublicCacheOptions extends PolicyBudgetOptions {
  /** Stable deployment/schema namespace; change when representation changes. */
  namespace: string;
  route: string;
  ttlMs: number;
  maxBytes?: number;
  /** Only explicitly public routes may enable downstream caching. Default server-only. */
  visibility?: 'server' | 'public';
  /** All additional request headers affecting the representation; never credentials. */
  varyHeaders?: readonly string[];
  /** Default: bypass broken store and serve uncached. */
  failureMode?: 'bypass' | 'closed';
  /** Additional bounded server-owned key dimension (server-only caching). */
  variant?: (req: Request) => string;
  /** Additional credential mechanisms known only by the host. */
  isPrivate?: (req: Request) => boolean;
}
const keyPart = /^[A-Za-z0-9._:/-]{1,160}$/;
const tooLarge = () => new HttpError('RESPONSE_TOO_LARGE', 'Cache response too large', 500);
const storeError = () => new HttpError('CACHE_UNAVAILABLE', 'Cache unavailable', 503);

function matchesETag(raw: string | undefined, tag: string): boolean {
  if (!raw || raw.length > 8192) return false;
  // Our opaque tag is a hex SHA-256; weak matching is appropriate for GET/HEAD.
  if (raw.trim() === '*') return true;
  const tags = raw.match(/(?:W\/)?"[^"]*"/g);
  if (!tags || tags.length > 128 || !/^\s*(?:W\/)?"[^"]*"\s*(?:,\s*(?:W\/)?"[^"]*"\s*)*$/.test(raw))
    return false;
  return tags.some((part) => part === tag || part === 'W/' + tag);
}

/** Terminal public GET/HEAD handler. Host must declare a genuinely anonymous representation. */
export function cachedPublicJson(
  store: CacheStore,
  options: PublicCacheOptions,
  handler: (req: Request) => Promise<unknown>,
): Middleware {
  const { namespace, route, variant, isPrivate } = options;
  const ttl = boundedInteger(options.ttlMs, 86_400_000, 'cache TTL');
  // Leave room for RedisCache's 128KiB JSON record overhead.
  const max = boundedInteger(options.maxBytes ?? 65_536, 120 * 1024, 'cache bytes');
  const visibility = options.visibility ?? 'server';
  const failure = options.failureMode ?? 'bypass';
  const vary = [
    ...new Set([
      'accept',
      'accept-language',
      'x-api-version',
      'origin',
      ...(options.varyHeaders ?? []).map((v) => v.toLowerCase()),
    ]),
  ];
  if (
    !keyPart.test(namespace) ||
    !keyPart.test(route) ||
    vary.length > 16 ||
    vary.some((v) => !headerToken.test(v) || v.length > 64 || credentialHeaders.includes(v)) ||
    !['server', 'public'].includes(visibility) ||
    !['bypass', 'closed'].includes(failure) ||
    (visibility === 'public' && (variant || isPrivate))
  )
    throw new TypeError('Invalid public cache policy');
  const run = policyBudget(options, 500);
  return async (req, res, next) => {
    if (!responseOpen(res)) return;
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (!['GET', 'HEAD'].includes(req.method ?? '') || isPrivateRequest(req) || isPrivate?.(req))
        throw new HttpError('CACHE_NOT_PUBLIC', 'Public anonymous GET required', 400);
      const target = requestTarget(req);
      const ingress = getIngressContext(req);
      // External shared caches require the trusted ingress authority and its host allowlist.
      const host = ingress?.host ?? singletonHeader(req, 'host')?.toLowerCase();
      if (!target || !host || host.length > 255 || (visibility === 'public' && !ingress))
        throw new HttpError('CACHE_AUTHORITY_REQUIRED', 'Valid cache authority required', 400);
      const additional = variant?.(req) ?? '';
      const version = getApiVersion(req);
      const sunset = version?.sunsetAt ? Date.parse(version.sunsetAt) : Infinity;
      const dimensions = vary.map((v) => singletonHeader(req, v) ?? '');
      if (
        typeof additional !== 'string' ||
        Buffer.byteLength(additional) > 1024 ||
        dimensions.some((v) => Buffer.byteLength(v) > 2048)
      )
        throw new HttpError('INVALID_CACHE_VARIANT', 'Invalid cache variant', 400);
      const key =
        'public:v2:' +
        createHash('sha256')
          .update(
            JSON.stringify([
              namespace,
              route,
              ingress?.protocol ??
                ('encrypted' in req.socket && req.socket.encrypted ? 'https' : 'http'),
              host,
              target,
              version?.version ?? '',
              getLocale(req) ?? '',
              dimensions,
              additional,
            ]),
          )
          .digest('hex');
      appendVary(res, ...vary, ...credentialHeaders);
      // Never share a response that sets a cookie, or whose upstream Vary was not declared.
      const shareable = () =>
        !isPrivateRequest(req) &&
        !isPrivate?.(req) &&
        !res.hasHeader('Set-Cookie') &&
        !res.hasHeader('Content-Encoding') &&
        String(res.getHeader('Vary') ?? '')
          .split(',')
          .every((v) => {
            const h = v.trim().toLowerCase();
            return (
              !h || vary.includes(h) || credentialHeaders.includes(h) || h === 'accept-encoding'
            );
          });
      const encode = (value: unknown) => {
        const encoded = JSON.stringify(value);
        if (encoded === undefined || Buffer.byteLength(encoded) > max) throw tooLarge();
        return encoded;
      };
      const requestControl = String(req.headers['cache-control'] ?? '').toLowerCase();
      const noStore = /(?:^|,)\s*no-store\s*(?:,|$)/.test(requestControl);
      const refresh =
        noStore ||
        /(?:^|,)\s*(?:no-cache|max-age\s*=\s*0)\s*(?:,|$)/.test(requestControl) ||
        String(req.headers.pragma ?? '')
          .toLowerCase()
          .includes('no-cache');
      let hit: Awaited<ReturnType<CacheStore['get']>>;
      let storeHealthy = true;
      if (!refresh && shareable()) {
        try {
          hit = await run(req, 'cache.read', () => store.get(key));
        } catch {
          storeHealthy = false;
          if (failure === 'closed') throw storeError();
        }
      }
      if (!responseOpen(res) || req.saplingSignal?.aborted) return;
      let encoded: string | undefined;
      let expiry = 0;
      if (
        hit &&
        Number.isSafeInteger(hit.expiresAt) &&
        hit.expiresAt > Date.now() &&
        hit.expiresAt <= Date.now() + ttl
      ) {
        try {
          encoded = encode(hit.body);
          expiry = hit.expiresAt;
        } catch {
          /* corrupt entry is a miss */
        }
      }
      if (encoded === undefined) {
        encoded = encode(await handler(req));
        expiry = Math.min(Date.now() + ttl, sunset);
        if (!responseOpen(res) || req.saplingSignal?.aborted) return;
        if (!noStore && storeHealthy && shareable() && expiry > Date.now()) {
          try {
            await run(req, 'cache.write', () =>
              store.set(key, { expiresAt: expiry, body: JSON.parse(encoded!) }),
            );
          } catch {
            storeHealthy = false;
            if (failure === 'closed') throw storeError();
          }
        }
      }
      if (!responseOpen(res) || req.saplingSignal?.aborted) return;
      const safe = !noStore && shareable();
      const remaining = Math.max(0, Math.floor((Math.min(expiry, sunset) - Date.now()) / 1000));
      if (safe && storeHealthy && visibility === 'public' && remaining > 0)
        res.setHeader('Cache-Control', 'public, max-age=' + remaining);
      // Weak representation tag survives an optional content encoding transformation.
      const tag = 'W/"' + createHash('sha256').update(encoded).digest('hex') + '"';
      if (safe) {
        res.setHeader('ETag', tag);
        if (matchesETag(singletonHeader(req, 'if-none-match'), tag.slice(2))) {
          res.statusCode = 304;
          res.removeHeader('Content-Length');
          res.end();
          return;
        }
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (req.method === 'HEAD') {
        res.setHeader('Content-Length', Buffer.byteLength(encoded));
        res.end();
      } else res.end(encoded);
    } catch (error) {
      if (responseOpen(res)) {
        res.setHeader('Cache-Control', 'no-store');
        res.removeHeader('ETag');
        next(error);
      }
    }
  };
}

/** Legacy server-only interface; use an explicit stable namespace for cross-replica caching. */
export function publicJsonCache(
  store: CacheStore,
  ttlMs: number,
  handler: (req: Request) => Promise<unknown>,
  vary: (req: Request) => string = () => '',
  maxBytes = 65536,
): Middleware {
  return cachedPublicJson(
    store,
    {
      namespace: 'legacy:' + randomUUID(),
      route: 'legacy',
      ttlMs,
      maxBytes,
      variant: vary,
      failureMode: 'closed',
    },
    handler,
  );
}
