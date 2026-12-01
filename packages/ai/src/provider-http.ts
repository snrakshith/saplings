import type { GenerationRequest, GenerationResult } from './index.js';

export interface ProviderHttpOptions {
  apiKey: () => string | Promise<string>;
  fetch?: typeof fetch;
  maxResponseBytes?: number;
}
export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid generation response');
  return value as Record<string, unknown>;
}
export function tokens(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new Error('Invalid generation usage');
  return value;
}
export function validate(request: GenerationRequest) {
  if (
    !request.tenantId ||
    typeof request.prompt !== 'string' ||
    new TextEncoder().encode(request.prompt).byteLength > 1048576 ||
    !request.model ||
    request.model.length > 300 ||
    !Number.isSafeInteger(request.maxOutputTokens) ||
    request.maxOutputTokens < 1 ||
    request.maxOutputTokens > 131072
  )
    throw new Error('Invalid generation request');
}
export function result(text: string, input: unknown, output: unknown): GenerationResult {
  return { text, inputTokens: tokens(input), outputTokens: tokens(output) };
}
export function providerHttp(options: ProviderHttpOptions) {
  const send = options.fetch ?? fetch;
  const maxBytes = options.maxResponseBytes ?? 1048576;
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 16777216)
    throw new Error('Invalid response limit');
  return async (
    url: string,
    headers: (key: string) => Record<string, string>,
    body: unknown,
    signal: AbortSignal,
  ) => {
    signal.throwIfAborted();
    const key = await options.apiKey();
    if (typeof key !== 'string' || !key.trim() || /[\r\n]/.test(key))
      throw new Error('Invalid provider credential');
    signal.throwIfAborted();
    const response = await send(url, {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: { ...headers(key), 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error('Generation provider HTTP ' + response.status);
    }
    if (!response.body) throw new Error('Missing generation response');
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let text = '';
    let size = 0;
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > maxBytes) throw new Error('Generation response too large');
        text += decoder.decode(chunk.value, { stream: true });
      }
      return record(JSON.parse(text + decoder.decode()));
    } catch (error) {
      await reader.cancel().catch(() => undefined);
      throw error;
    } finally {
      reader.releaseLock();
    }
  };
}

export async function openProviderStream(
  options: ProviderHttpOptions,
  url: string,
  headers: (key: string) => Record<string, string>,
  body: unknown,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const key = await options.apiKey();
  if (typeof key !== 'string' || !key.trim() || /[\r\n]/.test(key))
    throw new Error('Invalid provider credential');
  signal.throwIfAborted();
  return (options.fetch ?? fetch)(url, {
    method: 'POST',
    redirect: 'error',
    signal,
    headers: { ...headers(key), 'content-type': 'application/json', accept: 'text/event-stream' },
    body: JSON.stringify(body),
  });
}
