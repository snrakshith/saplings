import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { isIP } from 'node:net';
import { fail } from '../runtime/primitives.js';

/** IPv4-only, fail-closed egress. No private, shared, link-local, multicast or reserved ranges. */
export function publicWebhookAddress(address: string) {
  if (isIP(address) !== 4) return false;
  const [a, b, c] = address.split('.').map(Number);
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 &&
      (b === 168 ||
        b === 0 ||
        b === 88 ||
        (b === 31 && c === 196) ||
        (b === 52 && c === 193) ||
        (b === 175 && c === 48))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  );
}

export async function pinnedWebhookPost(
  url: URL,
  payload: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    isIP(url.hostname.replace(/^\[|\]$/g, '')) ||
    !url.hostname.includes('.') ||
    /(^|\.)(localhost|local|internal|test|invalid)$/.test(url.hostname)
  )
    return fail('Unsafe webhook URL', 'FORBIDDEN', 403);
  if (signal.aborted) throw Error('Webhook aborted');
  const addresses = await lookup(url.hostname, { all: true, family: 4 });
  if (!addresses.length || addresses.some((a) => !publicWebhookAddress(a.address)))
    return fail('Unsafe webhook DNS result', 'FORBIDDEN', 403);
  const address = addresses[0].address;
  if (signal.aborted) throw Error('Webhook aborted');
  // Connect to the validated address directly; preserve the original TLS SNI and Host.
  // node:https does not follow redirects. No custom certificate verification bypass.
  await new Promise<void>((resolve, reject) => {
    const req = request(
      {
        hostname: address,
        family: 4,
        servername: url.hostname,
        port: 443,
        path: url.pathname + url.search,
        method: 'POST',
        agent: false,
        signal,
        headers: {
          ...headers,
          host: url.hostname,
          'content-length': String(Buffer.byteLength(payload)),
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        res.destroy();
        if (status >= 200 && status < 300) resolve();
        else reject(Error('Webhook rejected'));
      },
    );
    req.once('error', reject);
    req.end(payload);
  });
}
