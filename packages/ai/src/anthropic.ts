import type { GenerationProvider } from './index.js';
import {
  providerHttp,
  record,
  result,
  tokens,
  validate,
  type ProviderHttpOptions,
} from './provider-http.js';

/** Anthropic Messages API: text generation and actual token usage; no automatic retries. */
export function createAnthropicProvider(options: ProviderHttpOptions): GenerationProvider {
  const send = providerHttp(options);
  return {
    async generate(request, signal) {
      validate(request);
      const data = await send(
        'https://api.anthropic.com/v1/messages',
        (key) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01' }),
        {
          model: request.model,
          max_tokens: request.maxOutputTokens,
          messages: [{ role: 'user', content: request.prompt }],
        },
        signal,
      );
      if (!Array.isArray(data.content)) throw new Error('Invalid generation content');
      const usage = record(data.usage);
      const parts = data.content.map(record).filter((part) => part.type === 'text');
      if (parts.some((part) => typeof part.text !== 'string'))
        throw new Error('Invalid generation text');
      return result(
        parts.map((part) => part.text).join(''),
        tokens(usage.input_tokens) +
          tokens(usage.cache_creation_input_tokens ?? 0) +
          tokens(usage.cache_read_input_tokens ?? 0),
        usage.output_tokens,
      );
    },
  };
}
