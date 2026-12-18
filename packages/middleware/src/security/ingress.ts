import { isIP } from 'node:net';
import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { singletonHeader } from './headers.js';

export interface IngressOptions {
  allowedHosts: readonly string[];
  /** Exact socket peer addresses; an allowed proxy must overwrite forwarding headers. */
  trustedProxies?: readonly string[];
  /** Explicit direct-host compatibility: erase named untrusted hints, never use them as identity or IP. */
  discardUntrustedHeaders?: readonly string[];
  maxHeaderBytes?: number;
  maxHeaders?: number;
  maxBodyBytes?: number;
}
export interface IngressContext {
  readonly clientIP: string;
  readonly host: string;
  readonly protocol: 'http' | 'https';
  readonly trustedProxy: boolean;
}
const ingress = new WeakMap<Request, IngressContext>();
// Canonicalize IPv6 and IPv4-mapped IPv6 so equivalent proxy addresses and
// client identities cannot be split across different rate-limit keys.
const normalizeIP = (value: string): string => {
  if (isIP(value) === 4) return value;
  if (isIP(value) !== 6 || value.includes('%')) return '';
  try {
    const canonical = new URL('http://[' + value + ']').hostname.slice(1, -1);
    const mapped = /^::ffff:([a-f0-9]{1,4}):([a-f0-9]{1,4})$/.exec(canonical);
    if (mapped) {
      const first = Number.parseInt(mapped[1], 16),
        last = Number.parseInt(mapped[2], 16);
      return [first >> 8, first & 255, last >> 8, last & 255].join('.');
    }
    return canonical;
  } catch {
    return '';
  }
};
const hostValid = (value: string) =>
  value.length <= 255 &&
  /^(?:[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?|\[[A-Fa-f0-9:]+\])(?::\d{1,5})?$/.test(value) &&
  !value.includes('..') &&
  (() => {
    try {
      const url = new URL('http://' + value);
      return Boolean(url.hostname);
    } catch {
      return false;
    }
  })();
const unsafeIdentity = [
  'x-tenant-id',
  'x-user-id',
  'x-actor-id',
  'x-sapling-tenant',
  'x-sapling-user',
  'x-sapling-roles',
  'x-sapling-permissions',
  'x-forwarded-user',
  'x-forwarded-tenant',
  'x-remote-user',
];
const forwardedNames = [
  'forwarded',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-forwarded-port',
  'x-real-ip',
];
const sensitiveSingletons = [
  'host',
  'authorization',
  'cookie',
  'content-type',
  'content-length',
  'transfer-encoding',
  'content-encoding',
  'origin',
  'x-api-key',
  'x-sapling-assertion',
  'x-csrf-token',
  'idempotency-key',
  ...forwardedNames,
];

const limit = (value: number, max: number) => {
  if (!Number.isSafeInteger(value) || value < 1 || value > max)
    throw new TypeError('Invalid ingress limit');
  return value;
};
export function bodyFraming(req: Request, maximum: number): number | undefined {
  const length = singletonHeader(req, 'content-length');
  const transfer = singletonHeader(req, 'transfer-encoding');
  const encoding = singletonHeader(req, 'content-encoding');
  if (length !== undefined && transfer !== undefined)
    throw new HttpError('AMBIGUOUS_FRAMING', 'Ambiguous request framing', 400);
  if (transfer !== undefined && transfer.toLowerCase() !== 'chunked')
    throw new HttpError('UNSUPPORTED_TRANSFER_ENCODING', 'Unsupported transfer encoding', 400);
  if (encoding !== undefined && encoding.toLowerCase() !== 'identity')
    throw new HttpError('UNSUPPORTED_CONTENT_ENCODING', 'Unsupported content encoding', 415);
  if (length === undefined) return undefined;
  if (!/^\d+$/.test(length))
    throw new HttpError('INVALID_CONTENT_LENGTH', 'Invalid content length', 400);
  const bytes = Number(length);
  if (!Number.isSafeInteger(bytes) || bytes > maximum)
    throw new HttpError('PAYLOAD_TOO_LARGE', 'Request body too large', 413);
  return bytes;
}

export function getIngressContext(req: Request): IngressContext | undefined {
  return ingress.get(req);
}

/** Reject ambiguous requests. Support a single explicitly trusted reverse proxy, never arbitrary forwarded chains. */
export function trustedIngress(options: IngressOptions): Middleware {
  if (!options.allowedHosts.length || options.allowedHosts.some((host) => !hostValid(host)))
    throw new TypeError('Explicit valid allowed hosts required');
  const hosts = new Set(options.allowedHosts.map((host) => host.toLowerCase()));
  const proxies = new Set(
    (options.trustedProxies ?? []).map((ip) => {
      const normalized = normalizeIP(ip);
      if (!normalized) throw new TypeError('Invalid trusted proxy IP');
      return normalized;
    }),
  );
  const discarded = new Set(options.discardUntrustedHeaders ?? []);
  if (
    discarded.size &&
    (proxies.size ||
      [...discarded].some(
        (name) => !unsafeIdentity.includes(name) && !forwardedNames.includes(name),
      ))
  )
    throw new TypeError(
      'Only untrusted identity/forwarding hints may be discarded on a direct boundary',
    );
  const maxHeaderBytes = limit(options.maxHeaderBytes ?? 16_384, 131_072);
  const maxHeaders = limit(options.maxHeaders ?? 100, 1000);
  const maxBody = limit(options.maxBodyBytes ?? 1_048_576, 32 * 1024 * 1024);
  return (req, res, next) => {
    ingress.delete(req);
    try {
      const raw = req.rawHeaders ?? [];
      if (
        raw.length / 2 > maxHeaders ||
        raw.reduce((n, s) => n + Buffer.byteLength(s) + 2, 0) > maxHeaderBytes
      )
        throw new HttpError('HEADERS_TOO_LARGE', 'Request headers too large', 431);
      for (const name of sensitiveSingletons) singletonHeader(req, name);
      // Count and validate original headers before erasing hints. Duplicate/ambiguous
      // values still fail; downstream must not see either representation of these hints.
      for (const name of discarded) {
        if (singletonHeader(req, name) === undefined) continue;
        // Node populates headersDistinct lazily using its original raw-pair count.
        // Materialize both parsed views before removing pairs.
        const distinct = req.headersDistinct;
        delete req.headers[name];
        delete distinct[name];
        for (let i = req.rawHeaders.length - 2; i >= 0; i -= 2)
          if (req.rawHeaders[i].toLowerCase() === name) req.rawHeaders.splice(i, 2);
      }

      for (const name of unsafeIdentity)
        if (singletonHeader(req, name) !== undefined)
          throw new HttpError('UNTRUSTED_IDENTITY_HEADER', 'Untrusted identity header', 400);
      bodyFraming(req, maxBody);
      const peer = normalizeIP(req.socket?.remoteAddress ?? '');
      if (!isIP(peer)) throw new HttpError('INVALID_PEER', 'Request peer unavailable', 400);
      const trusted = proxies.has(peer);
      const host = singletonHeader(req, 'host');
      if (!host || !hostValid(host) || !hosts.has(host.toLowerCase()))
        throw new HttpError('HOST_NOT_ALLOWED', 'Host not allowed', 400);
      let clientIP = peer;
      let effectiveHost = host.toLowerCase();
      let protocol: 'http' | 'https' = (req.socket as { encrypted?: boolean }).encrypted
        ? 'https'
        : 'http';
      if (!trusted && forwardedNames.some((name) => singletonHeader(req, name) !== undefined))
        throw new HttpError('UNTRUSTED_PROXY', 'Untrusted forwarding headers', 400);
      if (trusted) {
        // Reject alternate forwarding conventions rather than guessing which is authoritative.
        if (
          ['forwarded', 'x-forwarded-port', 'x-real-ip'].some(
            (name) => singletonHeader(req, name) !== undefined,
          )
        )
          throw new HttpError('AMBIGUOUS_FORWARDING', 'Unsupported forwarding header', 400);
        const ip = singletonHeader(req, 'x-forwarded-for');
        const forwardedHost = singletonHeader(req, 'x-forwarded-host');
        const proto = singletonHeader(req, 'x-forwarded-proto');
        if (!ip || !normalizeIP(ip))
          throw new HttpError('INVALID_FORWARDED_IP', 'Single forwarded IP required', 400);
        clientIP = normalizeIP(ip);
        if (forwardedHost !== undefined) {
          if (!hostValid(forwardedHost) || !hosts.has(forwardedHost.toLowerCase()))
            throw new HttpError('HOST_NOT_ALLOWED', 'Host not allowed', 400);
          effectiveHost = forwardedHost.toLowerCase();
        }
        if (proto !== undefined) {
          if (proto !== 'http' && proto !== 'https')
            throw new HttpError('INVALID_FORWARDED_PROTO', 'Invalid forwarded protocol', 400);
          protocol = proto;
        }
      }
      ingress.set(
        req,
        Object.freeze({ clientIP, host: effectiveHost, protocol, trustedProxy: trusted }),
      );
    } catch (error) {
      if (!res.headersSent) res.setHeader('Cache-Control', 'no-store');
      return next(error);
    }
    next();
  };
}
