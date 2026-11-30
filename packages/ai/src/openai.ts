import type { GenerationProvider, GenerationRequest, GenerationResult } from './index.js';

export interface OpenAIProviderOptions {
  /** Server-side credential resolver; never expose credentials to a browser. */
  apiKey: () => string | Promise<string>;
  fetch?: typeof fetch;
  maxResponseBytes?: number;
}

async function readBounded(response: Response, limit: number): Promise<unknown> {
  if (!response.body) throw new Error('Missing generation response');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > limit) throw new Error('Generation response too large');
      text += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid generation response');
  return value as Record<string, unknown>;
}

/** Server-only adapter for the OpenAI Responses API. No automatic billable retries. */
export function createOpenAIProvider(options: OpenAIProviderOptions): GenerationProvider {
  const send = options.fetch ?? fetch;
  const maxBytes = options.maxResponseBytes ?? 1024 * 1024;
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 16 * 1024 * 1024)
    throw new Error('Invalid generation response limit');
  return {
    async generate(request: GenerationRequest, signal: AbortSignal): Promise<GenerationResult> {
      signal.throwIfAborted();
      const key = await options.apiKey();
      signal.throwIfAborted();
      if (typeof key !== 'string' || !key.trim() || /[\r\n]/.test(key))
        throw new Error('Missing or invalid provider credential');
      const response = await send('https://api.openai.com/v1/responses', {
        method: 'POST',
        redirect: 'error',
        signal,
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: request.model,
          input: request.prompt,
          max_output_tokens: request.maxOutputTokens,
          store: false,
        }),
      });
      if (!response.ok) {
        void response.body?.cancel().catch(() => undefined);
        throw new Error('Generation provider returned HTTP ' + response.status);
      }
      const data = record(await readBounded(response, maxBytes));
      const usage = record(data.usage);
      if (!Array.isArray(data.output)) throw new Error('Invalid generation output');
      const parts: string[] = [];
      for (const item of data.output) {
        const output = record(item);
        if (output.type !== 'message') continue;
        if (!Array.isArray(output.content)) throw new Error('Invalid generation content');
        for (const content of output.content) {
          const part = record(content);
          if (part.type === 'output_text' && typeof part.text === 'string') parts.push(part.text);
        }
      }
      const inputTokens = usage.input_tokens;
      const outputTokens = usage.output_tokens;
      if (
        typeof inputTokens !== 'number' ||
        !Number.isSafeInteger(inputTokens) ||
        inputTokens < 0 ||
        typeof outputTokens !== 'number' ||
        !Number.isSafeInteger(outputTokens) ||
        outputTokens < 0
      )
        throw new Error('Invalid generation usage');
      return { text: parts.join(''), inputTokens, outputTokens };
    },
  };
}
