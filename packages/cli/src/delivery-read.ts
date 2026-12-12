import { deliveryClient, type DeliveryTransport } from '@saplings/sdk/delivery';
const maximum = 1024 * 1024;
export function deliveryReader(
  env: Record<string, string | undefined>,
  domain: string,
  request: typeof fetch = fetch,
) {
  if (domain !== 'flow' && domain !== 'altair') throw Error('Invalid delivery domain.');
  const url = new URL(env.PODIUM_URL ?? '');
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw Error('Provide a trusted Podium origin.');
  const token = env.PODIUM_TOKEN ?? '';
  if (!token || token.length > 8192 || /[\r\n\x00-\x20]/.test(token))
    throw Error('Authorized Podium credential required.');
  const scope = {
    projectId: env.PODIUM_PROJECT ?? '',
    tenantId: env.PODIUM_TENANT ?? '',
    environment: env.PODIUM_ENVIRONMENT ?? '',
  };
  const send: DeliveryTransport = async <T>(
    path: string,
    method: 'GET' | 'POST',
    _body?: unknown,
    signal?: AbortSignal,
  ): Promise<T> => {
    if (method !== 'GET' || !path.startsWith('/projects/'))
      throw Error('Read-only delivery transport.');
    const target = new URL('/api' + path, url);
    if (target.origin !== url.origin) throw Error('Invalid delivery origin.');
    const timeout = AbortSignal.timeout(10000);
    const response = await request(target, {
      method: 'GET',
      redirect: 'error',
      headers: { authorization: 'Bearer ' + token, accept: 'application/json' },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (
      !response.ok ||
      !response.body ||
      !response.headers.get('content-type')?.includes('application/json')
    ) {
      await response.body?.cancel();
      throw Error('Podium read denied or unavailable.');
    }
    const reader = response.body.getReader(),
      decoder = new TextDecoder('utf-8', { fatal: true });
    let size = 0,
      body = '';
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > maximum) throw Error('Podium response limit exceeded.');
        body += decoder.decode(part.value, { stream: true });
      }
      body += decoder.decode();
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    return JSON.parse(body) as T;
  };
  const client = deliveryClient(scope, send);
  return (view: string, signal?: AbortSignal) => {
    if (view === 'dashboard') return client.dashboard(domain, signal);
    if (view === 'inventory') return client.operationsPage(domain, {}, signal);
    throw Error('Invalid delivery view.');
  };
}
