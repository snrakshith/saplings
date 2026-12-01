/** Fixed-endpoint transports: bounded decoding, deadlines and no implicit retries. */
export interface HttpOptions {
  fetch?: typeof fetch;
  timeoutMs?: number;
}
export function credential(value: string): string {
  if (typeof value !== 'string' || !value.trim() || /[\r\n]/.test(value) || value.length > 16384)
    throw new Error('Invalid provider credential');
  return value;
}
export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid provider response');
  return value as Record<string, unknown>;
}
export function identifier(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 1024 || /[\r\n]/.test(value))
    throw new Error('Missing provider acknowledgement');
  return value;
}
export function createHttp(options: HttpOptions = {}) {
  const timeout = options.timeoutMs ?? 10000;
  if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 120000)
    throw new Error('Invalid provider timeout');
  const send = options.fetch ?? fetch;
  return async (
    url: string,
    init: RequestInit,
    signal?: AbortSignal,
    accepted: readonly number[] = [],
  ) => {
    const deadline = AbortSignal.timeout(timeout);
    const endpoint = new URL(url);
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.hash)
      throw new Error('Invalid provider endpoint');
    const response = await send(endpoint.href, {
      ...init,
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    });
    if (!response.ok && !accepted.includes(response.status)) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error('Provider returned HTTP ' + response.status);
    }
    return response;
  };
}
export async function json(response: Response, limit = 1048576) {
  if (!response.body) throw new Error('Missing provider response');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const item = await reader.read();
      if (item.done) break;
      size += item.value.byteLength;
      if (size > limit) throw new Error('Provider response too large');
      chunks.push(item.value);
    }
    return record(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
}
