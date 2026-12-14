import { createServer as httpsServer } from 'node:https';
import { request as httpRequest, type IncomingHttpHeaders, type IncomingMessage } from 'node:http';
import { BlockList, isIP } from 'node:net';
import { readFileSync } from 'node:fs';
import { X509Certificate } from 'node:crypto';
import type { HostingConfig } from './hosting-security.js';

type Env = Readonly<Record<string, string | undefined>>;
const hop = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'forwarded',
]);
function headers(input: IncomingHttpHeaders) {
  const result: IncomingHttpHeaders = {};
  const connection = String(input.connection ?? '')
    .split(',')
    .map((x) => x.trim().toLowerCase());
  for (const [k, v] of Object.entries(input)) {
    const key = k.toLowerCase();
    if (
      !hop.has(key) &&
      !connection.includes(key) &&
      !key.startsWith('x-forwarded-') &&
      v !== undefined
    )
      result[key] = v;
  }
  return result;
}
const ipv4 = (s: string) => (s.startsWith('::ffff:') ? s.slice(7) : s);
function number(ip: string) {
  return ip.split('.').reduce((n, x) => n * 256 + Number(x), 0);
}
export function privatePeerAllowlist(input: unknown) {
  if (
    !Array.isArray(input) ||
    !input.length ||
    input.length > 32 ||
    new Set(input).size !== input.length
  )
    throw Error('Explicit private peer CIDRs required');
  const list = new BlockList();
  for (const cidr of input) {
    if (
      typeof cidr !== 'string' ||
      !/^\d{1,3}(?:\.\d{1,3}){3}\/(?:[1-9]|[12]\d|3[0-2])$/.test(cidr)
    )
      throw Error('Invalid private peer CIDR');
    const [ip, p] = cidr.split('/'),
      prefix = Number(p);
    if (!ip || isIP(ip) !== 4) throw Error('Invalid private peer address');
    const n = number(ip),
      size = 2 ** (32 - prefix),
      end = n + size - 1;
    const ranges = [
      ['10.0.0.0', '10.255.255.255'],
      ['172.16.0.0', '172.31.255.255'],
      ['192.168.0.0', '192.168.255.255'],
    ];
    if (
      n % size !== 0 ||
      (!ranges.some(([a, b]) => n >= number(a!) && end <= number(b!)) &&
        !(ip === '127.0.0.1' && prefix === 32))
    )
      throw Error('Peer CIDR must be canonical and private');
    list.addSubnet(ip, prefix, 'ipv4');
  }
  return (peer: string) => {
    const ip = ipv4(peer);
    return isIP(ip) === 4 && list.check(ip, 'ipv4');
  };
}
export function privateTlsEdgeSettings(
  env: Env,
  hosting: HostingConfig | undefined,
  upstreamPort: number,
) {
  const enabled = env.SAPLINGS_CONSOLE_PRIVATE_TLS_EDGE;
  if (enabled !== undefined && enabled !== '0' && enabled !== '1')
    throw Error('Invalid private TLS edge mode');
  if (enabled !== '1') return undefined;
  if (!hosting || hosting.proxies.length !== 1 || hosting.proxies[0] !== '127.0.0.1')
    throw Error('Private TLS edge requires exact loopback proxy');
  const origin = new URL(hosting.origin);
  if (origin.port && origin.port !== '443')
    throw Error('Private TLS edge requires external HTTPS port 443');
  const port = Number(env.SAPLINGS_CONSOLE_PRIVATE_TLS_PORT ?? '8443');
  if (!Number.isSafeInteger(port) || port < 1024 || port > 65535 || port === upstreamPort)
    throw Error('Invalid TLS edge port');
  const certPath = env.SAPLINGS_CONSOLE_TLS_CERT,
    keyPath = env.SAPLINGS_CONSOLE_TLS_KEY;
  if (!certPath?.startsWith('/') || !keyPath?.startsWith('/'))
    throw Error('Explicit mounted TLS certificate and key required');
  const cert = readFileSync(certPath),
    key = readFileSync(keyPath);
  if (cert.length > 256 * 1024 || key.length > 64 * 1024) throw Error('TLS material exceeds bound');
  const parsed = new X509Certificate(cert),
    now = Date.now();
  if (
    !parsed.checkHost(origin.hostname, { subject: 'never' }) ||
    Date.parse(parsed.validFrom) > now ||
    Date.parse(parsed.validTo) <= now
  )
    throw Error('TLS certificate is not current for configured host');
  const peer = privatePeerAllowlist(JSON.parse(env.SAPLINGS_CONSOLE_PRIVATE_TLS_PEERS ?? 'null'));
  return { origin: hosting.origin, port, cert, key, peer };
}
export function trustedEdgeHeaders(
  req: Pick<IncomingMessage, 'headers' | 'rawHeaders' | 'url' | 'method'>,
  peer: string,
  origin: string,
) {
  const host = new URL(origin).host,
    ip = ipv4(peer);
  if (
    isIP(ip) !== 4 ||
    req.rawHeaders.filter((_, i) => i % 2 === 0 && req.rawHeaders[i]!.toLowerCase() === 'host')
      .length !== 1 ||
    req.headers.host !== host ||
    !req.url?.startsWith('/') ||
    req.url.startsWith('//') ||
    req.url.length > 8192 ||
    /[\\\r\n]/.test(req.url) ||
    !['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(req.method ?? '')
  )
    throw Error('Invalid TLS edge request');
  return {
    ...headers(req.headers),
    host,
    'x-forwarded-host': host,
    'x-forwarded-proto': 'https',
    'x-forwarded-for': ip,
  };
}
/** HTTPS termination on the same pod. Only the actual TCP peer supplies client
 * identity. Never trust incoming forwarded headers or accept a remote upstream. */
export function createPrivateTlsEdge(
  settings: NonNullable<ReturnType<typeof privateTlsEdgeSettings>>,
  upstreamPort: number,
) {
  if (!Number.isSafeInteger(upstreamPort) || upstreamPort < 1 || upstreamPort > 65535)
    throw Error('Invalid upstream port');
  const edge = httpsServer(
    {
      cert: settings.cert,
      key: settings.key,
      minVersion: 'TLSv1.2',
      maxHeaderSize: 16384,
      requestTimeout: 30000,
      headersTimeout: 10000,
    },
    (req, res) => {
      const peer = req.socket.remoteAddress ?? '';
      if (!settings.peer(peer)) {
        res.writeHead(403, { 'cache-control': 'no-store', connection: 'close' });
        res.end();
        return;
      }
      let clean: IncomingHttpHeaders;
      try {
        clean = trustedEdgeHeaders(req, peer, settings.origin);
      } catch {
        res.writeHead(400, { 'cache-control': 'no-store', connection: 'close' });
        res.end();
        return;
      }
      const upstream = httpRequest(
        {
          hostname: '127.0.0.1',
          port: upstreamPort,
          path: req.url,
          method: req.method,
          headers: clean,
          agent: false,
        },
        (response) => {
          res.writeHead(response.statusCode ?? 502, headers(response.headers));
          response.on('error', () => res.destroy());
          response.pipe(res);
        },
      );
      upstream.setTimeout(30000, () => upstream.destroy());
      upstream.on('error', () => {
        if (!res.headersSent) {
          res.writeHead(502, { 'cache-control': 'no-store', connection: 'close' });
          res.end();
        } else res.destroy();
      });
      req.on('aborted', () => upstream.destroy());
      req.on('error', () => upstream.destroy());
      res.on('close', () => {
        if (!res.writableFinished) upstream.destroy();
      });
      req.pipe(upstream);
    },
  );
  edge.maxConnections = 256;
  edge.keepAliveTimeout = 5000;
  edge.setTimeout(30000, (socket) => socket.destroy());
  edge.on('upgrade', (_req, socket) => socket.destroy());
  edge.on('connect', (_req, socket) => socket.destroy());
  return edge;
}
